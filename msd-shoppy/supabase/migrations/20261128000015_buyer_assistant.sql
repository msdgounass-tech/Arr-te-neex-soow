-- Shoppy by MSD — assistant acheteur sur les fiches produits (réponses tirées de la fiche uniquement).
-- Coût maîtrisé : plafond quotidien pour toute la plateforme, module désactivable par l'administration.
insert into public.ai_modules (feature) values ('buyer_ask') on conflict do nothing;

create or replace function public.buyer_ai_reserve(p_product uuid) returns bigint
language plpgsql security definer set search_path = public as $$
declare sid uuid; v_id bigint;
begin
  if not coalesce((select enabled from public.ai_modules where feature = 'buyer_ask'), false) then raise exception 'MODULE_DESACTIVE'; end if;
  select p.shop_id into sid from public.products p where p.id = p_product and p.status = 'published' and public.shop_is_public(p.shop_id);
  if sid is null then raise exception 'PRODUIT_INTROUVABLE'; end if;
  perform pg_advisory_xact_lock(hashtext('buyer_ai'));
  if (select count(*) from public.ai_usage where feature = 'buyer_ask' and created_at >= date_trunc('day', now())) >= 500 then raise exception 'QUOTA_EPUISE'; end if;
  insert into public.ai_usage (shop_id, user_id, feature, task) values (sid, auth.uid(), 'buyer_ask', 'buyer_ask') returning id into v_id;
  return v_id;
end $$;

create or replace function public.buyer_ai_finalize(p_id bigint, p_ok boolean, p_model text, p_input_tokens int, p_output_tokens int, p_cost_usd numeric) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.ai_usage set status = case when p_ok then 'ok' else 'error' end, model = left(p_model, 60),
    input_tokens = greatest(coalesce(p_input_tokens, 0), 0), output_tokens = greatest(coalesce(p_output_tokens, 0), 0), cost_usd = greatest(coalesce(p_cost_usd, 0), 0)
  where id = p_id and feature = 'buyer_ask' and status = 'reserved' and created_at > now() - interval '5 minutes';
end $$;

grant execute on function public.buyer_ai_reserve(uuid) to anon, authenticated;
grant execute on function public.buyer_ai_finalize(bigint, boolean, text, int, int, numeric) to anon, authenticated;
