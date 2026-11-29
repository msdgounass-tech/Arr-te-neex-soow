-- Migration 25 — Comptes de démonstration verrouillés, effacement complet des identifiants, tendances fiables (audit du 2026-11-29).
-- Purement additive : fonctions remplacées (create or replace), nouveaux déclencheurs et règles « restrictives » ; aucune suppression.
--
-- Constat : le mot de passe des comptes de démonstration est public (page /demo). N'importe qui pouvait donc, avec ces comptes :
--   • modifier la vitrine publique (produits, photos, boutiques, avis) et y publier un contenu illicite au nom de la plateforme ;
--   • lire les coordonnées d'un vrai client qui aurait commandé ou écrit à une boutique de démonstration ;
--   • déposer des fichiers (dont des pièces d'identité) visibles des autres visiteurs de la démo ;
--   • consommer le budget d'IA de la plateforme.
-- Et la suppression d'un compte laissait l'adresse e-mail dans la table d'authentification lorsque le site n'a pas la clé
-- d'administration Supabase (cas de la production).

-- ───────────────────────── 1. Boutiques de démonstration : aucune donnée réelle n'y entre ─────────────────────────
-- Un vrai client (ou un invité) ne peut ni commander ni écrire à une boutique de démonstration : ses coordonnées seraient
-- visibles de quiconque utilise le compte de démonstration du vendeur. Les commandes passées par un compte de démonstration
-- reçoivent des coordonnées fictives (un visiteur pourrait y saisir les siennes).
create or replace function public.demo_isolation_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare shop_demo boolean := coalesce((select is_demo from public.shops where id = new.shop_id), false);
begin
  if public.is_demo_user() then
    if not shop_demo then raise exception 'DEMO_LIMITE'; end if;
    if tg_table_name = 'orders' then
      new.recipient_name := coalesce((select nullif(full_name, '') from public.profiles where id = auth.uid()), 'Client démo');
      new.phone := '770000000';
      new.address_details := 'Adresse de démonstration';
      new.note := '';
    end if;
  elsif shop_demo then
    raise exception 'BOUTIQUE_DEMO';
  end if;
  return new;
end $$;

-- ───────────────────────── 2. Vitrine publique en lecture seule pour les comptes de démonstration ─────────────────────────
-- Les flux de démonstration continuent de fonctionner (commandes entre comptes de démonstration, statuts, stock, messages,
-- réclamations) ; seules les modifications de ce que le public voit sont refusées. Le déclencheur est nommé « zz_ » pour
-- s'exécuter après les autres déclencheurs « avant » et comparer les valeurs finales.
create or replace function public.demo_showcase_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare allowed text[];
begin
  if not public.is_demo_user() then return coalesce(new, old); end if;
  -- Avis : une note sans texte reste possible (scénario de démonstration), aucun texte public.
  if tg_table_name = 'reviews' then
    if tg_op = 'INSERT' and coalesce(trim(new.comment), '') = '' then return new; end if;
    raise exception 'DEMO_LECTURE_SEULE';
  end if;
  if tg_op <> 'UPDATE' then raise exception 'DEMO_LECTURE_SEULE'; end if;
  -- Colonnes techniques modifiées par les flux de commande (stock, compteurs) ou par la base elle-même.
  allowed := case tg_table_name
    when 'products' then array['stock', 'availability', 'quality_score', 'search_text', 'search_vector', 'updated_at']
    when 'product_variants' then array['stock']
    when 'coupons' then array['uses']
    when 'shops' then array['updated_at']
    when 'profiles' then array['notify_promotions', 'referral_code']
    else array[]::text[] end;
  if (to_jsonb(new) - allowed) is distinct from (to_jsonb(old) - allowed) then raise exception 'DEMO_LECTURE_SEULE'; end if;
  return new;
end $$;
revoke execute on function public.demo_showcase_guard() from public, anon, authenticated;
revoke execute on function public.demo_isolation_guard() from public, anon, authenticated;

do $$ declare t text; begin
  foreach t in array array['products', 'product_images', 'product_variants', 'shops', 'shop_delivery_zones', 'shop_specialties',
                           'coupons', 'shop_verifications', 'reviews'] loop
    if to_regclass('public.' || t) is not null and not exists (select 1 from pg_trigger where tgname = 'zz_demo_showcase' and tgrelid = ('public.' || t)::regclass) then
      execute format('create trigger zz_demo_showcase before insert or update or delete on public.%I for each row execute function public.demo_showcase_guard()', t);
    end if;
  end loop;
  if not exists (select 1 from pg_trigger where tgname = 'zz_demo_showcase' and tgrelid = 'public.profiles'::regclass) then
    create trigger zz_demo_showcase before update on public.profiles for each row execute function public.demo_showcase_guard();
  end if;
end $$;

-- Fichiers : aucun dépôt, remplacement ni suppression par un compte de démonstration (photos publiques, pièces d'identité).
-- Règles « restrictives » : elles s'ajoutent aux règles existantes sans les modifier.
do $$ begin
  if exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'demo_no_upload') then
      execute $p$ create policy demo_no_upload on storage.objects as restrictive for insert to authenticated with check (not public.is_demo_user()) $p$;
    end if;
    if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'demo_no_update') then
      execute $p$ create policy demo_no_update on storage.objects as restrictive for update to authenticated using (not public.is_demo_user()) $p$;
    end if;
    if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'demo_no_delete') then
      execute $p$ create policy demo_no_delete on storage.objects as restrictive for delete to authenticated using (not public.is_demo_user()) $p$;
    end if;
  end if;
end $$;

-- ───────────────────────── 3. IA des boutiques de démonstration plafonnée ─────────────────────────
-- 40 appels par jour au total pour toutes les boutiques de démonstration (hors questions des acheteurs, déjà limitées) :
-- un visiteur ne peut pas épuiser le budget mensuel et couper l'IA des vrais vendeurs.
create or replace function public.demo_ai_cap() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.feature <> 'buyer_ask' and coalesce((select is_demo from public.shops where id = new.shop_id), false)
     and (select count(*) from public.ai_usage u join public.shops s on s.id = u.shop_id
          where s.is_demo and u.feature <> 'buyer_ask' and u.created_at >= date_trunc('day', now())) >= 40 then
    raise exception 'QUOTA_EPUISE';
  end if;
  return new;
end $$;
revoke execute on function public.demo_ai_cap() from public, anon, authenticated;
do $$ begin
  if not exists (select 1 from pg_trigger where tgname = 'ai_usage_demo_cap') then
    create trigger ai_usage_demo_cap before insert on public.ai_usage for each row execute function public.demo_ai_cap();
  end if;
end $$;

-- ───────────────────────── 4. Recherches tendance : uniquement des termes qui correspondent à de vrais produits ─────────────────────────
-- Le journal des recherches est alimenté depuis le navigateur : un terme fabriqué (injurieux, publicitaire) ne doit jamais
-- apparaître dans « Tout le monde cherche ». Le terme doit correspondre, au moment de l'affichage, à un produit publié.
create or replace function public.trending_searches(p_limit int default 10) returns table (term text, n bigint)
language sql stable security definer set search_path = public as $$
  select t.term, t.n from (
    select term, count(distinct coalesce(visitor, id::text)) as n from public.search_log
    where created_at > now() - interval '14 days' and results > 0
    group by term having count(distinct coalesce(visitor, id::text)) >= 3) t
  where exists (select 1 from public.products p where p.status = 'published' and public.shop_is_public(p.shop_id)
    and p.search_vector @@ plainto_tsquery('simple', lower(extensions.unaccent('extensions.unaccent'::regdictionary, t.term))))
  order by t.n desc, t.term limit least(greatest(coalesce(p_limit, 10), 1), 20)
$$;

-- ───────────────────────── 5. Droit à l'effacement : identifiants de connexion compris ─────────────────────────
-- En plus de l'anonymisation existante : l'adresse e-mail, le téléphone et le mot de passe de connexion sont effacés,
-- le compte est bloqué et toutes les sessions sont fermées. Les commandes restent anonymisées (traçabilité des ventes).
-- Les comptes de démonstration (partagés) ne peuvent pas être supprimés.
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'NON_CONNECTE'; end if;
  if public.is_demo_user() then raise exception 'DEMO_LECTURE_SEULE'; end if;
  if exists(select 1 from public.shops where owner_id = uid) then raise exception 'BOUTIQUE_ACTIVE'; end if;
  if exists(select 1 from public.orders where buyer_id = uid and status in ('pending', 'confirmed', 'preparing', 'shipped')) then
    raise exception 'COMMANDES_EN_COURS';
  end if;
  if exists(select 1 from public.addresses where user_id = uid) or exists(select 1 from public.favorite_products where user_id = uid)
     or exists(select 1 from public.favorite_shops where user_id = uid) then
    raise exception 'DONNEES_PERSONNELLES_RESTANTES';
  end if;
  update public.orders set recipient_name = 'Client supprimé', phone = '—', address_details = '', note = '' where buyer_id = uid;
  delete from public.conversations where buyer_id = uid;
  update public.claim_messages set body = 'Message supprimé à la demande du client.', author_id = null where author_id = uid;
  delete from public.notifications where user_id = uid;
  delete from public.assistant_progress where user_id = uid;
  delete from public.learning_progress where user_id = uid;
  update public.support_tickets set email = 'supprime@shoppy.invalid', message = 'Message supprimé à la demande de l''utilisateur.', user_id = null where user_id = uid;
  update public.profiles set full_name = 'Compte supprimé', phone = null, avatar_url = null, notify_promotions = false where id = uid;
  -- Identifiants de connexion : plus aucune donnée permettant d'identifier ou de reconnecter la personne.
  update auth.users set email = 'supprime-' || uid || '@invalid.local', phone = null, encrypted_password = '',
    email_change = '', phone_change = '', raw_user_meta_data = '{}'::jsonb, banned_until = now() + interval '100 years' where id = uid;
  delete from auth.identities where user_id = uid;
  delete from auth.sessions where user_id = uid;
  delete from auth.refresh_tokens where user_id = uid::text;
end $$;
