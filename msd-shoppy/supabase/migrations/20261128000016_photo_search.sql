-- Shoppy by MSD — recherche par photo pour les acheteurs (plafond quotidien, module désactivable).
insert into public.ai_modules (feature) values ('photo_search') on conflict do nothing;

create table if not exists public.photo_search_log (
  id bigserial primary key,
  status text not null default 'reserved' check (status in ('reserved', 'ok', 'error')),
  query text, model text, input_tokens int not null default 0, output_tokens int not null default 0,
  cost_usd numeric(12, 6) not null default 0, created_at timestamptz not null default now()
);
alter table public.photo_search_log enable row level security;
create policy admin_read on public.photo_search_log for select using (public.is_platform_admin());
revoke all on public.photo_search_log from anon, authenticated;

create or replace function public.photo_search_reserve() returns bigint
language plpgsql security definer set search_path = public as $$
declare v_id bigint;
begin
  if not coalesce((select enabled from public.ai_modules where feature = 'photo_search'), false) then raise exception 'MODULE_DESACTIVE'; end if;
  perform pg_advisory_xact_lock(hashtext('photo_search'));
  if (select count(*) from public.photo_search_log where created_at >= date_trunc('day', now()) and status <> 'error') >= 500 then raise exception 'QUOTA_EPUISE'; end if;
  insert into public.photo_search_log default values returning id into v_id;
  return v_id;
end $$;

create or replace function public.photo_search_finalize(p_id bigint, p_ok boolean, p_query text, p_model text, p_in int, p_out int, p_cost numeric) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.photo_search_log set status = case when p_ok then 'ok' else 'error' end, query = left(p_query, 120), model = left(p_model, 60),
    input_tokens = greatest(coalesce(p_in, 0), 0), output_tokens = greatest(coalesce(p_out, 0), 0), cost_usd = greatest(coalesce(p_cost, 0), 0)
  where id = p_id and status = 'reserved' and created_at > now() - interval '5 minutes';
end $$;
grant execute on function public.photo_search_reserve() to anon, authenticated;
grant execute on function public.photo_search_finalize(bigint, boolean, text, text, int, int, numeric) to anon, authenticated;
