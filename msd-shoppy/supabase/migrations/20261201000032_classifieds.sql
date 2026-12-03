-- Migration 32 — Petites annonces : demandes et offres de services entre particuliers (« je cherche un chauffeur »…).
-- Toutes les règles sont en base : qui publie, combien, contrôle des contenus interdits, numéro jamais exposé en masse,
-- expiration, modération. Purement additive (nouvelle table et nouvelles fonctions ; delete_my_account et
-- purge_expired_data remplacées avec les mêmes signatures pour couvrir les annonces).

create table if not exists public.classifieds (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('demande', 'offre')),
  category text not null check (category in ('transport', 'services', 'emploi', 'immobilier', 'vehicules', 'evenements', 'cours', 'autre')),
  title text not null check (char_length(title) between 5 and 80),
  body text not null check (char_length(body) between 10 and 1500),
  region text not null,
  city text not null default '' check (char_length(city) <= 60),
  budget int check (budget is null or (budget > 0 and budget <= 100000000)),
  images text[] not null default '{}' check (cardinality(images) <= 3),
  contact_phone text not null check (contact_phone ~ '^(7[0125678]|3[03])[0-9]{7}$'),
  status text not null default 'published' check (status in ('published', 'pending', 'hidden', 'closed')),
  flags text[] not null default '{}',
  search_text text not null default '',
  expires_at timestamptz not null default now() + interval '30 days',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists classifieds_public_idx on public.classifieds (status, expires_at, created_at desc);
create index if not exists classifieds_user_idx on public.classifieds (user_id, created_at desc);

alter table public.classifieds enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'classifieds' and policyname = 'public_read') then
    create policy public_read on public.classifieds for select
      using ((status = 'published' and expires_at > now()) or user_id = auth.uid() or public.is_platform_admin());
  end if;
end $$;
-- Le numéro n'est jamais lisible directement (aspiration en masse) : il s'obtient une annonce à la fois, connecté,
-- par classified_contact(). Aucune écriture directe : tout passe par les fonctions ci-dessous.
revoke all on public.classifieds from anon, authenticated;
grant select (id, user_id, kind, category, title, body, region, city, budget, images, status, flags, expires_at, created_at, updated_at)
  on public.classifieds to anon, authenticated;

-- Texte de recherche (minuscules, sans accents) tenu à jour par la base.
create or replace function public.classifieds_before_write() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
begin
  new.search_text := lower(extensions.unaccent('extensions.unaccent'::regdictionary, new.title || ' ' || new.body || ' ' || new.city || ' ' || new.region));
  new.updated_at := now();
  return new;
end $$;
revoke execute on function public.classifieds_before_write() from public, anon, authenticated;
do $$ begin
  if not exists (select 1 from pg_trigger where tgname = 'classifieds_before_write') then
    create trigger classifieds_before_write before insert or update on public.classifieds for each row execute function public.classifieds_before_write();
  end if;
end $$;

-- ───────────────────────── Publier ─────────────────────────
-- Compte réel obligatoire (ni invité, ni compte de démonstration partagé), 5 annonces par 24 h et 10 en ligne au plus.
-- Un terme à risque (armes, drogue, faux papiers, paiement d'avance…) met l'annonce en attente de vérification.
create or replace function public.create_classified(p_kind text, p_category text, p_title text, p_body text, p_region text,
  p_city text, p_budget int, p_phone text, p_images text[] default '{}') returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); ph text; fl text[]; new_id uuid; st text;
begin
  if uid is null or public.is_anonymous_user() then raise exception 'COMPTE_REQUIS'; end if;
  if public.is_demo_user() then raise exception 'DEMO_LECTURE_SEULE'; end if;
  if (select count(*) from public.classifieds where user_id = uid and created_at > now() - interval '24 hours') >= 5 then raise exception 'ANNONCES_LIMITE_JOUR'; end if;
  if (select count(*) from public.classifieds where user_id = uid and status in ('published', 'pending') and expires_at > now()) >= 10 then raise exception 'ANNONCES_LIMITE'; end if;
  if not exists (select 1 from public.regions where name = p_region) then raise exception 'ADRESSE_REQUISE'; end if;
  ph := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  if ph like '221%' and char_length(ph) = 12 then ph := substr(ph, 4); end if;
  if ph !~ '^(7[0125678]|3[03])[0-9]{7}$' then raise exception 'TELEPHONE_INVALIDE'; end if;
  -- Photos : 3 au plus, uniquement celles déposées par le serveur du site dans le dossier de l'auteur.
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

-- Contact : numéro d'une annonce publiée, pour un compte réel, 30 numéros par heure au plus.
create or replace function public.classified_contact(p_id uuid) returns text
language plpgsql security definer set search_path = public as $$
declare c public.classifieds; uid uuid := auth.uid();
begin
  if uid is null or public.is_anonymous_user() then raise exception 'COMPTE_REQUIS'; end if;
  select * into c from public.classifieds where id = p_id;
  if c.id is null then raise exception 'ANNONCE_INTROUVABLE'; end if;
  if c.user_id <> uid and not (c.status = 'published' and c.expires_at > now()) then raise exception 'ANNONCE_INTROUVABLE'; end if;
  if c.user_id <> uid and not public.rate_allow('cl-contact:' || uid, 30, 3600) then raise exception 'TROP_DE_REQUETES'; end if;
  return c.contact_phone;
end $$;

-- L'auteur clôture ou prolonge son annonce (30 jours de plus).
create or replace function public.set_classified_status(p_id uuid, p_action text) returns void
language plpgsql security definer set search_path = public as $$
declare c public.classifieds;
begin
  select * into c from public.classifieds where id = p_id and user_id = auth.uid() for update;
  if c.id is null then raise exception 'ANNONCE_INTROUVABLE'; end if;
  if p_action = 'close' then
    update public.classifieds set status = 'closed' where id = p_id and status <> 'hidden';
  elsif p_action = 'renew' then
    if c.status in ('hidden', 'pending') then raise exception 'ACTION_INVALIDE'; end if;
    update public.classifieds set status = 'published', expires_at = now() + interval '30 days' where id = p_id;
  else raise exception 'ACTION_INVALIDE'; end if;
end $$;

-- Recherche publique : mots (tous présents), catégorie, région, type. Sans numéro de téléphone.
create or replace function public.search_classifieds(p_q text default null, p_category text default null, p_region text default null,
  p_kind text default null, p_limit int default 20, p_offset int default 0)
returns table (id uuid, kind text, category text, title text, body text, region text, city text, budget int, images text[], created_at timestamptz, total_count bigint)
language sql stable security definer set search_path = public, extensions as $$
  with words as (
    select w from unnest(string_to_array(lower(extensions.unaccent('extensions.unaccent'::regdictionary, left(coalesce(p_q, ''), 80))), ' ')) w
    where char_length(w) >= 2)
  select c.id, c.kind, c.category, c.title, left(c.body, 300), c.region, c.city, c.budget, c.images, c.created_at, count(*) over ()
  from public.classifieds c
  where c.status = 'published' and c.expires_at > now()
    and (p_category is null or c.category = p_category) and (p_region is null or c.region = p_region) and (p_kind is null or c.kind = p_kind)
    and not exists (select 1 from words where position(words.w in c.search_text) = 0)
  order by c.created_at desc
  limit least(greatest(coalesce(p_limit, 20), 1), 50) offset greatest(coalesce(p_offset, 0), 0)
$$;

-- Photos des annonces : dépôt dans media/classifieds/<compte>/, par le serveur du site uniquement
-- (la règle restrictive media_server_only_insert de la migration 29 exige déjà la clé serveur).
do $$ begin
  if exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'media_classifieds_insert') then
      execute $p$ create policy media_classifieds_insert on storage.objects for insert to authenticated with check (
        bucket_id = 'media' and (storage.foldername(name))[1] = 'classifieds' and (storage.foldername(name))[2] = auth.uid()::text
        and not public.is_anonymous_user() and not public.is_demo_user()) $p$;
    end if;
  end if;
end $$;

-- ───────────────────────── Modération ─────────────────────────
create or replace function public.admin_moderate_classified(p_id uuid, p_action text, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare c public.classifieds;
begin
  perform public.admin_guard();
  select * into c from public.classifieds where id = p_id for update;
  if c.id is null then raise exception 'ANNONCE_INTROUVABLE'; end if;
  if p_action = 'publish' then
    update public.classifieds set status = 'published', flags = '{}' where id = p_id;
  elsif p_action = 'hide' then
    update public.classifieds set status = 'hidden' where id = p_id;
  else raise exception 'ACTION_INVALIDE'; end if;
  insert into public.notifications (user_id, kind, title, body, link) values (c.user_id, 'announcement',
    case when p_action = 'publish' then 'Petite annonce publiée' else 'Petite annonce retirée' end,
    '« ' || c.title || ' » ' || case when p_action = 'publish' then 'est en ligne.' else 'a été retirée. ' || coalesce(p_note, 'Elle ne respecte pas les conditions d''utilisation.') end,
    '/compte/annonces');
end $$;

do $$ declare f text; begin
  foreach f in array array['public.create_classified(text, text, text, text, text, text, int, text, text[])', 'public.classified_contact(uuid)',
    'public.set_classified_status(uuid, text)', 'public.admin_moderate_classified(uuid, text, text)'] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
revoke execute on function public.search_classifieds(text, text, text, text, int, int) from public;
grant execute on function public.search_classifieds(text, text, text, text, int, int) to anon, authenticated;

-- ───────────────────────── Données personnelles ─────────────────────────
-- Suppression du compte : ses annonces sont supprimées. Conservation : annonces expirées ou clôturées effacées après 12 mois.
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'NON_CONNECTE'; end if;
  if public.is_demo_user() then raise exception 'DEMO_LECTURE_SEULE'; end if;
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
  delete from public.classifieds where user_id = uid;
  update public.claim_messages set body = 'Message supprimé à la demande du client.', author_id = null where author_id = uid;
  delete from public.notifications where user_id = uid;
  delete from public.assistant_progress where user_id = uid;
  delete from public.learning_progress where user_id = uid;
  update public.support_tickets set email = 'supprime@shoppy.invalid', message = 'Message supprimé à la demande de l''utilisateur.', user_id = null where user_id = uid;
  update public.profiles set full_name = 'Compte supprimé', phone = null, avatar_url = null, notify_promotions = false where id = uid;
  update auth.users set email = 'supprime-' || uid || '@invalid.local', phone = null, encrypted_password = '',
    email_change = '', phone_change = '', raw_user_meta_data = '{}'::jsonb, banned_until = now() + interval '100 years' where id = uid;
  delete from auth.identities where user_id = uid;
  delete from auth.sessions where user_id = uid;
  delete from auth.refresh_tokens where user_id = uid::text;
end $$;

create or replace function public.purge_expired_data() returns jsonb
language plpgsql security definer set search_path = public as $$
declare a int; b int; c int; d int; e int; f int;
begin
  delete from public.rate_hits where window_start < now() - interval '2 days'; get diagnostics a = row_count;
  delete from public.events where created_at < now() - interval '24 months'; get diagnostics b = row_count;
  delete from public.search_log where created_at < now() - interval '24 months'; get diagnostics c = row_count;
  delete from public.photo_search_log where created_at < now() - interval '12 months'; get diagnostics d = row_count;
  delete from public.notifications where read_at is not null and created_at < now() - interval '12 months'; get diagnostics e = row_count;
  delete from public.classifieds where expires_at < now() - interval '12 months'; get diagnostics f = row_count;
  return jsonb_build_object('rate_hits', a, 'events', b, 'search_log', c, 'photo_search_log', d, 'notifications', e, 'classifieds', f);
end $$;
revoke execute on function public.purge_expired_data() from public, anon, authenticated;
