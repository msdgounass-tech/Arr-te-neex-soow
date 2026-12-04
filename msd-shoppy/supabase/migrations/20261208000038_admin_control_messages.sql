-- Shoppy by MSD — contrôle de l'administration (migration 38) :
--   1. l'administrateur publie des petites annonces sans plafond mensuel ;
--   2. jours offerts : l'administrateur offre N jours d'une formule à une boutique (sans faux paiement : journal des cadeaux) ;
--   3. accueil : les niches (nom, image, lien, ordre, visibilité) se modifient depuis l'administration ;
--   4. messages aux utilisateurs : cloche (notifications) et notifications du téléphone (Web Push), envoi immédiat ou programmé,
--      prénom personnalisé {prenom}, promotions réservées à ceux qui les acceptent.
-- Purement additive : aucune donnée existante n'est supprimée.

-- ───────────────────────── 1. Petites annonces : administrateur sans plafond mensuel ─────────────────────────
create or replace function public.create_classified(p_kind text, p_category text, p_title text, p_body text, p_region text,
  p_city text, p_budget int, p_phone text, p_images text[] default '{}') returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); ph text; fl text[]; new_id uuid; st text;
begin
  if uid is null or public.is_anonymous_user() then raise exception 'COMPTE_REQUIS'; end if;
  if public.is_demo_user() then raise exception 'DEMO_LECTURE_SEULE'; end if;
  if (select count(*) from public.classifieds where user_id = uid and created_at >= public.dakar_month_start()) >= 5 and not public.is_platform_admin() then raise exception 'ANNONCES_LIMITE_MOIS'; end if;
  if (select count(*) from public.classifieds where user_id = uid and status in ('published', 'pending') and expires_at > now()) >= 10 then raise exception 'ANNONCES_LIMITE'; end if;
  if not exists (select 1 from public.regions where name = p_region) then raise exception 'ADRESSE_REQUISE'; end if;
  ph := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  if ph like '221%' and char_length(ph) = 12 then ph := substr(ph, 4); end if;
  if ph !~ '^(7[0125678]|3[03])[0-9]{7}$' then raise exception 'TELEPHONE_INVALIDE'; end if;
  if cardinality(coalesce(p_images, '{}')) > 3 then raise exception 'ACTION_INVALIDE'; end if;
  if exists (select 1 from unnest(coalesce(p_images, '{}')) u where u !~ ('^https://[a-z0-9.-]+/storage/v1/object/public/media/classifieds/' || uid::text || '/[0-9a-f-]+\.(webp|jpg|png)$')) then
    raise exception 'ACTION_INVALIDE';
  end if;
  fl := public.listing_red_flags(coalesce(p_title, '') || ' ' || coalesce(p_body, ''));
  st := case when cardinality(fl) > 0 then 'pending' else 'published' end;
  insert into public.classifieds (user_id, kind, category, title, body, region, city, budget, images, contact_phone, status, flags)
  values (uid, p_kind, p_category, trim(p_title), trim(p_body), p_region, left(trim(coalesce(p_city, '')), 60), p_budget, coalesce(p_images, '{}'), ph, st, fl)
  returning id into new_id;
  return jsonb_build_object('id', new_id, 'status', st);
end $$;

create or replace function public.create_classified_v2(p_kind text, p_category text, p_title text, p_body text, p_region text,
  p_city text, p_budget int, p_phone text, p_images text[] default '{}', p_rent_unit text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); ph text; fl text[]; new_id uuid; st text;
begin
  if uid is null or public.is_anonymous_user() then raise exception 'COMPTE_REQUIS'; end if;
  if public.is_demo_user() then raise exception 'DEMO_LECTURE_SEULE'; end if;
  if (select count(*) from public.classifieds where user_id = uid and created_at >= public.dakar_month_start()) >= 5 and not public.is_platform_admin() then raise exception 'ANNONCES_LIMITE_MOIS'; end if;
  if (select count(*) from public.classifieds where user_id = uid and status in ('published', 'pending') and expires_at > now()) >= 10 then raise exception 'ANNONCES_LIMITE'; end if;
  if not exists (select 1 from public.regions where name = p_region) then raise exception 'ADRESSE_REQUISE'; end if;
  if p_rent_unit is not null and p_rent_unit not in ('jour', 'semaine', 'mois') then raise exception 'ACTION_INVALIDE'; end if;
  ph := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  if ph like '221%' and char_length(ph) = 12 then ph := substr(ph, 4); end if;
  if ph !~ '^(7[0125678]|3[03])[0-9]{7}$' then raise exception 'TELEPHONE_INVALIDE'; end if;
  if cardinality(coalesce(p_images, '{}')) > 3 then raise exception 'ACTION_INVALIDE'; end if;
  if exists (select 1 from unnest(coalesce(p_images, '{}')) u where u !~ ('^https://[a-z0-9.-]+/storage/v1/object/public/media/classifieds/' || uid::text || '/[0-9a-f-]+\.(webp|jpg|png)$')) then
    raise exception 'ACTION_INVALIDE';
  end if;
  fl := public.listing_red_flags(coalesce(p_title, '') || ' ' || coalesce(p_body, ''));
  st := case when cardinality(fl) > 0 then 'pending' else 'published' end;
  insert into public.classifieds (user_id, kind, category, title, body, region, city, budget, images, rent_unit, contact_phone, status, flags)
  values (uid, p_kind, p_category, trim(p_title), trim(p_body), p_region, left(trim(coalesce(p_city, '')), 60), p_budget, coalesce(p_images, '{}'), p_rent_unit, ph, st, fl)
  returning id into new_id;
  return jsonb_build_object('id', new_id, 'status', st);
end $$;


-- ───────────────────────── 2. Jours offerts ─────────────────────────
create table if not exists public.subscription_gifts (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  plan_code text not null check (plan_code in ('starter', 'pro', 'business')),
  days int not null check (days between 1 and 365),
  note text check (char_length(note) <= 200),
  given_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.subscription_gifts enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'subscription_gifts' and policyname = 'gifts_read') then
    create policy gifts_read on public.subscription_gifts for select using (public.is_platform_admin() or public.is_shop_owner(shop_id));
  end if;
end $$;
grant select on public.subscription_gifts to authenticated;

-- Offre N jours d'une formule : abonnement actif, prolongé de N jours à partir de sa fin actuelle (ou d'aujourd'hui).
-- Aucun paiement n'est enregistré : le cadeau est tracé dans subscription_gifts.
create or replace function public.admin_gift_days(p_shop uuid, p_plan text, p_days int, p_note text default null) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare owner uuid; ends timestamptz; pname text;
begin
  perform public.admin_guard();
  if p_plan not in ('starter', 'pro', 'business') then raise exception 'ACTION_INVALIDE'; end if;
  if p_days is null or p_days not between 1 and 365 then raise exception 'DUREE_INVALIDE'; end if;
  select owner_id into owner from public.shops where id = p_shop;
  if owner is null then raise exception 'BOUTIQUE_INTROUVABLE'; end if;
  update public.subscriptions set status = 'active', plan_code = p_plan,
    current_period_end = greatest(now(), coalesce(current_period_end, now())) + make_interval(days => p_days), updated_at = now()
  where shop_id = p_shop returning current_period_end into ends;
  if ends is null then raise exception 'BOUTIQUE_INTROUVABLE'; end if;
  insert into public.subscription_gifts (shop_id, plan_code, days, note, given_by) values (p_shop, p_plan, p_days, nullif(trim(coalesce(p_note, '')), ''), auth.uid());
  select name into pname from public.subscription_plans where code = p_plan;
  insert into public.notifications (user_id, kind, title, body, link) values (owner, 'subscription', 'Cadeau de Shoppy by MSD',
    'Shoppy by MSD vous offre ' || p_days || ' jour' || case when p_days > 1 then 's' else '' end || ' de la formule ' || coalesce(pname, p_plan)
    || ' (jusqu''au ' || to_char(ends at time zone 'Africa/Dakar', 'DD/MM/YYYY') || ').', '/vendeur/abonnement');
  return ends;
end $$;
revoke execute on function public.admin_gift_days(uuid, text, int, text) from public, anon;
grant execute on function public.admin_gift_days(uuid, text, int, text) to authenticated;

-- ───────────────────────── 3. Niches de l'accueil ─────────────────────────
create table if not exists public.home_niches (
  id uuid primary key default gen_random_uuid(),
  key text not null unique check (key ~ '^[a-z0-9-]{2,40}$'),
  label text not null check (char_length(label) between 2 and 40),
  image_url text not null check (image_url ~ '^(/images/|https://)'),
  target_type text not null check (target_type in ('trending', 'domain', 'category', 'link')),
  target_value text check (char_length(target_value) <= 200),
  position int not null default 100,
  active boolean not null default true,
  updated_at timestamptz not null default now()
);
alter table public.home_niches enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'home_niches' and policyname = 'niches_read') then
    create policy niches_read on public.home_niches for select using (active or public.is_platform_admin());
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'home_niches' and policyname = 'niches_admin') then
    create policy niches_admin on public.home_niches for all using (public.is_platform_admin()) with check (public.is_platform_admin());
  end if;
end $$;
grant select on public.home_niches to anon, authenticated;
grant insert, update on public.home_niches to authenticated;
-- Un lien libre reste interne au site.
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'home_niches_link_internal') then
    alter table public.home_niches add constraint home_niches_link_internal check (target_type <> 'link' or target_value ~ '^/[^/]');
  end if;
end $$;
insert into public.home_niches (key, label, image_url, target_type, target_value, position) values
  ('tendance', 'Tendance', '/images/niches/tendance.webp', 'trending', null, 1),
  ('vehicules', 'Véhicules', '/images/niches/vehicules.webp', 'domain', 'automobile', 2),
  ('immobilier', 'Immobilier', '/images/niches/immobilier.webp', 'domain', 'immobilier', 3),
  ('telephones', 'Téléphones et tablettes', '/images/niches/telephones.webp', 'category', 'telephones', 4),
  ('electronique', 'Électronique', '/images/niches/electronique.webp', 'domain', 'electronique', 5),
  ('maison', 'Maison et meubles', '/images/niches/maison.webp', 'domain', 'maison', 6),
  ('beaute', 'Beauté et soins', '/images/niches/beaute.webp', 'domain', 'beaute', 7),
  ('mode', 'Mode', '/images/niches/mode.webp', 'domain', 'mode', 8),
  ('loisirs', 'Loisirs et sport', '/images/niches/loisirs.webp', 'domain', 'sport', 9),
  ('recherche-emploi', 'À la recherche d''emploi', '/images/niches/recherche-emploi.webp', 'category', 'demandes-emploi', 10),
  ('services', 'Services', '/images/niches/services.webp', 'domain', 'services', 11),
  ('emplois', 'Emplois', '/images/niches/emplois.webp', 'domain', 'emplois', 12),
  ('bebes', 'Bébés et enfants', '/images/niches/bebes.webp', 'domain', 'bebes', 13),
  ('animaux', 'Animaux', '/images/niches/animaux.webp', 'domain', 'animaux', 14),
  ('alimentation', 'Alimentation', '/images/niches/alimentation.webp', 'domain', 'alimentation', 15),
  ('agriculture', 'Agriculture', '/images/niches/agriculture.webp', 'domain', 'agriculture', 16),
  ('equipement', 'Équipement et outils', '/images/niches/equipement.webp', 'domain', 'equipement', 17),
  ('construction', 'Réparation et construction', '/images/niches/construction.webp', 'domain', 'construction', 18),
  ('entreprise', 'Entreprise et industrie', '/images/niches/entreprise.webp', 'domain', 'entreprise', 19)
on conflict (key) do nothing;

-- ───────────────────────── 4. Messages aux utilisateurs ─────────────────────────
-- Appareils abonnés aux notifications du téléphone (la personne a touché « Activer » sur cet appareil).
create table if not exists public.push_subscriptions (
  endpoint text primary key check (endpoint ~ '^https://' and char_length(endpoint) <= 1000),
  user_id uuid not null references public.profiles(id) on delete cascade,
  p256dh text not null check (char_length(p256dh) <= 200),
  auth text not null check (char_length(auth) <= 100),
  created_at timestamptz not null default now()
);
create index if not exists push_subscriptions_user on public.push_subscriptions (user_id);
alter table public.push_subscriptions enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'push_subscriptions' and policyname = 'push_own_read') then
    create policy push_own_read on public.push_subscriptions for select using (user_id = auth.uid());
  end if;
end $$;
grant select on public.push_subscriptions to authenticated;

create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or public.is_anonymous_user() then raise exception 'COMPTE_REQUIS'; end if;
  if p_endpoint !~ '^https://' or char_length(p_endpoint) > 1000 or char_length(coalesce(p_p256dh, '')) not between 10 and 200
     or char_length(coalesce(p_auth, '')) not between 8 and 100 then raise exception 'ACTION_INVALIDE'; end if;
  if (select count(*) from public.push_subscriptions where user_id = auth.uid()) >= 10
     and not exists (select 1 from public.push_subscriptions where endpoint = p_endpoint) then raise exception 'ACTION_INVALIDE'; end if;
  -- Un appareil partagé passe au compte connecté.
  insert into public.push_subscriptions (endpoint, user_id, p256dh, auth) values (p_endpoint, auth.uid(), p_p256dh, p_auth)
  on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, created_at = now();
end $$;
create or replace function public.remove_push_subscription(p_endpoint text) returns void
language sql security definer set search_path = public as $$
  delete from public.push_subscriptions where endpoint = p_endpoint and user_id = auth.uid()
$$;
revoke execute on function public.save_push_subscription(text, text, text), public.remove_push_subscription(text) from public, anon;
grant execute on function public.save_push_subscription(text, text, text), public.remove_push_subscription(text) to authenticated;

create table if not exists public.admin_broadcasts (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 3 and 80),
  body text not null check (char_length(body) between 3 and 300),
  href text check (href is null or href ~ '^/'),
  audience text not null default 'all' check (audience in ('all', 'buyers', 'sellers')),
  promotional boolean not null default true,
  push boolean not null default true,
  scheduled_at timestamptz not null default now(),
  status text not null default 'scheduled' check (status in ('scheduled', 'sent', 'cancelled')),
  sent_at timestamptz,
  recipients int,
  push_status text not null default 'none' check (push_status in ('none', 'pending', 'sending', 'done')),
  push_sent int,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists admin_broadcasts_due on public.admin_broadcasts (scheduled_at) where status = 'scheduled';
alter table public.admin_broadcasts enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'admin_broadcasts' and policyname = 'broadcasts_admin_read') then
    create policy broadcasts_admin_read on public.admin_broadcasts for select using (public.is_platform_admin());
  end if;
end $$;
grant select on public.admin_broadcasts to authenticated;

-- Destinataires d'un message : comptes réels (ni invités), selon le public ; promotions seulement pour ceux qui les acceptent.
create or replace function public.broadcast_recipients(b public.admin_broadcasts)
returns table (user_id uuid, first_name text)
language sql stable security definer set search_path = public as $$
  select p.id, coalesce(nullif(split_part(trim(coalesce(p.full_name, '')), ' ', 1), ''), '')
  from public.profiles p join auth.users u on u.id = p.id
  where not coalesce(u.is_anonymous, false) and u.email is not null
    and (not b.promotional or coalesce(p.notify_promotions, true))
    and (b.audience = 'all'
      or (b.audience = 'sellers' and exists (select 1 from public.shops s where s.owner_id = p.id))
      or (b.audience = 'buyers' and not exists (select 1 from public.shops s where s.owner_id = p.id)))
$$;
revoke execute on function public.broadcast_recipients(public.admin_broadcasts) from public, anon, authenticated;

create or replace function public.personalize(t text, first_name text) returns text
language sql immutable as $$
  -- Sans prénom connu, la balise disparaît avec l'espace qui la précède (« Bonjour {prenom}, » → « Bonjour, »).
  select case when coalesce(first_name, '') = '' then trim(regexp_replace(t, '\s*\{prenom\}', '', 'g'))
              else replace(t, '{prenom}', first_name) end
$$;

-- Dépose le message dans la cloche de chaque destinataire.
create or replace function public.deliver_broadcast(p_id uuid) returns int
language plpgsql security definer set search_path = public as $$
declare b public.admin_broadcasts; n int;
begin
  select * into b from public.admin_broadcasts where id = p_id and status = 'scheduled' for update;
  if not found then return 0; end if;
  insert into public.notifications (user_id, kind, title, body, link, is_promotional)
    select r.user_id, 'announcement', left(public.personalize(b.title, r.first_name), 120), left(public.personalize(b.body, r.first_name), 400), b.href, b.promotional
    from public.broadcast_recipients(b) r;
  get diagnostics n = row_count;
  update public.admin_broadcasts set status = 'sent', sent_at = now(), recipients = n,
    push_status = case when b.push then 'pending' else 'none' end where id = p_id;
  return n;
end $$;
revoke execute on function public.deliver_broadcast(uuid) from public, anon, authenticated;

-- L'administrateur crée un message ; sans date (ou date passée), il part tout de suite.
create or replace function public.admin_create_broadcast(p_title text, p_body text, p_href text, p_audience text,
  p_promotional boolean, p_push boolean, p_scheduled_at timestamptz default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare new_id uuid;
begin
  perform public.admin_guard();
  if p_scheduled_at is not null and p_scheduled_at > now() + interval '90 days' then raise exception 'DUREE_INVALIDE'; end if;
  insert into public.admin_broadcasts (title, body, href, audience, promotional, push, scheduled_at, created_by)
  values (trim(p_title), trim(p_body), nullif(trim(coalesce(p_href, '')), ''), coalesce(p_audience, 'all'), coalesce(p_promotional, true),
    coalesce(p_push, true), greatest(coalesce(p_scheduled_at, now()), now()), auth.uid())
  returning id into new_id;
  if p_scheduled_at is null or p_scheduled_at <= now() then perform public.deliver_broadcast(new_id); end if;
  return new_id;
end $$;
create or replace function public.admin_cancel_broadcast(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.admin_guard();
  update public.admin_broadcasts set status = 'cancelled' where id = p_id and status = 'scheduled';
  if not found then raise exception 'ACTION_INVALIDE'; end if;
end $$;
-- Nombre de destinataires (cloche, téléphones) avant envoi.
create or replace function public.admin_broadcast_reach(p_audience text, p_promotional boolean) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare b public.admin_broadcasts;
begin
  perform public.admin_guard();
  b.audience := p_audience; b.promotional := p_promotional;
  return jsonb_build_object('accounts', (select count(*) from public.broadcast_recipients(b)),
    'devices', (select count(*) from public.broadcast_recipients(b) r join public.push_subscriptions s on s.user_id = r.user_id));
end $$;
revoke execute on function public.admin_create_broadcast(text, text, text, text, boolean, boolean, timestamptz), public.admin_cancel_broadcast(uuid),
  public.admin_broadcast_reach(text, boolean) from public, anon;
grant execute on function public.admin_create_broadcast(text, text, text, text, boolean, boolean, timestamptz), public.admin_cancel_broadcast(uuid),
  public.admin_broadcast_reach(text, boolean) to authenticated;

-- Envoi vers les téléphones : seul le serveur du site (clé secrète dans l'en-tête x-shoppy-push-key, empreinte dans app_secrets)
-- récupère les appareils à notifier, puis rend compte.
create or replace function public.push_request_ok() returns boolean
language plpgsql stable security definer set search_path = public as $$
declare h json; k text; expected text;
begin
  begin h := nullif(current_setting('request.headers', true), '')::json; exception when others then h := null; end;
  k := h ->> 'x-shoppy-push-key';
  select value into expected from public.app_secrets where name = 'push_key_hash';
  return k is not null and expected is not null and encode(sha256(convert_to(k, 'UTF8')), 'hex') = expected;
end $$;
revoke execute on function public.push_request_ok() from public, anon, authenticated;

create or replace function public.push_claim() returns table (broadcast_id uuid, endpoint text, p256dh text, auth text, title text, body text, href text)
language plpgsql security definer set search_path = public as $$
declare b public.admin_broadcasts;
begin
  if not public.push_request_ok() then raise exception 'ACCES_REFUSE'; end if;
  -- Un message à la fois ; un envoi bloqué plus de 10 minutes est repris.
  select * into b from public.admin_broadcasts
    where push_status = 'pending' or (push_status = 'sending' and sent_at < now() - interval '10 minutes')
    order by sent_at limit 1 for update skip locked;
  if not found then return; end if;
  update public.admin_broadcasts set push_status = 'sending' where id = b.id;
  return query select b.id, s.endpoint, s.p256dh, s.auth, left(public.personalize(b.title, r.first_name), 120),
    left(public.personalize(b.body, r.first_name), 300), coalesce(b.href, '/notifications')
    from public.broadcast_recipients(b) r join public.push_subscriptions s on s.user_id = r.user_id;
end $$;
create or replace function public.push_report(p_broadcast uuid, p_sent int, p_gone text[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.push_request_ok() then raise exception 'ACCES_REFUSE'; end if;
  update public.admin_broadcasts set push_status = 'done', push_sent = greatest(coalesce(p_sent, 0), 0) where id = p_broadcast;
  -- Appareils désinstallés ou désabonnés (réponse 404/410 du service de notification) : abonnement périmé retiré.
  delete from public.push_subscriptions where endpoint = any(coalesce(p_gone, '{}'));
end $$;
revoke execute on function public.push_claim(), public.push_report(uuid, int, text[]) from public;
grant execute on function public.push_claim(), public.push_report(uuid, int, text[]) to anon, authenticated;

-- Messages programmés : vérifiés toutes les 5 minutes ; l'envoi vers les téléphones est déclenché sur le serveur du site.
create or replace function public.run_scheduled_broadcasts() returns int
language plpgsql security definer set search_path = public as $$
declare r record; n int := 0; url text; key text;
begin
  for r in select id from public.admin_broadcasts where status = 'scheduled' and scheduled_at <= now() order by scheduled_at limit 20 loop
    perform public.deliver_broadcast(r.id); n := n + 1;
  end loop;
  if exists (select 1 from public.admin_broadcasts where push_status = 'pending')
     and exists (select 1 from pg_extension where extname = 'pg_net') then
    select value into url from public.app_secrets where name = 'site_url';
    begin
      execute 'select decrypted_secret from vault.decrypted_secrets where name = $1' into key using 'push_key';
    exception when others then key := null; end;
    if url is not null and key is not null then
      execute 'select net.http_post(url := $1, headers := $2, body := $3)'
        using url || '/api/push/envoi', jsonb_build_object('x-shoppy-push-key', key, 'content-type', 'application/json'), '{}'::jsonb;
    end if;
  end if;
  return n;
end $$;
revoke execute on function public.run_scheduled_broadcasts() from public, anon, authenticated;

do $$ begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron')
     and position('pg_cron' in coalesce(current_setting('shared_preload_libraries', true), '')) > 0 then
    create extension if not exists pg_cron;
    if not exists (select 1 from cron.job where jobname = 'shoppy-messages-programmes') then
      perform cron.schedule('shoppy-messages-programmes', '*/5 * * * *', 'select public.run_scheduled_broadcasts()');
    end if;
  end if;
end $$;

-- Hors dépôt (fait une fois en production) : extension pg_net, secret « push_key » dans le coffre (vault),
-- empreinte SHA-256 « push_key_hash » et « site_url » dans app_secrets ; variables PUSH_KEY, VAPID_* sur l'hébergeur.

-- Images du site (niches de l'accueil…) : l'administrateur dépose dans media/site/.
do $$
begin
  if exists (select 1 from information_schema.schemata where schema_name = 'storage')
     and not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'media_admin_site_insert') then
    execute $p$
      create policy media_admin_site_insert on storage.objects for insert to authenticated
      with check (bucket_id = 'media' and (storage.foldername(name))[1] = 'site' and public.is_platform_admin())
    $p$;
  end if;
end $$;
