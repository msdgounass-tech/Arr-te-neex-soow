-- Tests métier et sécurité de la base (exécutés par scripts/test-db.sh sur une base vierge).
-- Chaque échec lève une exception : le script s'arrête au premier problème.
\set ON_ERROR_STOP 1
set client_min_messages = notice;

create or replace function pg_temp.ok(cond boolean, label text) returns void language plpgsql as $$
begin
  if cond is distinct from true then raise exception 'ÉCHEC : %', label; end if;
  raise notice 'ok - %', label;
end $$;
create or replace function pg_temp.as_user(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, false);
  execute 'set role authenticated';
end $$;
create or replace function pg_temp.as_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '{"role":"anon"}', false);
  execute 'set role anon';
end $$;
create or replace function pg_temp.fails(sql text, expected text) returns boolean language plpgsql as $$
begin
  execute sql;
  return false;
exception when others then
  if expected is not null and position(expected in sqlerrm) = 0 then raise notice 'erreur inattendue: %', sqlerrm; return false; end if;
  return true;
end $$;

-- Clé serveur (en production : variable GUEST_ORDER_KEY, empreinte dans app_secrets) simulée pour les appels « du site ».
insert into public.app_secrets (name, value) values ('guest_order_key_hash', encode(sha256(convert_to('cle-test-invite', 'UTF8')), 'hex')) on conflict (name) do nothing;
select set_config('request.headers', '{"x-shoppy-guest-key":"cle-test-invite"}', false);

-- Utilisateurs
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', 'vendeur.a@test.sn', now(), '{"full_name":"Awa Diop"}'),
  ('00000000-0000-0000-0000-00000000000b', 'vendeur.b@test.sn', null, '{"full_name":"Bamba Fall"}'),
  ('00000000-0000-0000-0000-00000000000c', 'client.c@test.sn', now(), '{"full_name":"Coumba Ndiaye"}'),
  ('00000000-0000-0000-0000-0000000000ad', 'admin@test.sn', now(), '{"full_name":"Admin"}');
update public.profiles set is_platform_admin = true where id = '00000000-0000-0000-0000-0000000000ad';
select pg_temp.ok((select count(*) = 4 from public.profiles), 'un profil est créé pour chaque compte');

-- ── Vendeur A : boutique + produit
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.ok(pg_temp.fails($$update public.profiles set is_platform_admin = true where id = auth.uid()$$, 'permission'),
  'un utilisateur ne peut pas se donner le rôle administrateur');
select public.create_shop('Awa Couture', 'Tenues sur mesure', (select id from public.domains where slug = 'mode'),
  array[(select id from public.categories where slug = 'vetements-femme')], 'SN', 'Dakar', 'Dakar', '771234567', '771234567', null);
select pg_temp.ok(pg_temp.fails($$select public.create_shop('Autre', '', 1, null, 'SN', 'Dakar', 'Dakar', '77', '77', null)$$, 'BOUTIQUE_EXISTANTE'),
  'une seule boutique par compte');
select pg_temp.ok((select status = 'trial' and trial_ends_at > now() + interval '6 days' from public.subscriptions), 'essai gratuit de 7 jours démarré');
select pg_temp.ok(pg_temp.fails($$update public.shops set verified_at = now()$$, 'permission'), 'le vendeur ne peut pas se vérifier lui-même');
select pg_temp.ok(pg_temp.fails($$update public.subscriptions set status = 'active', current_period_end = now() + interval '1 year'$$, 'permission'),
  'le vendeur ne peut pas activer son abonnement lui-même');

insert into public.products (shop_id, title, description, price, stock)
values (public.my_shop_id(), 'Robe wax élégante coupe droite', 'Robe en tissu wax 100 % coton, cousue à Dakar.', 15000, 5);
select pg_temp.ok((select slug = 'robe-wax-elegante-coupe-droite' and status = 'draft' from public.products), 'produit créé en brouillon avec un lien lisible');
select pg_temp.ok(pg_temp.fails($$select public.publish_product((select id from public.products limit 1))$$, 'CATEGORIE_REQUISE'),
  'publication refusée sans catégorie');
update public.products set category_id = (select id from public.categories where slug = 'vetements-femme');
select pg_temp.ok(pg_temp.fails($$select public.publish_product((select id from public.products limit 1))$$, 'PHOTO_REQUISE'),
  'publication refusée sans photo');
insert into public.product_images (product_id, url, width, height) select id, 'https://exemple.test/a.webp', 1200, 1200 from public.products;
select public.publish_product((select id from public.products limit 1));
select pg_temp.ok((select status = 'published' and published_at is not null from public.products), 'publication acceptée avec les informations obligatoires');
select pg_temp.ok((select quality_score from public.products) = 12 + 5 + 15 + 7 + 10 + 10 + 10, 'score qualité calculé par la base (69)');
select pg_temp.ok(pg_temp.fails($$update public.products set quality_score = 100$$, 'permission'), 'le score qualité ne peut pas être modifié par le vendeur');

-- ── Visiteur
select pg_temp.as_anon();
select pg_temp.ok((select count(*) = 1 from public.products), 'un visiteur voit le produit publié');
select pg_temp.ok((select count(*) = 1 from public.search_products('robe wax')), 'recherche « robe wax »');
select pg_temp.ok((select count(*) = 1 from public.search_products('ÉLÉGANTE')), 'recherche insensible aux accents et majuscules');
select pg_temp.ok((select count(*) = 1 from public.search_products('elegnte')), 'recherche tolérante aux fautes de frappe');
select pg_temp.ok((select count(*) = 0 from public.search_products(null, null, null, 20000)), 'filtre prix minimum');
select pg_temp.ok((select count(*) = 1 from public.search_shops('couture')), 'recherche de boutiques');
select pg_temp.ok(pg_temp.fails($$select public.place_orders('[]', '{}')$$, null), 'un visiteur ne peut pas commander');
select pg_temp.ok((select count(*) = 0 from public.subscriptions), 'un visiteur ne voit aucun abonnement');

-- ── Vendeur B : isolation
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select public.create_shop('Bamba Tech', 'Téléphones', (select id from public.domains where slug = 'electronique'), null, 'SN', 'Thiès', 'Thiès', null, '781112233', null);
insert into public.products (shop_id, title, description, price) values (public.my_shop_id(), 'Téléphone brouillon', '', 50000);
update public.products set price = 1 where title like 'Robe%';
reset role;
select pg_temp.ok((select price = 15000 from public.products where title like 'Robe%'), 'le vendeur B ne peut pas modifier le produit du vendeur A');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select pg_temp.ok(pg_temp.fails($$insert into public.products (shop_id, title, price) values ((select id from public.shops where name = 'Awa Couture'), 'Intrus', 100)$$, null),
  'le vendeur B ne peut pas ajouter de produit dans la boutique A');
select pg_temp.ok((select count(*) = 1 from public.subscriptions), 'le vendeur B ne voit que son propre abonnement');
select pg_temp.as_anon();
select pg_temp.ok((select count(*) = 0 from public.products where title = 'Téléphone brouillon'), 'les brouillons sont invisibles du public');

-- ── Client C : commande
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select pg_temp.ok(pg_temp.fails(format($$select public.place_orders('[{"product_id":"%s","quantity":10}]',
  '{"recipient_name":"Coumba","phone":"770000000","region":"Dakar","city":"Dakar"}')$$, (select id from public.products where title like 'Robe%')), 'STOCK_INSUFFISANT'),
  'commande refusée si le stock est insuffisant');
select public.place_orders(format('[{"product_id":"%s","quantity":2,"price":1}]', (select id from public.products where title like 'Robe%'))::jsonb,
  '{"recipient_name":"Coumba Ndiaye","phone":"77 000 00 00","region":"Dakar","city":"Dakar","address_details":"Sacré-Cœur 3"}');
select pg_temp.ok((select total = 30000 and status = 'pending' and number like 'MS-%' from public.orders), 'prix relu en base (le prix envoyé par le navigateur est ignoré)');
reset role;
select pg_temp.ok((select stock = 3 from public.products where title like 'Robe%'), 'stock décrémenté à la commande');
select pg_temp.ok((select count(*) = 1 from public.notifications where user_id = '00000000-0000-0000-0000-00000000000a' and kind = 'order'), 'le vendeur est notifié');

select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select pg_temp.ok((select count(*) = 0 from public.orders), 'le vendeur B ne voit pas les commandes du vendeur A');
select pg_temp.ok(pg_temp.fails($$select public.set_order_status((select id from public.orders limit 1), 'confirmed')$$, null), 'le vendeur B ne peut pas modifier la commande');

select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.ok(pg_temp.fails(format($$select public.place_orders('[{"product_id":"%s","quantity":1}]',
  '{"recipient_name":"Awa","phone":"770000000","region":"Dakar","city":"Dakar"}')$$, (select id from public.products limit 1)), 'ACHAT_PROPRE_BOUTIQUE'),
  'un vendeur ne peut pas commander dans sa propre boutique');
select pg_temp.ok((select count(*) = 1 from public.orders), 'le vendeur A voit la commande reçue');

select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select pg_temp.ok(pg_temp.fails($$select public.set_order_status((select id from public.orders limit 1), 'confirmed')$$, 'TRANSITION_INTERDITE'),
  'le client ne peut pas confirmer sa propre commande');
select pg_temp.ok(pg_temp.fails($$select public.submit_review((select id from public.orders limit 1), 5, 'Top')$$, 'COMMANDE_NON_TERMINEE'),
  'avis impossible avant la fin de la commande');

select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.ok(pg_temp.fails($$select public.set_order_status((select id from public.orders limit 1), 'shipped')$$, 'TRANSITION_INTERDITE'),
  'les étapes ne peuvent pas être sautées');
select public.set_order_status((select id from public.orders limit 1), 'confirmed');
select public.set_order_status((select id from public.orders limit 1), 'preparing');
select public.set_order_status((select id from public.orders limit 1), 'shipped');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select public.set_order_status((select id from public.orders limit 1), 'completed', 'Bien reçu');
select public.submit_review((select id from public.orders limit 1), 5, 'Très belle robe, livraison rapide.');
select pg_temp.ok(pg_temp.fails($$select public.submit_review((select id from public.orders limit 1), 1, 'Doublon')$$, null), 'un seul avis par commande');
select pg_temp.ok((select count(*) = 5 from public.order_events), 'historique des statuts conservé');

-- Commande annulée : remise en stock, jamais comptée comme vente
select public.place_orders(format('[{"product_id":"%s","quantity":1}]', (select id from public.products where title like 'Robe%'))::jsonb,
  '{"recipient_name":"Coumba Ndiaye","phone":"770000000","region":"Dakar","city":"Dakar"}');
select public.set_order_status((select id from public.orders where status = 'pending'), 'cancelled');
reset role;
select pg_temp.ok((select stock = 3 from public.products where title like 'Robe%'), 'stock remis en place après annulation');
select pg_temp.as_anon();
select pg_temp.ok((public.get_shop_trust((select id from public.shops where name = 'Awa Couture')) ->> 'completed_orders')::int = 1,
  'confiance : seules les commandes terminées comptent (annulée exclue)');
select pg_temp.ok((public.get_shop_trust((select id from public.shops where name = 'Awa Couture')) ->> 'average_rating')::numeric = 5, 'note moyenne issue des avis vérifiés');
select pg_temp.ok(jsonb_array_length(public.get_shop_trust((select id from public.shops where name = 'Awa Couture')) -> 'badges') = 0, 'aucun badge sans critère réellement atteint (boutique récente, 1 commande)');

-- Statistiques : les visites du client comptent, celles du vendeur non
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select public.track_event((select id from public.shops where name = 'Awa Couture'), 'product_view', (select id from public.products where title like 'Robe%'));
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select public.track_event((select id from public.shops where name = 'Awa Couture'), 'product_view', (select id from public.products where title like 'Robe%'));
select pg_temp.ok((public.seller_stats(30) ->> 'product_views')::int = 1, 'statistiques : la visite du vendeur lui-même est ignorée');
select pg_temp.ok((public.seller_stats(30) ->> 'revenue_completed')::int = 30000, 'chiffre d''affaires = commandes terminées uniquement');
select pg_temp.ok(pg_temp.fails($$select count(*) from public.events$$, 'permission'), 'statistiques brutes inaccessibles directement');

-- ── Expiration : boutique masquée, rien n'est supprimé
reset role;
update public.subscriptions set trial_ends_at = now() - interval '1 minute' where shop_id = (select id from public.shops where name = 'Awa Couture');
select pg_temp.as_anon();
select pg_temp.ok((select count(*) = 0 from public.products), 'boutique expirée invisible du public');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.ok((select count(*) = 1 from public.products), 'le vendeur conserve ses produits après expiration');
select pg_temp.ok((select count(*) = 2 from public.orders), 'le vendeur conserve son historique de commandes');
select pg_temp.ok(pg_temp.fails($$insert into public.products (shop_id, title, price) values (public.my_shop_id(), 'Nouveau', 1000)$$, null),
  'gestion restreinte tant que l''abonnement n''est pas réactivé');
select public.declare_subscription_payment('wave', 'TX-123456', 'starter');
select pg_temp.ok((select status = 'pending_payment' from public.subscriptions), 'déclaration de paiement : statut « paiement en attente »');
select pg_temp.ok(pg_temp.fails($$select public.admin_review_subscription_payment((select id from public.subscription_payments), true)$$, 'INTERDIT'),
  'le vendeur ne peut pas valider son propre paiement');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000ad');
select public.admin_review_subscription_payment((select id from public.subscription_payments), true, 30);
select pg_temp.as_anon();
select pg_temp.ok((select count(*) = 1 from public.products), 'après validation du paiement, la boutique redevient visible');

-- ── Suppression de compte client
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
insert into public.addresses (user_id, recipient_name, phone, region, city) values (auth.uid(), 'Coumba', '770000000', 'Dakar', 'Dakar');
select pg_temp.ok(pg_temp.fails($$select public.delete_my_account()$$, 'DONNEES_PERSONNELLES_RESTANTES'), 'suppression refusée tant que les données personnelles ne sont pas effacées');
delete from public.addresses; delete from public.favorite_products; delete from public.favorite_shops; delete from public.notifications; delete from public.assistant_progress;
select pg_temp.ok((select count(*) = 0 from public.addresses), 'l''utilisateur efface lui-même ses données personnelles (règles RLS)');
select public.delete_my_account();
reset role;
select pg_temp.ok((select count(*) = 2 from public.orders where recipient_name = 'Client supprimé'), 'suppression du compte : commandes anonymisées, pas effacées');
select pg_temp.ok((select full_name = 'Compte supprimé' from public.profiles where id = '00000000-0000-0000-0000-00000000000c'), 'données personnelles effacées');

-- ── Rappels d'abonnement (idempotents)
reset role;
update public.subscriptions set status = 'trial', trial_ends_at = now() + interval '1 day' where shop_id = (select id from public.shops where name = 'Bamba Tech');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select public.ensure_subscription_reminders();
select public.ensure_subscription_reminders();
select pg_temp.ok((select count(*) = 1 from public.notifications where title = 'Votre essai gratuit se termine bientôt'), 'rappel de fin d''essai créé une seule fois');

-- ── Boutique expirée : les spécialités ne peuvent pas être recréées (l'action serveur bloque avant toute suppression)
reset role;
update public.subscriptions set trial_ends_at = now() - interval '1 minute', status = 'trial' where shop_id = (select id from public.shops where name = 'Bamba Tech');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select pg_temp.ok(not public.shop_can_manage(public.my_shop_id()), 'shop_can_manage = faux après expiration (utilisé par l''action serveur)');
select pg_temp.ok(pg_temp.fails($$insert into public.shop_specialties (shop_id, category_id) values (public.my_shop_id(), 1)$$, null), 'ajout de spécialité refusé après expiration');

-- ── Comptes anonymes bloqués
reset role;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a0', null);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a0","role":"authenticated","is_anonymous":true}', false);
set role authenticated;
select pg_temp.ok(pg_temp.fails($$select public.create_shop('Anonyme', '', (select id from public.domains limit 1), null, 'SN', 'Dakar', 'Dakar', '771234567', null, null)$$, 'COMPTE_REQUIS'),
  'un compte anonyme ne peut pas ouvrir de boutique');
reset role;
select pg_temp.ok((select count(*) = 0 from public.shops where is_demo), 'aucune boutique de démo par défaut');

-- ── Administration de la plateforme
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select pg_temp.ok(pg_temp.fails($$select public.admin_overview()$$, 'INTERDIT'), 'un vendeur ne peut pas ouvrir la vue d''ensemble admin');
select pg_temp.ok(pg_temp.fails($$select * from public.admin_users()$$, 'INTERDIT'), 'un vendeur ne peut pas lister les utilisateurs');
select pg_temp.ok((select count(*) = 0 from public.orders where shop_id <> public.my_shop_id()), 'un vendeur ne lit toujours pas les commandes des autres');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000ad');
select pg_temp.ok((public.admin_overview() ->> 'shops')::int >= 2, 'l''administrateur voit la vue d''ensemble');
select pg_temp.ok((select count(*) >= 4 from public.admin_users()), 'l''administrateur liste les utilisateurs avec leur e-mail');
select pg_temp.ok((select count(*) >= 2 from public.orders), 'l''administrateur lit toutes les commandes');
select public.admin_set_subscription((select id from public.shops where name = 'Bamba Tech'), 'suspend');
select pg_temp.ok((select status = 'suspended' from public.subscriptions where shop_id = (select id from public.shops where name = 'Bamba Tech')), 'suspension d''une boutique');
select public.admin_set_subscription((select id from public.shops where name = 'Bamba Tech'), 'activate', 30);
select pg_temp.ok((select status = 'active' and current_period_end > now() + interval '29 days' from public.subscriptions where shop_id = (select id from public.shops where name = 'Bamba Tech')), 'activation 30 jours');

-- ── Formules, facturation annuelle, quotas Shoppy AI, plan d'action (migration 10)
reset role;
select pg_temp.ok((select count(*) = 3 from public.subscription_plans where active and code in ('starter', 'pro', 'business')), 'trois formules actives');
select pg_temp.ok((select price_xof = 2900 and price_year_xof = 31900 from public.subscription_plans where code = 'starter')
  and (select price_xof = 5000 and price_year_xof = 52500 from public.subscription_plans where code = 'pro')
  and (select price_xof = 12000 and price_year_xof = 120000 from public.subscription_plans where code = 'business'), 'tarifs mensuels et annuels conformes');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.ok((select amount = 2900 and cycle = 'monthly' from public.subscription_payments where status = 'validated' limit 1), 'le montant est calculé par la base (mensuel Starter)');
select pg_temp.ok(public.my_plan() = 'starter', 'formule effective = formule payée');
select pg_temp.ok(public.feature_level('competitors') = 'none' and public.feature_level('sales') = 'basic', 'droits Starter appliqués');
select pg_temp.ok(pg_temp.fails($$select public.ai_reserve('ai_translate')$$, 'FONCTION_NON_INCLUSE'), 'traduction IA non incluse dans Starter');
select pg_temp.ok(pg_temp.fails($$select public.generate_action_plan()$$, 'FONCTION_NON_INCLUSE'), 'plan d''action non inclus dans Starter');
select pg_temp.ok(pg_temp.fails($$select public.declare_subscription_payment('wave', 'TX-1', 'inconnu', 'monthly')$$, 'FORMULE_INVALIDE'), 'formule inconnue refusée');
select public.declare_subscription_payment('wave', 'TX-ANNUEL-1', 'pro', 'yearly');
select pg_temp.ok((select amount = 52500 and cycle = 'yearly' from public.subscription_payments where reference = 'TX-ANNUEL-1'), 'paiement annuel Pro : 52 500 F calculés par la base');
select pg_temp.ok(pg_temp.fails($$select public.declare_subscription_payment('wave', 'TX-ANNUEL-2', 'pro', 'yearly')$$, 'PAIEMENT_DEJA_EN_ATTENTE'), 'pas de double facturation');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000ad');
select public.admin_review_subscription_payment((select id from public.subscription_payments where reference = 'TX-ANNUEL-1'), true);
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.ok((select current_period_end > now() + interval '390 days' from public.subscriptions), 'annuel : 365 jours ajoutés à la période en cours');
select pg_temp.ok(public.my_plan() = 'pro', 'passage à Pro après validation');
select pg_temp.ok((public.ai_reserve('ai_content', 'title') ->> 'quota')::int = 200, 'quota IA Pro appliqué');
select pg_temp.ok(pg_temp.fails($$insert into public.ai_usage (shop_id, feature) values (public.my_shop_id(), 'ai_content')$$, null), 'le vendeur ne peut pas écrire son compteur IA');
reset role;
update public.plan_features set monthly_quota = 2 where plan_code = 'pro' and feature = 'ai_content';
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select public.ai_finalize((select max(id) from public.ai_usage), false, 'test', 0, 0, 0, null, 'erreur');
select pg_temp.ok((public.ai_reserve('ai_content') ->> 'used')::int = 1, 'une génération en erreur ne consomme pas de quota');
select public.ai_reserve('ai_content');
select pg_temp.ok(pg_temp.fails($$select public.ai_reserve('ai_content')$$, 'QUOTA_EPUISE'), 'quota mensuel épuisé : génération refusée');
reset role;
update public.plan_features set monthly_quota = 200 where plan_code = 'pro' and feature = 'ai_content';
update public.ai_modules set enabled = false where feature = 'ai_ads';
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.ok(pg_temp.fails($$select public.ai_reserve('ai_ads')$$, 'MODULE_DESACTIVE'), 'module désactivé par l''administration');
select pg_temp.ok(pg_temp.fails($$select public.admin_set_ai_module('ai_ads', true)$$, 'INTERDIT'), 'seul l''administrateur règle les modules');
select pg_temp.ok(pg_temp.fails($$select public.admin_set_plan_feature('pro', 'ai_content', 'full', 99999)$$, 'INTERDIT'), 'seul l''administrateur règle les quotas');
select pg_temp.ok((public.ai_sales_insights(30) -> 'products') is not null, 'analyse des ventes calculée sur les données de la boutique');
select pg_temp.ok(public.generate_action_plan() >= 0, 'plan d''action généré (Pro)');
insert into public.product_costs (product_id, shop_id, unit_cost) select id, shop_id, 8000 from public.products where shop_id = public.my_shop_id() limit 1;
select pg_temp.ok((select count(*) = 1 from public.product_costs), 'coût d''achat enregistré par le vendeur');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select pg_temp.ok((select count(*) = 0 from public.product_costs), 'les coûts d''achat restent privés');
select pg_temp.ok((select count(*) = 0 from public.ai_actions), 'le plan d''action d''une boutique est invisible des autres');
select pg_temp.ok((select count(*) = 0 from public.ai_usage), 'l''utilisation IA d''une boutique est invisible des autres');
select pg_temp.as_anon();
select pg_temp.ok(pg_temp.fails($$select public.ai_sales_insights(30)$$, null), 'un visiteur ne peut pas lancer d''analyse');
select public.log_search('chaussures enfant', 0);
reset role;
select pg_temp.ok((select count(*) = 1 from public.search_log), 'recherche sans résultat enregistrée (demande non couverte)');

-- ── Demand Intelligence, réglages IA, journal, Shoppy Learning (migrations 11-12)
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select public.track_event((select id from public.shops where name = 'Bamba Tech'), 'cart_add', null);
select pg_temp.ok((public.demand_insights(30) -> 'totals') is not null, 'Demand Intelligence accessible à un vendeur Pro');
select pg_temp.ok(public.demand_insights(30) -> 'top_products' = 'null'::jsonb, 'le détail par produit est réservé à l''administration');
select pg_temp.ok(jsonb_typeof(public.ai_bundle_insights()) = 'array', 'offres groupées calculées sur la boutique');
select pg_temp.ok(pg_temp.fails($$select public.admin_set_ai_setting('advisor', 'claude-opus-5-5', '')$$, 'INTERDIT'), 'seul l''administrateur règle le modèle IA');
select pg_temp.ok((select count(*) = 0 from public.admin_audit), 'le journal d''administration est invisible des vendeurs');
select pg_temp.ok(pg_temp.fails($$select correct from public.learning_quiz limit 1$$, 'permission'), 'les réponses des exercices ne sont pas lisibles avant correction');
select pg_temp.ok((select count(*) >= 2 from public.learning_courses), 'parcours de formation disponibles');
select pg_temp.ok((public.submit_quiz((select id from public.learning_lessons where slug = 'prix-et-marge'), array[0, 1]) ->> 'score')::int = 2, 'exercice corrigé et noté');
select pg_temp.ok((select count(*) = 1 from public.learning_progress where user_id = auth.uid()), 'progression enregistrée pour l''utilisateur');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000ad');
select public.admin_set_ai_setting('advisor', 'claude-sonnet-5-5', 'Réponds en 150 mots maximum.');
select pg_temp.ok((public.ai_task_setting('advisor') ->> 'model') = 'claude-sonnet-5-5', 'modèle IA par tâche réglé par l''administration');
select pg_temp.ok(pg_temp.fails($$select public.admin_set_ai_setting('advisor', 'gpt-inconnu', '')$$, null), 'modèle non autorisé refusé');
select pg_temp.ok((select count(*) >= 1 from public.admin_audit where table_name = 'ai_settings'), 'modification enregistrée dans l''historique');
select pg_temp.ok(jsonb_typeof(public.demand_insights(30) -> 'top_products') = 'array', 'l''administrateur voit le détail par produit');
select pg_temp.ok((select count(*) >= 1 from public.admin_quiz_list((select id from public.learning_lessons where slug = 'prix-et-marge'))), 'l''administrateur lit les exercices avec leurs réponses');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select pg_temp.ok(pg_temp.fails($$select public.demand_insights(30)$$, null), 'un client sans boutique n''accède pas à Demand Intelligence');

-- ── Contrôle des annonces (migration 13)
reset role;
select pg_temp.ok(cardinality(public.listing_red_flags('Pistolet en plastique pour enfant')) = 1, 'terme à risque détecté');
select pg_temp.ok(cardinality(public.listing_red_flags('Robe wax élégante, livraison à Dakar')) = 0, 'annonce normale non signalée');
select pg_temp.ok('paiement suspect' = any(public.listing_red_flags('Envoyez l''argent avant par Western Union')), 'arnaque au paiement d''avance détectée');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.ok(pg_temp.fails($$update public.products set description = 'Réplique parfaite' where shop_id = public.my_shop_id() and status = 'published'$$, 'ANNONCE_A_VERIFIER'),
  'publication refusée pour une annonce à risque');
update public.products set status = 'draft', description = 'Réplique parfaite' where shop_id = public.my_shop_id() and slug = 'robe-wax-elegante-coupe-droite';
select public.request_listing_review((select id from public.products where slug = 'robe-wax-elegante-coupe-droite'));
select pg_temp.ok((select status = 'pending' and 'contrefaçon' = any(terms) from public.listing_reviews), 'vérification demandée par le vendeur');
select pg_temp.ok(pg_temp.fails($$select public.admin_review_listing((select product_id from public.listing_reviews), true)$$, 'INTERDIT'), 'le vendeur ne peut pas approuver son annonce');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000ad');
select public.admin_review_listing((select product_id from public.listing_reviews), true);
select pg_temp.ok((select status = 'published' from public.products where slug = 'robe-wax-elegante-coupe-droite'), 'annonce approuvée et publiée par l''administration');

-- ── Outils de croissance (migration 14)
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
-- B5 retour sur une génération réussie
reset role; update public.ai_usage set status = 'ok' where id = (select max(id) from public.ai_usage where shop_id = (select id from public.shops where name = 'Awa Couture'));
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select public.ai_feedback((select max(id) from public.ai_usage where status = 'ok'), 1);
select pg_temp.ok((select feedback = 1 from public.ai_usage where id = (select max(id) from public.ai_usage where status = 'ok')), 'retour 👍 enregistré');
-- C9 provenance
select pg_temp.as_anon();
select public.track_event((select id from public.shops where name = 'Awa Couture'), 'shop_view', null, 'whatsapp');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.ok((public.traffic_sources(30) ->> 'whatsapp')::int >= 1, 'visite venant de WhatsApp comptée');
-- D2 prix observés
select pg_temp.ok((public.category_price_stats((select id from public.categories where slug = 'vetements-femme')) ->> 'count')::int >= 1, 'prix observés par catégorie');
-- C12 coupons (Awa est en Pro)
insert into public.coupons (shop_id, code, kind, value, min_subtotal) values (public.my_shop_id(), 'TABASKI10', 'percent', 10, 5000);
select pg_temp.ok(pg_temp.fails($$update public.coupons set uses = 0$$, 'permission'), 'le vendeur ne peut pas modifier le compteur d''utilisation');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select pg_temp.ok((public.coupon_discount((select id from public.shops where name = 'Awa Couture'), 'tabaski10', 15000) ->> 'discount')::int = 1500, 'remise de 10 % calculée par la base');
select pg_temp.ok((public.coupon_discount((select id from public.shops where name = 'Awa Couture'), 'TABASKI10', 1000) ->> 'reason') = 'COUPON_MINIMUM', 'montant minimum du coupon respecté');
select pg_temp.ok((public.coupon_discount((select id from public.shops where name = 'Awa Couture'), 'FAUX', 15000) ->> 'ok')::boolean = false, 'coupon inconnu refusé');
select public.place_orders(jsonb_build_array(jsonb_build_object('product_id', (select id from public.products where slug = 'robe-wax-elegante-coupe-droite'), 'quantity', 1)),
  jsonb_build_object('recipient_name', 'Coumba', 'phone', '770000000', 'region', 'Dakar', 'city', 'Dakar',
    'coupons', jsonb_build_object((select id from public.shops where name = 'Awa Couture')::text, 'TABASKI10')));
select pg_temp.ok((select discount = 1500 and total = subtotal - 1500 + coalesce(delivery_fee, 0) and coupon_code = 'TABASKI10' from public.orders where buyer_id = auth.uid() order by created_at desc limit 1),
  'commande avec coupon : remise appliquée au total');
select pg_temp.ok(pg_temp.fails($$select public.place_orders(jsonb_build_array(jsonb_build_object('product_id', (select id from public.products where slug = 'robe-wax-elegante-coupe-droite'), 'quantity', 1)),
  jsonb_build_object('recipient_name', 'Coumba', 'phone', '770000000', 'region', 'Dakar', 'city', 'Dakar',
    'coupons', jsonb_build_object((select id from public.shops where name = 'Awa Couture')::text, 'TABASKI10')))$$, 'COUPON_DEJA_UTILISE'),
  'un même client ne peut pas réutiliser un code promo (migration 29)');
-- C8 parrainage
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.ok(char_length(public.my_referral_code()) = 6, 'code de parrainage généré');
reset role;
select set_config('test.ref', (select referral_code from public.profiles where id = '00000000-0000-0000-0000-00000000000a'), false);
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select pg_temp.ok(pg_temp.fails($$select public.set_shop_referrer('ZZZZZZ')$$, 'CODE_PARRAIN_INVALIDE'), 'code de parrainage inconnu refusé');
select public.set_shop_referrer(current_setting('test.ref'));
select pg_temp.ok(pg_temp.fails($$update public.shops set referred_by = null where id = public.my_shop_id()$$, 'permission'), 'le parrain ne peut pas être modifié par le vendeur');
reset role;
update public.subscriptions set status = 'expired', trial_ends_at = now() - interval '1 day', current_period_end = null where shop_id = (select id from public.shops where name = 'Bamba Tech');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select public.declare_subscription_payment('wave', 'TX-PARRAIN-1', 'starter', 'monthly');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000ad');
select set_config('test.end', (select current_period_end::text from public.subscriptions where shop_id = (select id from public.shops where name = 'Awa Couture')), false);
select public.admin_review_subscription_payment((select id from public.subscription_payments where reference = 'TX-PARRAIN-1'), true);
select pg_temp.ok((select current_period_end >= current_setting('test.end')::timestamptz + interval '29 days' from public.subscriptions where shop_id = (select id from public.shops where name = 'Awa Couture')),
  'parrainage : 1 mois offert au parrain au premier paiement du filleul');
-- C5 suivi de livraison
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select public.set_order_tracking((select id from public.orders where shop_id = public.my_shop_id() order by created_at desc limit 1), 'Livreur Moussa, 77 000 00 00, passage demain matin');
select pg_temp.ok((select tracking_note is not null from public.orders where shop_id = public.my_shop_id() order by created_at desc limit 1), 'suivi de livraison saisi par le vendeur');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select pg_temp.ok(pg_temp.fails($$select public.set_order_tracking((select id from public.orders limit 1), 'x')$$, null), 'un autre vendeur ne peut pas modifier le suivi');
-- C10 vérification d'identité
select pg_temp.ok(pg_temp.fails($$select public.submit_verification('Bamba Fall', 'cni', '1234', 'kyc/autre-boutique/doc.jpg')$$, 'ACTION_INVALIDE'), 'document hors de son dossier refusé');
select public.submit_verification('Bamba Fall', 'cni', '1234', 'kyc/' || public.my_shop_id() || '/cni.jpg');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000ad');
select public.admin_decide_verification((select id from public.shops where name = 'Bamba Tech'), true);
select pg_temp.ok((select verified_at is not null from public.shops where name = 'Bamba Tech'), 'identité vérifiée : badge attribué');

-- ── Assistant acheteur (migration 15)
select pg_temp.as_anon();
select pg_temp.ok(public.buyer_ai_reserve((select id from public.products where slug = 'robe-wax-elegante-coupe-droite')) > 0, 'un visiteur peut poser une question sur une fiche publiée');
select pg_temp.ok(pg_temp.fails($$select public.buyer_ai_reserve(gen_random_uuid())$$, 'PRODUIT_INTROUVABLE'), 'question refusée sur un produit inexistant');
reset role;
select pg_temp.ok((select count(*) = 0 from public.ai_usage where feature = 'buyer_ask' and created_at >= date_trunc('month', now()) and feature = 'ai_content'), 'les questions acheteurs ne consomment pas le quota du vendeur');

-- ── Recherche par photo (migration 16)
select pg_temp.as_anon();
select pg_temp.ok(public.photo_search_reserve() > 0, 'un visiteur peut lancer une recherche par photo');
select pg_temp.ok(pg_temp.fails($$select * from public.photo_search_log$$, 'permission'), 'le journal des recherches par photo est réservé à l''administration');
reset role;
update public.ai_modules set enabled = false where feature = 'photo_search';
select pg_temp.as_anon();
select pg_temp.ok(pg_temp.fails($$select public.photo_search_reserve()$$, 'MODULE_DESACTIVE'), 'recherche par photo désactivable par l''administration');
reset role;
update public.ai_modules set enabled = true where feature = 'photo_search';

-- ── Fiabilité des statistiques et anti-abus (migration 17)
reset role;
select pg_temp.as_anon();
select set_config('request.headers', '{"x-forwarded-for":"41.82.10.1","x-shoppy-guest-key":"cle-test-invite"}', false);
-- Un visiteur qui recharge la page 50 fois ne compte que pour une consultation.
select public.track_event((select id from public.shops where name = 'Bamba Tech'), 'product_view', (select id from public.products where shop_id = (select id from public.shops where name = 'Bamba Tech') limit 1), null, 'visiteur-a')
  from generate_series(1, 50);
-- Un autre visiteur sur la même connexion mobile (même IP) est bien compté.
select public.track_event((select id from public.shops where name = 'Bamba Tech'), 'product_view', (select id from public.products where shop_id = (select id from public.shops where name = 'Bamba Tech') limit 1), null, 'visiteur-b');
reset role;
select pg_temp.ok((select count(*) = 2 from public.events where type = 'product_view' and visitor like 'v:%'), 'consultations répétées dédoublonnées, visiteurs distincts conservés');
select pg_temp.ok((select count(*) = 0 from public.events where visitor like '%41.82%'), 'l''adresse IP brute n''est jamais stockée');
-- Changer d'identifiant à chaque appel ne permet pas de dépasser le plafond par connexion.
select pg_temp.as_anon();
select set_config('request.headers', '{"x-forwarded-for":"41.82.10.2","x-shoppy-guest-key":"cle-test-invite"}', false);
select public.track_event((select id from public.shops where name = 'Bamba Tech'), 'whatsapp_click', null, null, 'robot-' || g) from generate_series(1, 700) g;
reset role;
select pg_temp.ok((select count(*) <= 600 from public.events where type = 'whatsapp_click'), 'plafond d''événements par connexion appliqué (robot à identifiants changeants)');
select pg_temp.ok(pg_temp.fails($$set role anon; select * from public.rate_hits$$, 'permission'), 'compteurs de limitation illisibles par les visiteurs');
reset role;
select pg_temp.ok(pg_temp.fails($$set role anon; select * from public.app_secrets$$, 'permission'), 'sel de hachage inaccessible');
reset role;
-- Recherches : une même recherche répétée n'est comptée qu'une fois ; tendances = au moins 2 visiteurs distincts.
delete from public.search_log;
select pg_temp.as_anon();
select public.log_search('sac a main', 4, 'srv-visiteur1') from generate_series(1, 30);
reset role;
select pg_temp.ok((select count(*) = 1 from public.search_log where term = 'sac a main'), 'recherche répétée par le même visiteur comptée une seule fois');
select pg_temp.as_anon();
select public.log_search('terme-' || g, 0, 'srv-spammeur') from generate_series(1, 60) g;
reset role;
select pg_temp.ok((select count(*) = 40 from public.search_log where visitor = 's:srv-spammeur'), 'un visiteur ne peut pas enregistrer plus de 40 recherches par heure');
-- Limitation persistante côté serveur : limite fixée en base, sujet obligatoire.
select pg_temp.as_anon();
select pg_temp.ok((select bool_and(public.rate_check('photo', 'empreinte-test-1')) from generate_series(1, 5)), '5 recherches par photo autorisées');
select pg_temp.ok(public.rate_check('photo', 'empreinte-test-1') = false, 'la 6e recherche par photo est refusée (limite persistante)');
select pg_temp.ok(pg_temp.fails($$select public.rate_check('illimite', 'empreinte-test-1')$$, 'ACTION_INVALIDE'), 'type de limite inconnu refusé');
-- Tri « Populaires » : un produit en rupture n'est pas mis en avant.
reset role;
insert into public.products (shop_id, title, slug, description, price, status, availability, category_id, published_at)
  select shop_id, 'Pagne tissé main', 'pagne-tisse-main', 'Pagne tissé à la main, 2 mètres, coton.', 9000, 'draft', 'in_stock', category_id, now()
  from public.products where slug = 'robe-wax-elegante-coupe-droite';
insert into public.product_images (product_id, url, width, height) select id, 'https://exemple.test/p.webp', 1200, 1200 from public.products where slug = 'pagne-tisse-main';
update public.products set status = 'published' where slug = 'pagne-tisse-main';
-- La robe a des commandes et des favoris : elle serait première… sauf si elle est en rupture.
update public.products set availability = 'out_of_stock' where slug = 'robe-wax-elegante-coupe-droite';
select pg_temp.as_anon();
select pg_temp.ok((select availability <> 'out_of_stock' from public.products where id = (select id from public.search_products(null, null, null, null, null, null, null, null, 'popular') limit 1)),
  'tri « Populaires » : produit en rupture relégué');
reset role;
update public.products set availability = 'in_stock' where slug = 'robe-wax-elegante-coupe-droite';
select pg_temp.as_anon();
select pg_temp.ok((select p.slug = 'robe-wax-elegante-coupe-droite' from public.products p where p.id = (select id from public.search_products(null, null, null, null, null, null, null, null, 'popular') limit 1)),
  'tri « Populaires » : le produit le plus commandé passe en tête quand il est disponible');
reset role;
-- Périodes harmonisées et commandes ventilées.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.ok(public.period_since(7) = date_trunc('day', now()) - interval '6 days', 'période de 7 jours = 7 jours calendaires, aujourd''hui inclus');
select pg_temp.ok((public.seller_stats(30) ->> 'orders')::int = (public.seller_stats(30) ->> 'orders_confirmed')::int
  + (public.seller_stats(30) ->> 'orders_cancelled')::int + (select count(*) from public.orders where shop_id = public.my_shop_id() and status = 'pending' and created_at >= public.period_since(30)),
  'commandes reçues = confirmées + annulées/refusées + en attente');
select pg_temp.ok((public.demand_insights(30) -> 'totals') ? 'orders_completed', 'Demand Intelligence distingue commandes confirmées et terminées');
select pg_temp.ok(((public.demand_insights(30, 999) -> 'totals') ->> 'product_views')::int = 0, 'totaux filtrés par domaine (domaine sans activité = 0)');
reset role;

-- ── Budget Shoppy AI et coûts (migration 18)
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.ok(pg_temp.fails($$select public.admin_set_ai_budget(1000, 80, false)$$, 'INTERDIT'), 'seul l''administrateur règle le budget IA');
select pg_temp.ok((select count(*) = 0 from public.ai_budget), 'le budget IA est invisible des vendeurs');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000ad');
select public.admin_set_ai_budget(0.01, 80, true);
reset role;
update public.photo_search_log set cost_usd = 0.02 where id = (select min(id) from public.photo_search_log);
select pg_temp.as_anon();
select pg_temp.ok(pg_temp.fails($$select public.photo_search_reserve()$$, 'BUDGET_IA_ATTEINT'), 'budget atteint : la recherche par photo s''arrête');
select pg_temp.ok(pg_temp.fails($$select public.buyer_ai_reserve((select id from public.products where slug = 'robe-wax-elegante-coupe-droite'))$$, 'BUDGET_IA_ATTEINT'), 'budget atteint : l''assistant acheteur s''arrête');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000ad');
select pg_temp.ok((public.admin_ai_overview() -> 'by_feature') @> '[{"feature":"photo_search"}]', 'le coût de la recherche par photo figure dans la vue administrateur');
select pg_temp.ok((public.admin_ai_overview() -> 'budget' ->> 'used_pct')::numeric >= 100, 'pourcentage du budget consommé calculé');
select pg_temp.ok((select count(*) >= 1 from public.admin_audit where table_name = 'ai_budget'), 'modification du budget journalisée');
select public.admin_set_ai_budget(25, 80, true);
select pg_temp.as_anon();
select pg_temp.ok(public.photo_search_reserve() > 0, 'budget relevé : la recherche par photo reprend');
reset role;
-- Cache : une photo déjà analysée est resservie sans nouvel appel.
select public.photo_search_complete((select max(id) from public.photo_search_log), true, 'sac cuir marron', 'claude-haiku-5-5', 900, 40, 0.0001, repeat('a', 64), 'Un sac en cuir marron', null);
select pg_temp.as_anon();
select pg_temp.ok(public.photo_search_cached(repeat('a', 64)) ->> 'query' = 'sac cuir marron', 'même photo : résultat resservi depuis le cache');
select pg_temp.ok(public.photo_search_cached('court') is null, 'empreinte invalide refusée par le cache');
reset role;

-- ── Commande sans compte, code de suivi, campagnes, réclamations (migration 19)
reset role;
insert into auth.users (id, email, is_anonymous) values ('00000000-0000-0000-0000-0000000000e1', null, true);
insert into public.app_secrets (name, value) values ('guest_order_key_hash', encode(sha256(convert_to('cle-test-invite', 'UTF8')), 'hex')) on conflict (name) do nothing;
create or replace function pg_temp.as_guest() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000e1","role":"authenticated","is_anonymous":true}', false);
  execute 'set role authenticated';
end $$;
create or replace function pg_temp.guest_order(phone text) returns jsonb language sql as $$
  select public.place_orders(jsonb_build_array(jsonb_build_object('product_id', (select id from public.products where slug = 'pagne-tisse-main'), 'variant_id', null, 'quantity', 1)),
    jsonb_build_object('recipient_name', 'Invité Test', 'phone', phone, 'region', 'Dakar', 'city', 'Plateau', 'payment_method', 'cash_on_delivery'))
$$;
select pg_temp.as_guest();
select set_config('request.headers', '{}', false);
select pg_temp.ok(pg_temp.fails($$select pg_temp.guest_order('77 111 22 33')$$, 'COMPTE_REQUIS'), 'commande invité refusée hors du serveur du site (en-tête secret absent)');
select set_config('request.headers', '{"x-shoppy-guest-key":"mauvaise-cle"}', false);
select pg_temp.ok(pg_temp.fails($$select pg_temp.guest_order('77 111 22 33')$$, 'COMPTE_REQUIS'), 'commande invité refusée avec une mauvaise clé');
select set_config('request.headers', '{"x-shoppy-guest-key":"cle-test-invite"}', false);
select pg_temp.ok(pg_temp.fails($$select pg_temp.guest_order('60 111 22 33')$$, 'TELEPHONE_INVALIDE'), 'commande invité : numéro mobile sénégalais exigé');
select set_config('test.g1', (pg_temp.guest_order('77 111 22 33') -> 0 ->> 'id'), false);
select set_config('test.g2', (pg_temp.guest_order('77 111 22 33') -> 0 ->> 'id'), false);
select pg_temp.ok((select bool_and(is_guest) from public.orders where id in (current_setting('test.g1')::uuid, current_setting('test.g2')::uuid)), 'commande invité enregistrée et signalée au vendeur');
select pg_temp.ok(pg_temp.fails($$insert into public.shops (owner_id, name, slug, domain_id, region, city) values (auth.uid(), 'X', 'x-invite', 1, 'Dakar', 'Dakar')$$, null), 'un invité ne peut toujours pas ouvrir de boutique');
select set_config('test.c1', public.create_order_access_code(current_setting('test.g1')::uuid), false);
select set_config('test.c2', public.create_order_access_code(current_setting('test.g2')::uuid), false);
select pg_temp.ok(current_setting('test.c1') ~ '^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$' and current_setting('test.c1') <> current_setting('test.c2'), 'code de suivi aléatoire de 12 caractères');
select pg_temp.ok(pg_temp.fails($$select public.create_order_access_code(current_setting('test.g1')::uuid)$$, 'CODE_DEJA_CREE'), 'le code n''est délivré qu''une fois');
reset role;
select pg_temp.ok((select count(*) = 0 from public.order_access where code_hash ilike '%' || replace(current_setting('test.c1'), '-', '') || '%'), 'le code n''est jamais stocké en clair');
select set_config('test.n1', (select number from public.orders where id = current_setting('test.g1')::uuid), false);
select set_config('test.n2', (select number from public.orders where id = current_setting('test.g2')::uuid), false);
select pg_temp.as_anon();
select pg_temp.ok((public.guest_order_lookup(current_setting('test.n1'), lower(current_setting('test.c1'))) ->> 'number') = current_setting('test.n1'), 'suivi public avec le bon code (casse indifférente)');
select pg_temp.ok(jsonb_array_length(public.guest_order_lookup(current_setting('test.n1'), current_setting('test.c1')) -> 'items') = 1, 'le suivi montre les articles de la commande');
select pg_temp.ok(public.guest_order_lookup(current_setting('test.n1'), 'AAAA-BBBB-CCCC') is null, 'mauvais code : aucune information');
select pg_temp.ok(public.guest_order_lookup(current_setting('test.n2'), current_setting('test.c1')) is null, 'le code d''une commande n''ouvre pas une autre commande');
select public.guest_order_lookup(current_setting('test.n1'), 'AAAA-BBBB-CCC' || g) from generate_series(1, 4) g;
select pg_temp.ok(pg_temp.fails($$select public.guest_order_lookup(current_setting('test.n1'), current_setting('test.c1'))$$, 'SUIVI_BLOQUE'), 'après 5 codes faux, le suivi est bloqué une heure');
select pg_temp.ok(pg_temp.fails($$select public.claim_guest_order(current_setting('test.n2'), current_setting('test.c2'))$$, null), 'un visiteur sans compte ne peut pas rattacher une commande');
-- Création de compte après la commande : rattachement avec le code.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select pg_temp.ok(public.claim_guest_order(current_setting('test.n2'), current_setting('test.c2')) = current_setting('test.n2'), 'commande invité rattachée au compte créé ensuite');
select pg_temp.ok((select count(*) = 1 from public.orders where id = current_setting('test.g2')::uuid), 'le client voit désormais la commande dans son compte');
select pg_temp.ok(pg_temp.fails($$select public.claim_guest_order(current_setting('test.n2'), current_setting('test.c2'))$$, 'COMMANDE_DEJA_RATTACHEE'), 'une commande déjà rattachée ne peut pas être reprise');
select pg_temp.ok(public.claim_guest_order(current_setting('test.n2'), 'ZZZZ-ZZZZ-ZZZZ') is null, 'rattachement avec un code faux : refusé');
reset role;
select pg_temp.ok((select failures >= 1 or locked_until is not null from public.order_access where order_id = current_setting('test.g2')::uuid), 'les codes faux tentés au rattachement sont comptés (pas d''essais illimités)');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
-- Plafond anti-abus : 5 commandes en cours par numéro.
select pg_temp.as_guest();
select pg_temp.guest_order('77 111 22 33') from generate_series(1, 3);
select pg_temp.ok(pg_temp.fails($$select pg_temp.guest_order('77 111 22 33')$$, 'TROP_DE_COMMANDES'), 'au-delà de 5 commandes en cours pour un numéro, refus');
-- Campagnes : origine enregistrée sur la commande, visible par le vendeur.
select public.set_order_attribution(array[current_setting('test.g1')::uuid], 'whatsapp', 'Tabaski 2026!');
reset role;
select pg_temp.ok((select source = 'whatsapp' and campaign = 'tabaski 2026' from public.orders where id = current_setting('test.g1')::uuid), 'origine et campagne enregistrées sur la commande');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.ok((public.campaign_performance(30) -> 'campaigns') @> '[{"campaign":"tabaski 2026"}]', 'le vendeur voit les commandes générées par sa campagne');
select pg_temp.ok(((select x from jsonb_array_elements(public.campaign_performance(30) -> 'sources') x where x ->> 'source' = 'whatsapp') ->> 'orders')::int >= 1, 'commandes par source (WhatsApp)');
-- Réclamations.
reset role;
select set_config('test.co', (select id::text from public.orders where buyer_id = '00000000-0000-0000-0000-00000000000c' and status = 'completed' limit 1), false);
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select pg_temp.ok(pg_temp.fails($$select public.open_claim(current_setting('test.co')::uuid, 'non_conforme', 'court')$$, 'DESCRIPTION_TROP_COURTE'), 'réclamation : description exigée');
select set_config('test.claim', public.open_claim(current_setting('test.co')::uuid, 'non_conforme', 'La couleur ne correspond pas à la photo de la fiche.')::text, false);
select pg_temp.ok(pg_temp.fails($$select public.open_claim(current_setting('test.co')::uuid, 'autre', 'Deuxième réclamation sur la même commande.')$$, 'RECLAMATION_EN_COURS'), 'une seule réclamation ouverte par commande');
select pg_temp.ok(pg_temp.fails($$select public.escalate_claim(current_setting('test.claim')::uuid)$$, 'ESCALADE_TROP_TOT'), 'arbitrage possible après la réponse du vendeur ou 48 h');
select pg_temp.ok(pg_temp.fails($$insert into public.claims (order_id, shop_id, buyer_id, reason) select id, shop_id, buyer_id, 'autre' from public.orders limit 1$$, 'permission'), 'réclamations : aucune écriture directe');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select pg_temp.ok((select count(*) = 0 from public.claims), 'un autre vendeur ne voit pas la réclamation');
select pg_temp.ok(pg_temp.fails($$select public.reply_claim(current_setting('test.claim')::uuid, 'Je m''en mêle.')$$, 'INTERDIT'), 'un autre vendeur ne peut pas répondre');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select public.reply_claim(current_setting('test.claim')::uuid, 'Nous vous proposons un échange gratuit.');
select pg_temp.ok((select status = 'reponse_vendeur' from public.claims where id = current_setting('test.claim')::uuid), 'réponse du vendeur enregistrée');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select public.escalate_claim(current_setting('test.claim')::uuid);
select pg_temp.ok((select status = 'escaladee' from public.claims where id = current_setting('test.claim')::uuid), 'le client peut demander l''arbitrage de Shoppy');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000ad');
select public.admin_decide_claim(current_setting('test.claim')::uuid, 'accord_amiable', 'Échange accepté par les deux parties.');
select pg_temp.ok((select status = 'resolue' and decision = 'accord_amiable' from public.claims where id = current_setting('test.claim')::uuid), 'décision de l''administration enregistrée');
select pg_temp.ok((select count(*) >= 5 from public.claim_messages where claim_id = current_setting('test.claim')::uuid), 'historique complet des échanges et décisions');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select pg_temp.ok(pg_temp.fails($$select public.reply_claim(current_setting('test.claim')::uuid, 'Encore une question')$$, 'RECLAMATION_CLOSE'), 'réclamation close : plus de messages');
select pg_temp.ok((select count(*) >= 2 from public.notifications where user_id = auth.uid() and link like '/reclamations/%'), 'le client est notifié des réponses et de la décision');
reset role;

-- ── Niches, boutiques suivies, recherches tendance, annonces (migration 21)
reset role;
select pg_temp.ok((select count(*) >= 8 from public.domains where slug in ('immobilier', 'services', 'emplois', 'bebes', 'animaux', 'equipement', 'construction', 'entreprise')), 'nouvelles niches disponibles');
select pg_temp.ok((select count(*) >= 3 from public.categories c join public.domains d on d.id = c.domain_id where d.slug = 'immobilier'), 'chaque nouvelle niche a ses catégories');
-- Le client C suit la boutique d'Awa : une publication le prévient, une rafale ne l'inonde pas.
insert into public.favorite_shops (user_id, shop_id) select '00000000-0000-0000-0000-00000000000c', id from public.shops where name = 'Awa Couture' on conflict do nothing;
delete from public.notifications where user_id = '00000000-0000-0000-0000-00000000000c' and kind = 'shop';
update public.products set status = 'draft' where slug = 'pagne-tisse-main';
update public.products set status = 'published' where slug = 'pagne-tisse-main';
select pg_temp.ok((select count(*) = 1 from public.notifications where user_id = '00000000-0000-0000-0000-00000000000c' and kind = 'shop' and link = '/p/pagne-tisse-main'), 'abonné prévenu de la nouveauté');
update public.products set status = 'draft' where slug = 'pagne-tisse-main';
update public.products set status = 'published' where slug = 'pagne-tisse-main';
select pg_temp.ok((select count(*) = 1 from public.notifications where user_id = '00000000-0000-0000-0000-00000000000c' and kind = 'shop'), 'pas plus d''une notification toutes les 6 heures par boutique');
select pg_temp.ok((select count(*) = 0 from public.notifications n join public.shops s on s.owner_id = n.user_id where s.name = 'Awa Couture' and n.kind = 'shop' and n.title like 'Nouveauté chez%'), 'le vendeur n''est pas notifié de ses propres produits');
-- Recherches tendance : seulement au-delà de 3 visiteurs distincts.
insert into public.search_log (term, results, visitor) select 'pagne', 5, 's:v' || g from generate_series(1, 3) g;
insert into public.search_log (term, results, visitor) values ('terme-rare', 5, 's:seul');
select pg_temp.as_anon();
select pg_temp.ok((select count(*) = 1 from public.trending_searches(10) where term = 'pagne'), 'recherche tendance visible (3 visiteurs)');
select pg_temp.ok((select count(*) = 0 from public.trending_searches(10) where term = 'terme-rare'), 'recherche isolée jamais affichée');
-- Annonces : lecture publique, écriture réservée à l'administration.
select pg_temp.ok((select count(*) >= 1 from public.home_announcements), 'annonces de l''accueil lisibles');
select pg_temp.ok(pg_temp.fails($$insert into public.home_announcements (title) values ('Pirate')$$, null), 'un visiteur ne peut pas créer d''annonce');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.ok(pg_temp.fails($$insert into public.home_announcements (title) values ('Pub vendeur')$$, null), 'un vendeur ne peut pas créer d''annonce');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000ad');
insert into public.home_announcements (title, subtitle, href, emoji) values ('Soldes de fin d''année', 'Test', '/explorer', '🎉');
select pg_temp.ok((select count(*) = 1 from public.home_announcements where title = 'Soldes de fin d''année'), 'l''administration publie une annonce');
reset role;

-- ── Statut au choix, mode absence, messagerie (migration 22)
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select set_config('test.msgc', public.send_message(null, (select id from public.shops where name = 'Awa Couture'), 'Bonjour, la robe existe en taille L ?', (select id from public.products where slug = 'pagne-tisse-main'))::text, false);
select pg_temp.ok((select count(*) = 1 from public.messages where conversation_id = current_setting('test.msgc')::uuid), 'le client écrit à la boutique');
select pg_temp.ok(public.send_message(null, (select id from public.shops where name = 'Awa Couture'), 'Et en bleu ?') = current_setting('test.msgc')::uuid, 'une seule conversation par client et par boutique');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select pg_temp.ok((select count(*) = 0 from public.messages), 'un autre vendeur ne lit pas les messages');
select pg_temp.ok(pg_temp.fails($$select public.send_message(current_setting('test.msgc')::uuid, null, 'Intrus')$$, 'INTERDIT'), 'un tiers ne peut pas écrire dans la conversation');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select public.send_message(current_setting('test.msgc')::uuid, null, 'Oui, disponible en L et en bleu.');
select pg_temp.ok((select seller_unread = 0 and buyer_unread = 1 from public.conversations where id = current_setting('test.msgc')::uuid), 'compteurs de messages non lus');
select pg_temp.ok(pg_temp.fails($$select public.post_ai_reply(current_setting('test.msgc')::uuid, 'Faux message IA', 'x', 0, 0, 0)$$, 'INTERDIT'), 'personne ne peut écrire au nom de Shoppy AI sans la clé serveur');
-- Mode absence : Shoppy AI confirme la commande et prépare le contexte de réponse.
insert into public.seller_away (shop_id, enabled, auto_confirm, auto_reply, instructions) select id, true, true, true, 'Je reviens lundi.' from public.shops where name = 'Awa Couture';
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select pg_temp.ok((public.away_ai_context(current_setting('test.msgc')::uuid) ->> 'instructions') = 'Je reviens lundi.', 'consignes du vendeur transmises à Shoppy AI');
select set_config('test.awayo', (public.place_orders(jsonb_build_array(jsonb_build_object('product_id', (select id from public.products where slug = 'pagne-tisse-main'), 'variant_id', null, 'quantity', 1)),
  '{"recipient_name":"Coumba","phone":"77 222 33 44","region":"Dakar","city":"Plateau","payment_method":"cash_on_delivery"}'::jsonb) -> 0 ->> 'id'), false);
reset role;
select pg_temp.ok((select status = 'confirmed' from public.orders where id = current_setting('test.awayo')::uuid), 'vendeur absent : commande confirmée automatiquement');
select pg_temp.ok((select count(*) = 1 from public.order_events where order_id = current_setting('test.awayo')::uuid and actor = 'system' and status = 'confirmed'), 'confirmation automatique tracée dans l''historique');
update public.seller_away set enabled = false;
-- Le vendeur saute directement à « expédiée ».
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select public.set_order_status(current_setting('test.awayo')::uuid, 'shipped');
select pg_temp.ok((select status = 'shipped' from public.orders where id = current_setting('test.awayo')::uuid), 'le vendeur choisit directement l''étape (confirmée → expédiée)');
reset role;

-- ── Activité des niches (migration 23)
select pg_temp.as_anon();
select pg_temp.ok((select count(*) >= 1 from public.niche_activity() where kind = 'domain'), 'activité des niches calculée (tri de l''accueil)');
reset role;

-- ── Durcissement de sécurité (migration 24)
reset role;
select set_config('request.headers', '{}', false);
select pg_temp.as_anon();
select pg_temp.ok(pg_temp.fails($$select public.photo_search_reserve()$$, 'INTERDIT'), 'réservation de recherche par photo impossible hors du site');
select pg_temp.ok(pg_temp.fails($$select public.buyer_ai_reserve((select id from public.products where slug = 'pagne-tisse-main'))$$, 'INTERDIT'), 'réservation de l''assistant acheteur impossible hors du site');
select pg_temp.ok(pg_temp.fails($$select public.photo_search_complete(1, true, 'x', 'x', 0, 0, 999999, null, null, null)$$, 'INTERDIT'), 'faux coût IA refusé hors du site');
select pg_temp.ok(pg_temp.fails($$insert into public.support_tickets (email, category, subject, message) values ('spam@x.sn', 'autre', 'Spam', 'Message de spam envoyé directement')$$, 'INTERDIT'), 'demande d''assistance impossible hors du site (anti-spam)');
reset role;
select set_config('request.headers', '{"x-shoppy-guest-key":"cle-test-invite"}', false);
select pg_temp.as_anon();
select set_config('test.ps', public.photo_search_reserve()::text, false);
select public.photo_search_complete(current_setting('test.ps')::bigint, true, 'test', 'claude-haiku-5-5', 10, 10, 999999, null, null, null);
reset role;
select pg_temp.ok((select cost_usd <= 0.25 from public.photo_search_log where id = current_setting('test.ps')::bigint), 'coût déclaré plafonné à 0,25 $ par appel');
select pg_temp.as_anon();
insert into public.support_tickets (email, category, subject, message, status) values ('client@test.sn', 'autre', 'Question', 'Une vraie question posée depuis le site.', 'closed');
reset role;
select pg_temp.ok((select status = 'open' from public.support_tickets where email = 'client@test.sn'), 'demande via le site acceptée, statut forcé à « ouvert »');
-- Comptes de démonstration : pas de commande ni de message vers une vraie boutique.
insert into auth.users (id, email, email_confirmed_at) values ('00000000-0000-0000-0000-0000000000d1', 'test.client@demo.msdshoppy.sn', now());
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d1');
select pg_temp.ok(pg_temp.fails($$select public.send_message(null, (select id from public.shops where name = 'Awa Couture'), 'Bonjour')$$, 'DEMO_LIMITE'), 'compte de démonstration : pas de message aux vraies boutiques');
select pg_temp.ok(pg_temp.fails($$select public.place_orders(jsonb_build_array(jsonb_build_object('product_id', (select id from public.products where slug = 'pagne-tisse-main'), 'variant_id', null, 'quantity', 1)), '{"recipient_name":"Démo","phone":"77 444 55 66","region":"Dakar","city":"Plateau","payment_method":"cash_on_delivery"}'::jsonb)$$, 'DEMO_LIMITE'), 'compte de démonstration : pas de commande aux vraies boutiques');
select pg_temp.ok(pg_temp.fails($$insert into public.profiles (id, full_name, is_platform_admin) values (gen_random_uuid(), 'Pirate', true)$$, 'permission'), 'impossible de créer un profil administrateur');
reset role;
select pg_temp.ok((public.purge_expired_data() ->> 'events')::int = 0, 'purge des données expirées (aucune donnée récente supprimée)');
-- Effacement : les messages du client disparaissent avec son compte.
insert into auth.users (id, email, email_confirmed_at, phone, encrypted_password) values ('00000000-0000-0000-0000-0000000000e9', 'efface@test.sn', now(), '221770009999', 'hash');
insert into auth.identities (user_id, identity_data) values ('00000000-0000-0000-0000-0000000000e9', '{"email":"efface@test.sn"}');
insert into auth.sessions (user_id) values ('00000000-0000-0000-0000-0000000000e9');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e9');
select public.send_message(null, (select id from public.shops where name = 'Awa Couture'), 'Message à effacer');
select public.delete_my_account();
reset role;
select pg_temp.ok((select count(*) = 0 from public.conversations where buyer_id = '00000000-0000-0000-0000-0000000000e9'), 'suppression du compte : conversations et messages effacés');
select pg_temp.ok((select full_name = 'Compte supprimé' and not notify_promotions from public.profiles where id = '00000000-0000-0000-0000-0000000000e9'), 'suppression du compte : profil anonymisé');

-- ── Migration 25 : démonstration verrouillée, effacement des identifiants, tendances fiables
select pg_temp.ok((select email = 'supprime-00000000-0000-0000-0000-0000000000e9@invalid.local' and phone is null and encrypted_password = ''
  and banned_until > now() + interval '50 years' from auth.users where id = '00000000-0000-0000-0000-0000000000e9'),
  'suppression du compte : e-mail, téléphone et mot de passe de connexion effacés, accès bloqué');
select pg_temp.ok((select count(*) = 0 from auth.identities where user_id = '00000000-0000-0000-0000-0000000000e9')
  and (select count(*) = 0 from auth.sessions where user_id = '00000000-0000-0000-0000-0000000000e9'), 'suppression du compte : identités et sessions supprimées');
-- Boutique de démonstration : ouverte par un vendeur ordinaire, puis marquée « démo » par l'administration.
select set_config('request.jwt.claims', '', false);
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values ('00000000-0000-0000-0000-0000000000f1', 'future.demo@test.sn', now(), '{"full_name":"Vendeuse Démo"}');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000f1');
select public.create_shop('Boutique Démo Test', 'Démonstration', (select id from public.domains where slug = 'mode'),
  array[(select id from public.categories where slug = 'vetements-femme')], 'SN', 'Dakar', 'Dakar', '771230000', '771230000', null);
insert into public.products (shop_id, title, description, price, stock, category_id)
values (public.my_shop_id(), 'Boubou démo brodé', 'Produit de démonstration.', 20000, 10, (select id from public.categories where slug = 'vetements-femme'));
insert into public.product_images (product_id, url, width, height) select id, 'https://exemple.test/demo.webp', 1200, 1200 from public.products where title = 'Boubou démo brodé';
select public.publish_product((select id from public.products where title = 'Boubou démo brodé'));
reset role;
select set_config('request.jwt.claims', '', false);
update auth.users set email = 'vendeuse.test@demo.msdshoppy.sn', encrypted_password = 'hash-demo' where id = '00000000-0000-0000-0000-0000000000f1';
update public.shops set is_demo = true where owner_id = '00000000-0000-0000-0000-0000000000f1';
-- Un vrai client ne peut ni commander ni écrire à une boutique de démonstration.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select pg_temp.ok(pg_temp.fails($$select public.place_orders(jsonb_build_array(jsonb_build_object('product_id', (select id from public.products where title = 'Boubou démo brodé'), 'variant_id', null, 'quantity', 1)), '{"recipient_name":"Coumba Ndiaye","phone":"77 444 55 66","region":"Dakar","city":"Plateau","payment_method":"cash_on_delivery"}'::jsonb)$$, 'BOUTIQUE_DEMO'),
  'un vrai client ne peut pas commander dans une boutique de démonstration');
select pg_temp.ok(pg_temp.fails($$select public.send_message(null, (select id from public.shops where name = 'Boutique Démo Test'), 'Bonjour')$$, 'BOUTIQUE_DEMO'),
  'un vrai client ne peut pas écrire à une boutique de démonstration');
-- Un compte de démonstration commande normalement, mais ses coordonnées sont remplacées par des données fictives.
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d1');
select public.place_orders(jsonb_build_array(jsonb_build_object('product_id', (select id from public.products where title = 'Boubou démo brodé'), 'variant_id', null, 'quantity', 1)),
  '{"recipient_name":"Vrai Nom","phone":"77 444 55 66","region":"Dakar","city":"Plateau","address_details":"Mon vrai domicile","payment_method":"cash_on_delivery"}'::jsonb);
reset role;
select pg_temp.ok((select phone = '770000000' and address_details = 'Adresse de démonstration' and recipient_name <> 'Vrai Nom'
  from public.orders where buyer_id = '00000000-0000-0000-0000-0000000000d1' order by created_at desc limit 1), 'commande de démonstration : coordonnées fictives');
select pg_temp.ok((select stock = 9 from public.products where title = 'Boubou démo brodé'), 'commande de démonstration : le stock est bien mis à jour');
-- Vitrine publique en lecture seule pour les comptes de démonstration.
select pg_temp.as_user('00000000-0000-0000-0000-0000000000f1');
select pg_temp.ok(pg_temp.fails($$update public.products set title = 'Contenu injurieux' where title = 'Boubou démo brodé'$$, 'DEMO_LECTURE_SEULE'),
  'compte de démonstration : produit publié non modifiable');
select pg_temp.ok(pg_temp.fails($$update public.products set status = 'hidden' where title = 'Boubou démo brodé'$$, 'DEMO_LECTURE_SEULE'),
  'compte de démonstration : produit non masquable');
select pg_temp.ok(pg_temp.fails($$insert into public.products (shop_id, title, description, price, stock) values (public.my_shop_id(), 'Nouveau produit démo', '', 1000, 1)$$, 'DEMO_LECTURE_SEULE'),
  'compte de démonstration : pas de nouveau produit');
select pg_temp.ok(pg_temp.fails($$delete from public.product_images where product_id = (select id from public.products where title = 'Boubou démo brodé')$$, 'DEMO_LECTURE_SEULE'),
  'compte de démonstration : photos non supprimables');
select pg_temp.ok(pg_temp.fails($$update public.shops set description = 'Texte injurieux' where owner_id = auth.uid()$$, 'DEMO_LECTURE_SEULE'),
  'compte de démonstration : présentation de la boutique non modifiable');
select pg_temp.ok(pg_temp.fails($$update public.profiles set full_name = 'Pseudo injurieux' where id = auth.uid()$$, 'DEMO_LECTURE_SEULE'),
  'compte de démonstration : nom public non modifiable');
select pg_temp.ok(pg_temp.fails($$select public.delete_my_account()$$, 'DEMO_LECTURE_SEULE'), 'compte de démonstration : suppression impossible');
reset role;
select set_config('request.jwt.claims', '', false);
-- IA des boutiques de démonstration plafonnée.
insert into public.ai_usage (shop_id, feature, task) select (select id from public.shops where name = 'Boutique Démo Test'), 'content', 'description' from generate_series(1, 40);
select pg_temp.ok(pg_temp.fails($$insert into public.ai_usage (shop_id, feature, task) values ((select id from public.shops where name = 'Boutique Démo Test'), 'content', 'description')$$, 'QUOTA_EPUISE'),
  'IA des boutiques de démonstration : 40 appels par jour au plus');
delete from public.ai_usage where shop_id = (select id from public.shops where name = 'Boutique Démo Test');
-- Tendances : un terme fabriqué (sans produit correspondant) n'est jamais affiché.
insert into public.search_log (term, results, visitor) select 'motfabrique', 5, 'faux-' || g from generate_series(1, 3) g;
insert into public.search_log (term, results, visitor) select 'boubou', 5, 'vrai-' || g from generate_series(1, 3) g;
select pg_temp.ok((select count(*) = 0 from public.trending_searches(20) where term = 'motfabrique'), 'tendances : terme fabriqué écarté');
select pg_temp.ok((select count(*) = 1 from public.trending_searches(20) where term = 'boubou'), 'tendances : terme correspondant à un vrai produit affiché');
-- ── Migration 26 : identifiants des comptes de démonstration figés face au service d'authentification.
set session authorization supabase_auth_admin;
update auth.users set encrypted_password = 'hash-pirate', email = 'pirate@test.sn' where id = '00000000-0000-0000-0000-0000000000f1';
reset session authorization;
select pg_temp.ok((select encrypted_password = 'hash-demo' and email = 'vendeuse.test@demo.msdshoppy.sn' from auth.users where id = '00000000-0000-0000-0000-0000000000f1'),
  'compte de démonstration : mot de passe et e-mail non modifiables');

-- ── Migration 27 : popularité calculée sur les favoris de vrais comptes uniquement.
reset role;
select set_config('request.jwt.claims', '', false);
select set_config('test.pop', public.product_popularity((select id from public.products where title = 'Boubou démo brodé'))::text, false);
insert into auth.users (id, email, is_anonymous) values ('00000000-0000-0000-0000-0000000000e2', null, true);
insert into public.favorite_products (user_id, product_id) values ('00000000-0000-0000-0000-0000000000e2', (select id from public.products where title = 'Boubou démo brodé'));
select pg_temp.ok(public.product_popularity((select id from public.products where title = 'Boubou démo brodé')) = current_setting('test.pop')::numeric,
  'popularité : un favori de session invitée ne compte pas');
insert into public.favorite_products (user_id, product_id) values ('00000000-0000-0000-0000-00000000000c', (select id from public.products where title = 'Boubou démo brodé')) on conflict do nothing;
select pg_temp.ok(public.product_popularity((select id from public.products where title = 'Boubou démo brodé')) = current_setting('test.pop')::numeric + 2,
  'popularité : un favori de vrai compte compte double');
-- ── Migration 29 : corrections de l'audit de sécurité du 2026-12-01.
reset role;
select set_config('request.jwt.claims', '', false);
select pg_temp.ok(pg_temp.fails($$insert into public.coupons (shop_id, code, kind, value) values ((select id from public.shops where name = 'Awa Couture'), 'FOLIE95', 'percent', 95)$$, 'coupons_check'),
  'code promo au-delà de 90 % refusé par la base');
insert into auth.users (id, email, email_confirmed_at) values ('00000000-0000-0000-0000-0000000000f2', 'serie@test.sn', now());
insert into public.orders (number, buyer_id, shop_id, subtotal, total, recipient_name, phone, region, city)
select 'MS-TEST-' || g, '00000000-0000-0000-0000-0000000000f2', (select id from public.shops where name = 'Awa Couture'), 1000, 1000, 'Série', '770000000', 'Dakar', 'Dakar'
from generate_series(1, 10) g;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000f2');
select pg_temp.ok(pg_temp.fails($$select public.place_orders(jsonb_build_array(jsonb_build_object('product_id', (select id from public.products where slug = 'robe-wax-elegante-coupe-droite'), 'quantity', 1)),
  '{"recipient_name":"Série","phone":"770000000","region":"Dakar","city":"Dakar"}'::jsonb)$$, 'TROP_DE_COMMANDES_COMPTE'), 'pas plus de 10 commandes en attente par compte');
reset role;

-- ── Migration 30 : compteur anti-abus réservé au serveur du site.
select set_config('request.headers', '{}', false);
select pg_temp.as_anon();
select pg_temp.ok(pg_temp.fails($$select public.rate_check('photo', 'abcdefgh12345678')$$, 'INTERDIT'), 'compteur anti-abus impossible à appeler hors du site');
reset role;
select set_config('request.headers', '{"x-shoppy-guest-key":"cle-test-invite"}', false);
select pg_temp.ok(public.rate_check('photo', 'abcdefgh12345678'), 'compteur anti-abus utilisable par le site');
-- ── Migration 31 : double authentification des administrateurs.
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000ad');
select pg_temp.ok(public.is_platform_admin(), 'administrateur sans double authentification : accès inchangé');
reset role;
insert into auth.mfa_factors (user_id, status) values ('00000000-0000-0000-0000-0000000000ad', 'verified');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000ad');
select pg_temp.ok(not public.is_platform_admin(), 'double authentification activée : mot de passe seul insuffisant pour l''administration');
select pg_temp.ok(pg_temp.fails($$select public.admin_overview()$$, 'INTERDIT'), 'fonctions d''administration refusées sans le code');
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-0000000000ad', 'role', 'authenticated', 'aal', 'aal2')::text, false);
select pg_temp.ok(public.is_platform_admin(), 'session validée par le code : administration accessible');
reset role;
delete from auth.mfa_factors where user_id = '00000000-0000-0000-0000-0000000000ad';
-- ── Migration 32 : petites annonces.
reset role;
select set_config('request.jwt.claims', '', false);
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select set_config('test.cl', public.create_classified('demande', 'transport', 'Je cherche un chauffeur', 'Chauffeur pour trajets Dakar–Thiès le week-end, permis B exigé.', 'Dakar', 'Plateau', 25000, '+221 77 123 45 67') ->> 'id', false);
reset role;
select pg_temp.ok((select status = 'published' and contact_phone = '771234567' from public.classifieds where id = current_setting('test.cl')::uuid), 'petite annonce publiée, numéro normalisé');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select public.create_classified('offre', 'autre', 'Vente pistolet', 'Je vends un pistolet en bon état, discret.', 'Dakar', '', null, '771234567');
select pg_temp.ok((select status = 'pending' from public.classifieds where title = 'Vente pistolet'), 'terme interdit : annonce en attente de vérification');
select pg_temp.ok(pg_temp.fails($$select public.create_classified('offre', 'services', 'Ménage', 'Service de ménage à domicile.', 'Lune', '', null, '771234567')$$, 'ADRESSE_REQUISE'), 'région inconnue refusée');
select pg_temp.ok(pg_temp.fails($$select public.create_classified('offre', 'services', 'Ménage pro', 'Service de ménage à domicile.', 'Dakar', '', null, '12345')$$, 'TELEPHONE_INVALIDE'), 'numéro invalide refusé');
select pg_temp.ok(pg_temp.fails($$update public.classifieds set title = 'Pirate' where id = current_setting('test.cl')::uuid$$, 'permission'), 'aucune modification directe des annonces');
select pg_temp.as_anon();
select pg_temp.ok((select count(*) = 1 from public.search_classifieds('chauffeur thies')), 'recherche : mots sans accents trouvés');
select pg_temp.ok((select count(*) = 0 from public.search_classifieds('pistolet')), 'annonce en attente invisible dans la recherche');
select pg_temp.ok(pg_temp.fails($$select contact_phone from public.classifieds$$, 'permission'), 'numéro jamais lisible directement');
select pg_temp.ok(pg_temp.fails($$select public.classified_contact(current_setting('test.cl')::uuid)$$, null), 'visiteur sans compte : pas de numéro');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select pg_temp.ok(public.classified_contact(current_setting('test.cl')::uuid) = '771234567', 'compte connecté : numéro obtenu annonce par annonce');
select pg_temp.ok(pg_temp.fails($$select public.set_classified_status(current_setting('test.cl')::uuid, 'close')$$, 'ANNONCE_INTROUVABLE'), 'un autre utilisateur ne peut pas clôturer l''annonce');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d1');
select pg_temp.ok(pg_temp.fails($$select public.create_classified('offre', 'services', 'Démo pirate', 'Texte publié avec un compte partagé.', 'Dakar', '', null, '771234567')$$, 'DEMO_LECTURE_SEULE'), 'compte de démonstration : pas de petite annonce');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select public.set_classified_status(current_setting('test.cl')::uuid, 'close');
select pg_temp.ok((select count(*) = 0 from public.search_classifieds('chauffeur')), 'annonce clôturée retirée de la recherche');
select pg_temp.ok(pg_temp.fails($$select public.admin_moderate_classified(current_setting('test.cl')::uuid, 'hide')$$, 'INTERDIT'), 'modération réservée à l''administration');
reset role;
-- Photos d'annonce : seulement celles du dossier de l'auteur.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select pg_temp.ok(pg_temp.fails($$select public.create_classified('offre', 'services', 'Photo pirate', 'Photo prise dans un autre dossier.', 'Dakar', '', null, '771234567', array['https://exemple.supabase.co/storage/v1/object/public/media/classifieds/00000000-0000-0000-0000-00000000000a/abc.webp'])$$, 'ACTION_INVALIDE'),
  'photo d''annonce d''un autre compte refusée');
select pg_temp.ok((public.create_classified('offre', 'services', 'Ménage avec photo', 'Service de ménage à domicile, photo jointe.', 'Dakar', '', null, '771234567',
  array['https://exemple.supabase.co/storage/v1/object/public/media/classifieds/00000000-0000-0000-0000-00000000000c/0a1b2c3d-1111-2222-3333-444455556666.webp']) ->> 'status') = 'published', 'photo du dossier de l''auteur acceptée');
reset role;
-- ── Migration 33 : location.
reset role;
select set_config('request.jwt.claims', '', false);
update public.products set rent_enabled = true, rent_price = 5000, rent_unit = 'jour', rent_deposit = 20000 where slug = 'robe-wax-elegante-coupe-droite';
select pg_temp.ok(pg_temp.fails($$update public.products set rent_enabled = true, rent_price = null where slug = 'robe-wax-elegante-coupe-droite'$$, 'products_rent_complete'), 'location sans prix refusée');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select set_config('test.rent', public.request_rental((select id from public.products where slug = 'robe-wax-elegante-coupe-droite'),
  (now() at time zone 'Africa/Dakar')::date + 1, (now() at time zone 'Africa/Dakar')::date + 3, 2, '77 123 45 67', 'Pour un mariage')::text, false);
select pg_temp.ok((select units = 3 and estimated_total = 3 * 5000 * 2 and deposit = 20000 and status = 'pending' from public.rental_requests where id = current_setting('test.rent')::uuid),
  'demande de location : prix et caution calculés par la base (3 jours × 2)');
select pg_temp.ok(pg_temp.fails($$select public.request_rental((select id from public.products where slug = 'robe-wax-elegante-coupe-droite'), current_date + 1, current_date + 2, 1, '771234567', '')$$, 'LOCATION_DEJA_DEMANDEE'), 'une seule demande en attente par produit');
select pg_temp.ok(pg_temp.fails($$select public.request_rental((select id from public.products where slug = 'robe-wax-elegante-coupe-droite'), current_date - 5, current_date, 1, '771234567', '')$$, 'DATES_INVALIDES'), 'dates passées refusées');
select pg_temp.ok(pg_temp.fails($$select public.set_rental_status(current_setting('test.rent')::uuid, 'accepted')$$, 'ACTION_INVALIDE'), 'le demandeur ne peut pas accepter sa propre demande');
select pg_temp.ok(pg_temp.fails($$insert into public.rental_requests (product_id, shop_id, requester_id, start_date, end_date, units, unit, unit_price, estimated_total, phone) values ((select id from public.products limit 1), (select id from public.shops limit 1), auth.uid(), current_date, current_date, 1, 'jour', 1, 1, '771234567')$$, 'permission'), 'aucune demande écrite directement (prix toujours calculé par la base)');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select public.set_rental_status(current_setting('test.rent')::uuid, 'accepted');
select pg_temp.ok((select status = 'accepted' from public.rental_requests where id = current_setting('test.rent')::uuid), 'le loueur accepte la demande');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select pg_temp.ok((select count(*) = 0 from public.rental_requests), 'un tiers ne voit pas les demandes de location');
reset role;
update public.products set sale_enabled = false where slug = 'robe-wax-elegante-coupe-droite';
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select pg_temp.ok(pg_temp.fails($$select public.place_orders(jsonb_build_array(jsonb_build_object('product_id', (select id from public.products where slug = 'robe-wax-elegante-coupe-droite'), 'quantity', 1)), '{"recipient_name":"Coumba","phone":"770000000","region":"Dakar","city":"Dakar"}'::jsonb)$$, 'VENTE_DESACTIVEE'), 'produit « location uniquement » : achat refusé');
select set_config('test.cl2', public.create_classified_v2('offre', 'materiel', 'Je loue une sono', 'Sono complète pour cérémonies, livraison possible à Dakar.', 'Dakar', '', 15000, '771234567', '{}', 'jour') ->> 'id', false);
reset role;
select pg_temp.ok((select count(*) = 1 from public.search_classifieds_v2(null, null, null, null, 20, 0, true) where id = current_setting('test.cl2')::uuid), 'annonce « à louer » trouvée avec le filtre location');
update public.products set sale_enabled = true, rent_enabled = false where slug = 'robe-wax-elegante-coupe-droite';
-- ── Migration 34 : Shoppy AI des petites annonces.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select pg_temp.ok((select bool_and(public.classified_ai_reserve() > 0) from generate_series(1, 5)), '5 aides IA par jour pour les annonces');
select pg_temp.ok(pg_temp.fails($$select public.classified_ai_reserve()$$, 'QUOTA_EPUISE'), 'la 6e aide IA du jour est refusée');
select set_config('request.headers', '{}', false);
select pg_temp.ok(pg_temp.fails($$select public.classified_ai_reserve()$$, 'INTERDIT'), 'aide IA des annonces impossible hors du site');
select set_config('request.headers', '{"x-shoppy-guest-key":"cle-test-invite"}', false);
reset role;
-- ── Migration 35 : ventes flash, mise en avant, relances, employés, campagnes sponsorisées.
select set_config('request.jwt.claims', '', false);
update public.subscriptions set status = 'active', plan_code = 'pro', current_period_end = now() + interval '30 days' where shop_id = (select id from public.shops where name = 'Awa Couture');
update public.products set status = 'published', availability = 'in_stock', stock = 20, price = 15000, flash_percent = null, flash_starts_at = null, flash_ends_at = null, price_raised_at = null where slug = 'robe-wax-elegante-coupe-droite';
select set_config('test.robe', (select id::text from public.products where slug = 'robe-wax-elegante-coupe-droite'), false);
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.ok(pg_temp.fails($$update public.products set flash_percent = 50, flash_starts_at = now(), flash_ends_at = now() + interval '1 day' where id = current_setting('test.robe')::uuid$$, 'permission'), 'vente flash impossible en écrivant directement le produit');
select pg_temp.ok(pg_temp.fails($$select public.set_flash_sale(current_setting('test.robe')::uuid, 80, 24)$$, 'REMISE_INVALIDE'), 'remise flash limitée à 70 %');
select pg_temp.ok(pg_temp.fails($$select public.set_flash_sale(current_setting('test.robe')::uuid, 20, 200)$$, 'DUREE_INVALIDE'), 'vente flash limitée à 7 jours');
select public.set_flash_sale(current_setting('test.robe')::uuid, 20, 24);
select pg_temp.ok((select public.flash_unit(price, p) = 12000 from public.products p where id = current_setting('test.robe')::uuid), 'prix flash calculé par la base (-20 % de 15 000 = 12 000)');
select pg_temp.ok(pg_temp.fails($$update public.products set price = 20000 where id = current_setting('test.robe')::uuid$$, 'PRIX_BLOQUE_VENTE_FLASH'), 'prix verrouillé pendant la vente flash');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select set_config('test.flashorder', (public.place_orders(jsonb_build_array(jsonb_build_object('product_id', current_setting('test.robe')::uuid, 'quantity', 2)), '{"recipient_name":"Coumba","phone":"770000000","region":"Dakar","city":"Dakar"}'::jsonb) -> 0 ->> 'id'), false);
select pg_temp.ok((select unit_price = 12000 and line_total = 24000 from public.order_items where order_id = current_setting('test.flashorder')::uuid), 'commande pendant la vente flash : prix réduit appliqué par la base');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select public.stop_flash_sale(current_setting('test.robe')::uuid);
select pg_temp.ok(pg_temp.fails($$select public.set_flash_sale(current_setting('test.robe')::uuid, 20, 24)$$, 'VENTE_FLASH_TROP_PROCHE'), '48 h d''attente entre deux ventes flash du même produit');
reset role;
update public.products set flash_last_end = now() - interval '3 days' where id = current_setting('test.robe')::uuid;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
update public.products set price = 18000 where id = current_setting('test.robe')::uuid;
select pg_temp.ok(pg_temp.fails($$select public.set_flash_sale(current_setting('test.robe')::uuid, 30, 24)$$, 'PRIX_AUGMENTE_RECEMMENT'), 'pas de vente flash juste après une hausse de prix (fausse remise)');
reset role;
update public.products set price = 15000, price_raised_at = null where id = current_setting('test.robe')::uuid;
-- Mise en avant
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.ok(pg_temp.fails($$select public.feature_product(current_setting('test.robe')::uuid, 10)$$, 'DUREE_INVALIDE'), 'mise en avant limitée à 7 jours');
select pg_temp.ok(public.feature_product(current_setting('test.robe')::uuid, 3) > now() + interval '2 days', 'produit mis en avant 3 jours (Pro)');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select pg_temp.ok(pg_temp.fails($$select public.feature_product(current_setting('test.robe')::uuid, 3)$$, 'PRODUIT_INTROUVABLE'), 'un autre vendeur ne peut pas mettre en avant ce produit');
reset role;
update public.subscriptions set plan_code = 'starter' where shop_id = (select id from public.shops where name = 'Awa Couture');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.ok(pg_temp.fails($$select public.feature_product(current_setting('test.robe')::uuid, 3)$$, 'FORMULE_INSUFFISANTE'), 'mise en avant non incluse dans Starter');
reset role;
update public.subscriptions set plan_code = 'pro' where shop_id = (select id from public.shops where name = 'Awa Couture');
-- Relance des clients intéressés : uniquement avec leur accord
delete from public.favorite_products where product_id = current_setting('test.robe')::uuid;
insert into public.favorite_products (user_id, product_id) values ('00000000-0000-0000-0000-00000000000c', current_setting('test.robe')::uuid);
update public.profiles set notify_promotions = false where id = '00000000-0000-0000-0000-00000000000c';
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.ok(public.interested_count(current_setting('test.robe')::uuid) = 0, 'client sans accord promotionnel : jamais relancé');
select pg_temp.ok(pg_temp.fails($$select public.notify_interested(current_setting('test.robe')::uuid, '')$$, 'AUCUN_CLIENT_INTERESSE'), 'relance refusée sans destinataire consentant');
reset role;
update public.profiles set notify_promotions = true where id = '00000000-0000-0000-0000-00000000000c';
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.ok(public.notify_interested(current_setting('test.robe')::uuid, 'Nouvelle couleur disponible https://arnaque.example') = 1, 'relance envoyée au client consentant');
reset role;
select pg_temp.ok((select is_promotional and body not like '%arnaque%' and link like '/p/%' from public.notifications where user_id = '00000000-0000-0000-0000-00000000000c' order by created_at desc limit 1), 'relance marquée promotionnelle, lien externe retiré');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.ok(pg_temp.fails($$select public.notify_interested(current_setting('test.robe')::uuid, '')$$, 'RELANCE_TROP_PROCHE'), 'une relance par produit et par semaine');
-- Employés : Business uniquement
reset role;
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values ('00000000-0000-0000-0000-00000000000e', 'employe.e@test.sn', now(), '{"full_name":"Ella Faye"}');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.ok(pg_temp.fails($$select public.invite_staff('employe.e@test.sn')$$, 'FORMULE_INSUFFISANTE'), 'employés non inclus dans Pro');
reset role;
update public.subscriptions set plan_code = 'business' where shop_id = (select id from public.shops where name = 'Awa Couture');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.ok(pg_temp.fails($$select public.invite_staff('inconnu@test.sn')$$, 'COMPTE_INTROUVABLE'), 'invitation : le compte doit exister');
select pg_temp.ok(pg_temp.fails($$select public.invite_staff('vendeur.b@test.sn')$$, 'EMPLOYE_A_DEJA_UNE_BOUTIQUE'), 'un vendeur ayant sa boutique ne peut pas être employé');
select public.invite_staff('employe.e@test.sn');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000e');
select pg_temp.ok(not public.is_shop_owner((select id from public.shops where name = 'Awa Couture')), 'invitation non acceptée : aucun accès');
select public.accept_staff_invite((select id from public.shops where name = 'Awa Couture'));
select pg_temp.ok(public.my_shop_id() = (select id from public.shops where name = 'Awa Couture') and public.my_shop_role() = 'staff', 'employé : accès à la boutique');
update public.products set description = 'Robe en tissu wax 100 % coton, cousue à Dakar (fiche mise à jour).' where id = current_setting('test.robe')::uuid;
select pg_temp.ok((select description like '%mise à jour%' from public.products where id = current_setting('test.robe')::uuid), 'employé : peut modifier les produits');
select pg_temp.ok(pg_temp.fails($$select public.declare_subscription_payment('wave', 'T0EMPLOYE1', 'pro', 'monthly')$$, 'PROPRIETAIRE_UNIQUEMENT'), 'employé : ne peut pas déclarer de paiement d''abonnement');
select pg_temp.ok(pg_temp.fails($$select public.invite_staff('vendeur.b@test.sn')$$, 'PROPRIETAIRE_UNIQUEMENT'), 'employé : ne peut pas inviter d''autres employés');
select pg_temp.ok(pg_temp.fails($$update public.shops set name = 'Piratée' where id = (select id from public.shops where name = 'Awa Couture')$$, null) or (select name = 'Awa Couture' from public.shops where id = (select id from public.shops where owner_id = '00000000-0000-0000-0000-00000000000a')), 'employé : ne modifie pas les réglages de la boutique');
select pg_temp.ok(pg_temp.fails($$select public.place_orders(jsonb_build_array(jsonb_build_object('product_id', current_setting('test.robe')::uuid, 'quantity', 1)), '{"recipient_name":"Coumba","phone":"770000000","region":"Dakar","city":"Dakar"}'::jsonb)$$, 'ACHAT_PROPRE_BOUTIQUE'), 'employé : ne commande pas dans sa propre boutique');
reset role;
update public.subscriptions set plan_code = 'pro' where shop_id = (select id from public.shops where name = 'Awa Couture');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000e');
select pg_temp.ok(public.my_shop_id() is null, 'formule sans employés : accès employé suspendu automatiquement');
reset role;
update public.subscriptions set plan_code = 'business' where shop_id = (select id from public.shops where name = 'Awa Couture');
-- Campagnes sponsorisées
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.ok(pg_temp.fails($$select public.start_campaign(current_setting('test.robe')::uuid, 20)$$, 'DUREE_INVALIDE'), 'campagne limitée à 14 jours');
select set_config('test.camp', public.start_campaign(current_setting('test.robe')::uuid, 7)::text, false);
select pg_temp.ok(pg_temp.fails($$select public.start_campaign(current_setting('test.robe')::uuid, 7)$$, 'CAMPAGNE_EN_COURS'), 'une campagne à la fois par produit');
select public.remove_staff((select id from public.shops where name = 'Awa Couture'), '00000000-0000-0000-0000-00000000000e');
select pg_temp.as_anon();
select pg_temp.ok((select count(*) = 1 from public.sponsored_products(null, 6) where campaign_id = current_setting('test.camp')::uuid), 'produit sponsorisé visible des visiteurs');
select set_config('request.headers', '{}', false);
select pg_temp.ok(pg_temp.fails($$select public.campaign_hit(array[current_setting('test.camp')::uuid], 'view')$$, 'INTERDIT'), 'affichages comptés uniquement par le serveur du site');
select set_config('request.headers', '{"x-shoppy-guest-key":"cle-test-invite"}', false);
select public.campaign_hit(array[current_setting('test.camp')::uuid], 'view');
reset role;
select pg_temp.ok((select impressions = 1 from public.sponsored_campaigns where id = current_setting('test.camp')::uuid), 'affichage de campagne compté');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000e');
select pg_temp.ok((select count(*) = 0 from public.sponsored_campaigns), 'un ancien employé ne voit plus les campagnes');
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.ok((select count(*) = 0 from public.shop_staff_list()), 'employé retiré : absent de la liste');
select public.invite_staff('employe.e@test.sn');
select pg_temp.ok((select count(*) = 1 and bool_and(status = 'invited') from public.shop_staff_list()), 'employé retiré : peut être réinvité');
reset role;

-- ───────── Migration 36 : vitrine de démonstration et assistant d'administration ─────────
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000c1', 'cheikh.client@demo.msdshoppy.sn', now(), '{"full_name":"Cheikh (démo)"}')
on conflict do nothing;
select set_config('test.prix_robe', (select price::text from public.products where id = current_setting('test.robe')::uuid), false);
select set_config('test.flash_robe', coalesce((select flash_ends_at::text from public.products where id = current_setting('test.robe')::uuid), ''), false);
select public.refresh_demo_showcase();
select pg_temp.ok((select count(*) >= 5 and bool_and(is_demo) from public.classifieds where user_id = '00000000-0000-0000-0000-0000000000c1'), 'annonces de démonstration créées et marquées « démo »');
select public.refresh_demo_showcase();
select pg_temp.ok((select count(*) = (select count(distinct title) from public.classifieds where user_id = '00000000-0000-0000-0000-0000000000c1') from public.classifieds where user_id = '00000000-0000-0000-0000-0000000000c1'), 'renouvellement de la vitrine sans doublon');
select pg_temp.ok((select price::text = current_setting('test.prix_robe') and coalesce(flash_ends_at::text, '') = current_setting('test.flash_robe') from public.products where id = current_setting('test.robe')::uuid), 'la vitrine de démonstration ne touche jamais une vraie boutique');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select pg_temp.ok(pg_temp.fails($$select public.classified_contact((select id from public.classifieds where is_demo limit 1))$$, 'ANNONCE_DEMO'), 'annonce de démonstration : aucun numéro communiqué');
select pg_temp.ok((select count(*) >= 5 from public.search_classifieds_v3()), 'annonces de démonstration visibles dans la recherche');
-- Assistant d'administration : réservé aux administrateurs, chacun ses conversations.
select pg_temp.ok(pg_temp.fails($$insert into public.admin_agent_conversations (admin_id) values (auth.uid())$$, null), 'un non-administrateur ne peut pas ouvrir de conversation avec l''assistant');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000ad');
with x as (insert into public.admin_agent_conversations (admin_id) values (auth.uid()) returning id) select set_config('test.conv', id::text, false) from x;
insert into public.admin_agent_actions (conversation_id, admin_id, tool, summary) values (current_setting('test.conv')::uuid, auth.uid(), 'set_product_status', 'Masquer un produit');
select pg_temp.ok((select count(*) = 1 from public.admin_agent_actions where status = 'proposed'), 'administrateur : action proposée enregistrée');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.ok((select count(*) = 0 from public.admin_agent_conversations) and (select count(*) = 0 from public.admin_agent_actions), 'conversations de l''assistant invisibles des autres comptes');
reset role;

-- ───────── Migration 37 : plafonds mensuels (petites annonces et ventes flash) ─────────
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
do $$ begin
  while public.my_classifieds_left() > 0 loop
    perform public.create_classified('offre', 'services', 'Annonce du mois', 'Annonce de test pour le plafond mensuel.', 'Dakar', '', null, '771234567');
  end loop;
end $$;
select pg_temp.ok(public.my_classifieds_left() = 0, 'petites annonces : compteur mensuel épuisé après 5 publications');
select pg_temp.ok(pg_temp.fails($$select public.create_classified('offre', 'services', 'Sixième annonce', 'Une annonce de trop ce mois-ci.', 'Dakar', '', null, '771234567')$$, 'ANNONCES_LIMITE_MOIS'), 'petites annonces : 6e publication du mois refusée');
select pg_temp.ok(pg_temp.fails($$select public.create_classified_v2('offre', 'materiel', 'Sixième location', 'Une annonce de location de trop ce mois-ci.', 'Dakar', '', 5000, '771234567', '{}', 'jour')$$, 'ANNONCES_LIMITE_MOIS'), 'petites annonces (location) : 6e publication du mois refusée');
reset role;
select set_config('test.shop_a', (select shop_id::text from public.products where id = current_setting('test.robe')::uuid), false);
insert into public.flash_sale_launches (shop_id, created_at)
  select current_setting('test.shop_a')::uuid, now() from generate_series(1, 5 - (select count(*) from public.flash_sale_launches where shop_id = current_setting('test.shop_a')::uuid and created_at >= public.dakar_month_start()));
insert into public.flash_sale_launches (shop_id, created_at) values (current_setting('test.shop_a')::uuid, public.dakar_month_start() - interval '1 day');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.ok(public.shop_flash_left(current_setting('test.shop_a')::uuid) = 0, 'ventes flash : 5 lancements comptés ce mois-ci (le mois précédent ne compte pas)');
select pg_temp.ok(pg_temp.fails(format($$select public.set_flash_sale(%L, 20, 24)$$,
  (select id from public.products p where p.shop_id = current_setting('test.shop_a')::uuid and p.id <> current_setting('test.robe')::uuid and p.status = 'published' and not public.flash_active(p) limit 1)), 'QUOTA_VENTES_FLASH_MOIS'),
  'ventes flash : 6e lancement du mois refusé, quelle que soit la formule');
reset role;

-- ───────── Migration 38 : contrôle de l'administration et messages aux utilisateurs ─────────
select pg_temp.as_user('00000000-0000-0000-0000-0000000000ad');
do $$ begin
  for i in 1..6 loop
    perform public.create_classified('offre', 'services', 'Annonce officielle ' || i, 'Annonce publiée par l''administration de Shoppy.', 'Dakar', '', null, '771234567');
  end loop;
end $$;
select pg_temp.ok(true, 'administrateur : petites annonces sans plafond mensuel');
-- Jours offerts
select public.admin_gift_days(current_setting('test.shop_a')::uuid, 'business', 10, 'Partenaire');
select pg_temp.ok((select status = 'active' and plan_code = 'business' and current_period_end > now() + interval '9 days' from public.subscriptions where shop_id = current_setting('test.shop_a')::uuid),
  'jours offerts : abonnement Business actif');
select pg_temp.ok((select count(*) = 1 from public.subscription_gifts where shop_id = current_setting('test.shop_a')::uuid)
  and not exists (select 1 from public.subscription_payments where reference ilike '%cadeau%'), 'jours offerts : cadeau tracé, aucun faux paiement');
select pg_temp.ok(pg_temp.fails($$select public.admin_gift_days(current_setting('test.shop_a')::uuid, 'business', 500)$$, 'DUREE_INVALIDE'), 'jours offerts : 365 jours au plus');
-- Niches de l'accueil
update public.home_niches set label = 'Voitures' where key = 'vehicules';
select pg_temp.ok((select label = 'Voitures' from public.home_niches where key = 'vehicules'), 'niches : l''administrateur renomme une niche');
select pg_temp.ok(pg_temp.fails($$insert into public.home_niches (key, label, image_url, target_type, target_value) values ('piege', 'Piège', '/images/x.webp', 'link', 'https://ailleurs.com')$$, null),
  'niches : lien externe refusé');
-- Messages
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select public.save_push_subscription('https://push.example.com/abc123', 'BPk1234567890abcdef', 'auth12345678');
select pg_temp.ok(pg_temp.fails($$select public.admin_create_broadcast('Promo', 'Texte', null, 'all', true, true)$$, null), 'messages : réservés à l''administration');
select pg_temp.ok(pg_temp.fails($$select * from public.push_claim()$$, 'ACCES_REFUSE'), 'notifications du téléphone : appareils inaccessibles sans la clé du serveur');
reset role;
update public.profiles set notify_promotions = (id <> '00000000-0000-0000-0000-00000000000c') where id in ('00000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-0000000000ad');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000ad');
select set_config('test.bc', public.admin_create_broadcast('Bonne fête {prenom} !', 'Bonjour {prenom}, des promos vous attendent.', '/ventes-flash', 'all', true, true)::text, false);
select pg_temp.ok((select status = 'sent' and recipients > 0 and push_status = 'pending' from public.admin_broadcasts where id = current_setting('test.bc')::uuid), 'messages : envoi immédiat dans la cloche');
select pg_temp.ok((select count(*) = 0 from public.notifications where user_id = '00000000-0000-0000-0000-00000000000c' and title like 'Bonne fête%'), 'messages : promotion non envoyée à qui les refuse');
select pg_temp.ok((select title = 'Bonne fête Admin !' from public.notifications where user_id = '00000000-0000-0000-0000-0000000000ad' and title like 'Bonne fête%'), 'messages : prénom personnalisé');
select pg_temp.ok(public.personalize('Bonjour {prenom}, à bientôt', '') = 'Bonjour, à bientôt', 'messages : sans prénom, la phrase reste correcte');
select set_config('test.bc2', public.admin_create_broadcast('Rappel', 'Votre panier vous attend.', '/panier', 'all', false, true, now() + interval '1 day')::text, false);
select pg_temp.ok((select status = 'scheduled' from public.admin_broadcasts where id = current_setting('test.bc2')::uuid)
  and (select count(*) = 0 from public.notifications where title = 'Rappel'), 'messages : programmé, pas encore envoyé');
reset role;
update public.admin_broadcasts set scheduled_at = now() - interval '1 minute' where id = current_setting('test.bc2')::uuid;
select public.run_scheduled_broadcasts();
select pg_temp.ok((select count(*) > 0 from public.notifications where user_id = '00000000-0000-0000-0000-00000000000c' and title = 'Rappel'), 'messages : rappel programmé livré (message de service, même sans promotions)');
update public.profiles set notify_promotions = true where id = '00000000-0000-0000-0000-00000000000c';

-- ───────────────────────── Migration 39 : durcissements de l'audit ─────────────────────────
do $$ begin
  if not exists (select 1 from pg_proc where proname = 'personalize' and pronamespace = 'public'::regnamespace
                 and exists (select 1 from unnest(coalesce(proconfig, '{}')) c where c like 'search_path=%')) then
    raise exception 'personalize doit avoir un search_path figé';
  end if;
  begin
    update public.profiles set full_name = repeat('x', 500) where id = (select id from public.profiles limit 1);
    raise exception 'TEST_ECHEC : nom de 500 caractères accepté';
  exception when check_violation then null; end;
  begin
    perform 1 from pg_constraint where conname = 'orders_free_text_len';
    if not found then raise exception 'contrainte orders_free_text_len absente'; end if;
  end;
  raise notice 'ok - audit : search_path de personalize, longueurs des champs libres bornées';
end $$;
-- Coûts de l'assistant d'administration : comptés dans le budget et réservés à l'administration.
do $$ declare before numeric; begin
  perform set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-0000000000ad', 'role', 'authenticated', 'aal', 'aal2')::text, true);
  before := public.ai_month_spend();
  perform public.admin_agent_log('claude-opus-5-5', 1000, 200, 0.5);
  if public.ai_month_spend() < before + 0.5 then raise exception 'TEST_ECHEC : coût de l''assistant absent du budget'; end if;
  if not ((public.admin_ai_overview() -> 'by_feature') @> '[{"feature":"admin_agent"}]') then raise exception 'TEST_ECHEC : assistant absent du tableau des coûts'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-00000000000c', 'role', 'authenticated')::text, true);
  begin perform public.admin_agent_log('x', 1, 1, 1); raise exception 'TEST_ECHEC : un non-admin déclare un coût';
  exception when others then if sqlerrm not like '%INTERDIT%' then raise; end if; end;
  raise notice 'ok - IA : coûts de l''assistant d''administration comptés dans le budget';
end $$;

-- ───────────────────────── Audit : panier multi-vendeurs ─────────────────────────
-- Deux boutiques dans un même panier : une commande par boutique, chacune avec SES frais de livraison ;
-- une zone appartenant à une autre boutique est ignorée ; une variante est exigée quand le produit en a.
reset role;
select set_config('request.jwt.claims', '', false);
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  ('00000000-0000-0000-0000-000000000b01', 'mv.un@test.sn', now(), '{"full_name":"Multi Un"}'),
  ('00000000-0000-0000-0000-000000000b02', 'mv.deux@test.sn', now(), '{"full_name":"Multi Deux"}'),
  ('00000000-0000-0000-0000-000000000b03', 'mv.client@test.sn', now(), '{"full_name":"Client Multi"}');
do $$ declare s1 uuid; s2 uuid; p1 uuid; p2 uuid; p3 uuid; z1 uuid; z2 uuid; cat int; r jsonb; o1 public.orders; o2 public.orders; before int;
begin
  select id into cat from public.categories where slug = 'vetements-femme';
  perform set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000b01', 'role', 'authenticated')::text, true);
  perform public.create_shop('Boutique Multi Un', 'Test', (select domain_id from public.categories where id = cat), array[cat], 'SN', 'Dakar', 'Dakar', '771111111', '771111111', null);
  s1 := public.my_shop_id();
  perform set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000b02', 'role', 'authenticated')::text, true);
  perform public.create_shop('Boutique Multi Deux', 'Test', (select domain_id from public.categories where id = cat), array[cat], 'SN', 'Thiès', 'Thiès', '772222222', '772222222', null);
  s2 := public.my_shop_id();
  perform set_config('request.jwt.claims', '', true);
  insert into public.products (shop_id, title, description, price, stock, category_id) values (s1, 'Sac multi un', 'Sac en cuir.', 10000, 10, cat) returning id into p1;
  insert into public.products (shop_id, title, description, price, stock, category_id) values (s2, 'Chemise multi deux', 'Chemise en lin.', 7000, 10, cat) returning id into p2;
  insert into public.products (shop_id, title, description, price, stock, category_id) values (s2, 'Basket multi deux', 'Basket toile.', 12000, null, cat) returning id into p3;
  insert into public.product_images (product_id, url, width, height) select x, 'https://exemple.test/m.webp', 1200, 1200 from unnest(array[p1, p2, p3]) x;
  update public.products set status = 'published' where id in (p1, p2, p3);
  insert into public.product_variants (product_id, size, price, stock, active) values (p3, '42', 12500, 3, true);
  insert into public.shop_delivery_zones (shop_id, name, regions, fee) values (s1, 'Dakar', '{Dakar}', 1500) returning id into z1;
  insert into public.shop_delivery_zones (shop_id, name, regions, fee) values (s2, 'Thiès', '{Thiès}', 2500) returning id into z2;

  perform set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000b03', 'role', 'authenticated')::text, true);
  -- Variante obligatoire pour la basket.
  begin
    perform public.place_orders(jsonb_build_array(jsonb_build_object('product_id', p3, 'quantity', 1)),
      jsonb_build_object('recipient_name', 'Client Multi', 'phone', '770000001', 'region', 'Dakar', 'city', 'Dakar'));
    raise exception 'TEST_ECHEC : variante non exigée';
  exception when others then if sqlerrm not like 'VARIANTE_REQUISE%' then raise; end if; end;

  before := (select stock from public.products where id = p1);
  -- Panier : 2 sacs (boutique 1) + 1 chemise (boutique 2). Le navigateur tente d'imposer la zone de la boutique 2 à la boutique 1.
  r := public.place_orders(jsonb_build_array(
      jsonb_build_object('product_id', p1, 'quantity', 2, 'price', 1),
      jsonb_build_object('product_id', p2, 'quantity', 1)),
    jsonb_build_object('recipient_name', 'Client Multi', 'phone', '770000001', 'region', 'Dakar', 'city', 'Dakar',
      'zones', jsonb_build_object(s1::text, z2::text, s2::text, z2::text)));
  if jsonb_array_length(r) <> 2 then raise exception 'TEST_ECHEC : une commande par boutique attendue (%).', r; end if;
  select * into o1 from public.orders where shop_id = s1 and buyer_id = '00000000-0000-0000-0000-000000000b03';
  select * into o2 from public.orders where shop_id = s2 and buyer_id = '00000000-0000-0000-0000-000000000b03';
  if o1.subtotal <> 20000 or o1.delivery_fee is not null or o1.total <> 20000 then
    raise exception 'TEST_ECHEC : boutique 1 — zone d''une autre boutique acceptée ou montant faux (sous-total %, frais %, total %)', o1.subtotal, o1.delivery_fee, o1.total; end if;
  if o2.subtotal <> 7000 or o2.delivery_fee <> 2500 or o2.total <> 9500 then
    raise exception 'TEST_ECHEC : boutique 2 — frais propres mal appliqués (total %)', o2.total; end if;
  if (select stock from public.products where id = p1) <> before - 2 then raise exception 'TEST_ECHEC : stock boutique 1'; end if;
  if (select count(*) from public.notifications n join public.shops s on s.owner_id = n.user_id where s.id in (s1, s2) and n.kind = 'order') <> 2 then
    raise exception 'TEST_ECHEC : chaque vendeur doit être notifié de SA commande'; end if;
  perform set_config('request.jwt.claims', '', true);
  raise notice 'ok - panier multi-vendeurs : une commande et des frais de livraison par boutique, prix relus en base, variante exigée';
end $$;

-- Abonnements : une référence de transaction déjà déclarée (même écrite autrement) est refusée pour une autre boutique.
do $$ begin
  perform set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000b01', 'role', 'authenticated')::text, true);
  begin
    perform public.declare_subscription_payment('wave', ' tx-123 456 ', 'starter');
    raise exception 'TEST_ECHEC : référence réutilisée acceptée';
  exception when others then if sqlerrm <> 'REFERENCE_DEJA_UTILISEE' then raise; end if; end;
  perform public.declare_subscription_payment('wave', 'TX-NOUVELLE-789', 'starter');
  perform set_config('request.jwt.claims', '', true);
  raise notice 'ok - abonnement : une référence de transaction ne peut servir qu''une fois';
end $$;

-- ───────── Statistiques du site (migration 40) ─────────
do $$ declare s jsonb; before_v int; before_pv int;
begin
  -- Regroupement des chemins et origine
  if public.site_path_group('/p/robe-wax-123?x=1') <> '/p/*' then raise exception 'chemin produit non regroupé'; end if;
  if public.site_path_group('/') <> '/' or public.site_path_group('/explorer?q=sac') <> '/explorer' then raise exception 'chemin simple'; end if;
  if public.site_source(null, 'www.google.sn') <> 'google' or public.site_source(null, '') <> 'direct'
     or public.site_source('whatsapp', 'www.google.sn') <> 'whatsapp' or public.site_source(null, 'exemple.com') <> 'autre_site' then
    raise exception 'origine mal classée'; end if;
  -- Visiteur anonyme : une visite par session, pages vues cumulées, pas de doublon dans les 30 minutes
  perform set_config('request.jwt.claims', '', true);
  select count(*) into before_v from public.site_visits;
  select coalesce(sum(views), 0) into before_pv from public.site_pageviews;
  perform public.log_visit('/', 'www.google.sn', null, 'mobile', 'test-visiteur-1', true);
  perform public.log_visit('/explorer', null, null, 'mobile', 'test-visiteur-1', false);
  perform public.log_visit('/', 'www.google.sn', null, 'mobile', 'test-visiteur-1', true);
  perform public.log_visit('/admin', null, null, 'mobile', 'test-visiteur-1', false);
  if (select count(*) from public.site_visits) <> before_v + 1 then raise exception 'visite comptée deux fois'; end if;
  if (select sum(views) from public.site_pageviews) <> before_pv + 3 then raise exception 'pages vues incorrectes (admin exclu)'; end if;
  if exists (select 1 from public.site_visits where visitor like '%test-visiteur%') then raise exception 'identifiant non haché'; end if;
  -- Accès direct aux tables refusé ; statistiques réservées aux administrateurs
  if has_table_privilege('anon', 'public.site_visits', 'select') or has_table_privilege('authenticated', 'public.site_pageviews', 'select') then
    raise exception 'tables lisibles par les visiteurs'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000b03', 'role', 'authenticated')::text, true);
  begin perform public.admin_site_stats(30); raise exception 'non-admin accepté';
  exception when others then if sqlerrm <> 'INTERDIT' then raise; end if; end;
  perform set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-0000000000ad', 'role', 'authenticated')::text, true);
  s := public.admin_site_stats(7);
  if (s -> 'visits' ->> 'from_search')::int < 1 or jsonb_array_length(s -> 'visits' -> 'daily') <> 7 then raise exception 'statistiques admin incorrectes'; end if;
  -- Les pages vues de l'administrateur ne sont pas comptées
  select coalesce(sum(views), 0) into before_pv from public.site_pageviews;
  perform public.log_visit('/', null, null, 'ordinateur', 'x', true);
  if (select sum(views) from public.site_pageviews) <> before_pv then raise exception 'visite admin comptée'; end if;
  perform set_config('request.jwt.claims', '', true);
  raise notice 'ok - statistiques du site : visites anonymisées, dédoublonnées, réservées à l''administration';
end $$;

-- ───────── Migration 41 : vente flash sans boutique (petite annonce, 5 publications par mois en tout) ─────────
select pg_temp.as_user('00000000-0000-0000-0000-000000000b03');
select pg_temp.ok(not exists (select 1 from public.shops where owner_id = auth.uid()), 'vente flash sans boutique : le compte de test n''a pas de boutique');
select pg_temp.ok(pg_temp.fails($$select public.create_flash_classified('materiel', 'Téléphone en vente flash', 'Téléphone en très bon état, chargeur fourni.', 'Dakar', '', 50000, 49000, 24, '771234567')$$, 'REDUCTION_INVALIDE'), 'vente flash : réduction de moins de 5 % refusée');
select pg_temp.ok(pg_temp.fails($$select public.create_flash_classified('materiel', 'Téléphone en vente flash', 'Téléphone en très bon état, chargeur fourni.', 'Dakar', '', 50000, 60000, 24, '771234567')$$, 'REDUCTION_INVALIDE'), 'vente flash : prix flash supérieur au prix normal refusé');
select pg_temp.ok(pg_temp.fails($$select public.create_flash_classified('materiel', 'Téléphone en vente flash', 'Téléphone en très bon état, chargeur fourni.', 'Dakar', '', 50000, 40000, 5, '771234567')$$, 'ACTION_INVALIDE'), 'vente flash : durée hors liste refusée');
select set_config('test.flash_cl', public.create_flash_classified('materiel', 'Téléphone en vente flash', 'Téléphone en très bon état, chargeur fourni.', 'Dakar', '', 50000, 40000, 24, '771234567') ->> 'id', false);
select pg_temp.ok((select flash_price = 40000 and regular_price = 50000 and budget = 40000 and flash_ends_at > now() + interval '23 hours'
  and flash_ends_at < now() + interval '25 hours' and expires_at = flash_ends_at from public.classifieds where id = current_setting('test.flash_cl')::uuid),
  'vente flash sans boutique : prix, durée et fin de l''annonce enregistrés');
select pg_temp.ok(public.my_classifieds_left() = 4, 'vente flash : compte dans les 5 publications gratuites du mois');
do $$ begin
  while public.my_classifieds_left() > 0 loop
    perform public.create_classified('offre', 'services', 'Annonce du mois', 'Annonce de test pour le plafond mensuel.', 'Dakar', '', null, '771234567');
  end loop;
end $$;
select pg_temp.ok(pg_temp.fails($$select public.create_flash_classified('materiel', 'Sixième publication flash', 'Une vente flash de trop ce mois-ci.', 'Dakar', '', 10000, 8000, 6, '771234567')$$, 'ANNONCES_LIMITE_MOIS'), 'vente flash : refusée après 5 publications du mois (annonces comprises)');
reset role;
select pg_temp.ok(not has_function_privilege('anon', 'public.create_flash_classified(text, text, text, text, text, int, int, int, text, text[])', 'execute'), 'vente flash : compte obligatoire (visiteurs non connectés refusés)');

-- ───────── Migration 42 : connexion Facebook Ads (jeton protégé, propriétaire seulement, serveur seulement) ─────────
select pg_temp.as_user((select owner_id from public.shops where id = current_setting('test.shop_a')::uuid));
select public.meta_save_connection(current_setting('test.shop_a')::uuid, 'Awa Diop', 'v1.chiffre.jeton', now() + interval '60 days');
select pg_temp.ok(public.meta_get_token(current_setting('test.shop_a')::uuid) = 'v1.chiffre.jeton', 'Facebook Ads : le serveur relit le jeton chiffré du propriétaire');
select pg_temp.ok(pg_temp.fails($$select token_enc from public.meta_connections$$, 'permission'), 'Facebook Ads : jeton jamais lisible depuis le navigateur');
select pg_temp.ok((select count(*) = 1 from public.meta_connections where fb_user_name = 'Awa Diop'), 'Facebook Ads : le propriétaire voit l''état de sa connexion');
select pg_temp.ok(pg_temp.fails($$select public.meta_set_targets(current_setting('test.shop_a')::uuid, 'act_abc', '', 'XOF', '123', '')$$, 'meta_connections_ad_account_id_check'), 'Facebook Ads : identifiant de compte publicitaire invalide refusé');
select public.meta_set_targets(current_setting('test.shop_a')::uuid, 'act_123456', 'Compte test', 'xof', '987654', 'Page test');
select set_config('test.meta_ad', public.meta_log_ad(current_setting('test.shop_a')::uuid, null, 'act_123456', '111', '222', '333', 'Robe wax', 2000, 'XOF', 7, 'paused', null)::text, false);
select pg_temp.ok((select status = 'paused' and currency = 'XOF' from public.meta_ads where id = current_setting('test.meta_ad')::uuid), 'Facebook Ads : publicité enregistrée en pause');
-- Sans la clé serveur (appel direct depuis un navigateur) : refusé.
select set_config('request.headers', '{}', false);
select pg_temp.ok(pg_temp.fails($$select public.meta_get_token(current_setting('test.shop_a')::uuid)$$, 'INTERDIT'), 'Facebook Ads : jeton refusé hors du serveur du site');
select set_config('request.headers', '{"x-shoppy-guest-key":"cle-test-invite"}', false);
reset role;
-- Un autre compte (même connecté, même via le serveur) n'y a pas accès.
select pg_temp.as_user('00000000-0000-0000-0000-000000000b03');
select pg_temp.ok(pg_temp.fails($$select public.meta_get_token(current_setting('test.shop_a')::uuid)$$, 'INTERDIT'), 'Facebook Ads : jeton refusé à un autre compte');
select pg_temp.ok((select count(*) = 0 from public.meta_connections) and (select count(*) = 0 from public.meta_ads), 'Facebook Ads : connexion et publicités invisibles des autres comptes');
reset role;
select pg_temp.as_user((select owner_id from public.shops where id = current_setting('test.shop_a')::uuid));
select public.meta_disconnect(current_setting('test.shop_a')::uuid);
select pg_temp.ok((select count(*) = 0 from public.meta_connections) and (select count(*) = 1 from public.meta_ads), 'Facebook Ads : déconnexion efface le jeton, l''historique reste');
reset role;
