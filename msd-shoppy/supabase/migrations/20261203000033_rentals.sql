-- Migration 33 — Location : produits à louer en boutique, demandes de location, annonces « à louer ».
-- Contient aussi la mise à jour « données personnelles » des petites annonces restée en attente (suppression de compte, purge).
-- Seule suppression : la contrainte de catégorie des annonces (remplacée par une liste élargie). Aucune donnée n'est supprimée.

-- ───────────────────────── 1. Produits : vente, location ou les deux ─────────────────────────
alter table public.products add column if not exists sale_enabled boolean not null default true;
alter table public.products add column if not exists rent_enabled boolean not null default false;
alter table public.products add column if not exists rent_price int check (rent_price is null or (rent_price > 0 and rent_price <= 100000000));
alter table public.products add column if not exists rent_unit text check (rent_unit is null or rent_unit in ('jour', 'semaine', 'mois'));
alter table public.products add column if not exists rent_deposit int check (rent_deposit is null or (rent_deposit >= 0 and rent_deposit <= 100000000));
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'products_rent_complete') then
    alter table public.products add constraint products_rent_complete check (not rent_enabled or (rent_price is not null and rent_unit is not null));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'products_sale_or_rent') then
    alter table public.products add constraint products_sale_or_rent check (sale_enabled or rent_enabled);
  end if;
end $$;
grant update (sale_enabled, rent_enabled, rent_price, rent_unit, rent_deposit) on public.products to authenticated;
grant insert (sale_enabled, rent_enabled, rent_price, rent_unit, rent_deposit) on public.products to authenticated;

-- Un produit « location uniquement » ne peut pas être acheté (même par un appel direct à la base).
create or replace function public.order_items_sale_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare t text;
begin
  select title into t from public.products where id = new.product_id and not sale_enabled;
  if t is not null then raise exception 'VENTE_DESACTIVEE:%', t; end if;
  return new;
end $$;
revoke execute on function public.order_items_sale_guard() from public, anon, authenticated;
do $$ begin
  if not exists (select 1 from pg_trigger where tgname = 'order_items_sale_guard') then
    create trigger order_items_sale_guard before insert on public.order_items for each row execute function public.order_items_sale_guard();
  end if;
end $$;

-- ───────────────────────── 2. Demandes de location ─────────────────────────
create table if not exists public.rental_requests (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  shop_id uuid not null references public.shops(id) on delete cascade,
  requester_id uuid not null references public.profiles(id) on delete cascade,
  start_date date not null,
  end_date date not null,
  quantity int not null default 1 check (quantity between 1 and 20),
  units int not null check (units > 0),
  unit text not null check (unit in ('jour', 'semaine', 'mois')),
  unit_price int not null check (unit_price > 0),
  estimated_total int not null check (estimated_total > 0),
  deposit int,
  phone text not null check (phone ~ '^(7[0125678]|3[03])[0-9]{7}$'),
  message text not null default '' check (char_length(message) <= 500),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'refused', 'cancelled', 'returned')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_date >= start_date)
);
create index if not exists rental_requests_shop_idx on public.rental_requests (shop_id, created_at desc);
create index if not exists rental_requests_requester_idx on public.rental_requests (requester_id, created_at desc);
alter table public.rental_requests enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'rental_requests' and policyname = 'party_read') then
    create policy party_read on public.rental_requests for select
      using (requester_id = auth.uid() or public.is_shop_owner(shop_id) or public.is_platform_admin());
  end if;
end $$;
revoke all on public.rental_requests from anon, authenticated;
grant select on public.rental_requests to authenticated;

-- Comptes de démonstration et boutiques de démonstration : mêmes règles que pour les commandes (migration 25),
-- coordonnées fictives comprises pour les demandes de location.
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
    elsif tg_table_name = 'rental_requests' then
      new.phone := '770000000';
      new.message := '';
    end if;
  elsif shop_demo then
    raise exception 'BOUTIQUE_DEMO';
  end if;
  return new;
end $$;
do $$ begin
  if not exists (select 1 from pg_trigger where tgname = 'rental_requests_demo_isolation') then
    create trigger rental_requests_demo_isolation before insert on public.rental_requests for each row execute function public.demo_isolation_guard();
  end if;
end $$;

-- Demande : compte réel, dates à venir (au plus 90 jours, à moins d'un an), prix et caution relus en base, jamais du navigateur.
create or replace function public.request_rental(p_product uuid, p_start date, p_end date, p_quantity int, p_phone text, p_message text)
returns uuid language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); p public.products; sh public.shops; ph text; days int; u int; q int; new_id uuid;
begin
  if uid is null or public.is_anonymous_user() then raise exception 'COMPTE_REQUIS'; end if;
  select * into p from public.products where id = p_product and status = 'published';
  if p.id is null or not p.rent_enabled then raise exception 'LOCATION_INDISPONIBLE'; end if;
  select * into sh from public.shops where id = p.shop_id;
  if not public.shop_is_public(sh.id) then raise exception 'BOUTIQUE_INDISPONIBLE'; end if;
  if sh.owner_id = uid then raise exception 'ACHAT_PROPRE_BOUTIQUE'; end if;
  if p_start is null or p_end is null or p_start < (now() at time zone 'Africa/Dakar')::date or p_end < p_start
     or p_start > (now() at time zone 'Africa/Dakar')::date + 365 or p_end - p_start > 89 then raise exception 'DATES_INVALIDES'; end if;
  ph := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  if ph like '221%' and char_length(ph) = 12 then ph := substr(ph, 4); end if;
  if ph !~ '^(7[0125678]|3[03])[0-9]{7}$' then raise exception 'TELEPHONE_INVALIDE'; end if;
  if (select count(*) from public.rental_requests where requester_id = uid and status = 'pending') >= 5 then raise exception 'LOCATIONS_LIMITE'; end if;
  if exists (select 1 from public.rental_requests where requester_id = uid and product_id = p.id and status = 'pending') then raise exception 'LOCATION_DEJA_DEMANDEE'; end if;
  q := greatest(1, least(20, coalesce(p_quantity, 1)));
  days := p_end - p_start + 1;
  u := case p.rent_unit when 'jour' then days when 'semaine' then ceil(days / 7.0)::int else ceil(days / 30.0)::int end;
  insert into public.rental_requests (product_id, shop_id, requester_id, start_date, end_date, quantity, units, unit, unit_price, estimated_total, deposit, phone, message)
  values (p.id, sh.id, uid, p_start, p_end, q, u, p.rent_unit, p.rent_price, u * p.rent_price * q, p.rent_deposit, ph, left(trim(coalesce(p_message, '')), 500))
  returning id into new_id;
  insert into public.notifications (user_id, kind, title, body, link)
  values (sh.owner_id, 'order', 'Demande de location', 'Location de « ' || p.title || ' » du ' || to_char(p_start, 'DD/MM') || ' au ' || to_char(p_end, 'DD/MM') || '.', '/vendeur/locations');
  return new_id;
end $$;

-- Étapes : le vendeur accepte, refuse ou marque « rendu » ; le demandeur peut annuler tant que ce n'est pas rendu.
create or replace function public.set_rental_status(p_id uuid, p_status text) returns void
language plpgsql security definer set search_path = public as $$
declare r public.rental_requests; owner uuid; t text; seller boolean; who uuid; msg text;
begin
  select * into r from public.rental_requests where id = p_id for update;
  if r.id is null then raise exception 'ACTION_INTROUVABLE'; end if;
  select s.owner_id, p.title into owner, t from public.shops s join public.products p on p.id = r.product_id where s.id = r.shop_id;
  seller := owner = auth.uid();
  if seller and ((p_status in ('accepted', 'refused') and r.status = 'pending') or (p_status = 'returned' and r.status = 'accepted')) then
    who := r.requester_id;
    msg := case p_status when 'accepted' then 'Le loueur a accepté votre demande. Il vous contacte pour la remise.' when 'refused' then 'Le loueur ne peut pas donner suite à votre demande.'
           else 'Location terminée : objet rendu.' end;
  elsif r.requester_id = auth.uid() and p_status = 'cancelled' and r.status in ('pending', 'accepted') then
    who := owner; msg := 'Le demandeur a annulé sa demande.';
  else raise exception 'ACTION_INVALIDE'; end if;
  update public.rental_requests set status = p_status, updated_at = now() where id = p_id;
  insert into public.notifications (user_id, kind, title, body, link)
  values (who, 'order', 'Location « ' || left(t, 60) || ' »', msg, case when who = owner then '/vendeur/locations' else '/compte/locations' end);
end $$;

do $$ declare f text; begin
  foreach f in array array['public.request_rental(uuid, date, date, int, text, text)', 'public.set_rental_status(uuid, text)'] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

-- ───────────────────────── 3. Petites annonces « à louer » ─────────────────────────
-- Une annonce « Je loue » / « Je cherche à louer » porte une unité de location (jour, semaine, mois).
alter table public.classifieds add column if not exists rent_unit text check (rent_unit is null or rent_unit in ('jour', 'semaine', 'mois'));
grant select (rent_unit) on public.classifieds to anon, authenticated;
-- Nouvelle catégorie « Matériel, outils et objets » (location de matériel, bagages, sono…).
alter table public.classifieds drop constraint if exists classifieds_category_check;
alter table public.classifieds add constraint classifieds_category_check
  check (category in ('transport', 'services', 'emploi', 'immobilier', 'vehicules', 'materiel', 'evenements', 'cours', 'autre'));

-- Nouvelle version sous un nouveau nom (l'ancienne reste en place, plus utilisée par le site).
create or replace function public.create_classified_v2(p_kind text, p_category text, p_title text, p_body text, p_region text,
  p_city text, p_budget int, p_phone text, p_images text[] default '{}', p_rent_unit text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); ph text; fl text[]; new_id uuid; st text;
begin
  if uid is null or public.is_anonymous_user() then raise exception 'COMPTE_REQUIS'; end if;
  if public.is_demo_user() then raise exception 'DEMO_LECTURE_SEULE'; end if;
  if (select count(*) from public.classifieds where user_id = uid and created_at > now() - interval '24 hours') >= 5 then raise exception 'ANNONCES_LIMITE_JOUR'; end if;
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
revoke execute on function public.create_classified_v2(text, text, text, text, text, text, int, text, text[], text) from public, anon;
grant execute on function public.create_classified_v2(text, text, text, text, text, text, int, text, text[], text) to authenticated;

create or replace function public.search_classifieds_v2(p_q text default null, p_category text default null, p_region text default null,
  p_kind text default null, p_limit int default 20, p_offset int default 0, p_rental boolean default null)
returns table (id uuid, kind text, category text, title text, body text, region text, city text, budget int, images text[], rent_unit text,
  created_at timestamptz, total_count bigint)
language sql stable security definer set search_path = public, extensions as $$
  with words as (
    select w from unnest(string_to_array(lower(extensions.unaccent('extensions.unaccent'::regdictionary, left(coalesce(p_q, ''), 80))), ' ')) w
    where char_length(w) >= 2)
  select c.id, c.kind, c.category, c.title, left(c.body, 300), c.region, c.city, c.budget, c.images, c.rent_unit, c.created_at, count(*) over ()
  from public.classifieds c
  where c.status = 'published' and c.expires_at > now()
    and (p_category is null or c.category = p_category) and (p_region is null or c.region = p_region) and (p_kind is null or c.kind = p_kind)
    and (p_rental is null or (c.rent_unit is not null) = p_rental)
    and not exists (select 1 from words where position(words.w in c.search_text) = 0)
  order by c.created_at desc
  limit least(greatest(coalesce(p_limit, 20), 1), 50) offset greatest(coalesce(p_offset, 0), 0)
$$;
revoke execute on function public.search_classifieds_v2(text, text, text, text, int, int, boolean) from public;
grant execute on function public.search_classifieds_v2(text, text, text, text, int, int, boolean) to anon, authenticated;

-- ───────────────────────── 4. Données personnelles ─────────────────────────
-- Suppression du compte : annonces supprimées, demandes de location en cours annulées, coordonnées des demandes effacées.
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
  delete from public.classifieds where user_id = uid;
  update public.rental_requests set status = case when status in ('pending', 'accepted') then 'cancelled' else status end,
    phone = '700000000', message = '' where requester_id = uid;
  update public.claim_messages set body = 'Message supprimé à la demande du client.', author_id = null where author_id = uid;
  delete from public.notifications where user_id = uid;
  delete from public.assistant_progress where user_id = uid;
  delete from public.learning_progress where user_id = uid;
  update public.support_tickets set email = 'supprime@shoppy.invalid', message = 'Message supprimé à la demande de l''utilisateur.', user_id = null where user_id = uid;
  update public.profiles set full_name = 'Compte supprimé', phone = null, avatar_url = null, notify_promotions = false where id = uid;
  update auth.users set email = 'supprime-' || uid || '@invalid.local', phone = null, encrypted_password = '',
    email_change = '', phone_change = '', raw_user_meta_data = '{}'::jsonb, banned_until = now() + interval '100 years' where id = uid;
  delete from auth.identities where user_id = uid;
  delete from auth.sessions where user_id = uid;
  delete from auth.refresh_tokens where user_id = uid::text;
end $$;

-- Conservation : annonces 12 mois après expiration, demandes de location terminées 24 mois.
create or replace function public.purge_expired_data() returns jsonb
language plpgsql security definer set search_path = public as $$
declare a int; b int; c int; d int; e int; f int; g int;
begin
  delete from public.rate_hits where window_start < now() - interval '2 days'; get diagnostics a = row_count;
  delete from public.events where created_at < now() - interval '24 months'; get diagnostics b = row_count;
  delete from public.search_log where created_at < now() - interval '24 months'; get diagnostics c = row_count;
  delete from public.photo_search_log where created_at < now() - interval '12 months'; get diagnostics d = row_count;
  delete from public.notifications where read_at is not null and created_at < now() - interval '12 months'; get diagnostics e = row_count;
  delete from public.classifieds where expires_at < now() - interval '12 months'; get diagnostics f = row_count;
  delete from public.rental_requests where status <> 'pending' and updated_at < now() - interval '24 months'; get diagnostics g = row_count;
  return jsonb_build_object('rate_hits', a, 'events', b, 'search_log', c, 'photo_search_log', d, 'notifications', e, 'classifieds', f, 'rental_requests', g);
end $$;
revoke execute on function public.purge_expired_data() from public, anon, authenticated;
