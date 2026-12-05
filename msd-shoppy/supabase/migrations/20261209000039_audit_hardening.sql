-- Shoppy by MSD — audit de lancement : durcissements sans perte de données.
--   • personalize : search_path figé (alerte « function_search_path_mutable ») ;
--   • commandes : longueurs bornées pour les champs libres saisis par l'acheteur (anti-abus, stockage).
--     Les contraintes sont NOT VALID : elles s'appliquent aux nouvelles lignes sans revérifier l'existant.

alter function public.personalize(text, text) set search_path = public;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'orders_free_text_len' and conrelid = 'public.orders'::regclass) then
    alter table public.orders add constraint orders_free_text_len check (
      char_length(recipient_name) <= 120 and char_length(phone) <= 40 and char_length(region) <= 80
      and char_length(city) <= 80 and char_length(coalesce(address_details, '')) <= 500 and char_length(coalesce(note, '')) <= 500
    ) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'profiles_text_len' and conrelid = 'public.profiles'::regclass) then
    alter table public.profiles add constraint profiles_text_len check (
      char_length(coalesce(full_name, '')) <= 120 and char_length(coalesce(phone, '')) <= 40
    ) not valid;
  end if;
end $$;

-- ───────────────────────── Coûts IA : assistant d'administration et petites annonces ─────────────────────────
-- L'assistant d'administration (modèle le plus capable) n'était compté ni dans le budget mensuel ni dans le tableau de bord.
create table if not exists public.admin_agent_usage (
  id bigint generated always as identity primary key,
  admin_id uuid not null references public.profiles(id) on delete cascade,
  model text not null default '',
  input_tokens int not null default 0 check (input_tokens >= 0),
  output_tokens int not null default 0 check (output_tokens >= 0),
  cost_usd numeric(12, 6) not null default 0 check (cost_usd >= 0 and cost_usd <= 50),
  created_at timestamptz not null default now()
);
create index if not exists admin_agent_usage_month on public.admin_agent_usage (created_at);
alter table public.admin_agent_usage enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'admin_agent_usage' and policyname = 'admin_read') then
    create policy admin_read on public.admin_agent_usage for select using (public.is_platform_admin());
  end if;
end $$;
grant select on public.admin_agent_usage to authenticated;

-- Enregistré par le serveur après chaque échange (l'administrateur ne peut que déclarer un coût positif borné).
create or replace function public.admin_agent_log(p_model text, p_in int, p_out int, p_cost numeric) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_platform_admin() then raise exception 'INTERDIT'; end if;
  insert into public.admin_agent_usage (admin_id, model, input_tokens, output_tokens, cost_usd)
  values (auth.uid(), left(coalesce(p_model, ''), 60), greatest(coalesce(p_in, 0), 0), greatest(coalesce(p_out, 0), 0), least(greatest(coalesce(p_cost, 0), 0), 50));
end $$;
revoke execute on function public.admin_agent_log(text, int, int, numeric) from public, anon;
grant execute on function public.admin_agent_log(text, int, int, numeric) to authenticated;

create or replace function public.ai_month_spend() returns numeric
language sql stable security definer set search_path = public as $$
  select coalesce((select sum(cost_usd) from public.ai_usage where created_at >= date_trunc('month', now())), 0)
       + coalesce((select sum(cost_usd) from public.photo_search_log where created_at >= date_trunc('month', now())), 0)
       + coalesce((select sum(cost_usd) from public.classified_ai_log where created_at >= date_trunc('month', now())), 0)
       + coalesce((select sum(cost_usd) from public.admin_agent_usage where created_at >= date_trunc('month', now())), 0)
$$;
revoke execute on function public.ai_month_spend() from public, anon, authenticated;

-- Le budget mensuel s'applique aussi à l'assistant d'administration (arrêt automatique si activé).
create or replace function public.admin_agent_budget_ok() returns boolean
language plpgsql stable security definer set search_path = public as $$
declare b public.ai_budget;
begin
  if not public.is_platform_admin() then raise exception 'INTERDIT'; end if;
  select * into b from public.ai_budget where id;
  return not (coalesce(b.hard_stop, false) and public.ai_month_spend() >= b.monthly_usd);
end $$;
revoke execute on function public.admin_agent_budget_ok() from public, anon;
grant execute on function public.admin_agent_budget_ok() to authenticated;

create or replace function public.admin_ai_overview() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare m timestamptz := date_trunc('month', now()); b public.ai_budget; spend numeric;
begin
  if not public.is_platform_admin() then raise exception 'INTERDIT'; end if;
  select * into b from public.ai_budget where id;
  spend := public.ai_month_spend();
  return jsonb_build_object(
    'month_calls', (select count(*) from public.ai_usage where status = 'ok' and created_at >= m)
                 + (select count(*) from public.photo_search_log where status = 'ok' and created_at >= m)
                 + (select count(*) from public.classified_ai_log where status = 'ok' and created_at >= m)
                 + (select count(*) from public.admin_agent_usage where created_at >= m),
    'month_errors', (select count(*) from public.ai_usage where status = 'error' and created_at >= m)
                  + (select count(*) from public.photo_search_log where status = 'error' and created_at >= m)
                  + (select count(*) from public.classified_ai_log where status = 'error' and created_at >= m),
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
        from public.photo_search_log where created_at >= m having count(*) > 0
        union all
        select 'classified_ai', count(*) filter (where status = 'ok'), count(*) filter (where status = 'error'), coalesce(sum(cost_usd), 0),
          round(coalesce(avg(cost_usd) filter (where status = 'ok'), 0), 6)
        from public.classified_ai_log where created_at >= m having count(*) > 0
        union all
        select 'admin_agent', count(*), 0, coalesce(sum(cost_usd), 0), round(coalesce(avg(cost_usd), 0), 6)
        from public.admin_agent_usage where created_at >= m having count(*) > 0) f),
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

-- ───────────────────────── Abonnements : une référence de transaction ne sert qu'une fois ─────────────────────────
-- Sans ce contrôle, la même référence Wave / Orange Money pouvait être déclarée par deux boutiques (ou redéclarée)
-- et validée deux fois. La référence est comparée sans espaces ni casse.
create or replace function public.payment_ref_norm(p text) returns text
language sql immutable set search_path = public as $$ select upper(regexp_replace(coalesce(p, ''), '\s', '', 'g')) $$;
create index if not exists subscription_payments_ref_idx on public.subscription_payments (public.payment_ref_norm(reference));

create or replace function public.subscription_ref_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.subscription_payments x
             where public.payment_ref_norm(x.reference) = public.payment_ref_norm(new.reference)
               and x.id <> new.id and x.status in ('pending', 'validated')) then
    raise exception 'REFERENCE_DEJA_UTILISEE';
  end if;
  return new;
end $$;
do $$ begin
  if not exists (select 1 from pg_trigger where tgname = 'subscription_ref_guard') then
    create trigger subscription_ref_guard before insert or update of reference, status on public.subscription_payments
      for each row when (new.status in ('pending', 'validated')) execute function public.subscription_ref_guard();
  end if;
end $$;
