-- Shoppy by MSD — outils de croissance : retours sur l'IA, provenance des visites, prix observés, parrainage,
-- suivi de livraison, coupons, vérification d'identité. Migration additive.

-- ───────────────────────── B5 : retour 👍/👎 sur chaque génération ─────────────────────────
alter table public.ai_usage add column if not exists feedback smallint check (feedback in (-1, 1));
create or replace function public.ai_feedback(p_id bigint, p_value int) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_value not in (-1, 1) then raise exception 'ACTION_INVALIDE'; end if;
  update public.ai_usage set feedback = p_value where id = p_id and shop_id = public.my_shop_id() and status = 'ok';
end $$;

-- ───────────────────────── C9 : provenance des visites ─────────────────────────
alter table public.events add column if not exists source text check (source in ('whatsapp', 'facebook', 'instagram', 'tiktok', 'autre'));
drop function if exists public.track_event(uuid, public.event_type, uuid);
create or replace function public.track_event(p_shop uuid, p_type public.event_type, p_product uuid default null, p_source text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.shop_is_public(p_shop) then return; end if;
  if public.is_shop_owner(p_shop) then return; end if;   -- les visites du vendeur ne comptent pas
  if p_product is not null and not exists(select 1 from public.products where id = p_product and shop_id = p_shop) then return; end if;
  insert into public.events (shop_id, product_id, type, source)
  values (p_shop, p_product, p_type, case when p_source in ('whatsapp', 'facebook', 'instagram', 'tiktok') then p_source when p_source is not null then 'autre' end);
end $$;
grant execute on function public.track_event(uuid, public.event_type, uuid, text) to anon, authenticated;

create or replace function public.traffic_sources(p_days int default 30) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare sid uuid := public.my_shop_id(); since timestamptz := now() - make_interval(days => greatest(1, least(coalesce(p_days, 30), 180)));
begin
  if sid is null then raise exception 'AUCUNE_BOUTIQUE'; end if;
  return (select coalesce(jsonb_object_agg(src, n), '{}'::jsonb) from (
    select coalesce(source, 'direct') as src, count(*) as n from public.events
    where shop_id = sid and type in ('shop_view', 'product_view') and created_at >= since group by 1) t);
end $$;

-- ───────────────────────── D2 : prix observés dans une catégorie (prix publics, agrégés) ─────────────────────────
create or replace function public.category_price_stats(p_category int) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('count', count(*), 'min', min(p.price), 'max', max(p.price),
    'median', percentile_cont(0.5) within group (order by p.price))
  from public.products p join public.shops s on s.id = p.shop_id
  where p.category_id = p_category and p.status = 'published' and s.is_published and public.shop_can_manage(s.id)
$$;
grant execute on function public.category_price_stats(int) to anon, authenticated;

-- ───────────────────────── C5 : suivi de livraison (information saisie par le vendeur) ─────────────────────────
alter table public.orders add column if not exists tracking_note text check (char_length(tracking_note) <= 200);
create or replace function public.set_order_tracking(p_order uuid, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare o public.orders;
begin
  select * into o from public.orders where id = p_order;
  if not found or not public.is_shop_owner(o.shop_id) then raise exception 'COMMANDE_INTROUVABLE'; end if;
  update public.orders set tracking_note = nullif(left(trim(p_note), 200), '') where id = p_order;
  if nullif(trim(p_note), '') is not null then
    insert into public.notifications (user_id, kind, title, body, link)
    values (o.buyer_id, 'order', 'Suivi de votre commande ' || o.number, left(trim(p_note), 200), '/compte/commandes/' || o.id);
  end if;
end $$;

-- ───────────────────────── C12 : coupons de réduction (formules Pro et Business) ─────────────────────────
insert into public.plan_features (plan_code, feature, level, monthly_quota) values
  ('starter', 'coupons', 'none', null), ('pro', 'coupons', 'full', null), ('business', 'coupons', 'advanced', null)
on conflict (plan_code, feature) do nothing;
insert into public.ai_modules (feature) values ('coupons') on conflict do nothing;

create table if not exists public.coupons (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  code text not null check (code ~ '^[A-Z0-9-]{3,20}$'),
  kind text not null check (kind in ('percent', 'amount')),
  value int not null check (value > 0),
  min_subtotal int not null default 0 check (min_subtotal >= 0),
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  max_uses int check (max_uses is null or max_uses > 0),
  uses int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (shop_id, code),
  check (kind <> 'percent' or value <= 90)
);
alter table public.coupons enable row level security;
create policy owner_read on public.coupons for select using (public.is_shop_owner(shop_id));
create policy owner_write on public.coupons for insert with check (public.is_shop_owner(shop_id) and public.shop_can_manage(shop_id) and public.feature_level('coupons') <> 'none');
create policy owner_update on public.coupons for update using (public.is_shop_owner(shop_id)) with check (public.is_shop_owner(shop_id) and public.feature_level('coupons') <> 'none');
revoke delete on public.coupons from anon, authenticated;
revoke update on public.coupons from anon, authenticated;
grant update (code, kind, value, min_subtotal, starts_at, ends_at, max_uses, active) on public.coupons to authenticated;

alter table public.orders add column if not exists discount int not null default 0 check (discount >= 0),
  add column if not exists coupon_code text;

-- Calcul de la remise (utilisé par l'aperçu du panier et par place_orders).
create or replace function public.coupon_discount(p_shop uuid, p_code text, p_subtotal int) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c public.coupons; d int;
begin
  select * into c from public.coupons where shop_id = p_shop and code = upper(trim(p_code)) and active
    and starts_at <= now() and (ends_at is null or ends_at > now()) and (max_uses is null or uses < max_uses);
  if not found then return jsonb_build_object('ok', false, 'reason', 'COUPON_INVALIDE'); end if;
  if p_subtotal < c.min_subtotal then return jsonb_build_object('ok', false, 'reason', 'COUPON_MINIMUM', 'min', c.min_subtotal); end if;
  d := case when c.kind = 'percent' then floor(p_subtotal * c.value / 100.0)::int else least(c.value, p_subtotal) end;
  return jsonb_build_object('ok', true, 'discount', d, 'code', c.code, 'label', case when c.kind = 'percent' then '-' || c.value || ' %' else '-' || c.value || ' F' end);
end $$;
grant execute on function public.coupon_discount(uuid, text, int) to authenticated;

-- place_orders : identique, avec coupon facultatif par boutique (p_delivery.coupons[shop_id] = code).
create or replace function public.place_orders(p_items jsonb, p_delivery jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  it jsonb; p public.products; v public.product_variants; sh public.shops; z public.shop_delivery_zones;
  qty int; unit int; label text; img text;
  shop_ids uuid[]; sid uuid; oid uuid; num text; sub int; result jsonb := '[]'::jsonb; zone_id uuid;
  ccode text; cres jsonb; disc int;
begin
  if uid is null then raise exception 'NON_CONNECTE'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'PANIER_VIDE'; end if;
  if jsonb_array_length(p_items) > 50 then raise exception 'PANIER_TROP_GRAND'; end if;
  if char_length(trim(coalesce(p_delivery ->> 'recipient_name', ''))) < 2 then raise exception 'NOM_REQUIS'; end if;
  if char_length(regexp_replace(coalesce(p_delivery ->> 'phone', ''), '\D', '', 'g')) < 9 then raise exception 'TELEPHONE_INVALIDE'; end if;
  if coalesce(trim(p_delivery ->> 'region'), '') = '' or coalesce(trim(p_delivery ->> 'city'), '') = '' then raise exception 'ADRESSE_REQUISE'; end if;

  select array_agg(distinct pr.shop_id) into shop_ids
  from jsonb_array_elements(p_items) e join public.products pr on pr.id = (e ->> 'product_id')::uuid;
  if shop_ids is null then raise exception 'PRODUIT_INTROUVABLE'; end if;

  foreach sid in array shop_ids loop
    select * into sh from public.shops where id = sid for share;
    if sh.owner_id = uid then raise exception 'ACHAT_PROPRE_BOUTIQUE'; end if;
    if not public.shop_is_public(sid) then raise exception 'BOUTIQUE_INDISPONIBLE'; end if;

    num := 'MS-' || to_char(now() at time zone 'Africa/Dakar', 'YYMMDD') || '-' || nextval('public.order_number_seq');
    insert into public.orders (number, buyer_id, shop_id, subtotal, total, recipient_name, phone, region, city,
                               address_details, note, payment_method)
    values (num, uid, sid, 0, 0, trim(p_delivery ->> 'recipient_name'), trim(p_delivery ->> 'phone'),
            trim(p_delivery ->> 'region'), trim(p_delivery ->> 'city'), coalesce(trim(p_delivery ->> 'address_details'), ''),
            left(coalesce(trim(p_delivery ->> 'note'), ''), 500), coalesce(p_delivery ->> 'payment_method', 'cash_on_delivery'))
    returning id into oid;

    sub := 0;
    for it in select * from jsonb_array_elements(p_items) loop
      select * into p from public.products where id = (it ->> 'product_id')::uuid and shop_id = sid for update;
      continue when not found;
      if p.status <> 'published' then raise exception 'PRODUIT_INDISPONIBLE:%', p.title; end if;
      if p.availability = 'out_of_stock' then raise exception 'RUPTURE:%', p.title; end if;
      qty := greatest(1, least(99, coalesce((it ->> 'quantity')::int, 1)));
      unit := p.price; label := null; v := null;
      if nullif(it ->> 'variant_id', '') is not null then
        select * into v from public.product_variants where id = (it ->> 'variant_id')::uuid and product_id = p.id and active for update;
        if not found then raise exception 'VARIANTE_INDISPONIBLE:%', p.title; end if;
        unit := coalesce(v.price, p.price);
        label := concat_ws(' · ', v.size, v.color, v.model);
        if v.stock is not null then
          if v.stock < qty then raise exception 'STOCK_INSUFFISANT:%', p.title; end if;
          update public.product_variants set stock = stock - qty where id = v.id;
        end if;
      elsif exists(select 1 from public.product_variants where product_id = p.id and active) then
        raise exception 'VARIANTE_REQUISE:%', p.title;
      elsif p.stock is not null then
        if p.stock < qty then raise exception 'STOCK_INSUFFISANT:%', p.title; end if;
        update public.products set stock = stock - qty where id = p.id;
      end if;
      select url into img from public.product_images where product_id = p.id order by position limit 1;
      insert into public.order_items (order_id, product_id, variant_id, title, variant_label, sku, image_url, unit_price, quantity, line_total)
      values (oid, p.id, v.id, p.title, nullif(label, ''), coalesce(v.sku, p.sku), img, unit, qty, unit * qty);
      sub := sub + unit * qty;
    end loop;

    disc := 0; ccode := nullif(upper(trim(coalesce(p_delivery -> 'coupons' ->> sid::text, ''))), '');
    if ccode is not null then
      cres := public.coupon_discount(sid, ccode, sub);
      if not (cres ->> 'ok')::boolean then raise exception '%:%', cres ->> 'reason', sh.name; end if;
      disc := (cres ->> 'discount')::int;
      update public.coupons set uses = uses + 1 where shop_id = sid and code = ccode;
    end if;

    zone_id := nullif(p_delivery -> 'zones' ->> sid::text, '')::uuid;
    z := null;
    if zone_id is not null then
      select * into z from public.shop_delivery_zones where id = zone_id and shop_id = sid and active;
    end if;
    update public.orders set subtotal = sub, discount = disc, coupon_code = ccode, delivery_zone_id = z.id,
      delivery_method = coalesce(z.method, 'delivery'), delivery_label = z.name,
      delivery_fee = z.fee, total = sub - disc + coalesce(z.fee, 0)
    where id = oid;

    insert into public.order_events (order_id, status, actor) values (oid, 'pending', 'buyer');
    insert into public.notifications (user_id, kind, title, body, link)
    values (sh.owner_id, 'order', 'Nouvelle commande ' || num, 'Une nouvelle commande attend votre confirmation.', '/vendeur/commandes/' || oid);
    result := result || jsonb_build_object('id', oid, 'number', num, 'shop', sh.name);
  end loop;
  return result;
end $$;

-- ───────────────────────── C8 : parrainage vendeurs (1 mois offert au parrain) ─────────────────────────
alter table public.profiles add column if not exists referral_code text unique;
alter table public.shops add column if not exists referred_by uuid references public.profiles(id) on delete set null,
  add column if not exists referral_rewarded_at timestamptz;
-- shops et profiles utilisent des droits par colonne (migration 3) : ces nouvelles colonnes ne sont pas modifiables par les utilisateurs.

create or replace function public.my_referral_code() returns text
language plpgsql security definer set search_path = public as $$
declare c text;
begin
  if auth.uid() is null then raise exception 'COMPTE_REQUIS'; end if;
  select referral_code into c from public.profiles where id = auth.uid();
  if c is null then
    loop
      c := upper(substr(md5(random()::text || auth.uid()::text), 1, 6));
      begin update public.profiles set referral_code = c where id = auth.uid(); exit;
      exception when unique_violation then null; end;
    end loop;
  end if;
  return c;
end $$;

-- Le nouveau vendeur indique son parrain (une seule fois, dans les 7 jours après la création de sa boutique).
create or replace function public.set_shop_referrer(p_code text) returns void
language plpgsql security definer set search_path = public as $$
declare sid uuid := public.my_shop_id(); ref uuid; s public.shops;
begin
  if sid is null then raise exception 'AUCUNE_BOUTIQUE'; end if;
  select * into s from public.shops where id = sid;
  if s.referred_by is not null then raise exception 'PARRAIN_DEJA_INDIQUE'; end if;
  if s.created_at < now() - interval '7 days' then raise exception 'PARRAINAGE_EXPIRE'; end if;
  select id into ref from public.profiles where referral_code = upper(trim(p_code));
  if ref is null or ref = auth.uid() then raise exception 'CODE_PARRAIN_INVALIDE'; end if;
  update public.shops set referred_by = ref where id = sid;
end $$;

create or replace function public.reward_referrer(p_shop uuid) returns void
language plpgsql security definer set search_path = public as $$
declare s public.shops; ref_shop uuid; rs public.subscriptions; st public.subscription_status;
begin
  select * into s from public.shops where id = p_shop for update;
  if s.referred_by is null or s.referral_rewarded_at is not null then return; end if;
  update public.shops set referral_rewarded_at = now() where id = p_shop;
  select id into ref_shop from public.shops where owner_id = s.referred_by;
  if ref_shop is not null then
    select * into rs from public.subscriptions where shop_id = ref_shop for update;
    st := public.subscription_effective_status(rs);
    if st = 'active' then update public.subscriptions set current_period_end = current_period_end + interval '30 days', updated_at = now() where shop_id = ref_shop;
    elsif st = 'trial' then update public.subscriptions set trial_ends_at = trial_ends_at + interval '30 days', updated_at = now() where shop_id = ref_shop;
    else update public.subscriptions set status = 'active', current_period_end = now() + interval '30 days', updated_at = now() where shop_id = ref_shop and status <> 'suspended';
    end if;
  end if;
  insert into public.notifications (user_id, kind, title, body, link) values (s.referred_by, 'subscription', '1 mois offert grâce au parrainage',
    'La boutique « ' || s.name || ' » que vous avez parrainée s''est abonnée. Merci !', '/vendeur/abonnement');
end $$;
revoke execute on function public.reward_referrer(uuid) from public, anon, authenticated;

-- Validation d'un paiement : identique à la migration 10, + récompense du parrain au premier paiement validé.
create or replace function public.admin_review_subscription_payment(p_payment uuid, p_approve boolean, p_days int default null) returns void
language plpgsql security definer set search_path = public as $$
declare pay public.subscription_payments; owner uuid; s public.subscriptions; base timestamptz; v_days int;
begin
  if not public.is_platform_admin() then raise exception 'INTERDIT'; end if;
  select * into pay from public.subscription_payments where id = p_payment and status = 'pending' for update;
  if not found then raise exception 'PAIEMENT_INTROUVABLE'; end if;
  v_days := coalesce(p_days, case when pay.cycle = 'yearly' then 365 else 30 end);
  select owner_id into owner from public.shops where id = pay.shop_id;
  update public.subscription_payments set status = case when p_approve then 'validated' else 'rejected' end,
    validated_at = now(), validated_by = auth.uid() where id = p_payment;
  select * into s from public.subscriptions where shop_id = pay.shop_id for update;
  if p_approve then
    base := greatest(now(), coalesce(case when public.subscription_effective_status(s) = 'active' then s.current_period_end end, now()));
    update public.subscriptions set status = 'active', plan_code = coalesce(pay.plan_code, plan_code),
      current_period_end = base + make_interval(days => v_days), updated_at = now() where shop_id = pay.shop_id;
    insert into public.notifications (user_id, kind, title, body, link)
    values (owner, 'subscription', 'Abonnement activé',
      'Votre paiement a été vérifié. Formule ' || coalesce((select name from public.subscription_plans where code = pay.plan_code), '') ||
      case when pay.cycle = 'yearly' then ' (annuelle)' else ' (mensuelle)' end || ' active jusqu''au ' ||
      to_char(base + make_interval(days => v_days), 'DD/MM/YYYY') || '.', '/vendeur/abonnement');
    perform public.reward_referrer(pay.shop_id);
  else
    update public.subscriptions set status = case when s.status = 'pending_payment' then 'expired' else s.status end, updated_at = now()
    where shop_id = pay.shop_id;
    insert into public.notifications (user_id, kind, title, body, link)
    values (owner, 'subscription', 'Paiement non validé', 'Nous n''avons pas pu vérifier votre paiement. Vérifiez la référence et réessayez.', '/vendeur/abonnement');
  end if;
end $$;

-- ───────────────────────── C10 : vérification d'identité du vendeur ─────────────────────────
create table if not exists public.shop_verifications (
  shop_id uuid primary key references public.shops(id) on delete cascade,
  legal_name text not null check (char_length(legal_name) between 3 and 120),
  id_type text not null check (id_type in ('cni', 'passeport', 'ninea')),
  id_last4 text not null check (id_last4 ~ '^[A-Za-z0-9]{2,6}$'),
  document_path text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  note text,
  submitted_at timestamptz not null default now(),
  decided_at timestamptz
);
alter table public.shop_verifications enable row level security;
create policy owner_or_admin_read on public.shop_verifications for select using (public.is_shop_owner(shop_id) or public.is_platform_admin());
revoke insert, update, delete on public.shop_verifications from anon, authenticated;

create or replace function public.submit_verification(p_name text, p_type text, p_last4 text, p_path text) returns void
language plpgsql security definer set search_path = public as $$
declare sid uuid := public.my_shop_id();
begin
  if sid is null then raise exception 'AUCUNE_BOUTIQUE'; end if;
  if p_path not like 'kyc/' || sid::text || '/%' then raise exception 'ACTION_INVALIDE'; end if;
  insert into public.shop_verifications (shop_id, legal_name, id_type, id_last4, document_path) values (sid, trim(p_name), p_type, trim(p_last4), p_path)
  on conflict (shop_id) do update set legal_name = excluded.legal_name, id_type = excluded.id_type, id_last4 = excluded.id_last4,
    document_path = excluded.document_path, status = 'pending', note = null, submitted_at = now(), decided_at = null;
end $$;

create or replace function public.admin_decide_verification(p_shop uuid, p_approve boolean, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare owner uuid;
begin
  if not public.is_platform_admin() then raise exception 'INTERDIT'; end if;
  update public.shop_verifications set status = case when p_approve then 'approved' else 'rejected' end, decided_at = now(), note = p_note where shop_id = p_shop;
  if not found then raise exception 'ACTION_INTROUVABLE'; end if;
  update public.shops set verified_at = case when p_approve then now() else verified_at end where id = p_shop;
  select owner_id into owner from public.shops where id = p_shop;
  insert into public.notifications (user_id, kind, title, body, link) values (owner, 'shop',
    case when p_approve then 'Boutique vérifiée' else 'Vérification refusée' end,
    case when p_approve then 'Votre identité est vérifiée : le badge « Boutique vérifiée » est affiché.' else coalesce(p_note, 'Le document n''a pas pu être vérifié. Envoyez un document lisible.') end,
    '/vendeur/confiance');
end $$;

do $$
begin
  if exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('kyc', 'kyc', false, 5242880, array['image/webp', 'image/jpeg', 'image/png', 'application/pdf'])
    on conflict (id) do update set public = false;
    execute 'drop policy if exists kyc_owner_insert on storage.objects';
    execute $p$ create policy kyc_owner_insert on storage.objects for insert to authenticated with check (
      bucket_id = 'kyc' and (storage.foldername(name))[1] = public.my_shop_id()::text) $p$;
    execute 'drop policy if exists kyc_read on storage.objects';
    execute $p$ create policy kyc_read on storage.objects for select to authenticated using (
      bucket_id = 'kyc' and ((storage.foldername(name))[1] = public.my_shop_id()::text or public.is_platform_admin())) $p$;
  end if;
end $$;

do $$ declare f text; begin
  foreach f in array array['public.ai_feedback(bigint, int)', 'public.traffic_sources(int)', 'public.set_order_tracking(uuid, text)',
    'public.my_referral_code()', 'public.set_shop_referrer(text)', 'public.submit_verification(text, text, text, text)',
    'public.admin_decide_verification(uuid, boolean, text)', 'public.admin_review_subscription_payment(uuid, boolean, int)'] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
