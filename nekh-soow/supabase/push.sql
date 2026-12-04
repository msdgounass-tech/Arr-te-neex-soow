-- Notifications push : abonnés, clés VAPID (lisibles seulement par le serveur), historique des envois
create table if not exists public.ns_push_subs (
  id bigint generated always as identity primary key,
  endpoint text not null unique check (endpoint ~ '^https://' and length(endpoint) < 1000),
  p256dh text not null check (length(p256dh) < 200),
  auth text not null check (length(auth) < 100),
  created_at timestamptz not null default now()
);
create table if not exists public.ns_push_config (id int primary key default 1 check (id = 1), public_key text not null, private_key text not null);
create table if not exists public.ns_push_log (
  id bigint generated always as identity primary key,
  title text not null, body text not null, url text, sent int not null default 0, failed int not null default 0,
  created_at timestamptz not null default now()
);
alter table public.ns_push_subs enable row level security;
alter table public.ns_push_config enable row level security;
alter table public.ns_push_log enable row level security;
revoke all on public.ns_push_subs, public.ns_push_config, public.ns_push_log from anon, authenticated;
grant select on public.ns_push_log to authenticated;
drop policy if exists ns_admin_read on public.ns_push_log;
create policy ns_admin_read on public.ns_push_log for select to authenticated using (public.ns_is_admin());

create or replace function public.ns_push_subscribe(p_endpoint text, p_p256dh text, p_auth text) returns void
language sql security definer set search_path = '' as $$
  insert into public.ns_push_subs(endpoint, p256dh, auth) values (p_endpoint, p_p256dh, p_auth)
  on conflict (endpoint) do update set p256dh = excluded.p256dh, auth = excluded.auth;
$$;
create or replace function public.ns_push_unsubscribe(p_endpoint text) returns void
language sql security definer set search_path = '' as $$ delete from public.ns_push_subs where endpoint = p_endpoint; $$;
create or replace function public.ns_push_count() returns int
language sql stable security definer set search_path = '' as $$ select case when public.ns_is_admin() then (select count(*)::int from public.ns_push_subs) else 0 end; $$;
create or replace function public.ns_push_key() returns text
language sql stable security definer set search_path = '' as $$ select public_key from public.ns_push_config where id = 1; $$;
revoke all on function public.ns_push_subscribe(text,text,text), public.ns_push_unsubscribe(text), public.ns_push_count(), public.ns_push_key() from public;
grant execute on function public.ns_push_subscribe(text,text,text), public.ns_push_unsubscribe(text), public.ns_push_key() to anon, authenticated;
grant execute on function public.ns_push_count() to authenticated;
