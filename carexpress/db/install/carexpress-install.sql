-- CarExpress : installation complète de la base (migrations 0001 à 0007).
-- À coller dans Supabase → SQL Editor → New query, puis Run. Une seule exécution, sur un projet vide.
begin;

-- ═════ 0001_schema.sql ═════
-- ═══════════════════════════════════════════════════════════════════════
--  CarExpress — schéma principal
--  Toutes les tables vivent dans le schéma « cx », qui n'est PAS exposé par
--  l'API REST automatique de Supabase (PostgREST n'expose que « public »).
--  Seul le serveur applicatif (rôle cx_app) y accède. RLS est activée sur
--  chaque table, sans politique pour anon/authenticated : défense en profondeur.
--  Devise : XOF (entiers, pas de décimales). Fuseau : Africa/Dakar (UTC+0).
-- ═══════════════════════════════════════════════════════════════════════

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
create extension if not exists citext with schema extensions;
create extension if not exists btree_gist with schema extensions;
create extension if not exists pg_trgm with schema extensions;
create extension if not exists unaccent with schema extensions;

create schema if not exists cx;
set search_path = cx, extensions, public;

-- ── Types ──────────────────────────────────────────────────────────────
create type cx.user_status      as enum ('active', 'suspended', 'deleted');
create type cx.owner_type       as enum ('individual', 'agency', 'company');
create type cx.vehicle_category as enum ('citadine', 'berline', 'suv', '4x4', 'luxe', 'minibus', 'utilitaire');
create type cx.vehicle_status   as enum ('draft', 'pending_review', 'published', 'rejected', 'suspended', 'archived');
create type cx.transmission     as enum ('manual', 'automatic');
create type cx.fuel_type        as enum ('petrol', 'diesel', 'hybrid', 'electric');
create type cx.insurance_type   as enum ('owner', 'partner');
create type cx.handover_mode    as enum ('pickup', 'delivery');
create type cx.payment_plan     as enum ('full', 'deposit', 'cash');
create type cx.booking_status   as enum ('pending_payment', 'confirmed', 'in_progress', 'completed', 'cancelled', 'expired');
create type cx.booking_pay_status as enum ('unpaid', 'deposit_paid', 'paid', 'cash_pending', 'cash_declared', 'refunded', 'partially_refunded');
create type cx.payment_provider as enum ('wave', 'orange_money', 'card', 'cash');
create type cx.payment_kind     as enum ('full', 'deposit', 'balance');
create type cx.payment_status   as enum ('pending', 'succeeded', 'failed', 'cancelled', 'refunded', 'partially_refunded');
create type cx.refund_status    as enum ('pending', 'processed', 'failed', 'cancelled');
create type cx.document_type    as enum ('id_card', 'passport', 'driver_license', 'business_registration', 'vehicle_registration', 'vehicle_insurance', 'technical_inspection', 'proof_of_address');
create type cx.document_status  as enum ('pending', 'approved', 'rejected', 'expired');
create type cx.settlement_direction as enum ('to_owner', 'from_owner');
create type cx.ticket_status    as enum ('open', 'pending', 'resolved', 'closed');
create type cx.incident_status  as enum ('open', 'in_review', 'resolved', 'rejected');
create type cx.review_status    as enum ('published', 'hidden');

-- ── Référentiels ───────────────────────────────────────────────────────
create table cx.cities (
  id          serial primary key,
  slug        text not null unique,
  name        text not null,
  region      text not null,
  lat         double precision not null,
  lng         double precision not null,
  is_popular  boolean not null default false,
  sort        int not null default 100
);

create table cx.zones (
  id       serial primary key,
  city_id  int not null references cx.cities(id) on delete cascade,
  slug     text not null,
  name     text not null,
  lat      double precision,
  lng      double precision,
  unique (city_id, slug)
);

-- Paramètres de la plateforme (clé → JSON), modifiables par l'administrateur.
create table cx.settings (
  key         text primary key,
  value       jsonb not null,
  updated_at  timestamptz not null default now(),
  updated_by  uuid
);

-- Politiques d'annulation autorisées par CarExpress (les propriétaires choisissent parmi elles).
-- rules : [{ "min_hours": 72, "refund_pct": 100 }, { "min_hours": 24, "refund_pct": 50 }, { "min_hours": 0, "refund_pct": 0 }]
create table cx.cancellation_policies (
  id          serial primary key,
  slug        text not null unique,
  rules       jsonb not null,
  active      boolean not null default true,
  sort        int not null default 100,
  updated_at  timestamptz not null default now()
);

-- Partenaires d'assurance. Une offre n'est proposée aux clients que si
-- contract_confirmed = true (contrat signé ET confirmation reçue du partenaire).
create table cx.insurance_partners (
  id                  serial primary key,
  name                text not null,
  contract_reference  text,
  contract_confirmed  boolean not null default false,
  confirmed_at        timestamptz,
  daily_premium       int not null default 0 check (daily_premium >= 0),
  coverage_summary    text,
  active              boolean not null default false,
  created_at          timestamptz not null default now(),
  constraint partner_active_requires_contract check (not active or (contract_confirmed and contract_reference is not null))
);

-- ── Utilisateurs & authentification ────────────────────────────────────
create table cx.users (
  id                 uuid primary key default gen_random_uuid(),
  email              citext not null unique,
  phone              text not null unique,           -- format E.164 : +221XXXXXXXXX
  password_hash      text not null,
  full_name          text not null,
  locale             text not null default 'fr' check (locale in ('fr', 'en', 'wo')),
  email_verified_at  timestamptz,
  phone_verified_at  timestamptz,
  status             cx.user_status not null default 'active',
  suspended_reason   text,
  is_owner           boolean not null default false,
  owner_type         cx.owner_type,
  company_name       text,
  city_id            int references cx.cities(id),
  bio                text,
  avatar_path        text,
  birth_date         date,
  failed_logins      int not null default 0,
  locked_until       timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  constraint owner_type_required check (not is_owner or owner_type is not null)
);

create table cx.sessions (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references cx.users(id) on delete cascade,
  token_hash   text not null unique,            -- SHA-256 du jeton, le jeton brut n'est jamais stocké
  client       text not null default 'web' check (client in ('web', 'mobile')),
  user_agent   text,
  ip           text,
  created_at   timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  expires_at   timestamptz not null,
  revoked_at   timestamptz
);
create index sessions_user_idx on cx.sessions(user_id);

create table cx.verification_codes (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references cx.users(id) on delete cascade,
  purpose      text not null check (purpose in ('email', 'phone', 'password_reset')),
  code_hash    text not null,
  attempts     int not null default 0,
  expires_at   timestamptz not null,
  consumed_at  timestamptz,
  created_at   timestamptz not null default now()
);
create index verification_codes_user_idx on cx.verification_codes(user_id, purpose, created_at desc);

-- Limitation de débit persistante (fonctionne sur plusieurs instances serverless).
create table cx.rate_limits (
  bucket       text not null,
  window_start timestamptz not null,
  hits         int not null default 0,
  primary key (bucket, window_start)
);

-- Administrateurs et permissions (un administrateur reste aussi un utilisateur).
create table cx.admin_members (
  user_id      uuid primary key references cx.users(id) on delete cascade,
  is_super     boolean not null default false,
  permissions  text[] not null default '{}',
  created_at   timestamptz not null default now(),
  created_by   uuid references cx.users(id)
);

create table cx.audit_log (
  id          bigserial primary key,
  actor_id    uuid references cx.users(id),
  action      text not null,
  entity      text not null,
  entity_id   text,
  data        jsonb not null default '{}',
  ip          text,
  created_at  timestamptz not null default now()
);
create index audit_log_created_idx on cx.audit_log(created_at desc);
create index audit_log_entity_idx on cx.audit_log(entity, entity_id);

-- ── Documents & vérifications ──────────────────────────────────────────
create table cx.vehicles (id uuid primary key default gen_random_uuid()); -- complétée plus bas (référence circulaire)

create table cx.documents (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references cx.users(id) on delete cascade,
  vehicle_id        uuid references cx.vehicles(id) on delete cascade,
  type              cx.document_type not null,
  storage_path      text not null,                 -- bucket privé, jamais public
  mime_type         text not null,
  size_bytes        int not null,
  document_number   text,
  issued_on         date,
  expires_on        date,
  status            cx.document_status not null default 'pending',
  rejection_reason  text,
  reviewed_by       uuid references cx.users(id),
  reviewed_at       timestamptz,
  created_at        timestamptz not null default now(),
  constraint vehicle_docs_need_vehicle check (
    (type in ('vehicle_registration', 'vehicle_insurance', 'technical_inspection')) = (vehicle_id is not null)
  )
);
create index documents_user_idx on cx.documents(user_id, type);
create index documents_vehicle_idx on cx.documents(vehicle_id, type);
create index documents_status_idx on cx.documents(status, created_at);

-- ── Véhicules ──────────────────────────────────────────────────────────
alter table cx.vehicles
  add column owner_id               uuid not null references cx.users(id) on delete cascade,
  add column title                  text not null,
  add column make                   text not null,
  add column model                  text not null,
  add column year                   int not null check (year between 1980 and 2100),
  add column category               cx.vehicle_category not null,
  add column transmission           cx.transmission not null,
  add column fuel                   cx.fuel_type not null,
  add column seats                  int not null check (seats between 1 and 60),
  add column doors                  int check (doors between 1 and 6),
  add column luggage                int check (luggage between 0 and 30),
  add column color                  text,
  add column plate_number           text not null,                -- privée : jamais affichée publiquement
  add column mileage_km             int check (mileage_km >= 0),
  add column daily_km_limit         int check (daily_km_limit > 0),   -- null = kilométrage illimité
  add column extra_km_fee           int not null default 0 check (extra_km_fee >= 0),
  add column description            text not null default '',
  add column features               text[] not null default '{}',
  add column city_id                int not null references cx.cities(id),
  add column zone_id                int references cx.zones(id),
  add column lat                    double precision,
  add column lng                    double precision,
  add column pickup_address         text,                         -- communiquée après réservation
  add column offers_self_drive      boolean not null default false,
  add column offers_with_driver     boolean not null default false,
  add column price_self_drive       int check (price_self_drive > 0),
  add column price_with_driver      int check (price_with_driver > 0),
  add column weekly_discount_pct    int not null default 0 check (weekly_discount_pct between 0 and 50),
  add column monthly_discount_pct   int not null default 0 check (monthly_discount_pct between 0 and 70),
  add column security_deposit       int not null default 0 check (security_deposit >= 0),  -- caution
  add column min_days               int not null default 1 check (min_days >= 1),
  add column max_days               int not null default 30 check (max_days >= 1),
  add column min_driver_age         int not null default 21 check (min_driver_age between 18 and 80),
  add column min_license_years      int not null default 2 check (min_license_years between 0 and 40),
  add column pickup_available       boolean not null default true,
  add column delivery_available     boolean not null default false,
  add column insurance_type         cx.insurance_type not null default 'owner',
  add column insurance_partner_id   int references cx.insurance_partners(id),
  add column cancellation_policy_id int not null references cx.cancellation_policies(id),
  add column rental_conditions      text not null default '',
  add column fuel_policy            text not null default 'same_level' check (fuel_policy in ('same_level', 'full_to_full', 'included')),
  add column status                 cx.vehicle_status not null default 'draft',
  add column rejection_reason       text,
  add column featured_until         timestamptz,
  add column rating_avg             numeric(3,2) not null default 0,
  add column rating_count           int not null default 0,
  add column views                  int not null default 0,
  add column published_at           timestamptz,
  add column created_at             timestamptz not null default now(),
  add column updated_at             timestamptz not null default now(),
  add constraint at_least_one_mode check (offers_self_drive or offers_with_driver),
  add constraint self_drive_price check (not offers_self_drive or price_self_drive is not null),
  add constraint driver_price check (not offers_with_driver or price_with_driver is not null),
  add constraint at_least_one_handover check (pickup_available or delivery_available),
  add constraint days_range check (max_days >= min_days),
  add constraint partner_insurance_requires_partner check (insurance_type <> 'partner' or insurance_partner_id is not null);

create index vehicles_search_idx on cx.vehicles(status, city_id, category);
create index vehicles_owner_idx on cx.vehicles(owner_id);
create index vehicles_featured_idx on cx.vehicles(featured_until) where featured_until is not null;
create index vehicles_title_trgm on cx.vehicles using gin ((make || ' ' || model || ' ' || title) gin_trgm_ops);

create table cx.vehicle_photos (
  id           uuid primary key default gen_random_uuid(),
  vehicle_id   uuid not null references cx.vehicles(id) on delete cascade,
  storage_path text not null,
  width        int,
  height       int,
  sort         int not null default 0,
  created_at   timestamptz not null default now()
);
create index vehicle_photos_vehicle_idx on cx.vehicle_photos(vehicle_id, sort);

-- Zones de livraison et frais, définis par le propriétaire.
create table cx.owner_delivery_zones (
  id        serial primary key,
  owner_id  uuid not null references cx.users(id) on delete cascade,
  city_id   int not null references cx.cities(id),
  zone_id   int references cx.zones(id),
  fee       int not null check (fee >= 0),
  active    boolean not null default true
);
create unique index owner_delivery_zones_uniq on cx.owner_delivery_zones(owner_id, city_id, coalesce(zone_id, 0));

create table cx.featured_requests (
  id           uuid primary key default gen_random_uuid(),
  vehicle_id   uuid not null references cx.vehicles(id) on delete cascade,
  owner_id     uuid not null references cx.users(id) on delete cascade,
  days         int not null check (days between 1 and 90),
  message      text,
  status       text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  decided_by   uuid references cx.users(id),
  decided_at   timestamptz,
  created_at   timestamptz not null default now()
);

-- ── Réservations ───────────────────────────────────────────────────────
create sequence cx.booking_ref_seq start 100001;

create table cx.bookings (
  id                    uuid primary key default gen_random_uuid(),
  reference             text not null unique,
  vehicle_id            uuid not null references cx.vehicles(id),
  client_id             uuid not null references cx.users(id),
  owner_id              uuid not null references cx.users(id),
  start_at              timestamptz not null,
  end_at                timestamptz not null,
  days                  int not null check (days >= 1),
  with_driver           boolean not null,
  handover              cx.handover_mode not null,
  delivery_zone_id      int references cx.owner_delivery_zones(id),
  delivery_address      text,
  delivery_lat          double precision,
  delivery_lng          double precision,
  insurance_type        cx.insurance_type not null,
  insurance_partner_id  int references cx.insurance_partners(id),
  status                cx.booking_status not null,
  payment_status        cx.booking_pay_status not null default 'unpaid',
  payment_plan          cx.payment_plan not null,
  -- Montants figés au moment de la réservation (XOF)
  daily_rate            int not null,
  rental_amount         int not null,           -- tarif journalier × jours
  discount_amount       int not null default 0,
  delivery_fee          int not null default 0,
  insurance_fee         int not null default 0,
  security_deposit      int not null default 0, -- caution : réglée à la remise du véhicule, hors paiement en ligne
  total_amount          int not null,           -- location − remise + livraison + assurance
  commission_rate       numeric(5,4) not null,
  commission_base       int not null,
  commission_amount     int not null,
  owner_amount          int not null,           -- total − commission
  amount_due_now        int not null,           -- acompte ou total à payer en ligne (0 en espèces)
  amount_paid_online    int not null default 0,
  amount_refunded       int not null default 0,
  -- Conditions acceptées, figées
  cancellation_policy   jsonb not null,
  commission_config     jsonb not null,
  deposit_config        jsonb not null,
  rental_conditions     text not null,
  terms_accepted_at     timestamptz not null,
  client_note           text,
  hold_expires_at       timestamptz,
  cancelled_at          timestamptz,
  cancelled_by          uuid references cx.users(id),
  cancelled_by_role     text check (cancelled_by_role in ('client', 'owner', 'admin', 'system')),
  cancel_reason         text,
  refund_due            int not null default 0,
  cash_declared_at      timestamptz,
  cash_declared_amount  int,
  picked_up_at          timestamptz,
  returned_at           timestamptz,
  completed_at          timestamptz,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  constraint booking_period check (end_at > start_at),
  constraint booking_amounts check (total_amount >= 0 and commission_amount >= 0 and amount_paid_online >= 0 and refund_due >= 0 and refund_due <= amount_paid_online)
);
create index bookings_client_idx on cx.bookings(client_id, created_at desc);
create index bookings_owner_idx on cx.bookings(owner_id, created_at desc);
create index bookings_vehicle_idx on cx.bookings(vehicle_id, start_at);
create index bookings_status_idx on cx.bookings(status, hold_expires_at);

-- Calendrier unique par véhicule : réservations ET indisponibilités du propriétaire.
-- La contrainte d'exclusion garantit qu'aucune période ne se chevauche, même
-- en cas de requêtes simultanées : c'est elle qui empêche la double réservation.
create table cx.vehicle_calendar (
  id          uuid primary key default gen_random_uuid(),
  vehicle_id  uuid not null references cx.vehicles(id) on delete cascade,
  period      tstzrange not null,
  kind        text not null check (kind in ('booking', 'block')),
  booking_id  uuid unique references cx.bookings(id) on delete cascade,
  note        text,
  created_by  uuid references cx.users(id),
  created_at  timestamptz not null default now(),
  constraint calendar_booking_link check ((kind = 'booking') = (booking_id is not null)),
  constraint calendar_no_overlap exclude using gist (vehicle_id with =, period with &&)
);

create table cx.booking_events (
  id          bigserial primary key,
  booking_id  uuid not null references cx.bookings(id) on delete cascade,
  actor_id    uuid references cx.users(id),
  actor_role  text not null,
  event       text not null,
  data        jsonb not null default '{}',
  created_at  timestamptz not null default now()
);
create index booking_events_booking_idx on cx.booking_events(booking_id, created_at);

-- ── Paiements ──────────────────────────────────────────────────────────
create table cx.payments (
  id               uuid primary key default gen_random_uuid(),
  booking_id       uuid not null references cx.bookings(id),
  provider         cx.payment_provider not null,
  kind             cx.payment_kind not null,
  amount           int not null check (amount > 0),
  currency         text not null default 'XOF' check (currency = 'XOF'),
  status           cx.payment_status not null default 'pending',
  provider_ref     text,
  checkout_url     text,
  idempotency_key  text not null unique,
  failure_reason   text,
  needs_refund     boolean not null default false,   -- doublon encaissé : à rembourser
  raw              jsonb not null default '{}',
  paid_at          timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create unique index payments_provider_ref_uniq on cx.payments(provider, provider_ref) where provider_ref is not null;
-- Un seul paiement en attente par réservation et par nature.
create unique index payments_one_pending on cx.payments(booking_id, kind) where status = 'pending';
create index payments_booking_idx on cx.payments(booking_id);

-- Journal brut des notifications reçues des prestataires (idempotence + audit).
create table cx.payment_webhooks (
  id               bigserial primary key,
  provider         cx.payment_provider not null,
  event_key        text not null,
  signature_valid  boolean not null,
  payload          jsonb not null,
  result           text,
  received_at      timestamptz not null default now(),
  unique (provider, event_key)
);

create table cx.refunds (
  id            uuid primary key default gen_random_uuid(),
  booking_id    uuid not null references cx.bookings(id),
  payment_id    uuid references cx.payments(id),
  amount        int not null check (amount > 0),
  status        cx.refund_status not null default 'pending',
  reason        text not null,
  provider_ref  text,
  processed_by  uuid references cx.users(id),
  processed_at  timestamptz,
  created_at    timestamptz not null default now()
);
create index refunds_booking_idx on cx.refunds(booking_id);

-- ── Règlements propriétaires (versements manuels et commissions espèces) ─
create table cx.settlements (
  id            uuid primary key default gen_random_uuid(),
  owner_id      uuid not null references cx.users(id),
  direction     cx.settlement_direction not null,   -- to_owner : versement ; from_owner : commission reçue
  amount        int not null check (amount > 0),
  method        text not null check (method in ('wave', 'orange_money', 'bank_transfer', 'cash', 'offset')),
  reference     text not null,
  settled_on    date not null,
  note          text,
  created_by    uuid not null references cx.users(id),
  created_at    timestamptz not null default now()
);
create index settlements_owner_idx on cx.settlements(owner_id, created_at desc);

create table cx.settlement_items (
  settlement_id uuid not null references cx.settlements(id) on delete cascade,
  booking_id    uuid not null references cx.bookings(id),
  amount        int not null check (amount > 0),
  primary key (settlement_id, booking_id)
);

-- ── Social : favoris, avis, messagerie, notifications ─────────────────
create table cx.favorites (
  user_id     uuid not null references cx.users(id) on delete cascade,
  vehicle_id  uuid not null references cx.vehicles(id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (user_id, vehicle_id)
);

create table cx.reviews (
  id           uuid primary key default gen_random_uuid(),
  booking_id   uuid not null unique references cx.bookings(id),
  vehicle_id   uuid not null references cx.vehicles(id) on delete cascade,
  owner_id     uuid not null references cx.users(id),
  client_id    uuid not null references cx.users(id),
  rating       int not null check (rating between 1 and 5),
  comment      text not null default '',
  owner_reply  text,
  status       cx.review_status not null default 'published',
  moderated_by uuid references cx.users(id),
  moderation_note text,
  created_at   timestamptz not null default now()
);
create index reviews_vehicle_idx on cx.reviews(vehicle_id, created_at desc);

create table cx.conversations (
  id              uuid primary key default gen_random_uuid(),
  vehicle_id      uuid references cx.vehicles(id) on delete set null,
  booking_id      uuid references cx.bookings(id) on delete set null,
  client_id       uuid not null references cx.users(id),
  owner_id        uuid not null references cx.users(id),
  last_message_at timestamptz not null default now(),
  created_at      timestamptz not null default now(),
  constraint conversation_distinct_users check (client_id <> owner_id)
);
create unique index conversations_uniq on cx.conversations(client_id, owner_id, coalesce(vehicle_id, '00000000-0000-0000-0000-000000000000'::uuid));

create table cx.messages (
  id               uuid primary key default gen_random_uuid(),
  conversation_id  uuid not null references cx.conversations(id) on delete cascade,
  sender_id        uuid not null references cx.users(id),
  body             text not null check (length(body) between 1 and 4000),
  read_at          timestamptz,
  created_at       timestamptz not null default now()
);
create index messages_conversation_idx on cx.messages(conversation_id, created_at);

create table cx.notifications (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references cx.users(id) on delete cascade,
  type        text not null,
  data        jsonb not null default '{}',
  link        text,
  read_at     timestamptz,
  created_at  timestamptz not null default now()
);
create index notifications_user_idx on cx.notifications(user_id, created_at desc);

-- File d'envoi e-mail / SMS / WhatsApp (traitée par le serveur ; statut « skipped » si canal non configuré).
create table cx.outbox (
  id           bigserial primary key,
  user_id      uuid references cx.users(id) on delete cascade,
  channel      text not null check (channel in ('email', 'sms', 'whatsapp')),
  recipient    text not null,
  template     text not null,
  data         jsonb not null default '{}',
  status       text not null default 'queued' check (status in ('queued', 'sent', 'failed', 'skipped')),
  error        text,
  attempts     int not null default 0,
  created_at   timestamptz not null default now(),
  sent_at      timestamptz
);
create index outbox_status_idx on cx.outbox(status, created_at);

-- ── Incidents, signalements, assistance ────────────────────────────────
create table cx.incidents (
  id           uuid primary key default gen_random_uuid(),
  booking_id   uuid not null references cx.bookings(id),
  reporter_id  uuid not null references cx.users(id),
  type         text not null check (type in ('damage', 'accident', 'breakdown', 'theft', 'fine', 'other')),
  description  text not null,
  occurred_at  timestamptz,
  photo_paths  text[] not null default '{}',
  status       cx.incident_status not null default 'open',
  admin_notes  text,
  resolved_by  uuid references cx.users(id),
  resolved_at  timestamptz,
  created_at   timestamptz not null default now()
);

create table cx.reports (
  id           uuid primary key default gen_random_uuid(),
  reporter_id  uuid not null references cx.users(id),
  target_type  text not null check (target_type in ('vehicle', 'user', 'review', 'message')),
  target_id    uuid not null,
  reason       text not null check (reason in ('fraud', 'inappropriate', 'misleading', 'safety', 'spam', 'other')),
  details      text,
  status       text not null default 'open' check (status in ('open', 'reviewed', 'dismissed', 'actioned')),
  handled_by   uuid references cx.users(id),
  handled_at   timestamptz,
  created_at   timestamptz not null default now()
);

create table cx.support_tickets (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references cx.users(id),
  booking_id   uuid references cx.bookings(id),
  category     text not null check (category in ('general', 'booking', 'payment', 'payout', 'account', 'vehicle', 'dispute', 'incident')),
  subject      text not null,
  status       cx.ticket_status not null default 'open',
  priority     text not null default 'normal' check (priority in ('low', 'normal', 'high')),
  assigned_to  uuid references cx.users(id),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create table cx.ticket_messages (
  id          uuid primary key default gen_random_uuid(),
  ticket_id   uuid not null references cx.support_tickets(id) on delete cascade,
  author_id   uuid not null references cx.users(id),
  is_staff    boolean not null default false,
  body        text not null check (length(body) between 1 and 5000),
  created_at  timestamptz not null default now()
);

-- ── Défense en profondeur : RLS partout, aucune politique publique ────
do $$
declare t record;
begin
  for t in select tablename from pg_tables where schemaname = 'cx' loop
    execute format('alter table cx.%I enable row level security', t.tablename);
  end loop;
end $$;

-- ═════ 0002_core_functions.sql ═════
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

-- ═════ 0003_reference_data.sql ═════
-- ═══════════════════════════════════════════════════════════════════════
--  CarExpress — données de référence (aucune donnée commerciale fictive)
--  Villes et zones du Sénégal, politiques d'annulation, paramètres par défaut.
-- ═══════════════════════════════════════════════════════════════════════
set search_path = cx, extensions, public;

insert into cx.settings(key, value) values
  ('commission', '{"rate": 0.10, "include_delivery": false, "include_insurance": false, "include_security_deposit": false}'),
  ('deposit',    '{"enabled": true, "percent": 30, "min_amount": 10000, "balance_due": "at_pickup"}'),
  ('booking',    '{"hold_minutes": 30, "min_lead_hours": 2, "max_advance_days": 180, "max_pending_per_client": 3, "max_cash_unpaid_per_client": 2, "cash_enabled": true, "auto_complete_hours": 24}'),
  ('platform',   '{"support_email": "", "support_phone": "", "support_whatsapp": "", "legal_name": "", "ninea": "", "rccm": "", "address": "Dakar, Sénégal"}'),
  ('home',       '{"hero_image": null}')
on conflict (key) do nothing;

insert into cx.cancellation_policies(slug, rules, sort) values
  ('flexible', '[{"min_hours": 24, "refund_pct": 100}, {"min_hours": 0, "refund_pct": 50}]', 1),
  ('moderate', '[{"min_hours": 72, "refund_pct": 100}, {"min_hours": 24, "refund_pct": 50}, {"min_hours": 0, "refund_pct": 0}]', 2),
  ('strict',   '[{"min_hours": 168, "refund_pct": 100}, {"min_hours": 72, "refund_pct": 50}, {"min_hours": 0, "refund_pct": 0}]', 3)
on conflict (slug) do nothing;

insert into cx.cities(slug, name, region, lat, lng, is_popular, sort) values
  ('dakar',        'Dakar',          'Dakar',       14.6928, -17.4467, true,  1),
  ('aibd',         'Aéroport AIBD',  'Thiès',       14.6700, -17.0733, true,  2),
  ('saly',         'Saly',           'Thiès',       14.4486, -17.0111, true,  3),
  ('thies',        'Thiès',          'Thiès',       14.7910, -16.9256, true,  4),
  ('saint-louis',  'Saint-Louis',    'Saint-Louis', 16.0179, -16.4896, true,  5),
  ('mbour',        'Mbour',          'Thiès',       14.4198, -16.9690, true,  6),
  ('ziguinchor',   'Ziguinchor',     'Ziguinchor',  12.5681, -16.2719, true,  7),
  ('cap-skirring', 'Cap Skirring',   'Ziguinchor',  12.3933, -16.7469, false, 8),
  ('touba',        'Touba',          'Diourbel',    14.8500, -15.8833, true,  9),
  ('kaolack',      'Kaolack',        'Kaolack',     14.1652, -16.0726, false, 10),
  ('rufisque',     'Rufisque',       'Dakar',       14.7167, -17.2667, false, 11),
  ('pikine',       'Pikine',         'Dakar',       14.7549, -17.3986, false, 12),
  ('guediawaye',   'Guédiawaye',     'Dakar',       14.7833, -17.4000, false, 13),
  ('diamniadio',   'Diamniadio',     'Dakar',       14.7200, -17.1830, false, 14),
  ('somone',       'Somone',         'Thiès',       14.4870, -17.0830, false, 15),
  ('diourbel',     'Diourbel',       'Diourbel',    14.6550, -16.2314, false, 16),
  ('louga',        'Louga',          'Louga',       15.6144, -16.2286, false, 17),
  ('fatick',       'Fatick',         'Fatick',      14.3390, -16.4111, false, 18),
  ('kaffrine',     'Kaffrine',       'Kaffrine',    14.1059, -15.5508, false, 19),
  ('tambacounda',  'Tambacounda',    'Tambacounda', 13.7707, -13.6673, false, 20),
  ('kolda',        'Kolda',          'Kolda',       12.8939, -14.9413, false, 21),
  ('sedhiou',      'Sédhiou',        'Sédhiou',     12.7081, -15.5569, false, 22),
  ('kedougou',     'Kédougou',       'Kédougou',    12.5579, -12.1743, false, 23),
  ('matam',        'Matam',          'Matam',       15.6559, -13.2554, false, 24)
on conflict (slug) do nothing;

insert into cx.zones(city_id, slug, name, lat, lng)
select c.id, z.slug, z.name, z.lat, z.lng from cx.cities c
join (values
  ('dakar', 'plateau',      'Plateau',              14.6708, -17.4381),
  ('dakar', 'medina',       'Médina',               14.6838, -17.4500),
  ('dakar', 'fann-point-e', 'Fann – Point E',       14.6930, -17.4640),
  ('dakar', 'mermoz',       'Mermoz – Sacré-Cœur',  14.7090, -17.4760),
  ('dakar', 'almadies',     'Almadies',             14.7450, -17.5100),
  ('dakar', 'ngor',         'Ngor',                 14.7480, -17.5130),
  ('dakar', 'ouakam',       'Ouakam',               14.7240, -17.4900),
  ('dakar', 'yoff',         'Yoff',                 14.7580, -17.4700),
  ('dakar', 'liberte',      'Liberté – HLM',        14.7150, -17.4520),
  ('dakar', 'grand-yoff',   'Grand Yoff',           14.7360, -17.4500),
  ('dakar', 'parcelles',    'Parcelles Assainies',  14.7650, -17.4400),
  ('dakar', 'hann',         'Hann – Bel Air',       14.7180, -17.4200),
  ('thies', 'centre',       'Centre-ville',         14.7910, -16.9256),
  ('saint-louis', 'ile',    'Île de Saint-Louis',   16.0240, -16.5050),
  ('saint-louis', 'sor',    'Sor',                  16.0300, -16.4900),
  ('mbour', 'centre',       'Centre-ville',         14.4198, -16.9690),
  ('saly', 'portudal',      'Saly Portudal',        14.4486, -17.0111),
  ('ziguinchor', 'centre',  'Centre-ville',         12.5681, -16.2719)
) as z(city, slug, name, lat, lng) on z.city = c.slug
on conflict (city_id, slug) do nothing;

-- ═════ 0004_access.sql ═════
-- ═══════════════════════════════════════════════════════════════════════
--  CarExpress — accès
--  Le schéma « cx » n'est accessible qu'au serveur applicatif. Sur Supabase,
--  les rôles anon / authenticated (clé publique) n'y ont aucun droit.
-- ═══════════════════════════════════════════════════════════════════════
revoke all on schema cx from public;
do $$
declare r text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke all on schema cx from %I', r);
      execute format('revoke all on all tables in schema cx from %I', r);
      execute format('revoke all on all functions in schema cx from %I', r);
      execute format('revoke all on all sequences in schema cx from %I', r);
    end if;
  end loop;
end $$;
revoke execute on all functions in schema cx from public;
alter default privileges in schema cx revoke execute on functions from public;

-- ═════ 0005_balance_upcoming.sql ═════
-- Solde « à venir » : le net négatif des réservations en espèces (commission due par le propriétaire)
-- s'affichait comme un revenu négatif. On sépare désormais :
--   upcoming                 : revenus nets à venir du propriétaire (total - commission), quel que soit le moyen de paiement ;
--   upcoming_payout          : part qui lui sera versée par CarExpress (paiements en ligne) ;
--   upcoming_commission_due  : commission qu'il devra reverser (paiements en espèces).
create or replace function cx.owner_balance(p_owner uuid) returns jsonb
language sql stable as $$
  select jsonb_build_object(
    'available', coalesce(sum(balance) filter (where eligible and balance > 0), 0),
    'commission_due', coalesce(-sum(balance) filter (where eligible and balance < 0), 0),
    'net', coalesce(sum(balance) filter (where eligible), 0),
    'upcoming', coalesce(sum(total_amount - commission_amount) filter (where not eligible and status in ('confirmed', 'in_progress')), 0),
    'upcoming_payout', coalesce(sum(greatest(owner_net, 0)) filter (where not eligible and status in ('confirmed', 'in_progress')), 0),
    'upcoming_commission_due', coalesce(sum(greatest(-owner_net, 0)) filter (where not eligible and status in ('confirmed', 'in_progress')), 0),
    'gross_revenue', coalesce(sum(total_amount) filter (where status in ('confirmed', 'in_progress', 'completed')), 0),
    'commissions', coalesce(sum(commission_amount), 0),
    'paid_out', coalesce((select sum(amount) from cx.settlements where owner_id = p_owner and direction = 'to_owner'), 0),
    'commission_paid_by_owner', coalesce((select sum(amount) from cx.settlements where owner_id = p_owner and direction = 'from_owner'), 0)
  ) from cx.owner_ledger where owner_id = p_owner
$$;

-- ═════ 0006_maintenance_cleanup.sql ═════
-- Maintenance planifiée : en plus des transitions de réservations, purge des données techniques périmées.
create or replace function cx.run_maintenance() returns jsonb
language plpgsql as $$
declare expired int; started int; completed int; docs int; purged int := 0; n int;
  h int := coalesce((cx.setting('booking')->>'auto_complete_hours')::int, 24);
begin
  expired := cx.expire_holds();
  with s as (
    update cx.bookings set status = 'in_progress', picked_up_at = coalesce(picked_up_at, start_at)
    where status = 'confirmed' and start_at < now() - interval '6 hours' returning id
  ) select count(*) into started from s;
  with c as (
    update cx.bookings set status = 'completed', completed_at = now()
    where status = 'in_progress' and end_at < now() - make_interval(hours => h) returning id, client_id, reference
  ), nt as (
    insert into cx.notifications(user_id, type, data, link)
    select client_id, 'booking_completed', jsonb_build_object('reference', reference), '/compte/reservations/' || id from c
  ) select count(*) into completed from c;
  with d as (
    update cx.documents set status = 'expired' where status = 'approved' and expires_on < (now() at time zone 'Africa/Dakar')::date returning id
  ) select count(*) into docs from d;
  update cx.vehicles set featured_until = null where featured_until < now();
  delete from cx.rate_limits where window_start < now() - interval '1 day';
  get diagnostics n = row_count; purged := purged + n;
  delete from cx.sessions where coalesce(revoked_at, expires_at) < now() - interval '30 days';
  get diagnostics n = row_count; purged := purged + n;
  delete from cx.verification_codes where expires_at < now() - interval '7 days';
  get diagnostics n = row_count; purged := purged + n;
  return jsonb_build_object('expired', expired, 'started', started, 'completed', completed, 'documents_expired', docs, 'purged', purged);
end $$;

-- ═════ 0007_function_search_path.sql ═════
-- Sécurité (linter Supabase « function_search_path_mutable ») : chaque fonction du schéma cx
-- s'exécute avec un search_path fixe, indépendant de la session appelante.
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'cx' and p.prokind = 'f'
  loop
    execute format('alter function %s set search_path = cx, extensions, public', f.sig);
  end loop;
end $$;

create table if not exists public.cx_migrations (name text primary key, applied_at timestamptz not null default now());
insert into public.cx_migrations(name) values ('0001_schema.sql'),('0002_core_functions.sql'),('0003_reference_data.sql'),('0004_access.sql'),('0005_balance_upcoming.sql'),('0006_maintenance_cleanup.sql'),('0007_function_search_path.sql') on conflict do nothing;
commit;
