-- Shoppy by MSD — plafonds mensuels (décision du propriétaire) :
--   • petites annonces : 5 publications gratuites par mois et par compte (au lieu de 5 par 24 h) ;
--   • ventes flash : 5 lancements par mois et par boutique, quelle que soit la formule.
-- Le mois est le mois civil à l'heure de Dakar. Aucune donnée existante n'est modifiée ni supprimée.

create or replace function public.dakar_month_start() returns timestamptz
language sql stable set search_path = public as $$
  select date_trunc('month', now() at time zone 'Africa/Dakar') at time zone 'Africa/Dakar'
$$;

-- ───────────────────────── Petites annonces : 5 par mois ─────────────────────────
create or replace function public.create_classified(p_kind text, p_category text, p_title text, p_body text, p_region text,
  p_city text, p_budget int, p_phone text, p_images text[] default '{}') returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); ph text; fl text[]; new_id uuid; st text;
begin
  if uid is null or public.is_anonymous_user() then raise exception 'COMPTE_REQUIS'; end if;
  if public.is_demo_user() then raise exception 'DEMO_LECTURE_SEULE'; end if;
  if (select count(*) from public.classifieds where user_id = uid and created_at >= public.dakar_month_start()) >= 5 then raise exception 'ANNONCES_LIMITE_MOIS'; end if;
  if (select count(*) from public.classifieds where user_id = uid and status in ('published', 'pending') and expires_at > now()) >= 10 then raise exception 'ANNONCES_LIMITE'; end if;
  if not exists (select 1 from public.regions where name = p_region) then raise exception 'ADRESSE_REQUISE'; end if;
  ph := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  if ph like '221%' and char_length(ph) = 12 then ph := substr(ph, 4); end if;
  if ph !~ '^(7[0125678]|3[03])[0-9]{7}$' then raise exception 'TELEPHONE_INVALIDE'; end if;
  if cardinality(coalesce(p_images, '{}')) > 3 then raise exception 'ACTION_INVALIDE'; end if;
  if exists (select 1 from unnest(coalesce(p_images, '{}')) u where u !~ ('^https://[a-z0-9.-]+/storage/v1/object/public/media/classifieds/' || uid::text || '/[0-9a-f-]+\.(webp|jpg|png)$')) then
    raise exception 'ACTION_INVALIDE';
  end if;
  fl := public.listing_red_flags(coalesce(p_title, '') || ' ' || coalesce(p_body, ''));
  st := case when cardinality(fl) > 0 then 'pending' else 'published' end;
  insert into public.classifieds (user_id, kind, category, title, body, region, city, budget, images, contact_phone, status, flags)
  values (uid, p_kind, p_category, trim(p_title), trim(p_body), p_region, left(trim(coalesce(p_city, '')), 60), p_budget, coalesce(p_images, '{}'), ph, st, fl)
  returning id into new_id;
  return jsonb_build_object('id', new_id, 'status', st);
end $$;

create or replace function public.create_classified_v2(p_kind text, p_category text, p_title text, p_body text, p_region text,
  p_city text, p_budget int, p_phone text, p_images text[] default '{}', p_rent_unit text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); ph text; fl text[]; new_id uuid; st text;
begin
  if uid is null or public.is_anonymous_user() then raise exception 'COMPTE_REQUIS'; end if;
  if public.is_demo_user() then raise exception 'DEMO_LECTURE_SEULE'; end if;
  if (select count(*) from public.classifieds where user_id = uid and created_at >= public.dakar_month_start()) >= 5 then raise exception 'ANNONCES_LIMITE_MOIS'; end if;
  if (select count(*) from public.classifieds where user_id = uid and status in ('published', 'pending') and expires_at > now()) >= 10 then raise exception 'ANNONCES_LIMITE'; end if;
  if not exists (select 1 from public.regions where name = p_region) then raise exception 'ADRESSE_REQUISE'; end if;
  if p_rent_unit is not null and p_rent_unit not in ('jour', 'semaine', 'mois') then raise exception 'ACTION_INVALIDE'; end if;
  ph := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  if ph like '221%' and char_length(ph) = 12 then ph := substr(ph, 4); end if;
  if ph !~ '^(7[0125678]|3[03])[0-9]{7}$' then raise exception 'TELEPHONE_INVALIDE'; end if;
  if cardinality(coalesce(p_images, '{}')) > 3 then raise exception 'ACTION_INVALIDE'; end if;
  if exists (select 1 from unnest(coalesce(p_images, '{}')) u where u !~ ('^https://[a-z0-9.-]+/storage/v1/object/public/media/classifieds/' || uid::text || '/[0-9a-f-]+\.(webp|jpg|png)$')) then
    raise exception 'ACTION_INVALIDE';
  end if;
  fl := public.listing_red_flags(coalesce(p_title, '') || ' ' || coalesce(p_body, ''));
  st := case when cardinality(fl) > 0 then 'pending' else 'published' end;
  insert into public.classifieds (user_id, kind, category, title, body, region, city, budget, images, rent_unit, contact_phone, status, flags)
  values (uid, p_kind, p_category, trim(p_title), trim(p_body), p_region, left(trim(coalesce(p_city, '')), 60), p_budget, coalesce(p_images, '{}'), p_rent_unit, ph, st, fl)
  returning id into new_id;
  return jsonb_build_object('id', new_id, 'status', st);
end $$;

-- Annonces restantes ce mois-ci pour le compte connecté (affichage).
create or replace function public.my_classifieds_left() returns int
language sql stable security definer set search_path = public as $$
  select greatest(0, 5 - (select count(*) from public.classifieds where user_id = auth.uid() and created_at >= public.dakar_month_start()))::int
$$;
revoke execute on function public.my_classifieds_left() from public, anon;
grant execute on function public.my_classifieds_left() to authenticated;

-- ───────────────────────── Ventes flash : 5 lancements par mois ─────────────────────────
-- Journal des lancements : un arrêt anticipé ne rend pas le lancement (sinon le plafond se contourne).
create table if not exists public.flash_sale_launches (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists flash_sale_launches_shop on public.flash_sale_launches (shop_id, created_at);
alter table public.flash_sale_launches enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'flash_sale_launches' and policyname = 'flash_launches_read') then
    create policy flash_launches_read on public.flash_sale_launches for select using (public.is_shop_owner(shop_id) or public.is_platform_admin());
  end if;
end $$;
grant select on public.flash_sale_launches to authenticated;

create or replace function public.shop_flash_left(p_shop uuid) returns int
language sql stable security definer set search_path = public as $$
  select greatest(0, 5 - (select count(*) from public.flash_sale_launches where shop_id = p_shop and created_at >= public.dakar_month_start()))::int
$$;
revoke execute on function public.shop_flash_left(uuid) from public, anon;
grant execute on function public.shop_flash_left(uuid) to authenticated;

create or replace function public.set_flash_sale(p_product uuid, p_percent int, p_hours int) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare p public.products; last_end timestamptz; ends timestamptz;
begin
  select * into p from public.products where id = p_product for update;
  if not found or not public.is_shop_owner(p.shop_id) then raise exception 'PRODUIT_INTROUVABLE'; end if;
  if not public.shop_can_manage(p.shop_id) then raise exception 'ABONNEMENT_INACTIF'; end if;
  if public.shop_feature_level(p.shop_id, 'flash_sale') = 'none' then raise exception 'FORMULE_INSUFFISANTE'; end if;
  if p.status <> 'published' or p.availability = 'out_of_stock' or not coalesce(p.sale_enabled, true) then raise exception 'PRODUIT_INDISPONIBLE'; end if;
  if p_percent is null or p_percent not between 5 and 70 then raise exception 'REMISE_INVALIDE'; end if;
  if p_hours is null or p_hours not between 1 and 168 then raise exception 'DUREE_INVALIDE'; end if;
  if p.price_raised_at is not null and p.price_raised_at > now() - interval '7 days' then raise exception 'PRIX_AUGMENTE_RECEMMENT'; end if;
  if not public.flash_active(p) then
    last_end := greatest(p.flash_last_end, case when p.flash_ends_at <= now() then p.flash_ends_at end);
    if last_end is not null and last_end > now() - interval '48 hours' then raise exception 'VENTE_FLASH_TROP_PROCHE'; end if;
    -- Verrou par boutique : deux lancements simultanés ne peuvent pas dépasser le plafond.
    perform pg_advisory_xact_lock(hashtext('flash:' || p.shop_id::text));
    if public.shop_flash_left(p.shop_id) <= 0 then raise exception 'QUOTA_VENTES_FLASH_MOIS'; end if;
    if (select count(*) from public.products x where x.shop_id = p.shop_id and x.id <> p.id and public.flash_active(x))
       >= public.shop_feature_quota(p.shop_id, 'flash_sale') then raise exception 'QUOTA_VENTES_FLASH'; end if;
    ends := now() + make_interval(hours => p_hours);
    update public.products set flash_percent = p_percent, flash_starts_at = now(), flash_ends_at = ends where id = p.id;
    insert into public.flash_sale_launches (shop_id, product_id) values (p.shop_id, p.id);
  else
    -- Modifier une vente en cours (remise, durée) ne compte pas comme un nouveau lancement.
    ends := least(p.flash_starts_at + interval '7 days', now() + make_interval(hours => p_hours));
    update public.products set flash_percent = p_percent, flash_ends_at = ends where id = p.id;
  end if;
  return ends;
end $$;

-- Même droit pour toutes les formules : 5 ventes flash par mois (et donc jamais plus de 5 en même temps).
update public.plan_features set monthly_quota = 5, level = case when level = 'none' then 'basic' else level end where feature = 'flash_sale';
