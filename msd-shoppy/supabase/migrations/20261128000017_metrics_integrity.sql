-- Migration 17 — Fiabilité des statistiques et protection contre les abus (chantier 1).
-- 1. Limitation persistante des requêtes (table rate_hits) : fenêtres fixes, limites définies ici et non par l'appelant.
-- 2. track_event / log_search : identifiant de visiteur, dédoublonnage et plafonds par visiteur et par adresse IP (hachée).
-- 3. Périodes harmonisées : N jours calendaires entiers, aujourd'hui inclus ; période précédente = les N jours d'avant.
-- 4. Demand Intelligence : totaux filtrés comme les catégories, commandes confirmées ≠ terminées.
-- 5. Tri « Populaires » : commandes, favoris, ajouts au panier et consultations ; produits en rupture relégués en fin de liste.

-- ───────────────────────── Secrets internes (jamais lisibles par les clients) ─────────────────────────
create table if not exists public.app_secrets (name text primary key, value text not null);
alter table public.app_secrets enable row level security;
revoke all on public.app_secrets from anon, authenticated;
-- Sel généré dans la base elle-même : il n'apparaît dans aucun fichier du dépôt.
insert into public.app_secrets (name, value)
values ('ip_salt', md5(gen_random_uuid()::text || clock_timestamp()::text) || md5(gen_random_uuid()::text))
on conflict (name) do nothing;

-- Adresse IP du visiteur telle que transmise par la passerelle Supabase, puis hachée avec le sel (l'IP brute n'est jamais stockée).
create or replace function public.request_ip_hash() returns text
language plpgsql stable security definer set search_path = public as $$
declare h json; ip text;
begin
  begin h := nullif(current_setting('request.headers', true), '')::json; exception when others then h := null; end;
  if h is null then return null; end if;
  ip := trim(split_part(coalesce(h ->> 'cf-connecting-ip', h ->> 'x-real-ip', h ->> 'x-forwarded-for', ''), ',', 1));
  if ip = '' then return null; end if;
  return left(md5((select value from public.app_secrets where name = 'ip_salt') || ip), 20);
end $$;
revoke execute on function public.request_ip_hash() from public, anon, authenticated;

-- ───────────────────────── Limitation persistante ─────────────────────────
create table if not exists public.rate_hits (
  bucket text not null,
  window_start timestamptz not null,
  hits int not null default 1,
  primary key (bucket, window_start)
);
alter table public.rate_hits enable row level security;
revoke all on public.rate_hits from anon, authenticated;

-- Compte un passage dans la fenêtre courante ; renvoie false au-delà de p_max. Usage interne uniquement.
create or replace function public.rate_allow(p_bucket text, p_max int, p_window_seconds int) returns boolean
language plpgsql security definer set search_path = public as $$
declare w timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds); n int;
begin
  insert into public.rate_hits (bucket, window_start) values (left(p_bucket, 120), w)
  on conflict (bucket, window_start) do update set hits = public.rate_hits.hits + 1
  returning hits into n;
  if random() < 0.005 then delete from public.rate_hits where window_start < now() - interval '2 days'; end if;
  return n <= p_max;
end $$;
revoke execute on function public.rate_allow(text, int, int) from public, anon, authenticated;

-- Point d'entrée pour le serveur Next.js : la limite dépend du type d'action, jamais de l'appelant.
-- p_subject est une empreinte calculée côté serveur (HMAC de l'IP) : impossible de viser le quota d'un autre visiteur.
create or replace function public.rate_check(p_scope text, p_subject text) returns boolean
language plpgsql security definer set search_path = public as $$
declare lim int; win int;
begin
  select l.max_hits, l.window_seconds into lim, win from (values
    ('photo', 5, 600), ('ask', 6, 600), ('ticket', 5, 3600),
    ('guest_order', 5, 3600), ('order_lookup', 20, 3600)) l(scope, max_hits, window_seconds)
  where l.scope = p_scope;
  if lim is null or coalesce(char_length(p_subject), 0) not between 8 and 128 then raise exception 'ACTION_INVALIDE'; end if;
  return public.rate_allow('rc:' || p_scope || ':' || p_subject, lim, win);
end $$;
revoke execute on function public.rate_check(text, text) from public;
grant execute on function public.rate_check(text, text) to anon, authenticated;

-- ───────────────────────── Périodes harmonisées ─────────────────────────
-- Début d'une période de N jours calendaires, aujourd'hui inclus (fuseau du serveur : UTC = heure du Sénégal).
create or replace function public.period_since(p_days int) returns timestamptz
language sql stable set search_path = public as $$
  select date_trunc('day', now()) - make_interval(days => greatest(p_days, 1) - 1)
$$;

create or replace function public.product_in_domain(p_product uuid, p_domain int) returns boolean
language sql stable security definer set search_path = public as $$
  select p_domain is null or exists (
    select 1 from public.products p left join public.categories c on c.id = p.category_id left join public.shops s on s.id = p.shop_id
    where p.id = p_product and (c.domain_id = p_domain or (c.id is null and s.domain_id = p_domain)))
$$;
revoke execute on function public.product_in_domain(uuid, int) from public, anon;

-- ───────────────────────── Suivi des interactions ─────────────────────────
alter table public.events add column if not exists visitor text;
create index if not exists events_visitor_idx on public.events (visitor, created_at) where visitor is not null;
create index if not exists events_product_type_idx on public.events (product_id, type, created_at) where product_id is not null;
create index if not exists events_type_created_idx on public.events (type, created_at);

drop function if exists public.track_event(uuid, public.event_type, uuid, text);
-- p_visitor : identifiant aléatoire mémorisé par le navigateur. Combiné à l'IP hachée, il distingue les personnes
-- partageant une même connexion mobile, tout en empêchant de gonfler les chiffres en changeant d'identifiant.
create or replace function public.track_event(p_shop uuid, p_type public.event_type, p_product uuid default null,
  p_source text default null, p_visitor text default null) returns void
language plpgsql security definer set search_path = public as $$
declare ip text := public.request_ip_hash(); v text; win interval;
begin
  if not public.shop_is_public(p_shop) then return; end if;
  if public.is_shop_owner(p_shop) then return; end if;   -- les visites du vendeur ne comptent pas
  if p_product is not null and not exists(select 1 from public.products where id = p_product and shop_id = p_shop) then return; end if;
  v := coalesce('u:' || auth.uid()::text,
    'v:' || coalesce(ip, '-') || ':' || coalesce(nullif(left(regexp_replace(coalesce(p_visitor, ''), '[^a-zA-Z0-9-]', '', 'g'), 40), ''), '-'));
  -- Plafonds : 600 événements/heure par connexion (plusieurs personnes), 120/heure par visiteur.
  if ip is not null and not public.rate_allow('ev-ip:' || ip, 600, 3600) then return; end if;
  if not public.rate_allow('ev:' || v, 120, 3600) then return; end if;
  -- Une même action répétée par le même visiteur n'est comptée qu'une fois sur la fenêtre.
  win := case p_type when 'favorite_add' then interval '1 day' when 'shop_view' then interval '30 minutes'
           when 'product_view' then interval '30 minutes' else interval '10 minutes' end;
  if exists (select 1 from public.events e where e.visitor = v and e.type = p_type and e.shop_id = p_shop
             and e.product_id is not distinct from p_product and e.created_at > now() - win) then return; end if;
  insert into public.events (shop_id, product_id, type, source, visitor)
  values (p_shop, p_product, p_type, case when p_source in ('whatsapp', 'facebook', 'instagram', 'tiktok') then p_source when p_source is not null then 'autre' end, v);
end $$;
revoke execute on function public.track_event(uuid, public.event_type, uuid, text, text) from public;
grant execute on function public.track_event(uuid, public.event_type, uuid, text, text) to anon, authenticated;

-- ───────────────────────── Journal des recherches ─────────────────────────
alter table public.search_log add column if not exists visitor text;
create index if not exists search_log_created_idx on public.search_log (created_at);

drop function if exists public.log_search(text, int);
-- Appelé par le serveur Next.js, qui transmet l'empreinte du visiteur. Une même recherche répétée dans l'heure
-- n'est comptée qu'une fois, et un visiteur ne peut pas en enregistrer plus de 40 par heure.
create or replace function public.log_search(p_term text, p_results int, p_visitor text default null) returns void
language plpgsql security definer set search_path = public as $$
declare t text := lower(trim(regexp_replace(coalesce(p_term, ''), '\s+', ' ', 'g'))); ip text := public.request_ip_hash(); v text;
begin
  if char_length(t) not between 2 and 60 then return; end if;
  v := coalesce('u:' || auth.uid()::text, nullif('s:' || left(regexp_replace(coalesce(p_visitor, ''), '[^a-zA-Z0-9-]', '', 'g'), 40), 's:'), 'ip:' || ip, '-');
  if ip is not null and not public.rate_allow('se-ip:' || ip, 3000, 3600) then return; end if;
  if not public.rate_allow('se:' || v, 40, 3600) then return; end if;
  if exists (select 1 from public.search_log s where s.visitor = v and s.term = t and s.created_at > now() - interval '1 hour') then return; end if;
  insert into public.search_log (term, results, visitor) values (t, greatest(p_results, 0), v);
end $$;
revoke execute on function public.log_search(text, int, text) from public;
grant execute on function public.log_search(text, int, text) to anon, authenticated;

-- ───────────────────────── Popularité d'un produit ─────────────────────────
-- Score composite à partir de données réelles : commandes (90 j, hors annulées), favoris, ajouts au panier et consultations (30 j).
create or replace function public.product_popularity(p_product uuid) returns numeric
language sql stable security definer set search_path = public as $$
  select 5 * (select count(distinct oi.order_id) from public.order_items oi join public.orders o on o.id = oi.order_id
              where oi.product_id = p_product and o.created_at >= now() - interval '90 days' and o.status not in ('refused', 'cancelled'))
       + 2 * (select count(*) from public.favorite_products f where f.product_id = p_product)
       + coalesce((select sum(case when e.type::text = 'cart_add' then 1 when e.type = 'product_view' then 0.2 else 0 end)
              from public.events e where e.product_id = p_product and e.created_at >= now() - interval '30 days'
              and e.type::text in ('cart_add', 'product_view')), 0)
$$;
revoke execute on function public.product_popularity(uuid) from public;
grant execute on function public.product_popularity(uuid) to anon, authenticated;

-- ───────────────────────── Sources de trafic (période harmonisée) ─────────────────────────
create or replace function public.traffic_sources(p_days int default 30) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare sid uuid := public.my_shop_id(); since timestamptz := public.period_since(greatest(1, least(coalesce(p_days, 30), 180)));
begin
  if sid is null then raise exception 'AUCUNE_BOUTIQUE'; end if;
  return (select coalesce(jsonb_object_agg(src, n), '{}'::jsonb) from (
    select coalesce(source, 'direct') as src, count(*) as n from public.events
    where shop_id = sid and type in ('shop_view', 'product_view') and created_at >= since group by 1) t);
end $$;

-- ───────────────────────── Demand Intelligence ─────────────────────────
-- Totaux et courbes filtrés par domaine comme les catégories. Les recherches ne sont pas rattachées à un domaine :
-- elles restent globales (signalé par 'searches_global'). Une recherche n'apparaît que si au moins 2 visiteurs distincts l'ont faite.
create or replace function public.demand_insights(p_days int default 30, p_domain int default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare d int := greatest(7, least(coalesce(p_days, 30), 180)); since timestamptz := public.period_since(d);
  prev timestamptz := public.period_since(d) - make_interval(days => d); is_admin boolean := public.is_platform_admin();
  confirmed text[] := array['confirmed', 'preparing', 'shipped', 'delivered', 'completed'];
begin
  if auth.uid() is null then raise exception 'COMPTE_REQUIS'; end if;
  if not is_admin and public.feature_level('market') = 'none' then raise exception 'FONCTION_NON_INCLUSE'; end if;
  return jsonb_build_object(
    'days', d, 'domain', p_domain, 'searches_global', true,
    'totals', jsonb_build_object(
      'searches', (select count(*) from public.search_log where created_at >= since),
      'searches_no_result', (select count(*) from public.search_log where created_at >= since and results = 0),
      'product_views', (select count(*) from public.events e where e.type = 'product_view' and e.created_at >= since and public.product_in_domain(e.product_id, p_domain)),
      'product_views_prev', (select count(*) from public.events e where e.type = 'product_view' and e.created_at >= prev and e.created_at < since and public.product_in_domain(e.product_id, p_domain)),
      'favorites', (select count(*) from public.events e where e.type = 'favorite_add' and e.created_at >= since and public.product_in_domain(e.product_id, p_domain)),
      'cart_adds', (select count(*) from public.events e where e.type::text = 'cart_add' and e.created_at >= since and public.product_in_domain(e.product_id, p_domain)),
      'orders_confirmed', (select count(*) from public.orders o where o.created_at >= since and o.status::text = any (confirmed)
        and (p_domain is null or exists (select 1 from public.order_items oi where oi.order_id = o.id and public.product_in_domain(oi.product_id, p_domain)))),
      'orders_completed', (select count(*) from public.orders o where o.status = 'completed' and o.completed_at >= since
        and (p_domain is null or exists (select 1 from public.order_items oi where oi.order_id = o.id and public.product_in_domain(oi.product_id, p_domain))))),
    'series', (select coalesce(jsonb_agg(x order by x ->> 'day'), '[]'::jsonb) from (
        select jsonb_build_object('day', to_char(g.day, 'YYYY-MM-DD'),
          'views', (select count(*) from public.events e where e.type = 'product_view' and e.created_at >= g.day and e.created_at < g.day + interval '1 day' and public.product_in_domain(e.product_id, p_domain)),
          'cart_adds', (select count(*) from public.events e where e.type::text = 'cart_add' and e.created_at >= g.day and e.created_at < g.day + interval '1 day' and public.product_in_domain(e.product_id, p_domain)),
          'orders', (select count(*) from public.orders o where o.status::text = any (confirmed) and o.created_at >= g.day and o.created_at < g.day + interval '1 day'
            and (p_domain is null or exists (select 1 from public.order_items oi where oi.order_id = o.id and public.product_in_domain(oi.product_id, p_domain)))),
          'searches', (select count(*) from public.search_log s where s.created_at >= g.day and s.created_at < g.day + interval '1 day')) x
        from generate_series(since, date_trunc('day', now()), interval '1 day') g(day)) t),
    'categories', (select coalesce(jsonb_agg(c order by (c ->> 'score')::numeric desc), '[]'::jsonb) from (
        select jsonb_build_object('id', cat.id, 'name', cat.name, 'domain_id', cat.domain_id, 'views', v.views, 'views_prev', v.views_prev,
          'favorites', v.favs, 'cart_adds', v.carts, 'orders', o.n, 'orders_completed', o.done, 'supply', sup.n,
          'demand_per_offer', case when sup.n > 0 then round((v.views + 3 * v.carts)::numeric / sup.n, 1) end,
          'score', (v.views + 3 * v.carts + 5 * o.n)::numeric / greatest(sup.n, 1)) as c
        from public.categories cat
        cross join lateral (select count(*) filter (where e.type = 'product_view' and e.created_at >= since) as views,
            count(*) filter (where e.type = 'product_view' and e.created_at >= prev and e.created_at < since) as views_prev,
            count(*) filter (where e.type = 'favorite_add' and e.created_at >= since) as favs,
            count(*) filter (where e.type::text = 'cart_add' and e.created_at >= since) as carts
          from public.events e join public.products p on p.id = e.product_id where p.category_id = cat.id and e.created_at >= prev) v
        cross join lateral (select count(distinct oi.order_id) filter (where od.created_at >= since and od.status::text = any (confirmed)) as n,
            count(distinct oi.order_id) filter (where od.status = 'completed' and od.completed_at >= since) as done
          from public.order_items oi join public.orders od on od.id = oi.order_id
          join public.products p on p.id = oi.product_id where p.category_id = cat.id and (od.created_at >= since or od.completed_at >= since)) o
        cross join lateral (select count(*) as n from public.products p join public.shops s on s.id = p.shop_id
          where p.category_id = cat.id and p.status = 'published' and s.is_published and public.shop_can_manage(s.id)) sup
        where cat.active and (p_domain is null or cat.domain_id = p_domain) and (v.views + v.views_prev + v.carts + o.n) > 0) t),
    'top_searches', (select coalesce(jsonb_agg(jsonb_build_object('term', term, 'count', n, 'avg_results', r) order by n desc), '[]'::jsonb) from (
        select term, count(*) as n, round(avg(results), 1) as r from public.search_log where created_at >= since
        group by term having count(distinct coalesce(visitor, id::text)) >= 2 order by count(*) desc limit 20) s),
    'unmet_searches', (select coalesce(jsonb_agg(jsonb_build_object('term', term, 'count', n, 'avg_results', r) order by n desc), '[]'::jsonb) from (
        select term, count(*) as n, round(avg(results), 1) as r from public.search_log where created_at >= since
        group by term having count(distinct coalesce(visitor, id::text)) >= 2 and avg(results) < 3 order by count(*) desc limit 20) s),
    'top_products', case when is_admin then (select coalesce(jsonb_agg(x order by (x ->> 'views')::int desc), '[]'::jsonb) from (
        select jsonb_build_object('title', p.title, 'shop', s.name, 'views', count(*) filter (where e.type = 'product_view'),
          'cart_adds', count(*) filter (where e.type::text = 'cart_add'), 'favorites', count(*) filter (where e.type = 'favorite_add')) as x
        from public.events e join public.products p on p.id = e.product_id join public.shops s on s.id = p.shop_id
        where e.created_at >= since and public.product_in_domain(p.id, p_domain) group by p.id, p.title, s.name order by count(*) desc limit 15) t) else null end
  );
end $$;

-- ───────────────────────── Statistiques vendeur, analyses IA et recherche (bornes et tri corrigés) ─────────────────────────
create or replace function public.seller_stats(p_days int default 30) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare sid uuid := public.my_shop_id(); since timestamptz; res jsonb;
begin
  if sid is null then raise exception 'AUCUNE_BOUTIQUE'; end if;
  since := public.period_since(greatest(1, least(p_days, 365)));
  select jsonb_build_object(
    'days', p_days,
    'shop_views', (select count(*) from public.events where shop_id = sid and type = 'shop_view' and created_at >= since),
    'product_views', (select count(*) from public.events where shop_id = sid and type = 'product_view' and created_at >= since),
    'calls', (select count(*) from public.events where shop_id = sid and type = 'call_click' and created_at >= since),
    'whatsapp', (select count(*) from public.events where shop_id = sid and type = 'whatsapp_click' and created_at >= since),
    'shares', (select count(*) from public.events where shop_id = sid and type = 'share_click' and created_at >= since),
    'favorites', (select count(*) from public.events where shop_id = sid and type = 'favorite_add' and created_at >= since),
    'cart_adds', (select count(*) from public.events where shop_id = sid and type::text = 'cart_add' and created_at >= since),
    'orders', (select count(*) from public.orders where shop_id = sid and created_at >= since),
    'orders_confirmed', (select count(*) from public.orders where shop_id = sid and created_at >= since and status in ('confirmed', 'preparing', 'shipped', 'delivered', 'completed')),
    'orders_cancelled', (select count(*) from public.orders where shop_id = sid and created_at >= since and status in ('refused', 'cancelled')),
    'completed_orders', (select count(*) from public.orders where shop_id = sid and status = 'completed' and completed_at >= since),
    'revenue_completed', (select coalesce(sum(total), 0) from public.orders where shop_id = sid and status = 'completed' and completed_at >= since),
    'series', (select coalesce(jsonb_agg(d order by d ->> 'day'), '[]'::jsonb) from (
        select jsonb_build_object('day', to_char(g.day, 'YYYY-MM-DD'),
          'views', (select count(*) from public.events e where e.shop_id = sid and e.type in ('shop_view', 'product_view')
                     and e.created_at >= g.day and e.created_at < g.day + interval '1 day'),
          'orders', (select count(*) from public.orders o where o.shop_id = sid and o.created_at >= g.day and o.created_at < g.day + interval '1 day')) d
        from generate_series(since, date_trunc('day', now()), interval '1 day') g(day)) s),
    'top_products', (select coalesce(jsonb_agg(t), '[]'::jsonb) from (
        select pr.id, pr.title, count(e.id) as views
        from public.products pr join public.events e on e.product_id = pr.id and e.type = 'product_view' and e.created_at >= since
        where pr.shop_id = sid group by pr.id, pr.title order by views desc limit 5) t)
  ) into res;
  return res;
end $$;

create or replace function public.ai_sales_insights(p_days int default 30) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare sid uuid := public.my_shop_id(); d int := greatest(7, least(coalesce(p_days, 30), 180));
  since timestamptz := public.period_since(d); prev timestamptz := public.period_since(d) - make_interval(days => d);
begin
  if sid is null then raise exception 'AUCUNE_BOUTIQUE'; end if;
  return jsonb_build_object(
    'days', d,
    'totals', jsonb_build_object(
      'views', (select count(*) from public.events where shop_id = sid and type = 'product_view' and created_at >= since),
      'views_prev', (select count(*) from public.events where shop_id = sid and type = 'product_view' and created_at >= prev and created_at < since),
      'orders', (select count(*) from public.orders where shop_id = sid and created_at >= since and status not in ('refused', 'cancelled')),
      'orders_prev', (select count(*) from public.orders where shop_id = sid and created_at >= prev and created_at < since and status not in ('refused', 'cancelled')),
      'revenue', (select coalesce(sum(total), 0) from public.orders where shop_id = sid and status = 'completed' and completed_at >= since),
      'revenue_prev', (select coalesce(sum(total), 0) from public.orders where shop_id = sid and status = 'completed' and completed_at >= prev and completed_at < since)),
    'weekdays', (select coalesce(jsonb_agg(jsonb_build_object('dow', w.dow, 'orders', w.n) order by w.dow), '[]'::jsonb) from (
        select extract(isodow from created_at)::int as dow, count(*) as n from public.orders
        where shop_id = sid and created_at >= since and status not in ('refused', 'cancelled') group by 1) w),
    'products', (select coalesce(jsonb_agg(r order by (r ->> 'views')::int desc), '[]'::jsonb) from (
        select jsonb_build_object(
          'id', p.id, 'title', p.title, 'slug', p.slug, 'price', p.price, 'status', p.status, 'availability', p.availability,
          'stock', p.stock, 'quality', p.quality_score, 'category_id', p.category_id,
          'unit_cost', c.unit_cost, 'extra_cost', c.extra_cost,
          'views', (select count(*) from public.events e where e.product_id = p.id and e.type = 'product_view' and e.created_at >= since),
          'views_prev', (select count(*) from public.events e where e.product_id = p.id and e.type = 'product_view' and e.created_at >= prev and e.created_at < since),
          'favorites', (select count(*) from public.events e where e.product_id = p.id and e.type = 'favorite_add' and e.created_at >= since),
          'orders', (select count(distinct oi.order_id) from public.order_items oi join public.orders o on o.id = oi.order_id
                     where oi.product_id = p.id and o.created_at >= since and o.status not in ('refused', 'cancelled')),
          'units', (select coalesce(sum(oi.quantity), 0) from public.order_items oi join public.orders o on o.id = oi.order_id
                     where oi.product_id = p.id and o.created_at >= since and o.status not in ('refused', 'cancelled')),
          'revenue', (select coalesce(sum(oi.line_total), 0) from public.order_items oi join public.orders o on o.id = oi.order_id
                     where oi.product_id = p.id and o.status = 'completed' and o.completed_at >= since),
          'last_order_at', (select max(o.created_at) from public.order_items oi join public.orders o on o.id = oi.order_id
                     where oi.product_id = p.id and o.status not in ('refused', 'cancelled'))) as r
        from public.products p left join public.product_costs c on c.product_id = p.id
        where p.shop_id = sid) t)
  );
end $$;

create or replace function public.search_products(
  p_query text default null, p_domain int default null, p_category int default null,
  p_min_price int default null, p_max_price int default null, p_region text default null,
  p_available boolean default null, p_shop uuid default null,
  p_sort text default 'relevance', p_limit int default 24, p_offset int default 0
) returns table (id uuid, total_count bigint)
language plpgsql stable security invoker set search_path = public as $$
declare q text := nullif(lower(extensions.unaccent('extensions.unaccent'::regdictionary, trim(coalesce(p_query, '')))), '');
        tsq tsquery;
begin
  if q is not null then
    tsq := to_tsquery('simple', array_to_string(array(select regexp_replace(w, '[^a-z0-9]', '', 'g') || ':*'
             from unnest(string_to_array(q, ' ')) w where regexp_replace(w, '[^a-z0-9]', '', 'g') <> ''), ' & '));
  end if;
  return query
  with base as (
    select pr.id, pr.price, pr.availability, pr.published_at, pr.quality_score,
      case when q is null then 0 else
        coalesce(ts_rank(pr.search_vector, tsq), 0) + extensions.word_similarity(q, pr.search_text) end as rank,
      case when p_sort = 'popular' then public.product_popularity(pr.id) end as pop,
      (pr.availability = 'out_of_stock') as oos
    from public.products pr
    join public.shops sh on sh.id = pr.shop_id
    left join public.categories c on c.id = pr.category_id
    where pr.status = 'published' and public.shop_is_public(pr.shop_id)
      and (q is null or (tsq is not null and pr.search_vector @@ tsq) or extensions.word_similarity(q, pr.search_text) >= 0.45
           or pr.search_text like '%' || q || '%')
      and (p_domain is null or c.domain_id = p_domain or sh.domain_id = p_domain)
      and (p_category is null or pr.category_id = p_category or c.parent_id = p_category)
      and (p_min_price is null or pr.price >= p_min_price)
      and (p_max_price is null or pr.price <= p_max_price)
      and (p_region is null or sh.region = p_region)
      and (p_available is null or not p_available or pr.availability <> 'out_of_stock')
      and (p_shop is null or pr.shop_id = p_shop)
  )
  select b.id, count(*) over () from base b
  order by
    case when p_sort in ('popular', 'relevance', 'newest') then b.oos end asc,
    case when p_sort = 'price_asc' then b.price end asc nulls last,
    case when p_sort = 'price_desc' then b.price end desc nulls last,
    case when p_sort = 'newest' then b.published_at end desc nulls last,
    case when p_sort = 'popular' then b.pop end desc nulls last,
    case when p_sort = 'relevance' then b.rank end desc nulls last,
    b.quality_score desc, b.published_at desc
  limit least(greatest(p_limit, 1), 60) offset greatest(p_offset, 0);
end $$;
