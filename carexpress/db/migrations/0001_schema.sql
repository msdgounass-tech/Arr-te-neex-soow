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
