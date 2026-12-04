-- Migration 36 — Vitrine de démonstration (ventes flash, « À la une », campagnes, petites annonces) et
-- journal de l'assistant d'administration Shoppy AI. Migration additive : aucune donnée existante n'est supprimée.
-- Les données de démonstration ne concernent que les boutiques is_demo et les comptes @demo.msdshoppy.sn,
-- et restent signalées « Démo » partout sur le site.

-- ───────────────────────── 1. Petites annonces : marque « démo » ─────────────────────────
alter table public.classifieds add column if not exists is_demo boolean not null default false;
grant select (is_demo) on public.classifieds to anon, authenticated;

create or replace function public.classifieds_before_write() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
begin
  new.search_text := lower(extensions.unaccent('extensions.unaccent'::regdictionary, new.title || ' ' || new.body || ' ' || new.city || ' ' || new.region));
  new.updated_at := now();
  -- Une annonce de compte de démonstration est toujours marquée comme telle (jamais modifiable par le client).
  new.is_demo := coalesce((select u.email like '%@demo.msdshoppy.sn' from auth.users u where u.id = new.user_id), false);
  return new;
end $$;
revoke execute on function public.classifieds_before_write() from public, anon, authenticated;

create or replace function public.search_classifieds_v3(p_q text default null, p_category text default null, p_region text default null,
  p_kind text default null, p_limit int default 20, p_offset int default 0, p_rental boolean default null)
returns table (id uuid, kind text, category text, title text, body text, region text, city text, budget int, images text[], rent_unit text,
  is_demo boolean, created_at timestamptz, total_count bigint)
language sql stable security definer set search_path = public, extensions as $$
  with words as (
    select w from unnest(string_to_array(lower(extensions.unaccent('extensions.unaccent'::regdictionary, left(coalesce(p_q, ''), 80))), ' ')) w
    where char_length(w) >= 2)
  select c.id, c.kind, c.category, c.title, left(c.body, 300), c.region, c.city, c.budget, c.images, c.rent_unit, c.is_demo, c.created_at, count(*) over ()
  from public.classifieds c
  where c.status = 'published' and c.expires_at > now()
    and (p_category is null or c.category = p_category) and (p_region is null or c.region = p_region) and (p_kind is null or c.kind = p_kind)
    and (p_rental is null or (c.rent_unit is not null) = p_rental)
    and not exists (select 1 from words where position(words.w in c.search_text) = 0)
  -- Les vraies annonces passent avant celles de démonstration.
  order by c.is_demo, c.created_at desc
  limit least(greatest(coalesce(p_limit, 20), 1), 50) offset greatest(coalesce(p_offset, 0), 0)
$$;
revoke execute on function public.search_classifieds_v3(text, text, text, text, int, int, boolean) from public;
grant execute on function public.search_classifieds_v3(text, text, text, text, int, int, boolean) to anon, authenticated;

-- Une annonce de démonstration n'a pas de vrai contact : on ne renvoie jamais son numéro fictif.
create or replace function public.classified_contact(p_id uuid) returns text
language plpgsql security definer set search_path = public as $$
declare c public.classifieds; uid uuid := auth.uid();
begin
  if uid is null or public.is_anonymous_user() then raise exception 'COMPTE_REQUIS'; end if;
  select * into c from public.classifieds where id = p_id;
  if c.id is null then raise exception 'ANNONCE_INTROUVABLE'; end if;
  if c.user_id <> uid and not (c.status = 'published' and c.expires_at > now()) then raise exception 'ANNONCE_INTROUVABLE'; end if;
  if c.is_demo and c.user_id <> uid then raise exception 'ANNONCE_DEMO'; end if;
  if c.user_id <> uid and not public.rate_allow('cl-contact:' || uid, 30, 3600) then raise exception 'TROP_DE_REQUETES'; end if;
  return c.contact_phone;
end $$;

-- ───────────────────────── 2. Vitrine de démonstration, renouvelée automatiquement ─────────────────────────
-- Les ventes flash, mises en avant et campagnes ont une durée limitée : cette fonction les relance sur les seules
-- boutiques de démonstration (jamais sur une vraie boutique) pour que la vitrine reste visible.
-- Moussa Tech (démo) est en formule Business pour montrer les campagnes sponsorisées : boutique fictive, aucun paiement.
create or replace function public.refresh_demo_showcase() returns void
language plpgsql security definer set search_path = public as $$
declare r record; moussa uuid; uid uuid;
begin
  select id into moussa from public.shops where slug = 'moussa-tech' and is_demo;
  if moussa is not null then
    update public.subscriptions set status = 'active', plan_code = 'business', current_period_end = now() + interval '365 days', updated_at = now()
    where shop_id = moussa and (status <> 'active' or plan_code is distinct from 'business' or current_period_end < now() + interval '30 days');
  end if;

  -- Ventes flash de démonstration (remises raisonnables, 2 à 6 jours restants).
  for r in select * from (values ('moussa-tech', 'Smartphone Android 6,5 pouces 128 Go', 15, 4), ('moussa-tech', 'Écouteurs Bluetooth sans fil avec boîtier', 30, 2),
      ('awa-couture', 'Robe wax coupe droite, 100 % coton', 20, 3), ('fatou-beaute-naturelle', 'Huile de baobab vierge 100 ml', 25, 5),
      ('terroir-du-saloum', 'Miel pur de Casamance 500 g', 10, 6), ('terroir-du-saloum', 'Fleurs de bissap séchées 500 g', 20, 2)) v(shop, title, pct, days)
  loop
    update public.products p set flash_percent = r.pct, flash_starts_at = now(), flash_ends_at = now() + make_interval(days => r.days)
    from public.shops s
    where s.id = p.shop_id and s.is_demo and s.slug = r.shop and p.title = r.title and p.status = 'published'
      and (p.flash_ends_at is null or p.flash_ends_at < now() + interval '2 hours');
  end loop;

  -- « À la une » de démonstration.
  update public.products p set featured_until = now() + interval '3 days'
  from public.shops s
  where s.id = p.shop_id and s.is_demo and p.status = 'published'
    and (s.slug, p.title) in (('awa-couture', 'Ensemble tailleur wax femme'), ('moussa-tech', 'Ordinateur portable 15 pouces reconditionné'),
      ('fatou-beaute-naturelle', 'Beurre de karité pur, pot de 250 g'), ('terroir-du-saloum', 'Arachides grillées du Saloum, sachet 1 kg'))
    and (p.featured_until is null or p.featured_until < now() + interval '6 hours');

  -- Campagnes sponsorisées de démonstration (Moussa Tech). Affichages et clics : uniquement ceux réellement mesurés.
  if moussa is not null then
    for r in select p.id, p.category_id from public.products p
      where p.shop_id = moussa and p.status = 'published' and p.title in ('Chargeur rapide 20 W USB-C', 'Ordinateur portable 15 pouces reconditionné')
    loop
      if not exists (select 1 from public.sponsored_campaigns c where c.product_id = r.id and c.stopped_at is null and c.ends_at > now() + interval '2 hours') then
        insert into public.sponsored_campaigns (shop_id, product_id, category_id, ends_at) values (moussa, r.id, r.category_id, now() + interval '7 days');
      end if;
    end loop;
  end if;

  -- Petites annonces de démonstration : créées une fois, prolongées tant qu'elles servent de vitrine.
  for r in select * from (values
      ('cheikh.client', 'offre', 'services', 'Plombier disponible à Dakar, dépannage rapide', 'Fuites, robinets, chauffe-eau : intervention à domicile dans tout Dakar, du lundi au samedi. Devis gratuit sur place.', 'Dakar', 'Dakar', 10000, null),
      ('aminata.client', 'demande', 'transport', 'Cherche chauffeur pour Dakar - Thiès le week-end', 'Je cherche un chauffeur sérieux avec voiture climatisée pour des allers-retours Dakar - Thiès le samedi matin.', 'Dakar', 'Dakar', 15000, null),
      ('cheikh.client', 'offre', 'immobilier', 'Chambre meublée à louer à Mermoz', 'Chambre meublée avec salle d''eau, eau et électricité comprises, quartier calme proche des commerces.', 'Dakar', 'Mermoz', 75000, 'mois'),
      ('aminata.client', 'demande', 'emploi', 'Jeune diplômée cherche stage en comptabilité', 'Titulaire d''une licence en comptabilité, je cherche un stage de 3 à 6 mois dans une entreprise de Dakar ou Thiès.', 'Dakar', 'Dakar', null, null),
      ('cheikh.client', 'offre', 'cours', 'Cours de maths à domicile, collège et lycée', 'Professeur expérimenté, cours particuliers de mathématiques et physique, préparation au BFEM et au bac.', 'Thiès', 'Thiès', 5000, null),
      ('cheikh.client', 'offre', 'materiel', 'Location de sono pour baptêmes et mariages', 'Enceintes, table de mixage et micros sans fil, installation comprise. Disponible à Dakar et environs.', 'Dakar', 'Pikine', 25000, 'jour'),
      ('aminata.client', 'demande', 'evenements', 'Cherche traiteur pour 80 personnes à Kaolack', 'Baptême prévu le mois prochain : thiéboudienne, yassa et boissons pour environ 80 invités.', 'Kaolack', 'Kaolack', 300000, null),
      ('cheikh.client', 'offre', 'vehicules', 'Voiture avec chauffeur pour mariages', 'Berline récente décorée, chauffeur en tenue, forfait à la journée à Dakar et dans la région.', 'Dakar', 'Dakar', 50000, 'jour')
    ) v(who, kind, category, title, body, region, city, budget, unit)
  loop
    select id into uid from auth.users where email = r.who || '@demo.msdshoppy.sn';
    continue when uid is null or not exists (select 1 from public.regions where name = r.region);
    if exists (select 1 from public.classifieds c where c.user_id = uid and c.title = r.title) then
      update public.classifieds set expires_at = now() + interval '30 days'
      where user_id = uid and title = r.title and status = 'published' and expires_at < now() + interval '7 days';
    else
      insert into public.classifieds (user_id, kind, category, title, body, region, city, budget, rent_unit, contact_phone, status)
      values (uid, r.kind, r.category, r.title, r.body, r.region, r.city, r.budget, r.unit, '770000000', 'published');
    end if;
  end loop;
end $$;
revoke execute on function public.refresh_demo_showcase() from public, anon, authenticated;

select public.refresh_demo_showcase();

do $$ begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron')
     and position('pg_cron' in coalesce(current_setting('shared_preload_libraries', true), '')) > 0 then
    create extension if not exists pg_cron;
    if not exists (select 1 from cron.job where jobname = 'shoppy-vitrine-demo') then
      perform cron.schedule('shoppy-vitrine-demo', '23 * * * *', 'select public.refresh_demo_showcase()');
    end if;
  end if;
end $$;

-- ───────────────────────── 3. Assistant d'administration Shoppy AI ─────────────────────────
-- Conversations et actions proposées par l'assistant. Une action ne s'exécute qu'avec la session de l'administrateur,
-- par les mêmes fonctions admin_* que les écrans (qui vérifient elles-mêmes le rôle) : l'assistant n'a aucun droit propre.
create table if not exists public.admin_agent_conversations (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid not null references public.profiles(id) on delete cascade,
  title text not null default 'Nouvelle conversation',
  messages jsonb not null default '[]'::jsonb,
  input_tokens int not null default 0,
  output_tokens int not null default 0,
  cost_usd numeric(12, 6) not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists admin_agent_conv_idx on public.admin_agent_conversations (admin_id, updated_at desc);

create table if not exists public.admin_agent_actions (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.admin_agent_conversations(id) on delete cascade,
  admin_id uuid not null references public.profiles(id) on delete cascade,
  tool text not null,
  args jsonb not null default '{}'::jsonb,
  summary text not null,
  status text not null default 'proposed' check (status in ('proposed', 'executed', 'rejected', 'failed')),
  result text,
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
create index if not exists admin_agent_actions_idx on public.admin_agent_actions (conversation_id, created_at);

alter table public.admin_agent_conversations enable row level security;
alter table public.admin_agent_actions enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'admin_agent_conversations' and policyname = 'admin_own') then
    create policy admin_own on public.admin_agent_conversations for all
      using (admin_id = auth.uid() and public.is_platform_admin()) with check (admin_id = auth.uid() and public.is_platform_admin());
  end if;
  if not exists (select 1 from pg_policies where tablename = 'admin_agent_actions' and policyname = 'admin_own') then
    create policy admin_own on public.admin_agent_actions for all
      using (admin_id = auth.uid() and public.is_platform_admin()) with check (admin_id = auth.uid() and public.is_platform_admin());
  end if;
end $$;
revoke all on public.admin_agent_conversations, public.admin_agent_actions from anon;
grant select, insert, update on public.admin_agent_conversations, public.admin_agent_actions to authenticated;
