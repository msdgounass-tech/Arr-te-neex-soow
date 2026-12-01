-- Migration 29 — Corrections de l'audit de sécurité du 2026-12-01.
-- Purement additive : règles « restrictives », contrainte, fonctions remplacées (create or replace, mêmes signatures).

-- ───────────────────────── 1. Photos : envoi uniquement par le serveur du site ─────────────────────────
-- Le serveur vérifie le vrai format, la taille et impose un nom aléatoire (actions/seller.ts, storeImage). Sans cette
-- règle, un vendeur pouvait déposer n'importe quel fichier dans son dossier public en appelant le stockage directement.
-- Le stockage transmet les en-têtes à la base : l'envoi doit porter la clé serveur (guest_request_ok).
do $$ begin
  if exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'media_server_only_insert') then
      execute $p$ create policy media_server_only_insert on storage.objects as restrictive for insert to authenticated
        with check (bucket_id <> 'media' or public.guest_request_ok()) $p$;
    end if;
    if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'media_server_only_update') then
      execute $p$ create policy media_server_only_update on storage.objects as restrictive for update to authenticated
        using (bucket_id <> 'media' or public.guest_request_ok()) $p$;
    end if;
  end if;
end $$;

-- ───────────────────────── 2. Codes promo ─────────────────────────
-- (Le plafond de 90 % existait déjà dans la base : contrainte de la table, migration 14.)

-- place_orders : verrou sur le code (limite d'utilisations respectée même en simultané), un code par client et par
-- boutique, et 10 commandes en attente au plus par compte. Le reste est identique à la migration 14.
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
  -- Pas plus de 10 commandes en attente de réponse par compte (fausses commandes en série).
  if (select count(*) from public.orders where buyer_id = uid and status = 'pending') >= 10 then raise exception 'TROP_DE_COMMANDES_COMPTE'; end if;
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
      -- Verrou : deux commandes simultanées ne peuvent pas dépasser le nombre d'utilisations autorisé.
      perform 1 from public.coupons where shop_id = sid and code = ccode for update;
      -- Un code par client : déjà utilisé sur une commande non annulée de cette boutique → refusé.
      if exists (select 1 from public.orders o where o.buyer_id = uid and o.shop_id = sid and o.coupon_code = ccode
                 and o.id <> oid and o.status not in ('refused', 'cancelled')) then
        raise exception 'COUPON_DEJA_UTILISE:%', sh.name;
      end if;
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

-- ───────────────────────── 3. Réponses automatiques de Shoppy AI : plafond par boutique ─────────────────────────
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
  -- Plafond par boutique : 100 réponses automatiques par jour, toutes conversations confondues (faux comptes en série).
  if (select count(*) from public.ai_usage where shop_id = c.shop_id and feature = 'auto_reply' and created_at >= date_trunc('day', now())) >= 100 then return null; end if;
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
