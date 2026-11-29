-- Migration 22 — Statut de commande au choix, mode absence avec Shoppy AI, messagerie client ↔ vendeur.
-- Additive : nouvelles tables et fonctions ; set_order_status est remplacée pour autoriser les sauts d'étape du vendeur.

-- ───────────────────────── Statut de commande : choix direct de l'étape ─────────────────────────
create or replace function public.set_order_status(p_order uuid, p_status public.order_status, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare o public.orders; actor text; ok boolean := false; owner uuid; msg text;
begin
  select * into o from public.orders where id = p_order for update;
  if not found then raise exception 'COMMANDE_INTROUVABLE'; end if;
  select owner_id into owner from public.shops where id = o.shop_id;
  if auth.uid() = owner then actor := 'seller';
  elsif auth.uid() = o.buyer_id then actor := 'buyer';
  else raise exception 'INTERDIT'; end if;

  if actor = 'seller' then
    -- Le vendeur choisit directement l'étape atteinte (il peut en sauter une : confirmée → expédiée, par exemple).
    ok := (o.status, p_status) in (('pending','confirmed'), ('pending','refused'), ('confirmed','preparing'),
           ('confirmed','shipped'), ('confirmed','delivered'), ('confirmed','cancelled'), ('preparing','shipped'),
           ('preparing','delivered'), ('preparing','cancelled'), ('shipped','delivered'), ('delivered','completed'));
  else
    ok := (o.status, p_status) in (('pending','cancelled'), ('confirmed','cancelled'), ('shipped','completed'), ('delivered','completed'));
  end if;
  if not ok then raise exception 'TRANSITION_INTERDITE'; end if;
  if p_status in ('refused', 'cancelled') and coalesce(trim(p_note), '') = '' and actor = 'seller' then
    raise exception 'MOTIF_REQUIS';
  end if;

  update public.orders set status = p_status, status_note = coalesce(nullif(trim(p_note), ''), status_note),
    responded_at = case when actor = 'seller' and responded_at is null then now() else responded_at end,
    completed_at = case when p_status = 'completed' then now() else completed_at end,
    cancelled_at = case when p_status in ('cancelled', 'refused') then now() else cancelled_at end
  where id = p_order;
  insert into public.order_events (order_id, status, actor, note) values (p_order, p_status, actor, nullif(trim(p_note), ''));
  if p_status in ('refused', 'cancelled') then perform public.restock_order(p_order); end if;

  msg := case p_status
    when 'confirmed' then 'a été confirmée par le vendeur'
    when 'refused' then 'a été refusée par le vendeur'
    when 'preparing' then 'est en préparation'
    when 'shipped' then 'a été expédiée'
    when 'delivered' then 'a été livrée'
    when 'completed' then 'est terminée'
    when 'cancelled' then 'a été annulée'
    else 'a changé de statut' end;
  if actor = 'seller' then
    insert into public.notifications (user_id, kind, title, body, link)
    values (o.buyer_id, 'order', 'Commande ' || o.number, 'Votre commande ' || msg || '.', '/compte/commandes/' || o.id);
  else
    insert into public.notifications (user_id, kind, title, body, link)
    values (owner, 'order', 'Commande ' || o.number, 'La commande ' || msg || ' par le client.', '/vendeur/commandes/' || o.id);
  end if;
end $$;
-- ───────────────────────── Mode absence : tâches confiées à Shoppy AI ─────────────────────────
create table if not exists public.seller_away (
  shop_id uuid primary key references public.shops(id) on delete cascade,
  enabled boolean not null default false,
  until timestamptz,
  auto_confirm boolean not null default true,
  auto_reply boolean not null default true,
  instructions text not null default '' check (char_length(instructions) <= 1500),
  updated_at timestamptz not null default now()
);
alter table public.seller_away enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'seller_away' and policyname = 'owner_all') then
    create policy owner_all on public.seller_away for all using (public.is_shop_owner(shop_id)) with check (public.is_shop_owner(shop_id));
  end if;
end $$;
revoke all on public.seller_away from anon;

create or replace function public.shop_away(p_shop uuid) returns public.seller_away
language sql stable security definer set search_path = public as $$
  select * from public.seller_away where shop_id = p_shop and enabled and (until is null or until > now())
$$;
revoke execute on function public.shop_away(uuid) from public, anon, authenticated;

-- Commande reçue pendant l'absence : confirmation automatique (à la fin de la transaction, articles déjà enregistrés).
create or replace function public.away_auto_confirm() returns trigger
language plpgsql security definer set search_path = public as $$
declare a public.seller_away;
begin
  a := public.shop_away(new.shop_id);
  if a.shop_id is null or not a.auto_confirm then return null; end if;
  update public.orders set status = 'confirmed', responded_at = now(),
    status_note = 'Confirmée automatiquement par Shoppy AI (vendeur absent).' where id = new.id and status = 'pending';
  if not found then return null; end if;
  insert into public.order_events (order_id, status, actor, note) values (new.id, 'confirmed', 'system', 'Confirmée par Shoppy AI pendant l''absence du vendeur');
  insert into public.notifications (user_id, kind, title, body, link)
  values (new.buyer_id, 'order', 'Commande ' || new.number, 'Votre commande a été confirmée. Le vendeur vous contactera à son retour pour la livraison.', '/compte/commandes/' || new.id);
  return null;
end $$;
revoke execute on function public.away_auto_confirm() from public, anon, authenticated;
do $$ begin
  if not exists (select 1 from pg_trigger where tgname = 'orders_away_auto_confirm') then
    create constraint trigger orders_away_auto_confirm after insert on public.orders deferrable initially deferred
      for each row execute function public.away_auto_confirm();
  end if;
end $$;

-- ───────────────────────── Messagerie client ↔ vendeur ─────────────────────────
create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  buyer_id uuid not null references public.profiles(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  last_message_at timestamptz not null default now(),
  buyer_unread int not null default 0,
  seller_unread int not null default 0,
  created_at timestamptz not null default now(),
  unique (shop_id, buyer_id)
);
create table if not exists public.messages (
  id bigserial primary key,
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_role text not null check (sender_role in ('acheteur', 'vendeur', 'shoppy_ai')),
  sender_id uuid references public.profiles(id) on delete set null,
  body text not null check (char_length(body) between 1 and 2000),
  product_id uuid references public.products(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists messages_conv_idx on public.messages (conversation_id, created_at);
create index if not exists conversations_buyer_idx on public.conversations (buyer_id, last_message_at desc);
create index if not exists conversations_shop_idx on public.conversations (shop_id, last_message_at desc);
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'conversations' and policyname = 'party_read') then
    create policy party_read on public.conversations for select using (buyer_id = auth.uid() or public.is_shop_owner(shop_id));
  end if;
  if not exists (select 1 from pg_policies where tablename = 'messages' and policyname = 'party_read') then
    create policy party_read on public.messages for select using (exists (select 1 from public.conversations c where c.id = conversation_id
      and (c.buyer_id = auth.uid() or public.is_shop_owner(c.shop_id))));
  end if;
end $$;
revoke insert, update, delete on public.conversations from anon, authenticated;
revoke insert, update, delete on public.messages from anon, authenticated;
revoke all on public.conversations from anon;
revoke all on public.messages from anon;

-- Envoi d'un message : le client écrit à une boutique (conversation créée au besoin) ou répond ; le vendeur répond.
create or replace function public.send_message(p_conversation uuid, p_shop uuid, p_body text, p_product uuid default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare c public.conversations; role text; b text := left(trim(coalesce(p_body, '')), 2000); sh public.shops;
begin
  if auth.uid() is null or public.is_anonymous_user() then raise exception 'COMPTE_REQUIS'; end if;
  if char_length(b) < 1 then raise exception 'MESSAGE_VIDE'; end if;
  if p_conversation is null then
    select * into sh from public.shops where id = p_shop;
    if sh.id is null or not public.shop_is_public(sh.id) then raise exception 'BOUTIQUE_INDISPONIBLE'; end if;
    if sh.owner_id = auth.uid() then raise exception 'ACTION_INVALIDE'; end if;
    insert into public.conversations (shop_id, buyer_id, product_id) values (sh.id, auth.uid(), p_product)
    on conflict (shop_id, buyer_id) do update set product_id = coalesce(excluded.product_id, public.conversations.product_id)
    returning * into c;
  else
    select * into c from public.conversations where id = p_conversation;
    if c.id is null then raise exception 'INTERDIT'; end if;
  end if;
  role := case when c.buyer_id = auth.uid() then 'acheteur' when public.is_shop_owner(c.shop_id) then 'vendeur' end;
  if role is null then raise exception 'INTERDIT'; end if;
  if (select count(*) from public.messages m where m.sender_id = auth.uid() and m.created_at > now() - interval '1 hour') >= 60 then raise exception 'TROP_DE_REQUETES'; end if;
  insert into public.messages (conversation_id, sender_role, sender_id, body, product_id) values (c.id, role, auth.uid(), b, p_product);
  update public.conversations set last_message_at = now(),
    seller_unread = case when role = 'acheteur' then seller_unread + 1 else 0 end,
    buyer_unread = case when role = 'vendeur' then buyer_unread + 1 else buyer_unread end where id = c.id;
  -- Notification (au plus une par conversation toutes les 30 minutes)
  insert into public.notifications (user_id, kind, title, body, link)
  select u, 'order', 'Nouveau message', left(b, 140), '/messages/' || c.id
  from (select case when role = 'acheteur' then (select owner_id from public.shops where id = c.shop_id) else c.buyer_id end as u) x
  where not exists (select 1 from public.notifications n where n.user_id = x.u and n.link = '/messages/' || c.id and n.created_at > now() - interval '30 minutes');
  return c.id;
end $$;

create or replace function public.mark_conversation_read(p_conversation uuid) returns void
language sql security definer set search_path = public as $$
  update public.conversations set buyer_unread = case when buyer_id = auth.uid() then 0 else buyer_unread end,
    seller_unread = case when public.is_shop_owner(shop_id) then 0 else seller_unread end
  where id = p_conversation and (buyer_id = auth.uid() or public.is_shop_owner(shop_id))
$$;

-- Réponse de Shoppy AI au nom du vendeur absent : seulement depuis le serveur du site (clé serveur), plafonnée par jour.
create or replace function public.away_ai_context(p_conversation uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c public.conversations; a public.seller_away;
begin
  select * into c from public.conversations where id = p_conversation and buyer_id = auth.uid();
  if c.id is null then return null; end if;
  a := public.shop_away(c.shop_id);
  if a.shop_id is null or not a.auto_reply then return null; end if;
  if not coalesce((select enabled from public.ai_modules where feature = 'ai_chat'), true) then return null; end if;
  if exists (select 1 from public.ai_budget b where b.hard_stop and public.ai_month_spend() >= b.monthly_usd) then return null; end if;
  if (select count(*) from public.messages where conversation_id = c.id and sender_role = 'shoppy_ai' and created_at > now() - interval '1 day') >= 20 then return null; end if;
  return jsonb_build_object(
    'shop', (select jsonb_build_object('id', s.id, 'name', s.name, 'city', s.city, 'region', s.region, 'description', left(coalesce(s.description, ''), 400),
       'return_policy', s.return_policy, 'phone', s.public_phone, 'whatsapp', s.public_whatsapp) from public.shops s where s.id = c.shop_id),
    'instructions', a.instructions, 'until', a.until,
    'zones', (select coalesce(jsonb_agg(jsonb_build_object('name', z.name, 'fee', z.fee, 'min_days', z.min_days, 'max_days', z.max_days)), '[]'::jsonb)
       from public.shop_delivery_zones z where z.shop_id = c.shop_id and z.active),
    'product', (select jsonb_build_object('title', p.title, 'price', p.price, 'availability', p.availability, 'stock', p.stock, 'description', left(p.description, 1200))
       from public.products p where p.id = c.product_id and p.status = 'published'),
    'history', (select coalesce(jsonb_agg(jsonb_build_object('role', m.sender_role, 'body', m.body) order by m.created_at), '[]'::jsonb)
       from (select * from public.messages where conversation_id = c.id order by created_at desc limit 10) m));
end $$;

create or replace function public.post_ai_reply(p_conversation uuid, p_body text, p_model text, p_in int, p_out int, p_cost numeric) returns void
language plpgsql security definer set search_path = public as $$
declare c public.conversations;
begin
  if not public.guest_request_ok() then raise exception 'INTERDIT'; end if;
  select * into c from public.conversations where id = p_conversation and buyer_id = auth.uid();
  if c.id is null then raise exception 'INTERDIT'; end if;
  insert into public.ai_usage (shop_id, user_id, feature, task, status, model, input_tokens, output_tokens, cost_usd)
  values (c.shop_id, auth.uid(), 'auto_reply', 'auto_reply', 'ok', left(p_model, 60), greatest(coalesce(p_in, 0), 0), greatest(coalesce(p_out, 0), 0), greatest(coalesce(p_cost, 0), 0));
  insert into public.messages (conversation_id, sender_role, body) values (c.id, 'shoppy_ai', left(trim(p_body), 2000));
  update public.conversations set last_message_at = now(), buyer_unread = buyer_unread + 1 where id = c.id;
end $$;

do $$ declare f text; begin
  foreach f in array array['public.send_message(uuid, uuid, text, uuid)', 'public.mark_conversation_read(uuid)',
    'public.away_ai_context(uuid)', 'public.post_ai_reply(uuid, text, text, int, int, numeric)'] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
