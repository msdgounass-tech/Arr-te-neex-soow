-- Migration 19 — Commande sans compte, code de suivi, campagnes et réclamations (chantier 3).
-- Purement additive : nouvelles tables, colonnes et fonctions ; seule block_anonymous est mise à jour.
--
-- Commande sans compte : le client reçoit une session « invité » Supabase (connexion anonyme). Les invités ne peuvent
-- créer QUE des commandes, uniquement en passant par le serveur du site (en-tête secret vérifié ici), avec des plafonds.
-- Chaque commande invité reçoit un code secret aléatoire (12 caractères, ≈ 59 bits) : il permet de consulter cette seule
-- commande depuis n'importe quel appareil. Ce code ne vérifie PAS le numéro de téléphone.

-- ───────────────────────── Commandes invité ─────────────────────────
alter table public.orders add column if not exists is_guest boolean not null default false;
alter table public.orders add column if not exists source text check (source in ('whatsapp', 'facebook', 'instagram', 'tiktok', 'autre', 'direct'));
alter table public.orders add column if not exists campaign text check (char_length(campaign) <= 60);
create index if not exists orders_guest_phone_idx on public.orders (right(regexp_replace(phone, '\D', '', 'g'), 9)) where is_guest;

-- La clé n'existe qu'en variable d'environnement du serveur (GUEST_ORDER_KEY) ; la base n'en garde que l'empreinte SHA-256,
-- enregistrée hors dépôt dans app_secrets ('guest_order_key_hash'). Sans empreinte enregistrée, les commandes invité sont refusées.
create or replace function public.guest_request_ok() returns boolean
language plpgsql stable security definer set search_path = public as $$
declare h json; k text; expected text;
begin
  begin h := nullif(current_setting('request.headers', true), '')::json; exception when others then h := null; end;
  k := h ->> 'x-shoppy-guest-key';
  select value into expected from public.app_secrets where name = 'guest_order_key_hash';
  return k is not null and expected is not null and encode(sha256(convert_to(k, 'UTF8')), 'hex') = expected;
end $$;
revoke execute on function public.guest_request_ok() from public, anon, authenticated;

-- Les comptes anonymes ne peuvent toujours ni ouvrir de boutique, ni publier, ni noter, ni payer.
-- Exception encadrée : la commande invité (serveur du site uniquement, numéro mobile valide, plafonds par invité et par numéro).
create or replace function public.block_anonymous() returns trigger
language plpgsql security definer set search_path = public as $$
declare digits text;
begin
  if not public.is_anonymous_user() then return new; end if;
  if tg_table_name <> 'orders' then raise exception 'COMPTE_REQUIS'; end if;
  if not public.guest_request_ok() then raise exception 'COMPTE_REQUIS'; end if;
  digits := right(regexp_replace(coalesce(new.phone, ''), '\D', '', 'g'), 9);
  if digits !~ '^(7[0125678]|3[03])[0-9]{7}$' then raise exception 'TELEPHONE_INVALIDE'; end if; -- mêmes préfixes que isValidSenegalPhone
  if (select count(*) from public.orders where buyer_id = auth.uid() and created_at > now() - interval '24 hours') >= 6 then
    raise exception 'TROP_DE_COMMANDES'; end if;
  if (select count(*) from public.orders where is_guest and right(regexp_replace(phone, '\D', '', 'g'), 9) = digits
      and status in ('pending', 'confirmed', 'preparing', 'shipped')) >= 5 then raise exception 'TROP_DE_COMMANDES'; end if;
  new.is_guest := true;
  return new;
end $$;

-- ───────────────────────── Code secret de suivi ─────────────────────────
create table if not exists public.order_access (
  order_id uuid primary key references public.orders(id) on delete cascade,
  code_hash text not null,
  failures int not null default 0,
  locked_until timestamptz,
  created_at timestamptz not null default now()
);
alter table public.order_access enable row level security;
revoke all on public.order_access from anon, authenticated;

-- Code lisible : 31 caractères sans ambiguïté (ni 0/O, ni 1/I), tirage uniforme par rejet.
create or replace function public.random_code(p_len int) returns text
language plpgsql volatile set search_path = public as $$
declare alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; out text := ''; b bytea; i int; v int;
begin
  alphabet := replace(alphabet, 'L', ''); -- 31 caractères
  while char_length(out) < p_len loop
    b := sha256(convert_to(gen_random_uuid()::text || clock_timestamp()::text, 'UTF8'));
    for i in 0..31 loop
      v := get_byte(b, i);
      if v < 248 then out := out || substr(alphabet, (v % 31) + 1, 1); end if;
      exit when char_length(out) >= p_len;
    end loop;
  end loop;
  return out;
end $$;
revoke execute on function public.random_code(int) from public, anon, authenticated;

create or replace function public.norm_code(p text) returns text
language sql immutable as $$ select upper(regexp_replace(coalesce(p, ''), '[^A-Za-z0-9]', '', 'g')) $$;

-- Créé une seule fois, juste après la commande, par son auteur. Le code n'est jamais stocké en clair.
create or replace function public.create_order_access_code(p_order uuid) returns text
language plpgsql security definer set search_path = public as $$
declare c text;
begin
  if not exists (select 1 from public.orders where id = p_order and buyer_id = auth.uid() and created_at > now() - interval '30 minutes') then
    raise exception 'COMMANDE_INTROUVABLE'; end if;
  if exists (select 1 from public.order_access where order_id = p_order) then raise exception 'CODE_DEJA_CREE'; end if;
  c := public.random_code(12);
  insert into public.order_access (order_id, code_hash) values (p_order, encode(sha256(convert_to(c, 'UTF8')), 'hex'));
  return substr(c, 1, 4) || '-' || substr(c, 5, 4) || '-' || substr(c, 9, 4);
end $$;
revoke execute on function public.create_order_access_code(uuid) from public, anon;
grant execute on function public.create_order_access_code(uuid) to authenticated;

-- Vérifie un couple numéro + code. 5 erreurs sur une commande : blocage 1 heure. Plafond par connexion en complément.
create or replace function public.check_order_access(p_number text, p_code text) returns uuid
language plpgsql security definer set search_path = public as $$
declare oid uuid; a public.order_access; ip text := public.request_ip_hash();
begin
  if ip is not null and not public.rate_allow('lookup-ip:' || ip, 300, 3600) then raise exception 'TROP_DE_REQUETES'; end if;
  select id into oid from public.orders where number = upper(trim(coalesce(p_number, '')));
  if oid is null then return null; end if;
  select * into a from public.order_access where order_id = oid;
  if a.order_id is null then return null; end if;
  if a.locked_until is not null and a.locked_until > now() then raise exception 'SUIVI_BLOQUE'; end if;
  if a.code_hash <> encode(sha256(convert_to(public.norm_code(p_code), 'UTF8')), 'hex') then
    update public.order_access set failures = case when failures + 1 >= 5 then 0 else failures + 1 end,
      locked_until = case when failures + 1 >= 5 then now() + interval '1 hour' else locked_until end where order_id = oid;
    return null;
  end if;
  update public.order_access set failures = 0 where order_id = oid and failures > 0;
  return oid;
end $$;
revoke execute on function public.check_order_access(text, text) from public, anon, authenticated;

-- Suivi public d'UNE commande avec son code (aucune autre commande n'est accessible).
create or replace function public.guest_order_lookup(p_number text, p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare oid uuid := public.check_order_access(p_number, p_code); res jsonb;
begin
  if oid is null then return null; end if;
  select jsonb_build_object(
    'number', o.number, 'status', o.status, 'created_at', o.created_at, 'responded_at', o.responded_at, 'completed_at', o.completed_at,
    'cancelled_at', o.cancelled_at, 'status_note', o.status_note, 'tracking_note', o.tracking_note,
    'subtotal', o.subtotal, 'discount', o.discount, 'delivery_fee', o.delivery_fee, 'total', o.total,
    'delivery_method', o.delivery_method, 'delivery_label', o.delivery_label, 'payment_method', o.payment_method,
    'recipient_name', o.recipient_name, 'city', o.city, 'region', o.region,
    'phone_hint', '•• •• ' || right(regexp_replace(o.phone, '\D', '', 'g'), 4),
    'shop', jsonb_build_object('id', s.id, 'name', s.name, 'slug', s.slug, 'phone', s.public_phone, 'whatsapp', s.public_whatsapp),
    'items', (select coalesce(jsonb_agg(jsonb_build_object('title', i.title, 'variant', i.variant_label, 'quantity', i.quantity,
        'unit_price', i.unit_price, 'line_total', i.line_total, 'image', i.image_url) order by i.title), '[]'::jsonb) from public.order_items i where i.order_id = o.id),
    'events', (select coalesce(jsonb_agg(jsonb_build_object('status', e.status, 'at', e.created_at) order by e.created_at), '[]'::jsonb) from public.order_events e where e.order_id = o.id))
  into res from public.orders o join public.shops s on s.id = o.shop_id where o.id = oid;
  return res;
end $$;
revoke execute on function public.guest_order_lookup(text, text) from public;
grant execute on function public.guest_order_lookup(text, text) to anon, authenticated;

-- Rattachement à un vrai compte (après inscription ou connexion) d'une commande passée en invité.
create or replace function public.claim_guest_order(p_number text, p_code text) returns text
language plpgsql security definer set search_path = public as $$
declare oid uuid; num text;
begin
  if auth.uid() is null or public.is_anonymous_user() then raise exception 'COMPTE_REQUIS'; end if;
  oid := public.check_order_access(p_number, p_code);
  -- Pas d'exception ici : elle annulerait le compteur d'essais (protection contre les essais de codes en série).
  if oid is null then return null; end if;
  update public.orders o set buyer_id = auth.uid()
  where o.id = oid and o.is_guest and exists (select 1 from auth.users u where u.id = o.buyer_id and coalesce(u.is_anonymous, false))
  returning number into num;
  if num is null then raise exception 'COMMANDE_DEJA_RATTACHEE'; end if;
  return num;
end $$;
revoke execute on function public.claim_guest_order(text, text) from public, anon;
grant execute on function public.claim_guest_order(text, text) to authenticated;

-- ───────────────────────── Campagnes : de la visite à la commande ─────────────────────────
-- Origine de la visite (lien partagé ?src=… et nom de campagne ?campagne=… ou utm_campaign) enregistrée sur la commande
-- par son auteur, dans les 15 minutes, une seule fois.
create or replace function public.set_order_attribution(p_orders uuid[], p_source text, p_campaign text) returns void
language plpgsql security definer set search_path = public as $$
declare src text := case when p_source in ('whatsapp', 'facebook', 'instagram', 'tiktok', 'autre') then p_source else 'direct' end;
begin
  update public.orders set source = src,
    campaign = nullif(left(regexp_replace(lower(coalesce(p_campaign, '')), '[^a-z0-9 _-]', '', 'g'), 60), '')
  where id = any (p_orders) and buyer_id = auth.uid() and source is null and created_at > now() - interval '15 minutes';
end $$;
revoke execute on function public.set_order_attribution(uuid[], text, text) from public, anon;
grant execute on function public.set_order_attribution(uuid[], text, text) to authenticated;

create or replace function public.campaign_performance(p_days int default 30) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare sid uuid := public.my_shop_id(); since timestamptz := public.period_since(greatest(1, least(coalesce(p_days, 30), 180)));
begin
  if sid is null then raise exception 'AUCUNE_BOUTIQUE'; end if;
  return jsonb_build_object(
    'days', p_days,
    'sources', (select coalesce(jsonb_agg(x order by (x ->> 'orders')::int desc, (x ->> 'visits')::int desc), '[]'::jsonb) from (
      select jsonb_build_object('source', src,
        'visits', (select count(*) from public.events e where e.shop_id = sid and e.type in ('shop_view', 'product_view') and e.created_at >= since and coalesce(e.source, 'direct') = src),
        'orders', (select count(*) from public.orders o where o.shop_id = sid and o.created_at >= since and coalesce(o.source, 'direct') = src and o.status not in ('refused', 'cancelled')),
        'completed', (select count(*) from public.orders o where o.shop_id = sid and o.status = 'completed' and o.completed_at >= since and coalesce(o.source, 'direct') = src),
        'revenue', (select coalesce(sum(total), 0) from public.orders o where o.shop_id = sid and o.status = 'completed' and o.completed_at >= since and coalesce(o.source, 'direct') = src)) as x
      from unnest(array['whatsapp', 'facebook', 'instagram', 'tiktok', 'autre', 'direct']) src) t),
    'campaigns', (select coalesce(jsonb_agg(jsonb_build_object('campaign', campaign, 'source', source, 'orders', n, 'completed', c, 'revenue', r) order by n desc), '[]'::jsonb) from (
      select campaign, max(coalesce(source, 'direct')) as source, count(*) filter (where status not in ('refused', 'cancelled')) as n,
        count(*) filter (where status = 'completed') as c, coalesce(sum(total) filter (where status = 'completed'), 0) as r
      from public.orders where shop_id = sid and campaign is not null and created_at >= since group by campaign order by count(*) desc limit 15) k),
    'measured_since', '2026-11-28'
  );
end $$;
revoke execute on function public.campaign_performance(int) from public, anon;
grant execute on function public.campaign_performance(int) to authenticated;

-- ───────────────────────── Réclamations ─────────────────────────
-- En V1, le paiement se fait directement auprès du vendeur : Shoppy by MSD accompagne la résolution (échanges, suivi,
-- décision de médiation) mais ne détient ni ne rembourse aucun paiement.
create table if not exists public.claims (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  shop_id uuid not null references public.shops(id) on delete cascade,
  buyer_id uuid not null references public.profiles(id) on delete cascade,
  reason text not null check (reason in ('non_recu', 'non_conforme', 'endommage', 'incomplet', 'retard', 'autre')),
  status text not null default 'ouverte' check (status in ('ouverte', 'reponse_vendeur', 'escaladee', 'resolue', 'rejetee')),
  decision text check (decision in ('en_faveur_acheteur', 'en_faveur_vendeur', 'accord_amiable', 'sans_suite')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  closed_at timestamptz
);
create unique index if not exists claims_one_open_per_order on public.claims (order_id) where status in ('ouverte', 'reponse_vendeur', 'escaladee');
create index if not exists claims_shop_idx on public.claims (shop_id, created_at desc);
create index if not exists claims_buyer_idx on public.claims (buyer_id, created_at desc);

create table if not exists public.claim_messages (
  id bigserial primary key,
  claim_id uuid not null references public.claims(id) on delete cascade,
  author_id uuid references public.profiles(id) on delete set null,
  author_role text not null check (author_role in ('acheteur', 'vendeur', 'admin', 'systeme')),
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index if not exists claim_messages_claim_idx on public.claim_messages (claim_id, created_at);

alter table public.claims enable row level security;
alter table public.claim_messages enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'claims' and policyname = 'party_read') then
    create policy party_read on public.claims for select using (buyer_id = auth.uid() or public.is_shop_owner(shop_id) or public.is_platform_admin());
  end if;
  if not exists (select 1 from pg_policies where tablename = 'claim_messages' and policyname = 'party_read') then
    create policy party_read on public.claim_messages for select using (exists (select 1 from public.claims c where c.id = claim_id
      and (c.buyer_id = auth.uid() or public.is_shop_owner(c.shop_id) or public.is_platform_admin())));
  end if;
end $$;
revoke insert, update, delete on public.claims from anon, authenticated;
revoke insert, update, delete on public.claim_messages from anon, authenticated;
revoke all on public.claims from anon;
revoke all on public.claim_messages from anon;

-- Rôle de l'utilisateur courant dans une réclamation (null = aucun accès).
create or replace function public.claim_role(p_claim uuid) returns text
language sql stable security definer set search_path = public as $$
  select case when c.buyer_id = auth.uid() then 'acheteur' when public.is_shop_owner(c.shop_id) then 'vendeur'
              when public.is_platform_admin() then 'admin' end
  from public.claims c where c.id = p_claim
$$;

create or replace function public.claim_notify(p_claim uuid, p_to text, p_title text, p_body text) returns void
language plpgsql security definer set search_path = public as $$
declare c public.claims;
begin
  select * into c from public.claims where id = p_claim;
  if p_to in ('acheteur', 'tous') then
    insert into public.notifications (user_id, kind, title, body, link) values (c.buyer_id, 'order', p_title, p_body, '/reclamations/' || c.id); end if;
  if p_to in ('vendeur', 'tous') then
    insert into public.notifications (user_id, kind, title, body, link) select s.owner_id, 'order', p_title, p_body, '/reclamations/' || c.id from public.shops s where s.id = c.shop_id; end if;
  if p_to = 'admin' then
    insert into public.notifications (user_id, kind, title, body, link) select p.id, 'order', p_title, p_body, '/reclamations/' || c.id from public.profiles p where p.is_platform_admin; end if;
end $$;
revoke execute on function public.claim_notify(uuid, text, text, text) from public, anon, authenticated;

create or replace function public.open_claim(p_order uuid, p_reason text, p_body text) returns uuid
language plpgsql security definer set search_path = public as $$
declare o public.orders; cid uuid; num text;
begin
  if auth.uid() is null or public.is_anonymous_user() then raise exception 'COMPTE_REQUIS'; end if;
  select * into o from public.orders where id = p_order and buyer_id = auth.uid();
  if o.id is null then raise exception 'COMMANDE_INTROUVABLE'; end if;
  if o.status not in ('confirmed', 'preparing', 'shipped', 'delivered', 'completed') then raise exception 'RECLAMATION_IMPOSSIBLE'; end if;
  if o.created_at < now() - interval '60 days' then raise exception 'RECLAMATION_TROP_TARDIVE'; end if;
  if char_length(trim(coalesce(p_body, ''))) < 10 then raise exception 'DESCRIPTION_TROP_COURTE'; end if;
  if exists (select 1 from public.claims where order_id = p_order and status in ('ouverte', 'reponse_vendeur', 'escaladee')) then raise exception 'RECLAMATION_EN_COURS'; end if;
  if (select count(*) from public.claims where buyer_id = auth.uid() and created_at > now() - interval '24 hours') >= 5 then raise exception 'TROP_DE_REQUETES'; end if;
  insert into public.claims (order_id, shop_id, buyer_id, reason) values (o.id, o.shop_id, auth.uid(), p_reason) returning id into cid;
  insert into public.claim_messages (claim_id, author_id, author_role, body) values (cid, auth.uid(), 'acheteur', left(trim(p_body), 2000));
  insert into public.claim_messages (claim_id, author_role, body) values (cid, 'systeme', 'Réclamation ouverte. Le vendeur est invité à répondre sous 48 heures.');
  perform public.claim_notify(cid, 'vendeur', 'Réclamation sur la commande ' || o.number, 'Un client signale un problème. Répondez-lui sous 48 heures.');
  return cid;
end $$;

create or replace function public.reply_claim(p_claim uuid, p_body text) returns void
language plpgsql security definer set search_path = public as $$
declare r text := public.claim_role(p_claim); c public.claims;
begin
  if r is null then raise exception 'INTERDIT'; end if;
  select * into c from public.claims where id = p_claim;
  if c.status in ('resolue', 'rejetee') then raise exception 'RECLAMATION_CLOSE'; end if;
  if char_length(trim(coalesce(p_body, ''))) < 2 then raise exception 'MESSAGE_VIDE'; end if;
  insert into public.claim_messages (claim_id, author_id, author_role, body) values (p_claim, auth.uid(), r, left(trim(p_body), 2000));
  update public.claims set updated_at = now(), status = case when r = 'vendeur' and status = 'ouverte' then 'reponse_vendeur' else status end where id = p_claim;
  perform public.claim_notify(p_claim, case r when 'acheteur' then 'vendeur' when 'vendeur' then 'acheteur' else 'tous' end,
    'Nouveau message sur une réclamation', left(trim(p_body), 140));
end $$;

-- L'acheteur peut demander l'arbitrage de Shoppy après la réponse du vendeur, ou sans réponse au bout de 48 heures.
create or replace function public.escalate_claim(p_claim uuid) returns void
language plpgsql security definer set search_path = public as $$
declare c public.claims;
begin
  if public.claim_role(p_claim) is distinct from 'acheteur' then raise exception 'INTERDIT'; end if;
  select * into c from public.claims where id = p_claim;
  if c.status not in ('ouverte', 'reponse_vendeur') then raise exception 'ACTION_INVALIDE'; end if;
  if c.status = 'ouverte' and c.created_at > now() - interval '48 hours' then raise exception 'ESCALADE_TROP_TOT'; end if;
  update public.claims set status = 'escaladee', updated_at = now() where id = p_claim;
  insert into public.claim_messages (claim_id, author_role, body) values (p_claim, 'systeme', 'Le client a demandé l''arbitrage de Shoppy by MSD.');
  perform public.claim_notify(p_claim, 'admin', 'Réclamation à arbitrer', 'Un client demande l''arbitrage de Shoppy.');
  perform public.claim_notify(p_claim, 'vendeur', 'Réclamation transmise à Shoppy', 'Le client a demandé l''arbitrage de la plateforme.');
end $$;

create or replace function public.close_claim(p_claim uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if public.claim_role(p_claim) is distinct from 'acheteur' then raise exception 'INTERDIT'; end if;
  update public.claims set status = 'resolue', decision = 'accord_amiable', closed_at = now(), updated_at = now()
  where id = p_claim and status in ('ouverte', 'reponse_vendeur', 'escaladee');
  if not found then raise exception 'ACTION_INVALIDE'; end if;
  insert into public.claim_messages (claim_id, author_role, body) values (p_claim, 'systeme', 'Le client a indiqué que le problème est réglé.');
  perform public.claim_notify(p_claim, 'vendeur', 'Réclamation résolue', 'Le client a clôturé la réclamation.');
end $$;

create or replace function public.admin_decide_claim(p_claim uuid, p_decision text, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare label text;
begin
  if not public.is_platform_admin() then raise exception 'INTERDIT'; end if;
  if p_decision not in ('en_faveur_acheteur', 'en_faveur_vendeur', 'accord_amiable', 'sans_suite') then raise exception 'ACTION_INVALIDE'; end if;
  if char_length(trim(coalesce(p_note, ''))) < 5 then raise exception 'MOTIF_REQUIS'; end if;
  update public.claims set status = case when p_decision = 'sans_suite' then 'rejetee' else 'resolue' end, decision = p_decision,
    closed_at = now(), updated_at = now() where id = p_claim and status not in ('resolue', 'rejetee');
  if not found then raise exception 'ACTION_INVALIDE'; end if;
  label := case p_decision when 'en_faveur_acheteur' then 'en faveur du client' when 'en_faveur_vendeur' then 'en faveur du vendeur'
    when 'accord_amiable' then 'accord amiable' else 'sans suite' end;
  insert into public.claim_messages (claim_id, author_id, author_role, body) values (p_claim, auth.uid(), 'admin', 'Décision de Shoppy by MSD : ' || label || '. ' || left(trim(p_note), 1500));
  perform public.claim_notify(p_claim, 'tous', 'Décision sur la réclamation', 'Shoppy by MSD a rendu sa décision : ' || label || '.');
end $$;

do $$ declare f text; begin
  foreach f in array array['public.open_claim(uuid, text, text)', 'public.reply_claim(uuid, text)', 'public.escalate_claim(uuid)',
    'public.close_claim(uuid)', 'public.admin_decide_claim(uuid, text, text)', 'public.claim_role(uuid)'] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
