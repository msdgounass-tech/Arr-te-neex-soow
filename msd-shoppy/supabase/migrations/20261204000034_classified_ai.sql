-- Migration 34 — Shoppy AI pour les petites annonces (aide à la rédaction). Purement additive.
-- Chaque appel est réservé en base : compte réel, appel du site uniquement (clé serveur), 5 par jour et par compte,
-- 300 par jour au total, coût plafonné et compté dans le budget mensuel de l'IA (arrêt automatique au-delà).
create table if not exists public.classified_ai_log (
  id bigserial primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'reserved' check (status in ('reserved', 'ok', 'error')),
  model text,
  input_tokens int not null default 0,
  output_tokens int not null default 0,
  cost_usd numeric(12, 6) not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists classified_ai_log_idx on public.classified_ai_log (user_id, created_at desc);
alter table public.classified_ai_log enable row level security;
revoke all on public.classified_ai_log from anon, authenticated;
do $$ begin
  if not exists (select 1 from pg_trigger where tgname = 'classified_ai_budget') then
    create trigger classified_ai_budget before insert on public.classified_ai_log for each row execute function public.ai_budget_guard();
  end if;
end $$;

create or replace function public.classified_ai_reserve() returns bigint
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); v bigint;
begin
  if not public.guest_request_ok() then raise exception 'INTERDIT'; end if;
  if uid is null or public.is_anonymous_user() then raise exception 'COMPTE_REQUIS'; end if;
  if public.is_demo_user() then raise exception 'DEMO_LECTURE_SEULE'; end if;
  perform pg_advisory_xact_lock(hashtext('classified_ai'));
  if (select count(*) from public.classified_ai_log where user_id = uid and created_at > now() - interval '24 hours') >= 5 then raise exception 'QUOTA_EPUISE'; end if;
  if (select count(*) from public.classified_ai_log where created_at >= date_trunc('day', now())) >= 300 then raise exception 'QUOTA_EPUISE'; end if;
  insert into public.classified_ai_log (user_id) values (uid) returning id into v;
  return v;
end $$;

create or replace function public.classified_ai_finalize(p_id bigint, p_ok boolean, p_model text, p_in int, p_out int, p_cost numeric) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.guest_request_ok() then raise exception 'INTERDIT'; end if;
  update public.classified_ai_log set status = case when p_ok then 'ok' else 'error' end, model = left(p_model, 60),
    input_tokens = greatest(coalesce(p_in, 0), 0), output_tokens = greatest(coalesce(p_out, 0), 0), cost_usd = least(greatest(coalesce(p_cost, 0), 0), 0.25)
  where id = p_id and user_id = auth.uid() and status = 'reserved' and created_at > now() - interval '5 minutes';
end $$;
do $$ declare f text; begin
  foreach f in array array['public.classified_ai_reserve()', 'public.classified_ai_finalize(bigint, boolean, text, int, int, numeric)'] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

-- Budget mensuel : les annonces comptent aussi.
create or replace function public.ai_month_spend() returns numeric
language sql stable security definer set search_path = public as $$
  select coalesce((select sum(cost_usd) from public.ai_usage where created_at >= date_trunc('month', now())), 0)
       + coalesce((select sum(cost_usd) from public.photo_search_log where created_at >= date_trunc('month', now())), 0)
       + coalesce((select sum(cost_usd) from public.classified_ai_log where created_at >= date_trunc('month', now())), 0)
$$;
revoke execute on function public.ai_month_spend() from public, anon, authenticated;
