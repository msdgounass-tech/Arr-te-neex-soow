-- Shoppy by MSD — connexion Facebook Ads (Meta Marketing API) par boutique.
-- Le propriétaire de la boutique relie son propre compte publicitaire Meta : les publicités sont payées par lui, directement à Meta.
-- Shoppy n'encaisse rien et ne paie rien. Les publicités sont créées EN PAUSE : rien n'est diffusé ni facturé
-- tant que le vendeur ne les active pas lui-même (dans Shoppy, après confirmation, ou dans le Gestionnaire de publicités).
-- Le jeton d'accès Meta est chiffré par le serveur (AES-256-GCM) et n'est lisible que par le serveur du site (clé serveur).
-- Additive : nouvelles tables et fonctions ; rien n'est supprimé.

create table if not exists public.meta_connections (
  shop_id uuid primary key references public.shops(id) on delete cascade,
  connected_by uuid not null references public.profiles(id) on delete cascade,
  fb_user_name text not null default '' check (char_length(fb_user_name) <= 120),
  token_enc text not null check (char_length(token_enc) <= 4000),
  token_expires_at timestamptz,
  ad_account_id text check (ad_account_id is null or ad_account_id ~ '^act_[0-9]{1,30}$'),
  ad_account_name text not null default '' check (char_length(ad_account_name) <= 200),
  currency text not null default '' check (char_length(currency) <= 3),
  page_id text check (page_id is null or page_id ~ '^[0-9]{1,30}$'),
  page_name text not null default '' check (char_length(page_name) <= 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.meta_connections enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'meta_connections' and policyname = 'owner_read') then
    create policy owner_read on public.meta_connections for select
      using (exists (select 1 from public.shops s where s.id = shop_id and s.owner_id = auth.uid()));
  end if;
end $$;
revoke all on public.meta_connections from anon, authenticated;
-- Le jeton chiffré n'est jamais lisible par le navigateur : colonnes accordées une à une.
grant select (shop_id, fb_user_name, token_expires_at, ad_account_id, ad_account_name, currency, page_id, page_name, created_at, updated_at)
  on public.meta_connections to authenticated;

create table if not exists public.meta_ads (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  created_by uuid not null references public.profiles(id) on delete cascade,
  ad_account_id text not null check (ad_account_id ~ '^act_[0-9]{1,30}$'),
  campaign_id text not null check (campaign_id ~ '^[0-9]{1,30}$'),
  adset_id text check (adset_id is null or adset_id ~ '^[0-9]{1,30}$'),
  ad_id text check (ad_id is null or ad_id ~ '^[0-9]{1,30}$'),
  title text not null default '' check (char_length(title) <= 200),
  daily_budget int not null check (daily_budget > 0),
  currency text not null default '' check (char_length(currency) <= 3),
  days int not null check (days between 1 and 30),
  status text not null default 'paused' check (status in ('paused', 'active', 'error')),
  error text check (error is null or char_length(error) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists meta_ads_shop on public.meta_ads (shop_id, created_at desc);
alter table public.meta_ads enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'meta_ads' and policyname = 'owner_read') then
    create policy owner_read on public.meta_ads for select
      using (exists (select 1 from public.shops s where s.id = shop_id and s.owner_id = auth.uid()));
  end if;
end $$;
revoke all on public.meta_ads from anon, authenticated;
grant select on public.meta_ads to authenticated;

-- Propriétaire réel de la boutique (pas un employé) ET appel venant du serveur du site.
create or replace function public.meta_owner_guard(p_shop uuid) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or public.is_anonymous_user() then raise exception 'COMPTE_REQUIS'; end if;
  if public.is_demo_user() then raise exception 'DEMO_LECTURE_SEULE'; end if;
  if not exists (select 1 from public.shops where id = p_shop and owner_id = auth.uid()) then raise exception 'INTERDIT'; end if;
  if not public.guest_request_ok() then raise exception 'INTERDIT'; end if;
end $$;
revoke execute on function public.meta_owner_guard(uuid) from public, anon, authenticated;

create or replace function public.meta_save_connection(p_shop uuid, p_user_name text, p_token_enc text, p_expires timestamptz) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.meta_owner_guard(p_shop);
  insert into public.meta_connections (shop_id, connected_by, fb_user_name, token_enc, token_expires_at)
  values (p_shop, auth.uid(), left(coalesce(p_user_name, ''), 120), p_token_enc, p_expires)
  on conflict (shop_id) do update set connected_by = excluded.connected_by, fb_user_name = excluded.fb_user_name,
    token_enc = excluded.token_enc, token_expires_at = excluded.token_expires_at, updated_at = now();
end $$;

create or replace function public.meta_set_targets(p_shop uuid, p_account text, p_account_name text, p_currency text, p_page text, p_page_name text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.meta_owner_guard(p_shop);
  update public.meta_connections set ad_account_id = p_account, ad_account_name = left(coalesce(p_account_name, ''), 200),
    currency = upper(left(coalesce(p_currency, ''), 3)), page_id = p_page, page_name = left(coalesce(p_page_name, ''), 200), updated_at = now()
  where shop_id = p_shop;
  if not found then raise exception 'META_NON_CONNECTE'; end if;
end $$;

create or replace function public.meta_get_token(p_shop uuid) returns text
language plpgsql stable security definer set search_path = public as $$
declare t text;
begin
  perform public.meta_owner_guard(p_shop);
  select token_enc into t from public.meta_connections where shop_id = p_shop;
  if t is null then raise exception 'META_NON_CONNECTE'; end if;
  return t;
end $$;

-- Déconnexion : le jeton est effacé (seule donnée supprimée, à la demande du vendeur) ; l'historique des publicités reste.
create or replace function public.meta_disconnect(p_shop uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.meta_owner_guard(p_shop);
  delete from public.meta_connections where shop_id = p_shop;
end $$;

create or replace function public.meta_log_ad(p_shop uuid, p_product uuid, p_account text, p_campaign text, p_adset text, p_ad text,
  p_title text, p_budget int, p_currency text, p_days int, p_status text, p_error text) returns uuid
language plpgsql security definer set search_path = public as $$
declare new_id uuid;
begin
  perform public.meta_owner_guard(p_shop);
  if p_product is not null and not exists (select 1 from public.products where id = p_product and shop_id = p_shop) then raise exception 'INTERDIT'; end if;
  insert into public.meta_ads (shop_id, product_id, created_by, ad_account_id, campaign_id, adset_id, ad_id, title, daily_budget, currency, days, status, error)
  values (p_shop, p_product, auth.uid(), p_account, p_campaign, p_adset, p_ad, left(coalesce(p_title, ''), 200), p_budget,
    upper(left(coalesce(p_currency, ''), 3)), p_days, p_status, left(p_error, 500))
  returning id into new_id;
  return new_id;
end $$;

create or replace function public.meta_set_ad_status(p_shop uuid, p_id uuid, p_status text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.meta_owner_guard(p_shop);
  if p_status not in ('paused', 'active') then raise exception 'ACTION_INVALIDE'; end if;
  update public.meta_ads set status = p_status, updated_at = now() where id = p_id and shop_id = p_shop;
  if not found then raise exception 'INTERDIT'; end if;
end $$;

revoke execute on function public.meta_save_connection(uuid, text, text, timestamptz), public.meta_set_targets(uuid, text, text, text, text, text),
  public.meta_get_token(uuid), public.meta_disconnect(uuid),
  public.meta_log_ad(uuid, uuid, text, text, text, text, text, int, text, int, text, text), public.meta_set_ad_status(uuid, uuid, text) from public, anon;
grant execute on function public.meta_save_connection(uuid, text, text, timestamptz), public.meta_set_targets(uuid, text, text, text, text, text),
  public.meta_get_token(uuid), public.meta_disconnect(uuid),
  public.meta_log_ad(uuid, uuid, text, text, text, text, text, int, text, int, text, text), public.meta_set_ad_status(uuid, uuid, text) to authenticated;
