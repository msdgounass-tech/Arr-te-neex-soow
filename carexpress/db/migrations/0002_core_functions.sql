-- ═══════════════════════════════════════════════════════════════════════
--  CarExpress — logique métier en base
--  Tous les calculs d'argent et toutes les transitions de statut passent par
--  ces fonctions, exécutées en transaction. Le serveur web et les futures
--  applications mobiles partagent exactement les mêmes règles.
--  Les erreurs métier sont levées avec un code lisible : « CX:CODE ».
-- ═══════════════════════════════════════════════════════════════════════
set search_path = cx, extensions, public;

-- ── Utilitaires ────────────────────────────────────────────────────────
create or replace function cx.setting(p_key text) returns jsonb
language sql stable as $$ select value from cx.settings where key = p_key $$;

create or replace function cx.fail(p_code text, p_detail text default null) returns void
language plpgsql as $$
begin
  raise exception using errcode = 'P0001', message = 'CX:' || p_code, detail = coalesce(p_detail, '');
end $$;

create or replace function cx.touch_updated_at() returns trigger
language plpgsql as $$ begin new.updated_at := now(); return new; end $$;

create trigger users_touch before update on cx.users for each row execute function cx.touch_updated_at();
create trigger vehicles_touch before update on cx.vehicles for each row execute function cx.touch_updated_at();
create trigger bookings_touch before update on cx.bookings for each row execute function cx.touch_updated_at();
create trigger payments_touch before update on cx.payments for each row execute function cx.touch_updated_at();
create trigger tickets_touch before update on cx.support_tickets for each row execute function cx.touch_updated_at();

create or replace function cx.notify(p_user uuid, p_type text, p_data jsonb default '{}', p_link text default null) returns void
language sql as $$
  insert into cx.notifications(user_id, type, data, link) values (p_user, p_type, coalesce(p_data, '{}'), p_link);
$$;

create or replace function cx.log_booking(p_booking uuid, p_actor uuid, p_role text, p_event text, p_data jsonb default '{}') returns void
language sql as $$
  insert into cx.booking_events(booking_id, actor_id, actor_role, event, data) values (p_booking, p_actor, p_role, p_event, coalesce(p_data, '{}'));
$$;

-- Distance en km (formule de haversine)
create or replace function cx.distance_km(lat1 double precision, lng1 double precision, lat2 double precision, lng2 double precision)
returns double precision language sql immutable as $$
  select case when lat1 is null or lat2 is null or lng1 is null or lng2 is null then null else
    6371 * 2 * asin(sqrt(power(sin(radians(lat2 - lat1) / 2), 2) + cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)))
  end
$$;

create or replace function cx.is_admin(p_user uuid, p_permission text default null) returns boolean
language sql stable as $$
  select exists (
    select 1 from cx.admin_members a join cx.users u on u.id = a.user_id
    where a.user_id = p_user and u.status = 'active'
      and (a.is_super or p_permission is null or p_permission = any(a.permissions))
  )
$$;

-- Limitation de débit : renvoie true si l'action est autorisée.
create or replace function cx.rate_limit_hit(p_bucket text, p_limit int, p_window_seconds int) returns boolean
language plpgsql as $$
declare
  w timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  n int;
begin
  insert into cx.rate_limits(bucket, window_start, hits) values (p_bucket, w, 1)
  on conflict (bucket, window_start) do update set hits = cx.rate_limits.hits + 1
  returning hits into n;
  if random() < 0.01 then delete from cx.rate_limits where window_start < now() - interval '1 day'; end if;
  return n <= p_limit;
end $$;

-- ── Vérifications ──────────────────────────────────────────────────────
-- Documents valides = approuvés et non expirés.
create or replace function cx.has_valid_doc(p_user uuid, p_types cx.document_type[], p_vehicle uuid default null) returns boolean
language sql stable as $$
  select exists (
    select 1 from cx.documents d
    where d.user_id = p_user and d.type = any(p_types) and d.status = 'approved'
      and (d.expires_on is null or d.expires_on >= (now() at time zone 'Africa/Dakar')::date)
      and (p_vehicle is null or d.vehicle_id = p_vehicle)
  )
$$;

create or replace function cx.has_doc(p_user uuid, p_types cx.document_type[], p_vehicle uuid default null) returns boolean
language sql stable as $$
  select exists (
    select 1 from cx.documents d
    where d.user_id = p_user and d.type = any(p_types) and d.status in ('pending', 'approved')
      and (p_vehicle is null or d.vehicle_id = p_vehicle)
  )
$$;

-- Éléments manquants pour publier un véhicule. strict = exige des documents approuvés (validation admin).
create or replace function cx.vehicle_publication_checklist(p_vehicle uuid, p_strict boolean default false) returns text[]
language plpgsql stable as $$
declare
  v cx.vehicles; u cx.users; missing text[] := '{}';
  photos int;
begin
  select * into v from cx.vehicles where id = p_vehicle;
  select * into u from cx.users where id = v.owner_id;
  if u.email_verified_at is null then missing := array_append(missing, 'owner_email_verified'); end if;
  if u.phone_verified_at is null then missing := array_append(missing, 'owner_phone_verified'); end if;
  select count(*) into photos from cx.vehicle_photos where vehicle_id = p_vehicle;
  if photos < 3 then missing := array_append(missing, 'photos_min_3'); end if;
  if length(coalesce(v.description, '')) < 40 then missing := array_append(missing, 'description'); end if;
  if v.pickup_available and coalesce(v.pickup_address, '') = '' then missing := array_append(missing, 'pickup_address'); end if;

  if p_strict then
    if not cx.has_valid_doc(v.owner_id, array['id_card', 'passport']::cx.document_type[]) then missing := array_append(missing, 'owner_identity'); end if;
    if u.owner_type in ('agency', 'company') and not cx.has_valid_doc(v.owner_id, array['business_registration']::cx.document_type[]) then missing := array_append(missing, 'business_registration'); end if;
    if not cx.has_valid_doc(v.owner_id, array['vehicle_registration']::cx.document_type[], p_vehicle) then missing := array_append(missing, 'vehicle_registration'); end if;
    if not cx.has_valid_doc(v.owner_id, array['technical_inspection']::cx.document_type[], p_vehicle) then missing := array_append(missing, 'technical_inspection'); end if;
    if v.insurance_type = 'owner' and not cx.has_valid_doc(v.owner_id, array['vehicle_insurance']::cx.document_type[], p_vehicle) then missing := array_append(missing, 'vehicle_insurance'); end if;
  else
    if not cx.has_doc(v.owner_id, array['id_card', 'passport']::cx.document_type[]) then missing := array_append(missing, 'owner_identity'); end if;
    if u.owner_type in ('agency', 'company') and not cx.has_doc(v.owner_id, array['business_registration']::cx.document_type[]) then missing := array_append(missing, 'business_registration'); end if;
    if not cx.has_doc(v.owner_id, array['vehicle_registration']::cx.document_type[], p_vehicle) then missing := array_append(missing, 'vehicle_registration'); end if;
    if not cx.has_doc(v.owner_id, array['technical_inspection']::cx.document_type[], p_vehicle) then missing := array_append(missing, 'technical_inspection'); end if;
    if v.insurance_type = 'owner' and not cx.has_doc(v.owner_id, array['vehicle_insurance']::cx.document_type[], p_vehicle) then missing := array_append(missing, 'vehicle_insurance'); end if;
  end if;
  if v.insurance_type = 'partner' and not exists (
    select 1 from cx.insurance_partners p where p.id = v.insurance_partner_id and p.active and p.contract_confirmed
  ) then missing := array_append(missing, 'partner_insurance_inactive'); end if;
  return missing;
end $$;

-- Éléments manquants pour qu'un client loue SANS chauffeur.
create or replace function cx.self_drive_checklist(p_client uuid, p_vehicle uuid) returns text[]
language plpgsql stable as $$
declare
  u cx.users; v cx.vehicles; lic cx.documents; missing text[] := '{}';
  today date := (now() at time zone 'Africa/Dakar')::date;
begin
  select * into u from cx.users where id = p_client;
  select * into v from cx.vehicles where id = p_vehicle;
  if not cx.has_valid_doc(p_client, array['id_card', 'passport']::cx.document_type[]) then missing := array_append(missing, 'identity'); end if;
  select * into lic from cx.documents d
   where d.user_id = p_client and d.type = 'driver_license' and d.status = 'approved' and (d.expires_on is null or d.expires_on >= today)
   order by d.reviewed_at desc nulls last limit 1;
  if lic.id is null then
    missing := array_append(missing, 'driver_license');
  elsif lic.issued_on is not null and lic.issued_on > today - make_interval(years => v.min_license_years) then
    missing := array_append(missing, 'license_too_recent');
  end if;
  if u.birth_date is null then missing := array_append(missing, 'birth_date');
  elsif u.birth_date > today - make_interval(years => v.min_driver_age) then missing := array_append(missing, 'driver_too_young');
  end if;
  return missing;
end $$;

-- ── Devis ──────────────────────────────────────────────────────────────
-- Calcule tous les montants d'une location. Ne modifie rien.
create or replace function cx.quote(
  p_vehicle uuid, p_start timestamptz, p_end timestamptz, p_with_driver boolean,
  p_handover cx.handover_mode, p_delivery_zone int default null, p_plan cx.payment_plan default 'full'
) returns jsonb
language plpgsql stable as $$
declare
  v cx.vehicles;
  cfg_c jsonb := cx.setting('commission');
  cfg_d jsonb := cx.setting('deposit');
  cfg_b jsonb := cx.setting('booking');
  days int; daily int; rental int; discount int := 0; delivery int := 0; insurance int := 0;
  total int; base int; rate numeric; commission int; deposit int; due_now int;
  partner cx.insurance_partners;
  dz cx.owner_delivery_zones;
begin
  select * into v from cx.vehicles where id = p_vehicle;
  if v.id is null then perform cx.fail('VEHICLE_NOT_FOUND'); end if;
  if p_end <= p_start then perform cx.fail('INVALID_PERIOD'); end if;

  days := greatest(1, ceil(extract(epoch from (p_end - p_start)) / 86400.0)::int);
  if days < v.min_days then perform cx.fail('BELOW_MIN_DAYS', v.min_days::text); end if;
  if days > v.max_days then perform cx.fail('ABOVE_MAX_DAYS', v.max_days::text); end if;

  if p_with_driver then
    if not v.offers_with_driver then perform cx.fail('MODE_NOT_OFFERED'); end if;
    daily := v.price_with_driver;
  else
    if not v.offers_self_drive then perform cx.fail('MODE_NOT_OFFERED'); end if;
    daily := v.price_self_drive;
  end if;

  rental := daily * days;
  if days >= 30 and v.monthly_discount_pct > 0 then
    discount := round(rental * v.monthly_discount_pct / 100.0);
  elsif days >= 7 and v.weekly_discount_pct > 0 then
    discount := round(rental * v.weekly_discount_pct / 100.0);
  end if;

  if p_handover = 'delivery' then
    if not v.delivery_available then perform cx.fail('DELIVERY_NOT_OFFERED'); end if;
    select * into dz from cx.owner_delivery_zones where id = p_delivery_zone and owner_id = v.owner_id and active;
    if dz.id is null then perform cx.fail('DELIVERY_ZONE_INVALID'); end if;
    delivery := dz.fee;
  elsif not v.pickup_available then
    perform cx.fail('PICKUP_NOT_OFFERED');
  end if;

  if v.insurance_type = 'partner' then
    select * into partner from cx.insurance_partners where id = v.insurance_partner_id and active and contract_confirmed;
    if partner.id is null then perform cx.fail('PARTNER_INSURANCE_INACTIVE'); end if;
    insurance := partner.daily_premium * days;
  end if;

  total := rental - discount + delivery + insurance;

  -- Base de commission configurable
  base := rental - discount;
  if coalesce((cfg_c->>'include_delivery')::boolean, false) then base := base + delivery; end if;
  if coalesce((cfg_c->>'include_insurance')::boolean, false) then base := base + insurance; end if;
  if coalesce((cfg_c->>'include_security_deposit')::boolean, false) then base := base + v.security_deposit; end if;
  rate := coalesce((cfg_c->>'rate')::numeric, 0.10);
  commission := round(base * rate);

  -- Acompte : au moins le pourcentage configuré, le minimum configuré et la commission.
  deposit := least(total, greatest(
    ceil(total * coalesce((cfg_d->>'percent')::numeric, 30) / 100.0)::int,
    coalesce((cfg_d->>'min_amount')::int, 0),
    commission));

  if p_plan = 'deposit' then
    if not coalesce((cfg_d->>'enabled')::boolean, true) then perform cx.fail('DEPOSIT_DISABLED'); end if;
    due_now := deposit;
  elsif p_plan = 'cash' then
    if not coalesce((cfg_b->>'cash_enabled')::boolean, true) then perform cx.fail('CASH_DISABLED'); end if;
    due_now := 0;
  else
    due_now := total;
  end if;

  return jsonb_build_object(
    'vehicle_id', v.id, 'days', days, 'with_driver', p_with_driver, 'handover', p_handover,
    'daily_rate', daily, 'rental_amount', rental, 'discount_amount', discount,
    'delivery_fee', delivery, 'insurance_fee', insurance, 'insurance_type', v.insurance_type,
    'insurance_partner_id', v.insurance_partner_id, 'insurance_partner_name', partner.name,
    'security_deposit', v.security_deposit, 'total_amount', total,
    'commission_rate', rate, 'commission_base', base, 'commission_amount', commission,
    'owner_amount', total - commission, 'deposit_amount', deposit,
    'balance_after_deposit', total - deposit, 'payment_plan', p_plan, 'amount_due_now', due_now,
    'delivery_zone_id', dz.id
  );
end $$;

-- ── Disponibilité ──────────────────────────────────────────────────────
create or replace function cx.is_available(p_vehicle uuid, p_start timestamptz, p_end timestamptz) returns boolean
language sql stable as $$
  select not exists (
    select 1 from cx.vehicle_calendar c where c.vehicle_id = p_vehicle and c.period && tstzrange(p_start, p_end, '[)')
  )
$$;

-- Libère les réservations dont le délai de paiement est dépassé.
create or replace function cx.expire_holds() returns int
language plpgsql as $$
declare r record; n int := 0;
begin
  for r in
    select id, client_id, reference from cx.bookings
    where status = 'pending_payment' and hold_expires_at < now()
    for update skip locked
  loop
    update cx.bookings set status = 'expired' where id = r.id;
    delete from cx.vehicle_calendar where booking_id = r.id;
    update cx.payments set status = 'cancelled', failure_reason = 'hold_expired' where booking_id = r.id and status = 'pending';
    perform cx.log_booking(r.id, null, 'system', 'expired');
    perform cx.notify(r.client_id, 'booking_expired', jsonb_build_object('reference', r.reference), '/compte/reservations/' || r.id);
    n := n + 1;
  end loop;
  return n;
end $$;

-- ── Création d'une réservation ─────────────────────────────────────────
create or replace function cx.create_booking(
  p_client uuid, p_vehicle uuid, p_start timestamptz, p_end timestamptz, p_with_driver boolean,
  p_handover cx.handover_mode, p_delivery_zone int, p_delivery_address text,
  p_delivery_lat double precision, p_delivery_lng double precision,
  p_plan cx.payment_plan, p_accept_terms boolean, p_note text default null
) returns uuid
language plpgsql as $$
declare
  v cx.vehicles; c cx.users; o cx.users;
  q jsonb; cfg_b jsonb := cx.setting('booking');
  booking_id uuid; ref text; missing text[];
  pending_count int; cash_count int;
  hold_minutes int := coalesce((cfg_b->>'hold_minutes')::int, 30);
begin
  perform cx.expire_holds();

  if not coalesce(p_accept_terms, false) then perform cx.fail('TERMS_NOT_ACCEPTED'); end if;
  select * into c from cx.users where id = p_client;
  if c.id is null or c.status <> 'active' then perform cx.fail('ACCOUNT_INACTIVE'); end if;
  if c.phone_verified_at is null or c.email_verified_at is null then perform cx.fail('CONTACT_NOT_VERIFIED'); end if;

  -- Verrou par véhicule : sérialise les réservations concurrentes du même véhicule
  -- (la contrainte d'exclusion reste la garantie finale contre les chevauchements).
  perform pg_advisory_xact_lock(hashtextextended('vehicle:' || p_vehicle::text, 0));
  select * into v from cx.vehicles where id = p_vehicle;
  if v.id is null or v.status <> 'published' then perform cx.fail('VEHICLE_NOT_BOOKABLE'); end if;
  if v.owner_id = p_client then perform cx.fail('OWN_VEHICLE'); end if;
  select * into o from cx.users where id = v.owner_id;
  if o.status <> 'active' then perform cx.fail('VEHICLE_NOT_BOOKABLE'); end if;

  if p_start < now() + make_interval(hours => coalesce((cfg_b->>'min_lead_hours')::int, 2)) then perform cx.fail('START_TOO_SOON'); end if;
  if p_start > now() + make_interval(days => coalesce((cfg_b->>'max_advance_days')::int, 180)) then perform cx.fail('START_TOO_FAR'); end if;

  if not p_with_driver then
    missing := cx.self_drive_checklist(p_client, p_vehicle);
    if array_length(missing, 1) > 0 then perform cx.fail('SELF_DRIVE_REQUIREMENTS', array_to_string(missing, ',')); end if;
  end if;

  if p_handover = 'delivery' and coalesce(trim(p_delivery_address), '') = '' then perform cx.fail('DELIVERY_ADDRESS_REQUIRED'); end if;

  -- Protection contre les abus
  select count(*) into pending_count from cx.bookings where client_id = p_client and status = 'pending_payment';
  if pending_count >= coalesce((cfg_b->>'max_pending_per_client')::int, 3) then perform cx.fail('TOO_MANY_PENDING'); end if;
  if p_plan = 'cash' then
    select count(*) into cash_count from cx.bookings
     where client_id = p_client and payment_plan = 'cash' and status in ('confirmed') and payment_status = 'cash_pending';
    if cash_count >= coalesce((cfg_b->>'max_cash_unpaid_per_client')::int, 2) then perform cx.fail('TOO_MANY_CASH'); end if;
  end if;

  q := cx.quote(p_vehicle, p_start, p_end, p_with_driver, p_handover, p_delivery_zone, p_plan);

  ref := 'CX' || to_char(now() at time zone 'Africa/Dakar', 'YYMM') || '-' || nextval('cx.booking_ref_seq');

  insert into cx.bookings(
    reference, vehicle_id, client_id, owner_id, start_at, end_at, days, with_driver, handover,
    delivery_zone_id, delivery_address, delivery_lat, delivery_lng, insurance_type, insurance_partner_id,
    status, payment_status, payment_plan,
    daily_rate, rental_amount, discount_amount, delivery_fee, insurance_fee, security_deposit, total_amount,
    commission_rate, commission_base, commission_amount, owner_amount, amount_due_now,
    cancellation_policy, commission_config, deposit_config, rental_conditions, terms_accepted_at, client_note, hold_expires_at
  ) values (
    ref, v.id, p_client, v.owner_id, p_start, p_end, (q->>'days')::int, p_with_driver, p_handover,
    case when p_handover = 'delivery' then p_delivery_zone end,
    case when p_handover = 'delivery' then trim(p_delivery_address) end,
    case when p_handover = 'delivery' then p_delivery_lat end,
    case when p_handover = 'delivery' then p_delivery_lng end,
    v.insurance_type, case when v.insurance_type = 'partner' then v.insurance_partner_id end,
    case when p_plan = 'cash' then 'confirmed' else 'pending_payment' end::cx.booking_status,
    case when p_plan = 'cash' then 'cash_pending' else 'unpaid' end::cx.booking_pay_status,
    p_plan,
    (q->>'daily_rate')::int, (q->>'rental_amount')::int, (q->>'discount_amount')::int, (q->>'delivery_fee')::int,
    (q->>'insurance_fee')::int, (q->>'security_deposit')::int, (q->>'total_amount')::int,
    (q->>'commission_rate')::numeric, (q->>'commission_base')::int, (q->>'commission_amount')::int,
    (q->>'owner_amount')::int, (q->>'amount_due_now')::int,
    (select jsonb_build_object('slug', p.slug, 'rules', p.rules) from cx.cancellation_policies p where p.id = v.cancellation_policy_id),
    cx.setting('commission'), cx.setting('deposit') || jsonb_build_object('deposit_amount', (q->>'deposit_amount')::int),
    v.rental_conditions, now(), nullif(trim(p_note), ''),
    case when p_plan = 'cash' then null else now() + make_interval(mins => hold_minutes) end
  ) returning id into booking_id;

  begin
    insert into cx.vehicle_calendar(vehicle_id, period, kind, booking_id, created_by)
    values (v.id, tstzrange(p_start, p_end, '[)'), 'booking', booking_id, p_client);
  exception when exclusion_violation then
    perform cx.fail('VEHICLE_UNAVAILABLE');
  end;

  perform cx.log_booking(booking_id, p_client, 'client', 'created', q);
  if p_plan = 'cash' then
    perform cx.notify(v.owner_id, 'booking_new_cash', jsonb_build_object('reference', ref, 'vehicle', v.title), '/proprietaire/reservations/' || booking_id);
    perform cx.notify(p_client, 'booking_confirmed_cash', jsonb_build_object('reference', ref, 'vehicle', v.title), '/compte/reservations/' || booking_id);
  end if;
  return booking_id;
end $$;

-- ── Paiements ──────────────────────────────────────────────────────────
-- Prépare un paiement en ligne (idempotent : réutilise un paiement en attente identique).
create or replace function cx.start_payment(p_booking uuid, p_client uuid, p_provider cx.payment_provider, p_kind cx.payment_kind)
returns cx.payments
language plpgsql as $$
declare b cx.bookings; p cx.payments; amount int;
begin
  if p_provider = 'cash' then perform cx.fail('INVALID_PROVIDER'); end if;
  perform cx.expire_holds();
  select * into b from cx.bookings where id = p_booking for update;
  if b.id is null or b.client_id <> p_client then perform cx.fail('BOOKING_NOT_FOUND'); end if;

  if p_kind = 'balance' then
    if b.status not in ('confirmed', 'in_progress') or b.payment_status <> 'deposit_paid' then perform cx.fail('NOTHING_TO_PAY'); end if;
    amount := b.total_amount - b.amount_paid_online;
  else
    if b.status <> 'pending_payment' then perform cx.fail('NOTHING_TO_PAY'); end if;
    if (p_kind = 'deposit') <> (b.payment_plan = 'deposit') then perform cx.fail('PAYMENT_KIND_MISMATCH'); end if;
    amount := b.amount_due_now;
  end if;
  if amount <= 0 then perform cx.fail('NOTHING_TO_PAY'); end if;

  -- Paiement déjà en attente : on le réutilise s'il vise le même prestataire, sinon on l'annule.
  select * into p from cx.payments where booking_id = b.id and kind = p_kind and status = 'pending';
  if p.id is not null then
    if p.provider = p_provider and p.amount = amount and p.created_at > now() - interval '20 minutes' then
      return p;
    end if;
    update cx.payments set status = 'cancelled', failure_reason = 'superseded' where id = p.id;
  end if;

  insert into cx.payments(booking_id, provider, kind, amount, idempotency_key)
  values (b.id, p_provider, p_kind, amount, b.id::text || ':' || p_kind || ':' || gen_random_uuid())
  returning * into p;
  perform cx.log_booking(b.id, p_client, 'client', 'payment_started', jsonb_build_object('payment_id', p.id, 'provider', p_provider, 'amount', amount));
  return p;
end $$;

create or replace function cx.attach_payment_checkout(p_payment uuid, p_provider_ref text, p_url text) returns void
language sql as $$
  update cx.payments set provider_ref = p_provider_ref, checkout_url = p_url where id = p_payment and status = 'pending';
$$;

-- Enregistre le résultat CONFIRMÉ d'un paiement (appelée uniquement après vérification
-- de la notification du prestataire). Idempotente et protégée contre les doublons.
create or replace function cx.record_payment_result(
  p_payment uuid, p_success boolean, p_provider_ref text, p_amount int, p_raw jsonb default '{}', p_failure text default null
) returns text
language plpgsql as $$
declare p cx.payments; b cx.bookings; already int;
begin
  select * into p from cx.payments where id = p_payment for update;
  if p.id is null then return 'unknown_payment'; end if;
  select * into b from cx.bookings where id = p.booking_id for update;

  if p.status = 'succeeded' then return 'already_succeeded'; end if;   -- jamais rétrogradé

  if not p_success then
    if p.status in ('pending') then
      update cx.payments set status = 'failed', failure_reason = coalesce(p_failure, 'provider_failed'),
        raw = p.raw || jsonb_build_object('result', p_raw), provider_ref = coalesce(provider_ref, p_provider_ref) where id = p.id;
      perform cx.log_booking(b.id, null, 'system', 'payment_failed', jsonb_build_object('payment_id', p.id, 'reason', p_failure));
      perform cx.notify(b.client_id, 'payment_failed', jsonb_build_object('reference', b.reference), '/compte/reservations/' || b.id);
    end if;
    return 'failed_recorded';
  end if;

  -- Succès
  if p_amount is distinct from p.amount then
    update cx.payments set status = 'failed', failure_reason = 'amount_mismatch', needs_refund = true,
      provider_ref = coalesce(provider_ref, p_provider_ref), raw = p.raw || jsonb_build_object('result', p_raw) where id = p.id;
    perform cx.log_booking(b.id, null, 'system', 'payment_amount_mismatch', jsonb_build_object('payment_id', p.id, 'expected', p.amount, 'received', p_amount));
    return 'amount_mismatch';
  end if;

  update cx.payments set status = 'succeeded', paid_at = now(), provider_ref = coalesce(provider_ref, p_provider_ref),
    raw = p.raw || jsonb_build_object('result', p_raw) where id = p.id;

  -- Doublon : un paiement de même nature a déjà été encaissé
  select count(*) into already from cx.payments where booking_id = b.id and kind = p.kind and status = 'succeeded' and id <> p.id;
  if already > 0 or (p.kind <> 'balance' and b.payment_status in ('paid', 'deposit_paid')) or (p.kind = 'balance' and b.payment_status = 'paid') then
    update cx.payments set needs_refund = true where id = p.id;
    insert into cx.refunds(booking_id, payment_id, amount, reason) values (b.id, p.id, p.amount, 'duplicate_payment');
    perform cx.log_booking(b.id, null, 'system', 'duplicate_payment', jsonb_build_object('payment_id', p.id));
    return 'duplicate_flagged';
  end if;

  -- Paiement arrivé après expiration : on tente de re-bloquer les dates.
  if b.status in ('expired', 'cancelled') then
    perform pg_advisory_xact_lock(hashtextextended('vehicle:' || b.vehicle_id::text, 0));
    if b.status = 'expired' and cx.is_available(b.vehicle_id, b.start_at, b.end_at) then
      insert into cx.vehicle_calendar(vehicle_id, period, kind, booking_id) values (b.vehicle_id, tstzrange(b.start_at, b.end_at, '[)'), 'booking', b.id);
      update cx.bookings set status = 'pending_payment' where id = b.id;
      b.status := 'pending_payment';
    else
      update cx.payments set needs_refund = true where id = p.id;
      insert into cx.refunds(booking_id, payment_id, amount, reason) values (b.id, p.id, p.amount, 'late_payment_unavailable');
      perform cx.log_booking(b.id, null, 'system', 'late_payment_refund', jsonb_build_object('payment_id', p.id));
      perform cx.notify(b.client_id, 'payment_refund_pending', jsonb_build_object('reference', b.reference, 'amount', p.amount), '/compte/reservations/' || b.id);
      return 'late_refund';
    end if;
  end if;

  update cx.bookings set
    amount_paid_online = amount_paid_online + p.amount,
    payment_status = case when p.kind = 'deposit' then 'deposit_paid' else 'paid' end::cx.booking_pay_status,
    status = case when status = 'pending_payment' then 'confirmed' else status end,
    hold_expires_at = null
  where id = b.id;

  perform cx.log_booking(b.id, null, 'system', 'payment_succeeded', jsonb_build_object('payment_id', p.id, 'provider', p.provider, 'kind', p.kind, 'amount', p.amount));
  if p.kind = 'balance' then
    perform cx.notify(b.client_id, 'balance_paid', jsonb_build_object('reference', b.reference, 'amount', p.amount), '/compte/reservations/' || b.id);
    perform cx.notify(b.owner_id, 'balance_paid_owner', jsonb_build_object('reference', b.reference, 'amount', p.amount), '/proprietaire/reservations/' || b.id);
  else
    perform cx.notify(b.client_id, 'booking_confirmed', jsonb_build_object('reference', b.reference, 'amount', p.amount), '/compte/reservations/' || b.id);
    perform cx.notify(b.owner_id, 'booking_new', jsonb_build_object('reference', b.reference, 'amount', p.amount), '/proprietaire/reservations/' || b.id);
  end if;
  return 'succeeded';
end $$;

-- Le propriétaire déclare avoir reçu un paiement en espèces (location en espèces ou solde après acompte).
create or replace function cx.declare_cash_received(p_booking uuid, p_owner uuid, p_amount int) returns void
language plpgsql as $$
declare b cx.bookings; expected int;
begin
  select * into b from cx.bookings where id = p_booking for update;
  if b.id is null or b.owner_id <> p_owner then perform cx.fail('BOOKING_NOT_FOUND'); end if;
  if b.status not in ('confirmed', 'in_progress', 'completed') then perform cx.fail('INVALID_STATUS'); end if;
  if b.payment_status not in ('cash_pending', 'deposit_paid') then perform cx.fail('NOTHING_TO_DECLARE'); end if;
  expected := b.total_amount - b.amount_paid_online;
  if p_amount is null or p_amount <= 0 or p_amount > expected then perform cx.fail('INVALID_AMOUNT', expected::text); end if;
  update cx.bookings set
    payment_status = case when b.payment_status = 'cash_pending' then 'cash_declared' else 'paid' end::cx.booking_pay_status,
    cash_declared_at = now(), cash_declared_amount = coalesce(cash_declared_amount, 0) + p_amount
  where id = b.id;
  perform cx.log_booking(b.id, p_owner, 'owner', 'cash_declared', jsonb_build_object('amount', p_amount, 'expected', expected));
  perform cx.notify(b.client_id, 'cash_receipt', jsonb_build_object('reference', b.reference, 'amount', p_amount), '/compte/reservations/' || b.id);
end $$;

-- ── Cycle de vie ───────────────────────────────────────────────────────
create or replace function cx.mark_picked_up(p_booking uuid, p_owner uuid) returns void
language plpgsql as $$
declare b cx.bookings;
begin
  select * into b from cx.bookings where id = p_booking for update;
  if b.id is null or b.owner_id <> p_owner then perform cx.fail('BOOKING_NOT_FOUND'); end if;
  if b.status <> 'confirmed' then perform cx.fail('INVALID_STATUS'); end if;
  if now() < b.start_at - interval '12 hours' then perform cx.fail('TOO_EARLY'); end if;
  update cx.bookings set status = 'in_progress', picked_up_at = now() where id = b.id;
  perform cx.log_booking(b.id, p_owner, 'owner', 'picked_up');
  perform cx.notify(b.client_id, 'booking_started', jsonb_build_object('reference', b.reference), '/compte/reservations/' || b.id);
end $$;

create or replace function cx.mark_returned(p_booking uuid, p_owner uuid) returns void
language plpgsql as $$
declare b cx.bookings;
begin
  select * into b from cx.bookings where id = p_booking for update;
  if b.id is null or b.owner_id <> p_owner then perform cx.fail('BOOKING_NOT_FOUND'); end if;
  if b.status <> 'in_progress' then perform cx.fail('INVALID_STATUS'); end if;
  update cx.bookings set status = 'completed', returned_at = now(), completed_at = now() where id = b.id;
  -- Les dates restantes sont libérées en cas de retour anticipé
  update cx.vehicle_calendar set period = tstzrange(lower(period), greatest(now(), lower(period) + interval '1 minute'), '[)')
   where booking_id = b.id and upper(period) > now();
  perform cx.log_booking(b.id, p_owner, 'owner', 'returned');
  perform cx.notify(b.client_id, 'booking_completed', jsonb_build_object('reference', b.reference), '/compte/reservations/' || b.id);
end $$;

-- Tâche périodique : expirations, démarrages et clôtures automatiques.
create or replace function cx.run_maintenance() returns jsonb
language plpgsql as $$
declare expired int; started int; completed int; h int := coalesce((cx.setting('booking')->>'auto_complete_hours')::int, 24);
begin
  expired := cx.expire_holds();
  with s as (
    update cx.bookings set status = 'in_progress', picked_up_at = coalesce(picked_up_at, start_at)
    where status = 'confirmed' and start_at < now() - interval '6 hours' returning id
  ) select count(*) into started from s;
  with c as (
    update cx.bookings set status = 'completed', completed_at = now()
    where status = 'in_progress' and end_at < now() - make_interval(hours => h) returning id, client_id, reference
  ), n as (
    insert into cx.notifications(user_id, type, data, link)
    select client_id, 'booking_completed', jsonb_build_object('reference', reference), '/compte/reservations/' || id from c
  ) select count(*) into completed from c;
  update cx.documents set status = 'expired' where status = 'approved' and expires_on < (now() at time zone 'Africa/Dakar')::date;
  update cx.vehicles set featured_until = null where featured_until < now();
  return jsonb_build_object('expired', expired, 'started', started, 'completed', completed);
end $$;

-- ── Annulations ────────────────────────────────────────────────────────
-- Calcule le remboursement selon la politique figée dans la réservation.
create or replace function cx.cancellation_preview(p_booking uuid, p_role text, p_at timestamptz default now()) returns jsonb
language plpgsql stable as $$
declare
  b cx.bookings; hours numeric; pct int := 0; rule jsonb;
  refundable_fees int; refund int; paid int;
begin
  select * into b from cx.bookings where id = p_booking;
  paid := b.amount_paid_online;
  hours := extract(epoch from (b.start_at - p_at)) / 3600.0;
  if p_role in ('owner', 'admin') then
    pct := 100;                                   -- annulation par le propriétaire : remboursement intégral
  elsif b.status = 'pending_payment' then
    pct := 100;
  else
    for rule in select * from jsonb_array_elements(b.cancellation_policy->'rules') order by (value->>'min_hours')::numeric desc loop
      if hours >= (rule->>'min_hours')::numeric then pct := (rule->>'refund_pct')::int; exit; end if;
    end loop;
  end if;
  -- Livraison et assurance non consommées : remboursées si l'annulation intervient avant le début.
  refundable_fees := case when p_at < b.start_at then b.delivery_fee + b.insurance_fee else 0 end;
  if paid >= b.total_amount then
    refund := round((b.rental_amount - b.discount_amount) * pct / 100.0)::int + refundable_fees;
  else
    -- Acompte seulement : le pourcentage s'applique à la somme versée
    refund := round(paid * pct / 100.0)::int;
  end if;
  refund := least(paid, greatest(0, refund));
  return jsonb_build_object('hours_before_start', round(hours, 1), 'refund_pct', pct, 'amount_paid_online', paid,
    'refund_amount', refund, 'retained_amount', paid - refund, 'policy', b.cancellation_policy->>'slug');
end $$;

create or replace function cx.cancel_booking(p_booking uuid, p_actor uuid, p_role text, p_reason text, p_refund_override int default null)
returns jsonb
language plpgsql as $$
declare b cx.bookings; prev jsonb; refund int; retained int; commission int; pay record; remaining int; part int;
begin
  select * into b from cx.bookings where id = p_booking for update;
  if b.id is null then perform cx.fail('BOOKING_NOT_FOUND'); end if;
  if p_role = 'client' and b.client_id <> p_actor then perform cx.fail('BOOKING_NOT_FOUND'); end if;
  if p_role = 'owner' and b.owner_id <> p_actor then perform cx.fail('BOOKING_NOT_FOUND'); end if;
  if p_role = 'admin' and not cx.is_admin(p_actor, 'bookings') then perform cx.fail('FORBIDDEN'); end if;
  if b.status not in ('pending_payment', 'confirmed') and not (p_role = 'admin' and b.status = 'in_progress') then
    perform cx.fail('NOT_CANCELLABLE');
  end if;
  if p_role <> 'admin' and coalesce(trim(p_reason), '') = '' then perform cx.fail('REASON_REQUIRED'); end if;

  prev := cx.cancellation_preview(b.id, p_role);
  refund := (prev->>'refund_amount')::int;
  if p_role = 'admin' and p_refund_override is not null then
    refund := least(b.amount_paid_online, greatest(0, p_refund_override));
  end if;
  retained := b.amount_paid_online - refund;
  -- Commission due uniquement sur la part conservée de la location
  commission := case when b.total_amount > 0 then round(retained * b.commission_rate * b.commission_base::numeric / b.total_amount)::int else 0 end;
  commission := least(commission, retained);

  update cx.bookings set status = 'cancelled', cancelled_at = now(), cancelled_by = p_actor, cancelled_by_role = p_role,
    cancel_reason = p_reason, refund_due = refund, commission_amount = commission, owner_amount = retained - commission,
    hold_expires_at = null
  where id = b.id;
  delete from cx.vehicle_calendar where booking_id = b.id;
  update cx.payments set status = 'cancelled', failure_reason = 'booking_cancelled' where booking_id = b.id and status = 'pending';

  -- Remboursements à exécuter, répartis sur les paiements encaissés (du plus récent au plus ancien)
  remaining := refund;
  for pay in select id, amount from cx.payments where booking_id = b.id and status = 'succeeded' and not needs_refund order by paid_at desc loop
    exit when remaining <= 0;
    part := least(remaining, pay.amount);
    insert into cx.refunds(booking_id, payment_id, amount, reason) values (b.id, pay.id, part, 'cancellation_' || p_role);
    remaining := remaining - part;
  end loop;

  perform cx.log_booking(b.id, p_actor, p_role, 'cancelled', prev || jsonb_build_object('refund_amount', refund, 'reason', p_reason));
  perform cx.notify(b.client_id, 'booking_cancelled', jsonb_build_object('reference', b.reference, 'refund', refund, 'by', p_role), '/compte/reservations/' || b.id);
  perform cx.notify(b.owner_id, 'booking_cancelled_owner', jsonb_build_object('reference', b.reference, 'by', p_role), '/proprietaire/reservations/' || b.id);
  return prev || jsonb_build_object('refund_amount', refund, 'commission_amount', commission);
end $$;

-- L'administrateur confirme l'exécution d'un remboursement (référence du prestataire obligatoire).
create or replace function cx.process_refund(p_refund uuid, p_admin uuid, p_success boolean, p_reference text) returns void
language plpgsql as $$
declare r cx.refunds; total_refunded int; b cx.bookings;
begin
  if not cx.is_admin(p_admin, 'payments') then perform cx.fail('FORBIDDEN'); end if;
  select * into r from cx.refunds where id = p_refund for update;
  if r.id is null or r.status <> 'pending' then perform cx.fail('INVALID_STATUS'); end if;
  if p_success and coalesce(trim(p_reference), '') = '' then perform cx.fail('REFERENCE_REQUIRED'); end if;
  update cx.refunds set status = case when p_success then 'processed' else 'failed' end::cx.refund_status,
    provider_ref = p_reference, processed_by = p_admin, processed_at = now() where id = r.id;
  if p_success then
    select * into b from cx.bookings where id = r.booking_id for update;
    select coalesce(sum(amount), 0) into total_refunded from cx.refunds where booking_id = r.booking_id and status = 'processed' and reason not in ('duplicate_payment', 'late_payment_unavailable');
    update cx.bookings set amount_refunded = (select coalesce(sum(amount), 0) from cx.refunds where booking_id = r.booking_id and status = 'processed'),
      payment_status = case
        when r.reason in ('duplicate_payment', 'late_payment_unavailable') and b.status <> 'expired' and b.status <> 'cancelled' then payment_status
        when total_refunded >= b.amount_paid_online and b.amount_paid_online > 0 then 'refunded'
        when total_refunded > 0 then 'partially_refunded'
        else payment_status end::cx.booking_pay_status
    where id = r.booking_id;
    if r.payment_id is not null then
      update cx.payments set status = case when r.amount >= amount then 'refunded' else 'partially_refunded' end::cx.payment_status,
        needs_refund = false where id = r.payment_id;
    end if;
    perform cx.log_booking(r.booking_id, p_admin, 'admin', 'refund_processed', jsonb_build_object('refund_id', r.id, 'amount', r.amount, 'reference', p_reference));
    perform cx.notify(b.client_id, 'refund_processed', jsonb_build_object('reference', b.reference, 'amount', r.amount), '/compte/reservations/' || b.id);
  end if;
end $$;

-- ── Comptabilité propriétaires ─────────────────────────────────────────
-- Une ligne par réservation ayant un impact financier.
--  owner_net  : ce que CarExpress doit au propriétaire (argent encaissé en ligne − remboursements − commission).
--               Négatif = le propriétaire doit la commission (location réglée en espèces).
--  eligible   : la location est terminée (ou annulée avec une part conservée) : la somme est exigible.
create or replace view cx.owner_ledger as
select
  b.id as booking_id, b.reference, b.owner_id, b.vehicle_id, b.status, b.payment_status, b.payment_plan,
  b.start_at, b.end_at, b.total_amount, b.commission_amount, b.amount_paid_online, b.refund_due,
  b.amount_paid_online - b.refund_due as online_net,
  (b.amount_paid_online - b.refund_due) - b.commission_amount as owner_net,
  least(b.amount_paid_online - b.refund_due, b.commission_amount) as commission_collected_online,
  coalesce(s.to_owner, 0) as paid_to_owner,
  coalesce(s.from_owner, 0) as received_from_owner,
  ((b.amount_paid_online - b.refund_due) - b.commission_amount) - coalesce(s.to_owner, 0) + coalesce(s.from_owner, 0) as balance,
  (b.status = 'completed' or (b.status = 'cancelled' and (b.amount_paid_online - b.refund_due) > 0)) as eligible
from cx.bookings b
left join lateral (
  select sum(i.amount) filter (where st.direction = 'to_owner') as to_owner,
         sum(i.amount) filter (where st.direction = 'from_owner') as from_owner
  from cx.settlement_items i join cx.settlements st on st.id = i.settlement_id
  where i.booking_id = b.id
) s on true
where b.status in ('confirmed', 'in_progress', 'completed', 'cancelled')
  and not (b.status = 'cancelled' and b.amount_paid_online = 0);

create or replace function cx.owner_balance(p_owner uuid) returns jsonb
language sql stable as $$
  select jsonb_build_object(
    'available', coalesce(sum(balance) filter (where eligible and balance > 0), 0),
    'commission_due', coalesce(-sum(balance) filter (where eligible and balance < 0), 0),
    'net', coalesce(sum(balance) filter (where eligible), 0),
    'upcoming', coalesce(sum(owner_net) filter (where not eligible and status in ('confirmed', 'in_progress')), 0),
    'gross_revenue', coalesce(sum(total_amount) filter (where status in ('confirmed', 'in_progress', 'completed')), 0),
    'commissions', coalesce(sum(commission_amount), 0),
    'paid_out', coalesce((select sum(amount) from cx.settlements where owner_id = p_owner and direction = 'to_owner'), 0),
    'commission_paid_by_owner', coalesce((select sum(amount) from cx.settlements where owner_id = p_owner and direction = 'from_owner'), 0)
  ) from cx.owner_ledger where owner_id = p_owner
$$;

-- Enregistre un versement (to_owner) ou une commission reçue (from_owner).
-- p_items : [{ "booking_id": "...", "amount": 45000 }, ...] — chaque montant est contrôlé
-- par rapport au solde exigible de la réservation.
create or replace function cx.record_settlement(
  p_admin uuid, p_owner uuid, p_direction cx.settlement_direction, p_method text,
  p_reference text, p_date date, p_items jsonb, p_note text default null
) returns uuid
language plpgsql as $$
declare s_id uuid; it jsonb; l record; total int := 0; amt int;
begin
  if not cx.is_admin(p_admin, 'payouts') then perform cx.fail('FORBIDDEN'); end if;
  if coalesce(trim(p_reference), '') = '' then perform cx.fail('REFERENCE_REQUIRED'); end if;
  if p_items is null or jsonb_array_length(p_items) = 0 then perform cx.fail('NO_ITEMS'); end if;
  if p_date > (now() at time zone 'Africa/Dakar')::date then perform cx.fail('FUTURE_DATE'); end if;

  insert into cx.settlements(owner_id, direction, amount, method, reference, settled_on, note, created_by)
  values (p_owner, p_direction, 1, p_method, trim(p_reference), p_date, p_note, p_admin) returning id into s_id;

  for it in select * from jsonb_array_elements(p_items) loop
    amt := (it->>'amount')::int;
    select * into l from cx.owner_ledger where booking_id = (it->>'booking_id')::uuid and owner_id = p_owner;
    -- verrou sur la réservation pour éviter deux versements concurrents
    perform 1 from cx.bookings where id = (it->>'booking_id')::uuid for update;
    if l.booking_id is null or not l.eligible then perform cx.fail('BOOKING_NOT_ELIGIBLE', it->>'booking_id'); end if;
    if amt is null or amt <= 0 then perform cx.fail('INVALID_AMOUNT'); end if;
    if p_direction = 'to_owner' and amt > l.balance then perform cx.fail('AMOUNT_EXCEEDS_BALANCE', l.reference); end if;
    if p_direction = 'from_owner' and amt > -l.balance then perform cx.fail('AMOUNT_EXCEEDS_DUE', l.reference); end if;
    insert into cx.settlement_items(settlement_id, booking_id, amount) values (s_id, l.booking_id, amt);
    total := total + amt;
  end loop;

  update cx.settlements set amount = total where id = s_id;
  insert into cx.audit_log(actor_id, action, entity, entity_id, data)
  values (p_admin, 'settlement.' || p_direction, 'settlement', s_id::text, jsonb_build_object('owner_id', p_owner, 'amount', total, 'method', p_method, 'reference', p_reference));
  perform cx.notify(p_owner, case when p_direction = 'to_owner' then 'payout_sent' else 'commission_received' end,
    jsonb_build_object('amount', total, 'reference', p_reference, 'date', p_date), '/proprietaire/revenus');
  return s_id;
end $$;

-- ── Avis ───────────────────────────────────────────────────────────────
create or replace function cx.refresh_vehicle_rating() returns trigger
language plpgsql as $$
declare vid uuid := coalesce(new.vehicle_id, old.vehicle_id);
begin
  update cx.vehicles v set
    rating_avg = coalesce((select round(avg(rating)::numeric, 2) from cx.reviews r where r.vehicle_id = vid and r.status = 'published'), 0),
    rating_count = (select count(*) from cx.reviews r where r.vehicle_id = vid and r.status = 'published')
  where v.id = vid;
  return null;
end $$;
create trigger reviews_rating after insert or update or delete on cx.reviews for each row execute function cx.refresh_vehicle_rating();

create or replace function cx.create_review(p_booking uuid, p_client uuid, p_rating int, p_comment text) returns uuid
language plpgsql as $$
declare b cx.bookings; rid uuid;
begin
  select * into b from cx.bookings where id = p_booking;
  if b.id is null or b.client_id <> p_client then perform cx.fail('BOOKING_NOT_FOUND'); end if;
  if b.status <> 'completed' then perform cx.fail('REVIEW_NOT_ALLOWED'); end if;
  if b.completed_at < now() - interval '60 days' then perform cx.fail('REVIEW_WINDOW_CLOSED'); end if;
  if exists (select 1 from cx.reviews where booking_id = p_booking) then perform cx.fail('ALREADY_REVIEWED'); end if;
  insert into cx.reviews(booking_id, vehicle_id, owner_id, client_id, rating, comment)
  values (b.id, b.vehicle_id, b.owner_id, p_client, p_rating, coalesce(trim(p_comment), '')) returning id into rid;
  perform cx.notify(b.owner_id, 'review_new', jsonb_build_object('reference', b.reference, 'rating', p_rating), '/proprietaire/avis');
  return rid;
end $$;

-- ── Véhicules : modifications sensibles ────────────────────────────────
-- Toute modification de l'identité d'un véhicule publié le renvoie en validation.
create or replace function cx.vehicle_guard() returns trigger
language plpgsql as $$
begin
  if old.status = 'published' and (
    new.make is distinct from old.make or new.model is distinct from old.model or new.year is distinct from old.year
    or new.plate_number is distinct from old.plate_number or new.category is distinct from old.category
    or new.insurance_type is distinct from old.insurance_type
  ) and new.status = 'published' then
    new.status := 'pending_review';
  end if;
  if new.status = 'published' and old.status <> 'published' then new.published_at := coalesce(old.published_at, now()); end if;
  return new;
end $$;
create trigger vehicles_guard before update on cx.vehicles for each row execute function cx.vehicle_guard();

-- Statistiques globales pour l'administration
create or replace function cx.platform_stats(p_from timestamptz default null, p_to timestamptz default null) returns jsonb
language sql stable as $$
  with b as (
    select * from cx.bookings where (p_from is null or created_at >= p_from) and (p_to is null or created_at < p_to)
  ), l as (
    select * from cx.owner_ledger where (p_from is null or start_at >= p_from) and (p_to is null or start_at < p_to)
  )
  select jsonb_build_object(
    'clients', (select count(*) from cx.users where status <> 'deleted' and not is_owner),
    'owners', (select count(*) from cx.users where status <> 'deleted' and is_owner),
    'users', (select count(*) from cx.users where status <> 'deleted'),
    'vehicles', (select count(*) from cx.vehicles where status <> 'archived'),
    'vehicles_published', (select count(*) from cx.vehicles where status = 'published'),
    'vehicles_pending', (select count(*) from cx.vehicles where status = 'pending_review'),
    'bookings', (select count(*) from b),
    'bookings_confirmed', (select count(*) from b where status in ('confirmed', 'in_progress', 'completed')),
    'bookings_cancelled', (select count(*) from b where status = 'cancelled'),
    'bookings_expired', (select count(*) from b where status = 'expired'),
    'revenue', (select coalesce(sum(total_amount), 0) from b where status in ('confirmed', 'in_progress', 'completed')),
    'online_collected', (select coalesce(sum(amount_paid_online - refund_due), 0) from b),
    'commissions_generated', (select coalesce(sum(commission_amount), 0) from l),
    'commissions_collected', (select coalesce(sum(commission_collected_online + received_from_owner), 0) from l),
    'commissions_unpaid', (select coalesce(sum(-balance), 0) from l where eligible and balance < 0),
    'payouts_done', (select coalesce(sum(amount), 0) from cx.settlements where direction = 'to_owner'
                       and (p_from is null or created_at >= p_from) and (p_to is null or created_at < p_to)),
    'payouts_pending', (select coalesce(sum(balance), 0) from cx.owner_ledger where eligible and balance > 0),
    'refunds_pending', (select coalesce(sum(amount), 0) from cx.refunds where status = 'pending'),
    'documents_pending', (select count(*) from cx.documents where status = 'pending'),
    'tickets_open', (select count(*) from cx.support_tickets where status in ('open', 'pending')),
    'incidents_open', (select count(*) from cx.incidents where status in ('open', 'in_review')),
    'reports_open', (select count(*) from cx.reports where status = 'open')
  )
$$;
