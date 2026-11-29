-- Migration 24 — Durcissement de sécurité (audit du 2026-11-29).
-- 1. Réservations et clôtures d'appels IA réservées au serveur du site (clé serveur) ; coût déclaré plafonné (0,25 $ par appel).
--    Avant : un visiteur pouvait épuiser le quota quotidien ou déclarer un faux coût énorme et bloquer l'IA (budget atteint).
-- 2. Codes promo : essais limités par connexion.
-- 3. Demandes d'assistance : uniquement via le site (anti-spam), plus d'insertion directe dans la table.
-- 4. Comptes de démonstration (mot de passe public) : ne peuvent ni commander ni écrire aux vraies boutiques.
-- 5. Droits inutiles retirés (insertion de profils, exécution des fonctions de déclencheur).
-- 6. Conservation limitée des données techniques (purge planifiée).

create or replace function public.buyer_ai_reserve(p_product uuid) returns bigint
language plpgsql security definer set search_path = public as $$
declare sid uuid; v_id bigint;
begin
  -- Appel réservé au serveur du site (clé serveur) : empêche réservations en masse et faux coûts déclarés.
  if not public.guest_request_ok() then raise exception 'INTERDIT'; end if;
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
  -- Appel réservé au serveur du site (clé serveur) : empêche réservations en masse et faux coûts déclarés.
  if not public.guest_request_ok() then raise exception 'INTERDIT'; end if;
  update public.ai_usage set status = case when p_ok then 'ok' else 'error' end, model = left(p_model, 60),
    input_tokens = greatest(coalesce(p_input_tokens, 0), 0), output_tokens = greatest(coalesce(p_output_tokens, 0), 0), cost_usd = least(greatest(coalesce(p_cost_usd, 0), 0), 0.25)
  where id = p_id and feature = 'buyer_ask' and status = 'reserved' and created_at > now() - interval '5 minutes';
end $$;

create or replace function public.photo_search_reserve() returns bigint
language plpgsql security definer set search_path = public as $$
declare v_id bigint;
begin
  -- Appel réservé au serveur du site (clé serveur) : empêche réservations en masse et faux coûts déclarés.
  if not public.guest_request_ok() then raise exception 'INTERDIT'; end if;
  if not coalesce((select enabled from public.ai_modules where feature = 'photo_search'), false) then raise exception 'MODULE_DESACTIVE'; end if;
  perform pg_advisory_xact_lock(hashtext('photo_search'));
  if (select count(*) from public.photo_search_log where created_at >= date_trunc('day', now()) and status <> 'error') >= 500 then raise exception 'QUOTA_EPUISE'; end if;
  insert into public.photo_search_log default values returning id into v_id;
  return v_id;
end $$;

create or replace function public.photo_search_finalize(p_id bigint, p_ok boolean, p_query text, p_model text, p_in int, p_out int, p_cost numeric) returns void
language plpgsql security definer set search_path = public as $$
begin
  -- Appel réservé au serveur du site (clé serveur) : empêche réservations en masse et faux coûts déclarés.
  if not public.guest_request_ok() then raise exception 'INTERDIT'; end if;
  update public.photo_search_log set status = case when p_ok then 'ok' else 'error' end, query = left(p_query, 120), model = left(p_model, 60),
    input_tokens = greatest(coalesce(p_in, 0), 0), output_tokens = greatest(coalesce(p_out, 0), 0), cost_usd = least(greatest(coalesce(p_cost, 0), 0), 0.25)
  where id = p_id and status = 'reserved' and created_at > now() - interval '5 minutes';
end $$;

create or replace function public.photo_search_complete(p_id bigint, p_ok boolean, p_query text, p_model text, p_in int, p_out int, p_cost numeric,
  p_hash text, p_label text, p_error text) returns void
language plpgsql security definer set search_path = public as $$
begin
  -- Appel réservé au serveur du site (clé serveur) : empêche réservations en masse et faux coûts déclarés.
  if not public.guest_request_ok() then raise exception 'INTERDIT'; end if;
  update public.photo_search_log set status = case when p_ok then 'ok' else 'error' end, query = left(p_query, 120), model = left(p_model, 60),
    input_tokens = greatest(coalesce(p_in, 0), 0), output_tokens = greatest(coalesce(p_out, 0), 0), cost_usd = least(greatest(coalesce(p_cost, 0), 0), 0.25),
    img_hash = case when char_length(coalesce(p_hash, '')) = 64 then p_hash end, label = left(p_label, 160), error = left(p_error, 400)
  where id = p_id and status = 'reserved' and created_at > now() - interval '5 minutes';
end $$;

create or replace function public.ai_finalize(p_id bigint, p_ok boolean, p_model text, p_input_tokens int, p_output_tokens int,
  p_cost_usd numeric, p_output jsonb default null, p_error text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  -- Appel réservé au serveur du site (clé serveur) : empêche réservations en masse et faux coûts déclarés.
  if not public.guest_request_ok() then raise exception 'INTERDIT'; end if;
  update public.ai_usage set status = case when p_ok then 'ok' else 'error' end, model = left(p_model, 60),
    input_tokens = greatest(coalesce(p_input_tokens, 0), 0), output_tokens = greatest(coalesce(p_output_tokens, 0), 0),
    cost_usd = least(greatest(coalesce(p_cost_usd, 0), 0), 0.25), output = p_output, error = left(p_error, 300)
  where id = p_id and shop_id = public.my_shop_id() and status = 'reserved';
end $$;

create or replace function public.coupon_discount(p_shop uuid, p_code text, p_subtotal int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c public.coupons; d int; ip text := public.request_ip_hash();
begin
  -- Essais de codes limités par connexion (60 par heure).
  if ip is not null and not public.rate_allow('coupon-ip:' || ip, 60, 3600) then raise exception 'TROP_DE_REQUETES'; end if;
  select * into c from public.coupons where shop_id = p_shop and code = upper(trim(p_code)) and active
    and starts_at <= now() and (ends_at is null or ends_at > now()) and (max_uses is null or uses < max_uses);
  if not found then return jsonb_build_object('ok', false, 'reason', 'COUPON_INVALIDE'); end if;
  if p_subtotal < c.min_subtotal then return jsonb_build_object('ok', false, 'reason', 'COUPON_MINIMUM', 'min', c.min_subtotal); end if;
  d := case when c.kind = 'percent' then floor(p_subtotal * c.value / 100.0)::int else least(c.value, p_subtotal) end;
  return jsonb_build_object('ok', true, 'discount', d, 'code', c.code, 'label', case when c.kind = 'percent' then '-' || c.value || ' %' else '-' || c.value || ' F' end);
end $$;

-- ───────────────────────── Demandes d'assistance : uniquement via le site ─────────────────────────
create or replace function public.support_ticket_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not public.guest_request_ok() and not public.is_platform_admin() then raise exception 'INTERDIT'; end if;
  new.status := 'open';
  return new;
end $$;
revoke execute on function public.support_ticket_guard() from public, anon, authenticated;
do $$ begin
  if not exists (select 1 from pg_trigger where tgname = 'support_tickets_guard') then
    create trigger support_tickets_guard before insert on public.support_tickets for each row execute function public.support_ticket_guard();
  end if;
end $$;

-- ───────────────────────── Comptes de démonstration isolés ─────────────────────────
create or replace function public.is_demo_user() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select u.email like '%@demo.msdshoppy.sn' from auth.users u where u.id = auth.uid()), false)
$$;
revoke execute on function public.is_demo_user() from public, anon;
grant execute on function public.is_demo_user() to authenticated;

create or replace function public.demo_isolation_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare sid uuid;
begin
  if not public.is_demo_user() then return new; end if;
  sid := case tg_table_name when 'orders' then new.shop_id when 'conversations' then new.shop_id end;
  if sid is not null and not coalesce((select is_demo from public.shops where id = sid), false) then raise exception 'DEMO_LIMITE'; end if;
  return new;
end $$;
revoke execute on function public.demo_isolation_guard() from public, anon, authenticated;
do $$ begin
  if not exists (select 1 from pg_trigger where tgname = 'orders_demo_isolation') then
    create trigger orders_demo_isolation before insert on public.orders for each row execute function public.demo_isolation_guard();
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'conversations_demo_isolation') then
    create trigger conversations_demo_isolation before insert on public.conversations for each row execute function public.demo_isolation_guard();
  end if;
end $$;

-- ───────────────────────── Droits inutiles retirés ─────────────────────────
revoke insert on public.profiles from anon, authenticated;   -- les profils sont créés par la base à l'inscription
do $$ declare r record; begin
  for r in select p.oid::regprocedure as f from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.prorettype = 'trigger'::regtype loop
    execute format('revoke execute on function %s from public, anon, authenticated', r.f);
  end loop;
end $$;

-- ───────────────────────── Conservation limitée des données techniques ─────────────────────────
-- Statistiques et journaux techniques : 24 mois ; compteurs anti-abus : 2 jours ; notifications lues : 12 mois.
create or replace function public.purge_expired_data() returns jsonb
language plpgsql security definer set search_path = public as $$
declare a int; b int; c int; d int; e int;
begin
  delete from public.rate_hits where window_start < now() - interval '2 days'; get diagnostics a = row_count;
  delete from public.events where created_at < now() - interval '24 months'; get diagnostics b = row_count;
  delete from public.search_log where created_at < now() - interval '24 months'; get diagnostics c = row_count;
  delete from public.photo_search_log where created_at < now() - interval '12 months'; get diagnostics d = row_count;
  delete from public.notifications where read_at is not null and created_at < now() - interval '12 months'; get diagnostics e = row_count;
  return jsonb_build_object('rate_hits', a, 'events', b, 'search_log', c, 'photo_search_log', d, 'notifications', e);
end $$;
revoke execute on function public.purge_expired_data() from public, anon, authenticated;

-- ───────────────────────── Droit à l'effacement complet ─────────────────────────
-- En plus de l'anonymisation existante : conversations du client (et leurs messages), notifications, progression,
-- messages de réclamation anonymisés (la décision reste conservée pour le suivi du litige), demandes d'assistance anonymisées.
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'NON_CONNECTE'; end if;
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
  update public.claim_messages set body = 'Message supprimé à la demande du client.', author_id = null where author_id = uid;
  delete from public.notifications where user_id = uid;
  delete from public.assistant_progress where user_id = uid;
  delete from public.learning_progress where user_id = uid;
  update public.support_tickets set email = 'supprime@shoppy.invalid', message = 'Message supprimé à la demande de l''utilisateur.', user_id = null where user_id = uid;
  update public.profiles set full_name = 'Compte supprimé', phone = null, avatar_url = null, notify_promotions = false where id = uid;
end $$;

-- Consentement actif : les communications promotionnelles sont désactivées par défaut pour les nouveaux comptes.
alter table public.profiles alter column notify_promotions set default false;
