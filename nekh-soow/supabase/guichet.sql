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
