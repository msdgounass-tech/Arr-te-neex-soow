-- Migration 18 — Maîtrise des coûts de Shoppy AI (chantier 2).
-- 1. Budget mensuel global (USD) avec seuil d'alerte et arrêt automatique, appliqué en base à TOUTES les fonctions
--    qui appellent le fournisseur d'IA (vendeurs, assistant acheteur, recherche par photo).
-- 2. Vue d'ensemble administrateur incluant la recherche par photo (journal séparé jusqu'ici).
-- 3. Cache de la recherche par photo : une même photo n'est jamais analysée deux fois en 7 jours.
-- Migration purement additive : aucune suppression ni remplacement d'objet existant (seule admin_ai_overview est mise à jour).

create table if not exists public.ai_budget (
  id boolean primary key default true check (id),
  monthly_usd numeric(10, 2) not null default 25 check (monthly_usd >= 0),
  alert_pct int not null default 80 check (alert_pct between 10 and 100),
  hard_stop boolean not null default true,
  updated_at timestamptz not null default now()
);
insert into public.ai_budget (id) values (true) on conflict do nothing;
alter table public.ai_budget enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'ai_budget' and policyname = 'admin_read') then
    create policy admin_read on public.ai_budget for select using (public.is_platform_admin());
  end if;
end $$;
revoke all on public.ai_budget from anon, authenticated;
grant select on public.ai_budget to authenticated;

-- Dépense du mois en cours, toutes sources confondues (estimation à partir des jetons facturés).
create or replace function public.ai_month_spend() returns numeric
language sql stable security definer set search_path = public as $$
  select coalesce((select sum(cost_usd) from public.ai_usage where created_at >= date_trunc('month', now())), 0)
       + coalesce((select sum(cost_usd) from public.photo_search_log where created_at >= date_trunc('month', now())), 0)
$$;
revoke execute on function public.ai_month_spend() from public, anon, authenticated;

-- Garde-fou appliqué à chaque nouvelle réservation d'appel IA : au-delà du budget, plus aucun appel n'est lancé.
-- Les réponses déjà en cache restent servies (elles ne créent pas de réservation).
create or replace function public.ai_budget_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare b public.ai_budget;
begin
  select * into b from public.ai_budget where id;
  if b.hard_stop and public.ai_month_spend() >= b.monthly_usd then raise exception 'BUDGET_IA_ATTEINT'; end if;
  return new;
end $$;
do $$ begin
  if not exists (select 1 from pg_trigger where tgname = 'ai_usage_budget') then
    create trigger ai_usage_budget before insert on public.ai_usage for each row execute function public.ai_budget_guard();
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'photo_search_budget') then
    create trigger photo_search_budget before insert on public.photo_search_log for each row execute function public.ai_budget_guard();
  end if;
end $$;

create or replace function public.admin_set_ai_budget(p_monthly_usd numeric, p_alert_pct int, p_hard_stop boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_platform_admin() then raise exception 'INTERDIT'; end if;
  if p_monthly_usd is null or p_monthly_usd < 0 or p_monthly_usd > 10000 or p_alert_pct not between 10 and 100 then raise exception 'ACTION_INVALIDE'; end if;
  update public.ai_budget set monthly_usd = p_monthly_usd, alert_pct = p_alert_pct, hard_stop = coalesce(p_hard_stop, true), updated_at = now() where id;
end $$;
revoke execute on function public.admin_set_ai_budget(numeric, int, boolean) from public, anon;
grant execute on function public.admin_set_ai_budget(numeric, int, boolean) to authenticated;

-- Journal des modifications : le budget est une règle sensible.
do $$ begin
  if not exists (select 1 from pg_trigger where tgname = 'audit_ai_budget') then
    create trigger audit_ai_budget after insert or update or delete on public.ai_budget for each row execute function public.log_admin_change();
  end if;
end $$;

-- ───────────────────────── Cache de la recherche par photo ─────────────────────────
alter table public.photo_search_log add column if not exists img_hash text;
alter table public.photo_search_log add column if not exists label text;
alter table public.photo_search_log add column if not exists error text;
create index if not exists photo_search_hash_idx on public.photo_search_log (img_hash, created_at desc) where img_hash is not null;

create or replace function public.photo_search_cached(p_hash text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('query', query, 'label', label) from public.photo_search_log
  where img_hash = p_hash and status = 'ok' and query is not null and created_at > now() - interval '7 days'
    and char_length(coalesce(p_hash, '')) = 64
  order by created_at desc limit 1
$$;
revoke execute on function public.photo_search_cached(text) from public;
grant execute on function public.photo_search_cached(text) to anon, authenticated;

-- Clôture d'une recherche par photo avec empreinte, libellé et cause d'erreur (photo_search_finalize reste en place, inchangée).
create or replace function public.photo_search_complete(p_id bigint, p_ok boolean, p_query text, p_model text, p_in int, p_out int, p_cost numeric,
  p_hash text, p_label text, p_error text) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.photo_search_log set status = case when p_ok then 'ok' else 'error' end, query = left(p_query, 120), model = left(p_model, 60),
    input_tokens = greatest(coalesce(p_in, 0), 0), output_tokens = greatest(coalesce(p_out, 0), 0), cost_usd = greatest(coalesce(p_cost, 0), 0),
    img_hash = case when char_length(coalesce(p_hash, '')) = 64 then p_hash end, label = left(p_label, 160), error = left(p_error, 400)
  where id = p_id and status = 'reserved' and created_at > now() - interval '5 minutes';
end $$;
revoke execute on function public.photo_search_complete(bigint, boolean, text, text, int, int, numeric, text, text, text) from public;
grant execute on function public.photo_search_complete(bigint, boolean, text, text, int, int, numeric, text, text, text) to anon, authenticated;

-- ───────────────────────── Vue d'ensemble administrateur ─────────────────────────
create or replace function public.admin_ai_overview() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare m timestamptz := date_trunc('month', now()); b public.ai_budget; spend numeric;
begin
  if not public.is_platform_admin() then raise exception 'INTERDIT'; end if;
  select * into b from public.ai_budget where id;
  spend := public.ai_month_spend();
  return jsonb_build_object(
    'month_calls', (select count(*) from public.ai_usage where status = 'ok' and created_at >= m)
                 + (select count(*) from public.photo_search_log where status = 'ok' and created_at >= m),
    'month_errors', (select count(*) from public.ai_usage where status = 'error' and created_at >= m)
                  + (select count(*) from public.photo_search_log where status = 'error' and created_at >= m),
    'month_cost_usd', spend,
    'budget', jsonb_build_object('monthly_usd', b.monthly_usd, 'alert_pct', b.alert_pct, 'hard_stop', b.hard_stop,
      'used_pct', case when b.monthly_usd > 0 then round(spend / b.monthly_usd * 100, 1) end),
    'by_feature', (select coalesce(jsonb_agg(jsonb_build_object('feature', feature, 'calls', n, 'errors', e, 'cost_usd', c, 'avg_cost_usd', a) order by c desc), '[]'::jsonb) from (
        select feature, count(*) filter (where status = 'ok') as n, count(*) filter (where status = 'error') as e, coalesce(sum(cost_usd), 0) as c,
          round(coalesce(avg(cost_usd) filter (where status = 'ok'), 0), 6) as a
        from public.ai_usage where created_at >= m group by feature
        union all
        select 'photo_search', count(*) filter (where status = 'ok'), count(*) filter (where status = 'error'), coalesce(sum(cost_usd), 0),
          round(coalesce(avg(cost_usd) filter (where status = 'ok'), 0), 6)
        from public.photo_search_log where created_at >= m having count(*) > 0) f),
    'by_task', (select coalesce(jsonb_agg(jsonb_build_object('task', task, 'calls', n, 'avg_cost_usd', a, 'model', mo) order by n desc), '[]'::jsonb) from (
        select task, count(*) as n, round(avg(cost_usd), 6) as a, mode() within group (order by model) as mo
        from public.ai_usage where created_at >= m and status = 'ok' group by task) t),
    'top_shops', (select coalesce(jsonb_agg(jsonb_build_object('shop', s.name, 'calls', n, 'cost_usd', c) order by c desc), '[]'::jsonb) from (
        select shop_id, count(*) as n, sum(cost_usd) as c from public.ai_usage where created_at >= m and feature <> 'buyer_ask'
        group by shop_id order by sum(cost_usd) desc limit 10) u
        join public.shops s on s.id = u.shop_id),
    'photo_recent', (select coalesce(jsonb_agg(jsonb_build_object('created_at', created_at, 'status', status, 'query', query, 'cost_usd', cost_usd, 'error', error) order by created_at desc), '[]'::jsonb)
        from (select * from public.photo_search_log order by created_at desc limit 15) p)
  );
end $$;
