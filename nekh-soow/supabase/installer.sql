-- ============================================================
--  INSTALLATION COMPLÈTE — Arrêt nekh soow (un seul copier-coller)
--  Supabase > projet gounass-luxury > SQL Editor > New query > coller > Run
--  À la fin, un tableau doit afficher « installation_ok = true ».
-- ============================================================

-- =============================================================================
--  Arrêt nekh soow — schéma Supabase (PostgreSQL)
--  Toutes les tables sont préfixées « ns_ » : le script peut être exécuté dans
--  un projet Supabase dédié ou dans un projet existant sans collision.
--  Idempotent : peut être relancé sans perte de données.
--
--  Principes :
--   • Les prix ne viennent JAMAIS du navigateur : ns_place_order relit le
--     catalogue, contrôle le créneau, la capacité et le stock dans une seule
--     transaction verrouillée.
--   • RLS sur toutes les tables. Le public ne lit que le catalogue et les
--     réglages ; il ne voit jamais les commandes des autres (le suivi se fait
--     par un jeton aléatoire non devinable).
--   • Le back-office est réservé aux comptes listés dans ns_admins.
--   • Fuseau horaire : Africa/Dakar (UTC+0, pas d'heure d'été).
-- =============================================================================

create extension if not exists pgcrypto;

-- -----------------------------------------------------------------------------
-- Tables
-- -----------------------------------------------------------------------------

create table if not exists public.ns_settings (
  id               int primary key default 1 check (id = 1),
  shop_name        text not null default 'Arrêt nekh soow',
  tagline          text not null default 'Vos spécialités sénégalaises, prêtes à l''heure que vous choisissez.',
  story            text not null default 'Arrêt nekh soow vous propose les saveurs traditionnelles du Sénégal, préparées chaque jour avec soin à Thiès Mbour 3.',
  phone            text not null default '705704121',
  whatsapp         text not null default '221705704121',
  address          text not null default 'Thiès Mbour 3, Sénégal',
  maps_url         text not null default 'https://www.google.com/maps/search/?api=1&query=Mbour+3+Thi%C3%A8s+S%C3%A9n%C3%A9gal',
  opening_hours    text not null default 'Tous les jours · 10h – 22h',
  announcement     text not null default '',
  accepting_orders boolean not null default true,
  slot_times       text[] not null default array['10:00','11:00','12:00','13:00','16:00','17:00','20:00','21:00'],
  slot_capacity    int not null default 5 check (slot_capacity between 1 and 500),
  lead_minutes     int not null default 30 check (lead_minutes between 0 and 1440),
  days_ahead       int not null default 4 check (days_ahead between 1 and 30),
  closed_weekdays  int[] not null default '{}',          -- 0 = dimanche … 6 = samedi
  updated_at       timestamptz not null default now()
);
insert into public.ns_settings (id) values (1) on conflict (id) do nothing;

create table if not exists public.ns_products (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(name) between 1 and 80),
  description text not null default '' check (char_length(description) <= 400),
  category    text not null default 'AUTRES' check (char_length(category) between 1 and 40),
  emoji       text not null default '🍽️' check (char_length(emoji) <= 16),
  image_url   text check (image_url is null or image_url ~ '^(https://|/|assets/)'),
  popular     boolean not null default false,
  active      boolean not null default true,
  position    int not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.ns_formats (
  id          uuid primary key default gen_random_uuid(),
  product_id  uuid not null references public.ns_products(id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 40),
  price       int  not null check (price between 0 and 10000000),
  stock       int  check (stock is null or stock >= 0),   -- null = illimité
  active      boolean not null default true,
  position    int not null default 0
);
create index if not exists ns_formats_product_idx on public.ns_formats(product_id);

create table if not exists public.ns_closed_dates (
  day    date primary key,
  reason text not null default ''
);

create table if not exists public.ns_closed_slots (
  day  date not null,
  slot text not null check (slot ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  primary key (day, slot)
);

do $$ begin
  create type public.ns_order_status as enum ('nouvelle','confirmee','preparation','prete','recuperee','annulee');
exception when duplicate_object then null; end $$;

create sequence if not exists public.ns_order_seq start 1001;

create table if not exists public.ns_orders (
  id             uuid primary key default gen_random_uuid(),
  number         text not null unique,
  tracking_token uuid not null unique default gen_random_uuid(),
  customer_name  text not null check (char_length(customer_name) between 2 and 80),
  phone          text not null check (phone ~ '^[0-9]{9}$'),
  note           text not null default '' check (char_length(note) <= 500),
  pickup_day     date not null,
  pickup_slot    text not null,
  status         public.ns_order_status not null default 'nouvelle',
  total          int not null check (total >= 0),
  items_count    int not null check (items_count > 0),
  paid           boolean not null default false,
  payment_method text not null default 'retrait' check (payment_method in ('retrait','wave','orange_money','especes')),
  admin_note     text not null default '' check (char_length(admin_note) <= 1000),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index if not exists ns_orders_pickup_idx  on public.ns_orders(pickup_day, pickup_slot);
create index if not exists ns_orders_created_idx on public.ns_orders(created_at desc);
create index if not exists ns_orders_phone_idx   on public.ns_orders(phone);

create table if not exists public.ns_order_items (
  id           bigint generated always as identity primary key,
  order_id     uuid not null references public.ns_orders(id) on delete cascade,
  product_id   uuid references public.ns_products(id) on delete set null,
  format_id    uuid references public.ns_formats(id) on delete set null,
  product_name text not null,
  format_name  text not null,
  unit_price   int  not null check (unit_price >= 0),
  qty          int  not null check (qty between 1 and 99)
);
create index if not exists ns_order_items_order_idx on public.ns_order_items(order_id);

create table if not exists public.ns_order_history (
  id         bigint generated always as identity primary key,
  order_id   uuid not null references public.ns_orders(id) on delete cascade,
  status     public.ns_order_status not null,
  changed_at timestamptz not null default now(),
  changed_by uuid
);
create index if not exists ns_order_history_order_idx on public.ns_order_history(order_id);

create table if not exists public.ns_admins (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- Fonctions utilitaires
-- -----------------------------------------------------------------------------

create or replace function public.ns_is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.ns_admins where user_id = auth.uid());
$$;

create or replace function public.ns_touch() returns trigger
language plpgsql set search_path = public as $$
begin new.updated_at := now(); return new; end $$;

drop trigger if exists ns_products_touch on public.ns_products;
create trigger ns_products_touch before update on public.ns_products for each row execute function public.ns_touch();
drop trigger if exists ns_settings_touch on public.ns_settings;
create trigger ns_settings_touch before update on public.ns_settings for each row execute function public.ns_touch();

-- Normalise un numéro sénégalais : 77 123 45 67, +221771234567, 00221… → 771234567
create or replace function public.ns_normalize_phone(p text) returns text
language plpgsql immutable set search_path = public as $$
declare d text := regexp_replace(coalesce(p,''), '[^0-9]', '', 'g');
begin
  if d like '00221%' then d := substr(d, 6); end if;
  if length(d) = 12 and d like '221%' then d := substr(d, 4); end if;
  if d !~ '^(7[05678]|3[03])[0-9]{7}$' then return null; end if;
  return d;
end $$;

-- Garde-fous sur les commandes modifiées depuis le back-office :
-- montants figés, commande annulée/récupérée définitive, stock restitué à l'annulation.
create or replace function public.ns_orders_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.total <> old.total or new.items_count <> old.items_count or new.number <> old.number
     or new.tracking_token <> old.tracking_token or new.created_at <> old.created_at then
    raise exception 'Les montants et l''identifiant d''une commande ne sont pas modifiables';
  end if;
  if old.status in ('annulee','recuperee') and new.status <> old.status then
    raise exception 'Cette commande est clôturée';
  end if;
  new.updated_at := now();
  if new.status <> old.status then
    insert into public.ns_order_history(order_id, status, changed_by) values (new.id, new.status, auth.uid());
    if new.status = 'annulee' then
      update public.ns_formats f set stock = f.stock + i.qty
        from public.ns_order_items i
       where i.order_id = new.id and i.format_id = f.id and f.stock is not null;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists ns_orders_guard on public.ns_orders;
create trigger ns_orders_guard before update on public.ns_orders for each row execute function public.ns_orders_guard();

-- -----------------------------------------------------------------------------
-- RPC publiques
-- -----------------------------------------------------------------------------

-- Occupation des créneaux (aucune donnée personnelle).
create or replace function public.ns_slot_load(p_from date, p_to date)
returns table(day date, slot text, booked int)
language sql stable security definer set search_path = public as $$
  select pickup_day, pickup_slot, count(*)::int
    from public.ns_orders
   where pickup_day between p_from and least(p_to, p_from + 31)
     and status <> 'annulee'
   group by 1, 2;
$$;

-- Passage de commande : tout est recalculé et vérifié côté base.
create or replace function public.ns_place_order(
  p_name text, p_phone text, p_note text, p_day date, p_slot text,
  p_items jsonb, p_payment text default 'retrait'
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  s        public.ns_settings%rowtype;
  v_phone  text := public.ns_normalize_phone(p_phone);
  v_name   text := btrim(coalesce(p_name,''));
  v_note   text := left(btrim(coalesce(p_note,'')), 500);
  v_now    timestamp := (now() at time zone 'Africa/Dakar');
  v_today  date := v_now::date;
  v_total  int := 0;
  v_count  int := 0;
  v_order  uuid;
  v_number text;
  v_token  uuid;
  it       jsonb;
  f        record;
  v_qty    int;
  v_lines  jsonb := '[]'::jsonb;
begin
  select * into s from public.ns_settings where id = 1;
  if not s.accepting_orders then raise exception 'NS_FERME: Les commandes sont momentanément suspendues'; end if;
  if char_length(v_name) < 2 or char_length(v_name) > 80 then raise exception 'NS_NOM: Indiquez votre nom'; end if;
  if v_phone is null then raise exception 'NS_TEL: Numéro de téléphone sénégalais invalide'; end if;
  if p_payment not in ('retrait','wave','orange_money','especes') then raise exception 'NS_PAIEMENT: Moyen de paiement inconnu'; end if;

  -- Créneau
  if p_day < v_today or p_day >= v_today + s.days_ahead then raise exception 'NS_JOUR: Ce jour n''est pas ouvert à la commande'; end if;
  if extract(dow from p_day)::int = any(s.closed_weekdays) or exists (select 1 from public.ns_closed_dates where day = p_day) then
    raise exception 'NS_JOUR: Nous sommes fermés ce jour-là';
  end if;
  if not (p_slot = any(s.slot_times)) or exists (select 1 from public.ns_closed_slots where day = p_day and slot = p_slot) then
    raise exception 'NS_CRENEAU: Ce créneau n''est pas disponible';
  end if;
  if p_day = v_today and (p_day + p_slot::time) < v_now + make_interval(mins => s.lead_minutes) then
    raise exception 'NS_CRENEAU: Ce créneau est trop proche, choisissez-en un plus tard';
  end if;

  -- Anti-abus : 4 commandes actives max par numéro et par heure
  if (select count(*) from public.ns_orders where phone = v_phone and status <> 'annulee' and created_at > now() - interval '1 hour') >= 4 then
    raise exception 'NS_LIMITE: Trop de commandes récentes avec ce numéro, contactez-nous sur WhatsApp';
  end if;

  -- Capacité du créneau (verrou transactionnel par créneau)
  perform pg_advisory_xact_lock(hashtext('ns_slot:' || p_day || ' ' || p_slot));
  if (select count(*) from public.ns_orders where pickup_day = p_day and pickup_slot = p_slot and status <> 'annulee') >= s.slot_capacity then
    raise exception 'NS_COMPLET: Ce créneau vient d''être complet, choisissez-en un autre';
  end if;

  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 30 then
    raise exception 'NS_PANIER: Votre panier est vide';
  end if;

  -- 1) Relecture du catalogue, verrouillage du stock, calcul du total
  for it in select * from jsonb_array_elements(p_items) loop
    v_qty := (it->>'qty')::int;
    if v_qty is null or v_qty < 1 or v_qty > 99 then raise exception 'NS_QTE: Quantité invalide'; end if;
    select fo.id, fo.name as fname, fo.price, fo.stock, p.id as pid, p.name as pname
      into f
      from public.ns_formats fo join public.ns_products p on p.id = fo.product_id
     where fo.id = (it->>'format_id')::uuid and fo.active and p.active
       for update of fo;
    if not found then raise exception 'NS_PRODUIT: Un produit de votre panier n''est plus disponible'; end if;
    if f.stock is not null then
      if f.stock < v_qty then raise exception 'NS_STOCK: Stock insuffisant pour % (%) : il en reste %', f.pname, f.fname, f.stock; end if;
      update public.ns_formats set stock = stock - v_qty where id = f.id;
    end if;
    v_lines := v_lines || jsonb_build_object('pid', f.pid, 'fid', f.id, 'pname', f.pname, 'fname', f.fname, 'price', f.price, 'qty', v_qty);
    v_total := v_total + f.price * v_qty;
    v_count := v_count + v_qty;
  end loop;

  -- 2) Création de la commande et de ses lignes
  v_number := 'NS-' || to_char(v_today, 'YYMMDD') || '-' || nextval('public.ns_order_seq');
  insert into public.ns_orders(number, customer_name, phone, note, pickup_day, pickup_slot, total, items_count, payment_method)
       values (v_number, v_name, v_phone, v_note, p_day, p_slot, v_total, v_count, p_payment)
    returning id, tracking_token into v_order, v_token;
  insert into public.ns_order_items(order_id, product_id, format_id, product_name, format_name, unit_price, qty)
  select v_order, (l->>'pid')::uuid, (l->>'fid')::uuid, l->>'pname', l->>'fname', (l->>'price')::int, (l->>'qty')::int
    from jsonb_array_elements(v_lines) l;
  insert into public.ns_order_history(order_id, status) values (v_order, 'nouvelle');

  return jsonb_build_object('number', v_number, 'token', v_token, 'total', v_total);
end $$;

-- Suivi d'une commande par son jeton (lien envoyé au client).
create or replace function public.ns_track_order(p_token uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'number', o.number, 'token', o.tracking_token, 'status', o.status,
    'customer_name', o.customer_name, 'pickup_day', o.pickup_day, 'pickup_slot', o.pickup_slot,
    'total', o.total, 'note', o.note, 'paid', o.paid, 'created_at', o.created_at,
    'items', coalesce((select jsonb_agg(jsonb_build_object('product_name', i.product_name, 'format_name', i.format_name,
                         'unit_price', i.unit_price, 'qty', i.qty) order by i.id) from public.ns_order_items i where i.order_id = o.id), '[]'::jsonb),
    'history', coalesce((select jsonb_agg(jsonb_build_object('status', h.status, 'at', h.changed_at) order by h.changed_at)
                         from public.ns_order_history h where h.order_id = o.id), '[]'::jsonb))
  from public.ns_orders o where o.tracking_token = p_token;
$$;

-- Le client peut annuler tant que la commande n'est pas confirmée.
create or replace function public.ns_cancel_order(p_token uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  select id into v_id from public.ns_orders where tracking_token = p_token and status = 'nouvelle' for update;
  if v_id is null then raise exception 'NS_ANNUL: Cette commande ne peut plus être annulée en ligne, contactez-nous'; end if;
  update public.ns_orders set status = 'annulee' where id = v_id;
  return true;
end $$;

-- -----------------------------------------------------------------------------
-- Droits d'exécution
-- -----------------------------------------------------------------------------
revoke all on function public.ns_orders_guard()  from public, anon, authenticated;
revoke all on function public.ns_touch()         from public, anon, authenticated;
grant execute on function public.ns_is_admin()                                     to anon, authenticated;
grant execute on function public.ns_normalize_phone(text)                          to anon, authenticated;
grant execute on function public.ns_slot_load(date, date)                          to anon, authenticated;
grant execute on function public.ns_place_order(text, text, text, date, text, jsonb, text) to anon, authenticated;
grant execute on function public.ns_track_order(uuid)                              to anon, authenticated;
grant execute on function public.ns_cancel_order(uuid)                             to anon, authenticated;

-- Droits sur les tables (filtrés ensuite par les règles RLS ci-dessous)
grant usage on schema public to anon, authenticated;
grant select on public.ns_settings, public.ns_products, public.ns_formats, public.ns_closed_dates, public.ns_closed_slots to anon;
grant select, insert, update, delete on public.ns_settings, public.ns_products, public.ns_formats, public.ns_closed_dates,
  public.ns_closed_slots, public.ns_orders, public.ns_order_items, public.ns_order_history to authenticated;
grant select on public.ns_admins to authenticated;
revoke insert, update, delete on public.ns_settings, public.ns_products, public.ns_formats, public.ns_closed_dates,
  public.ns_closed_slots, public.ns_orders, public.ns_order_items, public.ns_order_history, public.ns_admins from anon;

-- -----------------------------------------------------------------------------
-- Row Level Security
-- -----------------------------------------------------------------------------
alter table public.ns_settings      enable row level security;
alter table public.ns_products      enable row level security;
alter table public.ns_formats       enable row level security;
alter table public.ns_closed_dates  enable row level security;
alter table public.ns_closed_slots  enable row level security;
alter table public.ns_orders        enable row level security;
alter table public.ns_order_items   enable row level security;
alter table public.ns_order_history enable row level security;
alter table public.ns_admins        enable row level security;

do $$ declare t text; begin
  foreach t in array array['ns_settings','ns_products','ns_formats','ns_closed_dates','ns_closed_slots',
                           'ns_orders','ns_order_items','ns_order_history','ns_admins'] loop
    execute format('drop policy if exists ns_admin_all on public.%I', t);
    execute format('create policy ns_admin_all on public.%I for all to authenticated using (public.ns_is_admin()) with check (public.ns_is_admin())', t);
  end loop;
end $$;

drop policy if exists ns_public_read on public.ns_settings;
create policy ns_public_read on public.ns_settings for select to anon, authenticated using (true);
drop policy if exists ns_public_read on public.ns_products;
create policy ns_public_read on public.ns_products for select to anon, authenticated using (active);
drop policy if exists ns_public_read on public.ns_formats;
create policy ns_public_read on public.ns_formats for select to anon, authenticated
  using (active and exists (select 1 from public.ns_products p where p.id = product_id and p.active));
drop policy if exists ns_public_read on public.ns_closed_dates;
create policy ns_public_read on public.ns_closed_dates for select to anon, authenticated using (true);
drop policy if exists ns_public_read on public.ns_closed_slots;
create policy ns_public_read on public.ns_closed_slots for select to anon, authenticated using (true);
drop policy if exists ns_self_read on public.ns_admins;
create policy ns_self_read on public.ns_admins for select to authenticated using (user_id = auth.uid());
-- Les admins ne peuvent pas s'ajouter/retirer depuis le site : seulement en SQL.
drop policy if exists ns_admin_all on public.ns_admins;

-- -----------------------------------------------------------------------------
-- Stockage des photos produits (lecture publique, écriture admin)
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('ns-products', 'ns-products', true, 2097152, array['image/webp','image/jpeg','image/png'])
on conflict (id) do nothing;

drop policy if exists ns_products_admin_write on storage.objects;
create policy ns_products_admin_write on storage.objects for all to authenticated
  using (bucket_id = 'ns-products' and public.ns_is_admin())
  with check (bucket_id = 'ns-products' and public.ns_is_admin());

-- -----------------------------------------------------------------------------
-- Temps réel : le back-office est prévenu instantanément des nouvelles commandes
-- -----------------------------------------------------------------------------
do $$ begin
  alter publication supabase_realtime add table public.ns_orders;
exception when duplicate_object or undefined_object then null; end $$;

-- -----------------------------------------------------------------------------
-- Catalogue de départ (uniquement si vide)
-- -----------------------------------------------------------------------------
do $$
declare pid uuid;
begin
  if exists (select 1 from public.ns_products) then return; end if;

  insert into public.ns_products(name, description, category, emoji, image_url, popular, position)
  values ('Soow Piir', 'Lait caillé de vache sucré, recette traditionnelle, servi bien frais.', 'SOOW', '🥛', 'assets/img/soow-piir.webp', true, 1) returning id into pid;
  insert into public.ns_formats(product_id, name, price, position) values (pid, 'Petit pot', 500, 1), (pid, 'Grand pot', 2000, 2);

  insert into public.ns_products(name, description, category, emoji, image_url, popular, position)
  values ('Thiakry ak Soow', 'Perles de mil nappées de lait caillé sucré et onctueux.', 'THIAKRY', '🍚', 'assets/img/thiakry-ak-soow.webp', true, 2) returning id into pid;
  insert into public.ns_formats(product_id, name, price, position) values (pid, 'Petit pot', 1000, 1), (pid, 'Grand pot', 2000, 2);

  insert into public.ns_products(name, description, category, emoji, image_url, popular, position)
  values ('Thiakry', 'Semoule de mil travaillée à la main, crème légère et raisins secs.', 'THIAKRY', '🍚', 'assets/img/thiakry.webp', true, 3) returning id into pid;
  insert into public.ns_formats(product_id, name, price, position) values (pid, 'Petit pot', 1000, 1), (pid, 'Grand pot', 2000, 2);

  insert into public.ns_products(name, description, category, emoji, image_url, popular, position)
  values ('Ngallakh', 'Bouillie de mil au pain de singe (bouye) et à la pâte d''arachide.', 'NGALLAKH', '🥜', 'assets/img/ngallakh.webp', false, 4) returning id into pid;
  insert into public.ns_formats(product_id, name, price, position) values (pid, 'Gobelet', 700, 1), (pid, 'Grand pot', 2000, 2);

  insert into public.ns_products(name, description, category, emoji, image_url, popular, position)
  values ('Lakh Soow', 'Bouillie de mil sucrée accompagnée de lait caillé.', 'LAKH', '🌾', 'assets/img/lakh-soow.webp', false, 5) returning id into pid;
  insert into public.ns_formats(product_id, name, price, position) values (pid, 'Gobelet', 500, 1), (pid, 'Grand pot', 1500, 2);

  insert into public.ns_products(name, description, category, emoji, image_url, popular, position)
  values ('Yaourt maison', 'Yaourt nature onctueux, fabriqué sur place chaque matin.', 'YAOURT', '🥛', null, true, 6) returning id into pid;
  insert into public.ns_formats(product_id, name, price, position) values (pid, 'Petit pot', 750, 1), (pid, 'Grand pot', 1500, 2);
end $$;

-- -----------------------------------------------------------------------------
-- Donner l'accès au back-office (à exécuter après avoir créé le compte dans
-- Authentication > Users) :
--   insert into public.ns_admins(user_id)
--   select id from auth.users where email = 'votre-email@exemple.com'
--   on conflict do nothing;
-- -----------------------------------------------------------------------------

-- =============================================================================
--  Version 2 : livraison à domicile, comptes clients facultatifs, paiement Wave
-- =============================================================================
alter table public.ns_settings add column if not exists wave_link text not null default '';
alter table public.ns_settings add column if not exists orange_money_link text not null default '';
alter table public.ns_settings add column if not exists delivery_enabled boolean not null default true;
alter table public.ns_settings add column if not exists delivery_info text not null default 'Livraison à domicile : le livreur vous appelle avant d''arriver.';
alter table public.ns_settings add column if not exists delivery_min_order int not null default 0;
update public.ns_settings set wave_link = 'https://pay.wave.com/m/M_sn_Rb6z4J8BYSDP/c/sn/' where id = 1 and wave_link = '';

create table if not exists public.ns_delivery_zones (
  id       uuid primary key default gen_random_uuid(),
  name     text not null check (char_length(name) between 1 and 60),
  fee      int  not null default 0 check (fee between 0 and 100000),
  active   boolean not null default true,
  position int not null default 0
);
insert into public.ns_delivery_zones(name, fee, position)
select * from (values ('Mbour 3 et environs', 500, 1), ('Thiès ville', 1000, 2), ('Périphérie de Thiès', 1500, 3)) v
where not exists (select 1 from public.ns_delivery_zones);

alter table public.ns_orders add column if not exists fulfillment text not null default 'retrait';
alter table public.ns_orders add column if not exists delivery_zone text not null default '';
alter table public.ns_orders add column if not exists delivery_address text not null default '';
alter table public.ns_orders add column if not exists delivery_fee int not null default 0;
alter table public.ns_orders add column if not exists user_id uuid references auth.users(id) on delete set null;
alter table public.ns_orders add column if not exists payment_ref text not null default '';
do $$ begin
  alter table public.ns_orders add constraint ns_orders_fulfillment_chk check (fulfillment in ('retrait','livraison'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.ns_orders add constraint ns_orders_v2_len_chk check (char_length(delivery_address) <= 300 and char_length(payment_ref) <= 100 and delivery_fee >= 0);
exception when duplicate_object then null; end $$;
create index if not exists ns_orders_user_idx on public.ns_orders(user_id);

-- Garde-fou : les frais de livraison sont figés comme le total
create or replace function public.ns_orders_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.total <> old.total or new.items_count <> old.items_count or new.number <> old.number or new.delivery_fee <> old.delivery_fee
     or new.tracking_token <> old.tracking_token or new.created_at <> old.created_at or new.user_id is distinct from old.user_id then
    raise exception 'Les montants et l''identifiant d''une commande ne sont pas modifiables';
  end if;
  if old.status in ('annulee','recuperee') and new.status <> old.status then
    raise exception 'Cette commande est clôturée';
  end if;
  new.updated_at := now();
  if new.status <> old.status then
    insert into public.ns_order_history(order_id, status, changed_by) values (new.id, new.status, auth.uid());
    if new.status = 'annulee' then
      update public.ns_formats f set stock = f.stock + i.qty
        from public.ns_order_items i
       where i.order_id = new.id and i.format_id = f.id and f.stock is not null;
    end if;
  end if;
  return new;
end $$;
revoke all on function public.ns_orders_guard() from public, anon, authenticated;

drop function if exists public.ns_place_order(text, text, text, date, text, jsonb, text);
create or replace function public.ns_place_order(
  p_name text, p_phone text, p_note text, p_day date, p_slot text,
  p_items jsonb, p_payment text default 'retrait',
  p_fulfillment text default 'retrait', p_zone uuid default null, p_address text default ''
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  s        public.ns_settings%rowtype;
  z        public.ns_delivery_zones%rowtype;
  v_phone  text := public.ns_normalize_phone(p_phone);
  v_name   text := btrim(coalesce(p_name,''));
  v_note   text := left(btrim(coalesce(p_note,'')), 500);
  v_addr   text := left(btrim(coalesce(p_address,'')), 300);
  v_now    timestamp := (now() at time zone 'Africa/Dakar');
  v_today  date := v_now::date;
  v_total  int := 0;
  v_count  int := 0;
  v_fee    int := 0;
  v_order  uuid;
  v_number text;
  v_token  uuid;
  it       jsonb;
  f        record;
  v_qty    int;
  v_lines  jsonb := '[]'::jsonb;
begin
  select * into s from public.ns_settings where id = 1;
  if not s.accepting_orders then raise exception 'NS_FERME: Les commandes sont momentanément suspendues'; end if;
  if char_length(v_name) < 2 or char_length(v_name) > 80 then raise exception 'NS_NOM: Indiquez votre nom'; end if;
  if v_phone is null then raise exception 'NS_TEL: Numéro de téléphone sénégalais invalide'; end if;
  if p_payment not in ('retrait','wave','orange_money','especes') then raise exception 'NS_PAIEMENT: Moyen de paiement inconnu'; end if;
  if p_fulfillment not in ('retrait','livraison') then raise exception 'NS_MODE: Mode de récupération inconnu'; end if;
  if p_fulfillment = 'livraison' then
    if not s.delivery_enabled then raise exception 'NS_LIVRAISON: La livraison à domicile est momentanément indisponible'; end if;
    select * into z from public.ns_delivery_zones where id = p_zone and active;
    if not found then raise exception 'NS_ZONE: Choisissez votre zone de livraison'; end if;
    if char_length(v_addr) < 5 then raise exception 'NS_ADRESSE: Indiquez votre adresse de livraison'; end if;
    v_fee := z.fee;
  end if;

  if p_day < v_today or p_day >= v_today + s.days_ahead then raise exception 'NS_JOUR: Ce jour n''est pas ouvert à la commande'; end if;
  if extract(dow from p_day)::int = any(s.closed_weekdays) or exists (select 1 from public.ns_closed_dates where day = p_day) then
    raise exception 'NS_JOUR: Nous sommes fermés ce jour-là';
  end if;
  if not (p_slot = any(s.slot_times)) or exists (select 1 from public.ns_closed_slots where day = p_day and slot = p_slot) then
    raise exception 'NS_CRENEAU: Ce créneau n''est pas disponible';
  end if;
  if p_day = v_today and (p_day + p_slot::time) < v_now + make_interval(mins => s.lead_minutes) then
    raise exception 'NS_CRENEAU: Ce créneau est trop proche, choisissez-en un plus tard';
  end if;

  if (select count(*) from public.ns_orders where phone = v_phone and status <> 'annulee' and created_at > now() - interval '1 hour') >= 4 then
    raise exception 'NS_LIMITE: Trop de commandes récentes avec ce numéro, contactez-nous sur WhatsApp';
  end if;

  perform pg_advisory_xact_lock(hashtext('ns_slot:' || p_day || ' ' || p_slot));
  if (select count(*) from public.ns_orders where pickup_day = p_day and pickup_slot = p_slot and status <> 'annulee') >= s.slot_capacity then
    raise exception 'NS_COMPLET: Ce créneau vient d''être complet, choisissez-en un autre';
  end if;

  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 30 then
    raise exception 'NS_PANIER: Votre panier est vide';
  end if;

  for it in select * from jsonb_array_elements(p_items) loop
    v_qty := (it->>'qty')::int;
    if v_qty is null or v_qty < 1 or v_qty > 99 then raise exception 'NS_QTE: Quantité invalide'; end if;
    select fo.id, fo.name as fname, fo.price, fo.stock, p.id as pid, p.name as pname
      into f
      from public.ns_formats fo join public.ns_products p on p.id = fo.product_id
     where fo.id = (it->>'format_id')::uuid and fo.active and p.active
       for update of fo;
    if not found then raise exception 'NS_PRODUIT: Un produit de votre panier n''est plus disponible'; end if;
    if f.stock is not null then
      if f.stock < v_qty then raise exception 'NS_STOCK: Stock insuffisant pour % (%) : il en reste %', f.pname, f.fname, f.stock; end if;
      update public.ns_formats set stock = stock - v_qty where id = f.id;
    end if;
    v_lines := v_lines || jsonb_build_object('pid', f.pid, 'fid', f.id, 'pname', f.pname, 'fname', f.fname, 'price', f.price, 'qty', v_qty);
    v_total := v_total + f.price * v_qty;
    v_count := v_count + v_qty;
  end loop;

  if p_fulfillment = 'livraison' and v_total < s.delivery_min_order then
    raise exception 'NS_MINIMUM: Commande minimum de % FCFA pour la livraison', s.delivery_min_order;
  end if;

  v_number := 'NS-' || to_char(v_today, 'YYMMDD') || '-' || nextval('public.ns_order_seq');
  insert into public.ns_orders(number, customer_name, phone, note, pickup_day, pickup_slot, total, items_count, payment_method,
                               fulfillment, delivery_zone, delivery_address, delivery_fee, user_id)
       values (v_number, v_name, v_phone, v_note, p_day, p_slot, v_total + v_fee, v_count, p_payment,
               p_fulfillment, coalesce(z.name, ''), case when p_fulfillment = 'livraison' then v_addr else '' end, v_fee, auth.uid())
    returning id, tracking_token into v_order, v_token;
  insert into public.ns_order_items(order_id, product_id, format_id, product_name, format_name, unit_price, qty)
  select v_order, (l->>'pid')::uuid, (l->>'fid')::uuid, l->>'pname', l->>'fname', (l->>'price')::int, (l->>'qty')::int
    from jsonb_array_elements(v_lines) l;
  insert into public.ns_order_history(order_id, status) values (v_order, 'nouvelle');

  return jsonb_build_object('number', v_number, 'token', v_token, 'total', v_total + v_fee);
end $$;
grant execute on function public.ns_place_order(text, text, text, date, text, jsonb, text, text, uuid, text) to anon, authenticated;

create or replace function public.ns_track_order(p_token uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'number', o.number, 'token', o.tracking_token, 'status', o.status,
    'customer_name', o.customer_name, 'pickup_day', o.pickup_day, 'pickup_slot', o.pickup_slot,
    'total', o.total, 'note', o.note, 'paid', o.paid, 'created_at', o.created_at, 'payment_method', o.payment_method,
    'fulfillment', o.fulfillment, 'delivery_zone', o.delivery_zone, 'delivery_address', o.delivery_address, 'delivery_fee', o.delivery_fee,
    'items', coalesce((select jsonb_agg(jsonb_build_object('product_name', i.product_name, 'format_name', i.format_name,
                         'unit_price', i.unit_price, 'qty', i.qty) order by i.id) from public.ns_order_items i where i.order_id = o.id), '[]'::jsonb),
    'history', coalesce((select jsonb_agg(jsonb_build_object('status', h.status, 'at', h.changed_at) order by h.changed_at)
                         from public.ns_order_history h where h.order_id = o.id), '[]'::jsonb))
  from public.ns_orders o where o.tracking_token = p_token;
$$;

-- Zones de livraison : lecture publique des zones actives, gestion admin
alter table public.ns_delivery_zones enable row level security;
grant select on public.ns_delivery_zones to anon;
grant select, insert, update, delete on public.ns_delivery_zones to authenticated;
drop policy if exists ns_admin_all on public.ns_delivery_zones;
create policy ns_admin_all on public.ns_delivery_zones for all to authenticated using (public.ns_is_admin()) with check (public.ns_is_admin());
drop policy if exists ns_public_read on public.ns_delivery_zones;
create policy ns_public_read on public.ns_delivery_zones for select to anon, authenticated using (active);

-- Comptes clients (facultatifs) : chaque client lit uniquement ses propres commandes
drop policy if exists ns_customer_read on public.ns_orders;
create policy ns_customer_read on public.ns_orders for select to authenticated using (user_id = auth.uid());
drop policy if exists ns_customer_read on public.ns_order_items;
create policy ns_customer_read on public.ns_order_items for select to authenticated
  using (exists (select 1 from public.ns_orders o where o.id = order_id and o.user_id = auth.uid()));
drop policy if exists ns_customer_read on public.ns_order_history;
create policy ns_customer_read on public.ns_order_history for select to authenticated
  using (exists (select 1 from public.ns_orders o where o.id = order_id and o.user_id = auth.uid()));

-- Accès au back-office pour le propriétaire
insert into public.ns_admins(user_id)
select id from auth.users where lower(email) = 'msdgounass@gmail.com'
on conflict do nothing;



-- =============================================================================
--  Arrêt nekh soow — Mise à jour « Promotions »
--  Codes promo (pourcentage ou montant), prix barrés sur les produits.
--  À exécuter une fois dans Supabase > SQL Editor (projet gounass-luxury) > Run.
--  Peut être relancé sans risque.
-- =============================================================================

-- Prix barré (prix avant réduction) sur chaque format
alter table public.ns_formats add column if not exists compare_price int;
do $$ begin
  alter table public.ns_formats add constraint ns_formats_compare_chk check (compare_price is null or compare_price >= 0);
exception when duplicate_object then null; end $$;

-- Interrupteur général des codes promo
alter table public.ns_settings add column if not exists promos_enabled boolean not null default true;

-- Codes promo
create table if not exists public.ns_promos (
  id          uuid primary key default gen_random_uuid(),
  code        text not null unique check (code ~ '^[A-Z0-9_-]{3,20}$'),
  kind        text not null default 'percent' check (kind in ('percent','amount')),
  value       int  not null check (value > 0),
  min_order   int  not null default 0 check (min_order >= 0),
  max_uses    int  check (max_uses is null or max_uses > 0),
  used_count  int  not null default 0 check (used_count >= 0),
  starts_on   date,
  ends_on     date,
  active      boolean not null default true,
  description text not null default '' check (char_length(description) <= 200),
  created_at  timestamptz not null default now(),
  check (kind <> 'percent' or value <= 100)
);

-- Commandes : code utilisé et montant de la remise
alter table public.ns_orders add column if not exists promo_code text not null default '';
alter table public.ns_orders add column if not exists discount int not null default 0;
do $$ begin
  alter table public.ns_orders add constraint ns_orders_discount_chk check (discount >= 0);
exception when duplicate_object then null; end $$;

-- Calcul d'une remise (utilisé par la commande et par l'aperçu)
create or replace function public.ns_promo_discount(p_code text, p_subtotal int, p_lock boolean default false)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  pr public.ns_promos%rowtype;
  v_code text := upper(btrim(coalesce(p_code, '')));
  v_today date := (now() at time zone 'Africa/Dakar')::date;
  v_disc int;
begin
  if v_code = '' then return jsonb_build_object('ok', false, 'message', 'Saisissez un code'); end if;
  if not coalesce((select promos_enabled from public.ns_settings where id = 1), true) then
    return jsonb_build_object('ok', false, 'message', 'Les codes promo ne sont pas disponibles en ce moment');
  end if;
  if p_lock then
    select * into pr from public.ns_promos where code = v_code for update;
  else
    select * into pr from public.ns_promos where code = v_code;
  end if;
  if not found or not pr.active then return jsonb_build_object('ok', false, 'message', 'Ce code promo n''existe pas ou n''est plus actif'); end if;
  if pr.starts_on is not null and v_today < pr.starts_on then return jsonb_build_object('ok', false, 'message', 'Ce code promo n''est pas encore valable'); end if;
  if pr.ends_on is not null and v_today > pr.ends_on then return jsonb_build_object('ok', false, 'message', 'Ce code promo a expiré'); end if;
  if pr.max_uses is not null and pr.used_count >= pr.max_uses then return jsonb_build_object('ok', false, 'message', 'Ce code promo a atteint sa limite d''utilisation'); end if;
  if p_subtotal < pr.min_order then
    return jsonb_build_object('ok', false, 'message', format('Ce code est valable dès %s FCFA d''achat', regexp_replace(pr.min_order::text, '(\d)(?=(\d{3})+$)', '\1 ', 'g')));
  end if;
  v_disc := case when pr.kind = 'percent' then floor(p_subtotal * pr.value / 100.0)::int else least(pr.value, p_subtotal) end;
  return jsonb_build_object('ok', true, 'code', pr.code, 'discount', v_disc, 'kind', pr.kind, 'value', pr.value,
    'label', case when pr.kind = 'percent' then '-' || pr.value || ' %' else '-' || regexp_replace(pr.value::text, '(\d)(?=(\d{3})+$)', '\1 ', 'g') || ' FCFA' end);
end $$;

-- Aperçu public (bouton « Appliquer ») : ne révèle que le résultat pour le code saisi
create or replace function public.ns_check_promo(p_code text, p_subtotal int)
returns jsonb
language sql stable security definer set search_path = public as $$
  select public.ns_promo_discount(p_code, greatest(coalesce(p_subtotal, 0), 0), false);
$$;

-- Garde-fou : remise figée, code rendu disponible si la commande est annulée
create or replace function public.ns_orders_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.total <> old.total or new.items_count <> old.items_count or new.number <> old.number or new.delivery_fee <> old.delivery_fee
     or new.discount <> old.discount or new.promo_code <> old.promo_code
     or new.tracking_token <> old.tracking_token or new.created_at <> old.created_at or new.user_id is distinct from old.user_id then
    raise exception 'Les montants et l''identifiant d''une commande ne sont pas modifiables';
  end if;
  if old.status in ('annulee','recuperee') and new.status <> old.status then
    raise exception 'Cette commande est clôturée';
  end if;
  new.updated_at := now();
  if new.status <> old.status then
    insert into public.ns_order_history(order_id, status, changed_by) values (new.id, new.status, auth.uid());
    if new.status = 'annulee' then
      update public.ns_formats f set stock = f.stock + i.qty
        from public.ns_order_items i
       where i.order_id = new.id and i.format_id = f.id and f.stock is not null;
      if new.promo_code <> '' then
        update public.ns_promos set used_count = greatest(0, used_count - 1) where code = new.promo_code;
      end if;
    end if;
  end if;
  return new;
end $$;
revoke all on function public.ns_orders_guard() from public, anon, authenticated;

-- Passage de commande avec code promo
drop function if exists public.ns_place_order(text, text, text, date, text, jsonb, text, text, uuid, text);
create or replace function public.ns_place_order(
  p_name text, p_phone text, p_note text, p_day date, p_slot text,
  p_items jsonb, p_payment text default 'retrait',
  p_fulfillment text default 'retrait', p_zone uuid default null, p_address text default '',
  p_promo text default ''
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  s public.ns_settings%rowtype;
  z public.ns_delivery_zones%rowtype;
  v_phone text := public.ns_normalize_phone(p_phone);
  v_name text := btrim(coalesce(p_name,''));
  v_note text := left(btrim(coalesce(p_note,'')), 500);
  v_addr text := left(btrim(coalesce(p_address,'')), 300);
  v_now timestamp := (now() at time zone 'Africa/Dakar');
  v_today date := v_now::date;
  v_total int := 0; v_count int := 0; v_fee int := 0; v_disc int := 0; v_code text := '';
  v_order uuid; v_number text; v_token uuid;
  it jsonb; f record; v_qty int; v_promo jsonb;
  v_lines jsonb := '[]'::jsonb;
begin
  select * into s from public.ns_settings where id = 1;
  if not s.accepting_orders then raise exception 'NS_FERME: Les commandes sont momentanément suspendues'; end if;
  if char_length(v_name) < 2 or char_length(v_name) > 80 then raise exception 'NS_NOM: Indiquez votre nom'; end if;
  if v_phone is null then raise exception 'NS_TEL: Numéro de téléphone sénégalais invalide'; end if;
  if p_payment not in ('retrait','wave','orange_money','especes') then raise exception 'NS_PAIEMENT: Moyen de paiement inconnu'; end if;
  if p_fulfillment not in ('retrait','livraison') then raise exception 'NS_MODE: Mode de récupération inconnu'; end if;
  if p_fulfillment = 'livraison' then
    if not s.delivery_enabled then raise exception 'NS_LIVRAISON: La livraison à domicile est momentanément indisponible'; end if;
    select * into z from public.ns_delivery_zones where id = p_zone and active;
    if not found then raise exception 'NS_ZONE: Choisissez votre zone de livraison'; end if;
    if char_length(v_addr) < 5 then raise exception 'NS_ADRESSE: Indiquez votre adresse de livraison'; end if;
    v_fee := z.fee;
  end if;
  if p_day < v_today or p_day >= v_today + s.days_ahead then raise exception 'NS_JOUR: Ce jour n''est pas ouvert à la commande'; end if;
  if extract(dow from p_day)::int = any(s.closed_weekdays) or exists (select 1 from public.ns_closed_dates where day = p_day) then
    raise exception 'NS_JOUR: Nous sommes fermés ce jour-là';
  end if;
  if not (p_slot = any(s.slot_times)) or exists (select 1 from public.ns_closed_slots where day = p_day and slot = p_slot) then
    raise exception 'NS_CRENEAU: Ce créneau n''est pas disponible';
  end if;
  if p_day = v_today and (p_day + p_slot::time) < v_now + make_interval(mins => s.lead_minutes) then
    raise exception 'NS_CRENEAU: Ce créneau est trop proche, choisissez-en un plus tard';
  end if;
  if (select count(*) from public.ns_orders where phone = v_phone and status <> 'annulee' and created_at > now() - interval '1 hour') >= 4 then
    raise exception 'NS_LIMITE: Trop de commandes récentes avec ce numéro, contactez-nous sur WhatsApp';
  end if;
  perform pg_advisory_xact_lock(hashtext('ns_slot:' || p_day || ' ' || p_slot));
  if (select count(*) from public.ns_orders where pickup_day = p_day and pickup_slot = p_slot and status <> 'annulee') >= s.slot_capacity then
    raise exception 'NS_COMPLET: Ce créneau vient d''être complet, choisissez-en un autre';
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 30 then
    raise exception 'NS_PANIER: Votre panier est vide';
  end if;
  for it in select * from jsonb_array_elements(p_items) loop
    v_qty := (it->>'qty')::int;
    if v_qty is null or v_qty < 1 or v_qty > 99 then raise exception 'NS_QTE: Quantité invalide'; end if;
    select fo.id, fo.name as fname, fo.price, fo.stock, p.id as pid, p.name as pname into f
      from public.ns_formats fo join public.ns_products p on p.id = fo.product_id
     where fo.id = (it->>'format_id')::uuid and fo.active and p.active
       for update of fo;
    if not found then raise exception 'NS_PRODUIT: Un produit de votre panier n''est plus disponible'; end if;
    if f.stock is not null then
      if f.stock < v_qty then raise exception 'NS_STOCK: Stock insuffisant pour % (%) : il en reste %', f.pname, f.fname, f.stock; end if;
      update public.ns_formats set stock = stock - v_qty where id = f.id;
    end if;
    v_lines := v_lines || jsonb_build_object('pid', f.pid, 'fid', f.id, 'pname', f.pname, 'fname', f.fname, 'price', f.price, 'qty', v_qty);
    v_total := v_total + f.price * v_qty;
    v_count := v_count + v_qty;
  end loop;
  if p_fulfillment = 'livraison' and v_total < s.delivery_min_order then
    raise exception 'NS_MINIMUM: Commande minimum de % FCFA pour la livraison', s.delivery_min_order;
  end if;
  if btrim(coalesce(p_promo, '')) <> '' then
    v_promo := public.ns_promo_discount(p_promo, v_total, true);
    if not (v_promo->>'ok')::boolean then raise exception 'NS_PROMO: %', v_promo->>'message'; end if;
    v_disc := (v_promo->>'discount')::int; v_code := v_promo->>'code';
    update public.ns_promos set used_count = used_count + 1 where code = v_code;
  end if;
  v_number := 'NS-' || to_char(v_today, 'YYMMDD') || '-' || nextval('public.ns_order_seq');
  insert into public.ns_orders(number, customer_name, phone, note, pickup_day, pickup_slot, total, items_count, payment_method,
                               fulfillment, delivery_zone, delivery_address, delivery_fee, user_id, promo_code, discount)
       values (v_number, v_name, v_phone, v_note, p_day, p_slot, v_total - v_disc + v_fee, v_count, p_payment,
               p_fulfillment, coalesce(z.name, ''), case when p_fulfillment = 'livraison' then v_addr else '' end, v_fee, auth.uid(), v_code, v_disc)
    returning id, tracking_token into v_order, v_token;
  insert into public.ns_order_items(order_id, product_id, format_id, product_name, format_name, unit_price, qty)
  select v_order, (l->>'pid')::uuid, (l->>'fid')::uuid, l->>'pname', l->>'fname', (l->>'price')::int, (l->>'qty')::int
    from jsonb_array_elements(v_lines) l;
  insert into public.ns_order_history(order_id, status) values (v_order, 'nouvelle');
  return jsonb_build_object('number', v_number, 'token', v_token, 'total', v_total - v_disc + v_fee, 'discount', v_disc);
end $$;

create or replace function public.ns_track_order(p_token uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'number', o.number, 'token', o.tracking_token, 'status', o.status,
    'customer_name', o.customer_name, 'pickup_day', o.pickup_day, 'pickup_slot', o.pickup_slot,
    'total', o.total, 'note', o.note, 'paid', o.paid, 'created_at', o.created_at, 'payment_method', o.payment_method,
    'fulfillment', o.fulfillment, 'delivery_zone', o.delivery_zone, 'delivery_address', o.delivery_address, 'delivery_fee', o.delivery_fee,
    'promo_code', o.promo_code, 'discount', o.discount,
    'items', coalesce((select jsonb_agg(jsonb_build_object('product_name', i.product_name, 'format_name', i.format_name,
                         'unit_price', i.unit_price, 'qty', i.qty) order by i.id) from public.ns_order_items i where i.order_id = o.id), '[]'::jsonb),
    'history', coalesce((select jsonb_agg(jsonb_build_object('status', h.status, 'at', h.changed_at) order by h.changed_at)
                         from public.ns_order_history h where h.order_id = o.id), '[]'::jsonb))
  from public.ns_orders o where o.tracking_token = p_token;
$$;

-- Droits
revoke all on function public.ns_promo_discount(text, int, boolean) from public, anon, authenticated;
grant execute on function public.ns_check_promo(text, int) to anon, authenticated;
grant execute on function public.ns_place_order(text, text, text, date, text, jsonb, text, text, uuid, text, text) to anon, authenticated;
grant execute on function public.ns_track_order(uuid) to anon, authenticated;

alter table public.ns_promos enable row level security;
revoke all on public.ns_promos from anon;
grant select, insert, update, delete on public.ns_promos to authenticated;
drop policy if exists ns_admin_all on public.ns_promos;
create policy ns_admin_all on public.ns_promos for all to authenticated using (public.ns_is_admin()) with check (public.ns_is_admin());

-- Exemple de code (désactivé) pour montrer le fonctionnement
insert into public.ns_promos(code, kind, value, min_order, description, active)
values ('BIENVENUE10', 'percent', 10, 2000, 'Bienvenue : -10 % dès 2 000 FCFA', false)
on conflict (code) do nothing;


-- Arrêt nekh soow — Mise à jour v4 : fidélité, visites, horaires automatiques. Relançable sans risque.

alter table public.ns_settings add column if not exists auto_hours boolean not null default false;
alter table public.ns_settings add column if not exists hours jsonb not null default
  '{"0":["10:00","22:00"],"1":["10:00","22:00"],"2":["10:00","22:00"],"3":["10:00","22:00"],"4":["10:00","22:00"],"5":["10:00","22:00"],"6":["10:00","22:00"]}';
alter table public.ns_settings add column if not exists loyalty_enabled boolean not null default true;
alter table public.ns_settings add column if not exists loyalty_rate int not null default 100;

create table if not exists public.ns_rewards (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  cost int not null check (cost > 0),
  active boolean not null default true,
  position int not null default 0
);
insert into public.ns_rewards(name, cost, position)
select * from (values ('Petit pot de Soow Piir offert', 50, 1), ('Grand pot au choix offert', 150, 2)) v
where not exists (select 1 from public.ns_rewards);

create table if not exists public.ns_redemptions (
  id uuid primary key default gen_random_uuid(),
  phone text not null check (phone ~ '^[0-9]{9}$'),
  reward_name text not null,
  cost int not null check (cost > 0),
  created_at timestamptz not null default now(),
  created_by uuid
);
create index if not exists ns_redemptions_phone_idx on public.ns_redemptions(phone);

create table if not exists public.ns_visits (
  day date not null,
  visitor uuid not null,
  user_id uuid,
  hits int not null default 1,
  first_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  primary key (day, visitor)
);

-- Ouverture selon les horaires automatiques (heure de Dakar)
create or replace function public.ns_open_state() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare s public.ns_settings%rowtype; v_now timestamp := now() at time zone 'Africa/Dakar'; h jsonb; t text := to_char(v_now, 'HH24:MI');
begin
  select * into s from public.ns_settings where id = 1;
  if not s.auto_hours then return jsonb_build_object('open', true); end if;
  h := s.hours -> extract(dow from v_now)::int::text;
  if h is null or jsonb_typeof(h) <> 'array' then return jsonb_build_object('open', false); end if;
  return jsonb_build_object('open', t >= (h->>0) and t < (h->>1), 'opens', h->>0, 'closes', h->>1);
end $$;

create or replace function public.ns_orders_hours_check() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not (public.ns_open_state()->>'open')::boolean then
    raise exception 'NS_FERME: La boutique est fermée en ce moment, revenez pendant nos horaires d''ouverture';
  end if;
  return new;
end $$;
drop trigger if exists ns_orders_hours_check on public.ns_orders;
create trigger ns_orders_hours_check before insert on public.ns_orders for each row execute function public.ns_orders_hours_check();

-- Fidélité : points gagnés sur les commandes récupérées (1 point par tranche de loyalty_rate FCFA)
create or replace function public.ns_loyalty(p_phone text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_phone text := public.ns_normalize_phone(p_phone); v_rate int; v_earned int; v_spent int; v_orders int;
begin
  if v_phone is null then return jsonb_build_object('ok', false, 'message', 'Numéro de téléphone invalide'); end if;
  select greatest(loyalty_rate, 1) into v_rate from public.ns_settings where id = 1;
  select coalesce(sum(floor(total / v_rate::numeric)), 0)::int, count(*) into v_earned, v_orders
    from public.ns_orders where phone = v_phone and status = 'recuperee';
  select coalesce(sum(cost), 0)::int into v_spent from public.ns_redemptions where phone = v_phone;
  return jsonb_build_object('ok', true, 'phone', v_phone, 'earned', v_earned, 'spent', v_spent, 'points', v_earned - v_spent,
    'orders', v_orders, 'rate', v_rate,
    'rewards', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'cost', cost) order by cost) from public.ns_rewards where active), '[]'::jsonb),
    'history', coalesce((select jsonb_agg(jsonb_build_object('reward', reward_name, 'cost', cost, 'at', created_at) order by created_at desc) from public.ns_redemptions where phone = v_phone), '[]'::jsonb));
end $$;

-- Remise d'un cadeau (back-office uniquement)
create or replace function public.ns_redeem(p_phone text, p_reward uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_phone text := public.ns_normalize_phone(p_phone); r public.ns_rewards%rowtype; v_pts int;
begin
  if not public.ns_is_admin() then raise exception 'NS_AUTH: Réservé au back-office'; end if;
  select * into r from public.ns_rewards where id = p_reward and active;
  if not found then raise exception 'NS_CADEAU: Cadeau introuvable'; end if;
  perform pg_advisory_xact_lock(hashtext('ns_loyalty:' || v_phone));
  v_pts := (public.ns_loyalty(v_phone)->>'points')::int;
  if v_pts < r.cost then raise exception 'NS_POINTS: Points insuffisants (% sur %)', v_pts, r.cost; end if;
  insert into public.ns_redemptions(phone, reward_name, cost, created_by) values (v_phone, r.name, r.cost, auth.uid());
  return public.ns_loyalty(v_phone);
end $$;

-- Visites (un enregistrement par visiteur et par jour)
create or replace function public.ns_track_visit(p_visitor uuid) returns void
language sql security definer set search_path = public as $$
  insert into public.ns_visits(day, visitor, user_id) values ((now() at time zone 'Africa/Dakar')::date, p_visitor, auth.uid())
  on conflict (day, visitor) do update set hits = least(public.ns_visits.hits + 1, 10000), last_at = now(),
    user_id = coalesce(excluded.user_id, public.ns_visits.user_id);
$$;

revoke all on function public.ns_orders_hours_check() from public, anon, authenticated;
grant execute on function public.ns_open_state() to anon, authenticated;
grant execute on function public.ns_loyalty(text) to anon, authenticated;
grant execute on function public.ns_redeem(text, uuid) to authenticated;
grant execute on function public.ns_track_visit(uuid) to anon, authenticated;

alter table public.ns_rewards enable row level security;
alter table public.ns_redemptions enable row level security;
alter table public.ns_visits enable row level security;
grant select on public.ns_rewards to anon;
grant select, insert, update, delete on public.ns_rewards, public.ns_redemptions, public.ns_visits to authenticated;
revoke insert, update, delete on public.ns_rewards, public.ns_redemptions, public.ns_visits from anon;
revoke select on public.ns_redemptions, public.ns_visits from anon;
do $$ declare t text; begin
  foreach t in array array['ns_rewards','ns_redemptions','ns_visits'] loop
    execute format('drop policy if exists ns_admin_all on public.%I', t);
    execute format('create policy ns_admin_all on public.%I for all to authenticated using (public.ns_is_admin()) with check (public.ns_is_admin())', t);
  end loop;
end $$;
drop policy if exists ns_public_read on public.ns_rewards;
create policy ns_public_read on public.ns_rewards for select to anon, authenticated using (active);



select (select count(*) from public.ns_products) as produits, (select count(*) from public.ns_delivery_zones) as zones,
       (select count(*) from public.ns_admins) as administrateurs, (select count(*) from public.ns_products) > 0 as installation_ok;

-- Arrêt nekh soow — Guichet : file d'attente virtuelle en boutique. Relançable sans risque.

alter table public.ns_settings add column if not exists queue_enabled boolean not null default true;
alter table public.ns_settings add column if not exists queue_minutes int not null default 3;

create table if not exists public.ns_queue (
  id uuid primary key default gen_random_uuid(),
  token uuid not null unique default gen_random_uuid(),
  day date not null default (now() at time zone 'Africa/Dakar')::date,
  number int not null,
  name text not null check (char_length(name) between 1 and 40),
  phone text check (phone is null or phone ~ '^[0-9]{9}$'),
  status text not null default 'attente' check (status in ('attente', 'appele', 'servi', 'absent', 'annule')),
  created_at timestamptz not null default now(),
  called_at timestamptz,
  done_at timestamptz,
  unique (day, number)
);
create index if not exists ns_queue_day_idx on public.ns_queue(day, status, number);

-- État d'un ticket (client) : rang, personnes devant, numéro appelé
create or replace function public.ns_queue_ticket(p_token uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare q public.ns_queue%rowtype; v_ahead int; v_wait int; v_serving int; v_min int;
begin
  select * into q from public.ns_queue where token = p_token;
  if not found then return null; end if;
  select queue_minutes into v_min from public.ns_settings where id = 1;
  select count(*) into v_ahead from public.ns_queue where day = q.day and status = 'attente' and number < q.number;
  select count(*) into v_wait from public.ns_queue where day = q.day and status = 'attente';
  select number into v_serving from public.ns_queue where day = q.day and called_at is not null order by called_at desc limit 1;
  return jsonb_build_object('token', q.token, 'number', q.number, 'name', q.name, 'status', q.status, 'day', q.day,
    'ahead', case when q.status = 'attente' then v_ahead else 0 end, 'waiting', v_wait, 'serving', v_serving,
    'minutes', greatest(v_min, 1), 'created_at', q.created_at, 'called_at', q.called_at);
end $$;

-- Tableau public : numéro appelé et nombre de personnes en attente aujourd'hui
create or replace function public.ns_queue_board() returns jsonb
language sql stable security definer set search_path = public as $$
  with t as (select * from public.ns_queue where day = (now() at time zone 'Africa/Dakar')::date)
  select jsonb_build_object(
    'enabled', (select queue_enabled from public.ns_settings where id = 1),
    'minutes', (select greatest(queue_minutes, 1) from public.ns_settings where id = 1),
    'waiting', (select count(*) from t where status = 'attente'),
    'serving', (select number from t where called_at is not null order by called_at desc limit 1));
$$;

-- Prendre un ticket (un seul ticket actif par numéro de téléphone et par jour)
create or replace function public.ns_queue_take(p_name text, p_phone text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_day date := (now() at time zone 'Africa/Dakar')::date; v_name text := btrim(coalesce(p_name, '')); v_phone text; v_tok uuid; v_n int;
begin
  if not (select queue_enabled from public.ns_settings where id = 1) and not public.ns_is_admin() then
    raise exception 'NS_GUICHET: Le guichet en ligne est fermé pour le moment';
  end if;
  if not public.ns_is_admin() and not (public.ns_open_state()->>'open')::boolean then
    raise exception 'NS_FERME: La boutique est fermée en ce moment, revenez pendant nos horaires d''ouverture';
  end if;
  if char_length(v_name) < 2 then raise exception 'NS_NOM: Indiquez votre prénom'; end if;
  v_name := left(v_name, 40);
  if coalesce(btrim(p_phone), '') <> '' then
    v_phone := public.ns_normalize_phone(p_phone);
    if v_phone is null then raise exception 'NS_TEL: Numéro de téléphone invalide'; end if;
  end if;
  perform pg_advisory_xact_lock(hashtext('ns_queue:' || v_day));
  if v_phone is not null then
    select token into v_tok from public.ns_queue where day = v_day and phone = v_phone and status in ('attente', 'appele') limit 1;
    if found then return public.ns_queue_ticket(v_tok); end if;
  end if;
  if (select count(*) from public.ns_queue where day = v_day and status = 'attente') >= 300 then
    raise exception 'NS_PLEIN: La file d''attente est complète, réessayez dans quelques minutes';
  end if;
  select coalesce(max(number), 0) + 1 into v_n from public.ns_queue where day = v_day;
  insert into public.ns_queue(day, number, name, phone) values (v_day, v_n, v_name, v_phone) returning token into v_tok;
  return public.ns_queue_ticket(v_tok);
end $$;

-- Le client quitte la file
create or replace function public.ns_queue_cancel(p_token uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  update public.ns_queue set status = 'annule', done_at = now() where token = p_token and status = 'attente';
  return public.ns_queue_ticket(p_token);
end $$;

-- Back-office : servir le client appelé et appeler le suivant
create or replace function public.ns_queue_next() returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_day date := (now() at time zone 'Africa/Dakar')::date; v_id uuid;
begin
  if not public.ns_is_admin() then raise exception 'NS_AUTH: Réservé au back-office'; end if;
  perform pg_advisory_xact_lock(hashtext('ns_queue:' || v_day));
  update public.ns_queue set status = 'servi', done_at = now() where day = v_day and status = 'appele';
  select id into v_id from public.ns_queue where day = v_day and status = 'attente' order by number limit 1;
  if v_id is null then return null; end if;
  update public.ns_queue set status = 'appele', called_at = now() where id = v_id;
  return (select to_jsonb(q) - 'token' from public.ns_queue q where id = v_id);
end $$;

grant execute on function public.ns_queue_ticket(uuid), public.ns_queue_board(), public.ns_queue_take(text, text), public.ns_queue_cancel(uuid) to anon, authenticated;
grant execute on function public.ns_queue_next() to authenticated;

alter table public.ns_queue enable row level security;
revoke all on public.ns_queue from anon;
grant select, insert, update, delete on public.ns_queue to authenticated;
drop policy if exists ns_admin_all on public.ns_queue;
create policy ns_admin_all on public.ns_queue for all to authenticated using (public.ns_is_admin()) with check (public.ns_is_admin());

select 'guichet installé' as etat;

-- Guichet v2 : commande jointe au ticket (préparée avant le passage au guichet)
alter table public.ns_queue add column if not exists items jsonb not null default '[]';
alter table public.ns_queue add column if not exists total int not null default 0;

-- Construit les lignes à partir des formats en base (prix fixés par le serveur)
create or replace function public.ns_queue_lines(p_items jsonb) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare it jsonb; f record; v_qty int; v_lines jsonb := '[]'; v_total int := 0;
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' then return jsonb_build_object('items', '[]'::jsonb, 'total', 0); end if;
  if jsonb_array_length(p_items) > 30 then raise exception 'NS_PANIER: Trop de produits dans la commande'; end if;
  for it in select * from jsonb_array_elements(p_items) loop
    v_qty := least(greatest(coalesce((it->>'qty')::int, 0), 0), 99);
    continue when v_qty = 0;
    select fo.id, fo.name as fname, fo.price, p.name as pname into f
      from public.ns_formats fo join public.ns_products p on p.id = fo.product_id
      where fo.id = (it->>'format_id')::uuid and fo.active and p.active;
    if not found then raise exception 'NS_PRODUIT: Un produit n''est plus disponible, mettez à jour votre panier'; end if;
    v_lines := v_lines || jsonb_build_object('format_id', f.id, 'product', f.pname, 'format', f.fname, 'price', f.price, 'qty', v_qty);
    v_total := v_total + f.price * v_qty;
  end loop;
  return jsonb_build_object('items', v_lines, 'total', v_total);
end $$;

create or replace function public.ns_queue_ticket(p_token uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare q public.ns_queue%rowtype; v_ahead int; v_wait int; v_serving int; v_min int;
begin
  select * into q from public.ns_queue where token = p_token;
  if not found then return null; end if;
  select queue_minutes into v_min from public.ns_settings where id = 1;
  select count(*) into v_ahead from public.ns_queue where day = q.day and status = 'attente' and number < q.number;
  select count(*) into v_wait from public.ns_queue where day = q.day and status = 'attente';
  select number into v_serving from public.ns_queue where day = q.day and called_at is not null order by called_at desc limit 1;
  return jsonb_build_object('token', q.token, 'number', q.number, 'name', q.name, 'status', q.status, 'day', q.day,
    'ahead', case when q.status = 'attente' then v_ahead else 0 end, 'waiting', v_wait, 'serving', v_serving,
    'minutes', greatest(v_min, 1), 'created_at', q.created_at, 'called_at', q.called_at, 'items', q.items, 'total', q.total);
end $$;

drop function if exists public.ns_queue_take(text, text);
create or replace function public.ns_queue_take(p_name text, p_phone text default null, p_items jsonb default '[]') returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_day date := (now() at time zone 'Africa/Dakar')::date; v_name text := btrim(coalesce(p_name, '')); v_phone text; v_tok uuid; v_n int; v_l jsonb;
begin
  if not (select queue_enabled from public.ns_settings where id = 1) and not public.ns_is_admin() then
    raise exception 'NS_GUICHET: Le guichet en ligne est fermé pour le moment';
  end if;
  if not public.ns_is_admin() and not (public.ns_open_state()->>'open')::boolean then
    raise exception 'NS_FERME: La boutique est fermée en ce moment, revenez pendant nos horaires d''ouverture';
  end if;
  if char_length(v_name) < 2 then raise exception 'NS_NOM: Indiquez votre prénom'; end if;
  v_name := left(v_name, 40);
  if coalesce(btrim(p_phone), '') <> '' then
    v_phone := public.ns_normalize_phone(p_phone);
    if v_phone is null then raise exception 'NS_TEL: Numéro de téléphone invalide'; end if;
  end if;
  v_l := public.ns_queue_lines(p_items);
  perform pg_advisory_xact_lock(hashtext('ns_queue:' || v_day));
  if v_phone is not null then
    select token into v_tok from public.ns_queue where day = v_day and phone = v_phone and status in ('attente', 'appele') limit 1;
    if found then
      if jsonb_array_length(v_l->'items') > 0 then update public.ns_queue set items = v_l->'items', total = (v_l->>'total')::int where token = v_tok; end if;
      return public.ns_queue_ticket(v_tok);
    end if;
  end if;
  if (select count(*) from public.ns_queue where day = v_day and status = 'attente') >= 300 then
    raise exception 'NS_PLEIN: La file d''attente est complète, réessayez dans quelques minutes';
  end if;
  select coalesce(max(number), 0) + 1 into v_n from public.ns_queue where day = v_day;
  insert into public.ns_queue(day, number, name, phone, items, total) values (v_day, v_n, v_name, v_phone, v_l->'items', (v_l->>'total')::int) returning token into v_tok;
  return public.ns_queue_ticket(v_tok);
end $$;

-- Le client ajoute ou modifie sa commande tant qu'il n'est pas servi
create or replace function public.ns_queue_set_items(p_token uuid, p_items jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_l jsonb := public.ns_queue_lines(p_items);
begin
  update public.ns_queue set items = v_l->'items', total = (v_l->>'total')::int where token = p_token and status in ('attente', 'appele');
  if not found then raise exception 'NS_TICKET: Ce ticket est terminé, prenez un nouveau ticket'; end if;
  return public.ns_queue_ticket(p_token);
end $$;

revoke all on function public.ns_queue_lines(jsonb) from public, anon, authenticated;
grant execute on function public.ns_queue_ticket(uuid), public.ns_queue_take(text, text, jsonb), public.ns_queue_set_items(uuid, jsonb) to anon, authenticated;

select 'guichet v2 installé' as etat;
