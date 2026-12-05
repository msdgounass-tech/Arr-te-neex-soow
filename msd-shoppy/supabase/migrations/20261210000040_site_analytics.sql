-- Shoppy by MSD — statistiques du site pour l'administration (visites, pages vues, origine, appareils, recherches).
-- Aucune donnée personnelle : le visiteur est une empreinte (identifiant aléatoire du navigateur + IP hachée et salée),
-- elle-même hachée. Les visites ne sont comptées qu'à partir du déploiement de cette migration (rien n'est reconstitué).
-- Les visites des administrateurs ne sont pas comptées. Additive : ne supprime rien.

create table if not exists public.site_visits (
  id bigint generated always as identity primary key,
  visitor text not null,
  landing text not null default '/',
  source text not null default 'direct' check (source in ('direct', 'google', 'bing', 'autre_moteur', 'whatsapp', 'facebook', 'instagram', 'tiktok', 'autre_site')),
  device text not null default 'mobile' check (device in ('mobile', 'tablette', 'ordinateur')),
  signed_in boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists site_visits_created on public.site_visits (created_at);
create index if not exists site_visits_visitor on public.site_visits (visitor, created_at desc);
alter table public.site_visits enable row level security;
revoke all on public.site_visits from anon, authenticated;

create table if not exists public.site_pageviews (
  day date not null,
  path text not null,
  views int not null default 0 check (views >= 0),
  primary key (day, path)
);
alter table public.site_pageviews enable row level security;
revoke all on public.site_pageviews from anon, authenticated;

-- Chemin regroupé : les pages produit, boutique, annonce… sont comptées ensemble (« /p/* ») ; jamais de paramètres.
create or replace function public.site_path_group(p text) returns text
language sql immutable set search_path = public as $$
  select case
    when s1 = '' then '/'
    when s1 in ('p', 'b', 'location') and s2 <> '' then '/' || s1 || '/*'
    when s2 = '' then '/' || s1
    when s2 ~ '^[0-9a-f-]{20,}$' or s2 ~ '\d{3,}' then '/' || s1 || '/*'
    else '/' || s1 || '/' || s2 end
  from (select left(lower(split_part(x, '/', 2)), 40) as s1, left(lower(split_part(x, '/', 3)), 40) as s2
        from (select split_part(split_part(coalesce(p, '/'), '?', 1), '#', 1) as x) a) b
$$;

-- Origine : paramètre ?src= du lien partagé en priorité, sinon le site d'où vient le visiteur.
create or replace function public.site_source(p_src text, p_ref text) returns text
language sql immutable set search_path = public as $$
  select case
    when lower(coalesce(p_src, '')) in ('whatsapp', 'facebook', 'instagram', 'tiktok') then lower(p_src)
    when h = '' then 'direct'
    when h ~ '(^|\.)google\.' then 'google'
    when h ~ '(^|\.)bing\.com$' then 'bing'
    when h ~ '(^|\.)(duckduckgo\.com|yahoo\.|ecosia\.org|yandex\.|qwant\.com|baidu\.com|search\.brave\.com)' then 'autre_moteur'
    when h ~ '(^|\.)(facebook\.com|fb\.com|fb\.me|messenger\.com)$' then 'facebook'
    when h ~ '(^|\.)instagram\.com$' then 'instagram'
    when h ~ '(^|\.)tiktok\.com$' then 'tiktok'
    when h ~ '(^|\.)(whatsapp\.com|wa\.me)$' then 'whatsapp'
    when lower(coalesce(p_src, '')) <> '' then 'autre_site'
    else 'autre_site' end
  from (select lower(left(coalesce(p_ref, ''), 100)) as h) a
$$;

-- Appelée par le navigateur à chaque page affichée ; p_new = première page de la session.
create or replace function public.log_visit(p_path text, p_ref text default null, p_src text default null,
  p_device text default null, p_visitor text default null, p_new boolean default false) returns void
language plpgsql security definer set search_path = public as $$
declare ip text := public.request_ip_hash(); v text; g text := public.site_path_group(p_path);
begin
  if public.is_platform_admin() then return; end if;
  if g like '/admin%' or g like '/api%' or g like '/auth%' then return; end if;
  v := coalesce('u:' || auth.uid()::text,
    'v:' || coalesce(ip, '-') || ':' || coalesce(nullif(left(regexp_replace(coalesce(p_visitor, ''), '[^a-zA-Z0-9-]', '', 'g'), 40), ''), '-'));
  if ip is not null and not public.rate_allow('pv-ip:' || ip, 1500, 3600) then return; end if;
  if not public.rate_allow('pv:' || v, 300, 3600) then return; end if;
  v := left(md5(v), 24);
  insert into public.site_pageviews (day, path, views) values ((now() at time zone 'Africa/Dakar')::date, g, 1)
    on conflict (day, path) do update set views = public.site_pageviews.views + 1;
  -- Une visite = une session ; une même personne revenue dans les 30 minutes n'est pas recomptée.
  if coalesce(p_new, false) and not exists (select 1 from public.site_visits where visitor = v and created_at > now() - interval '30 minutes') then
    insert into public.site_visits (visitor, landing, source, device, signed_in)
    values (v, g, public.site_source(p_src, p_ref),
      case when p_device in ('mobile', 'tablette', 'ordinateur') then p_device else 'mobile' end, auth.uid() is not null);
  end if;
end $$;
revoke execute on function public.log_visit(text, text, text, text, text, boolean) from public;
grant execute on function public.log_visit(text, text, text, text, text, boolean) to anon, authenticated;

-- Tableau de bord des chiffres du site (administrateurs uniquement). Période : p_days jours, aujourd'hui inclus (heure de Dakar).
create or replace function public.admin_site_stats(p_days int default 30) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare d int := greatest(1, least(coalesce(p_days, 30), 365));
  today date := (now() at time zone 'Africa/Dakar')::date;
  since date := today - (d - 1);
  t0 timestamptz := (since::timestamp at time zone 'Africa/Dakar');
begin
  if not public.is_platform_admin() then raise exception 'INTERDIT'; end if;
  return jsonb_build_object(
    'days', d,
    'tracking_since', (select min(created_at) from public.site_visits),
    'accounts', jsonb_build_object(
      'registered', (select count(*) from auth.users where not coalesce(is_anonymous, false)),
      'registered_new', (select count(*) from auth.users where not coalesce(is_anonymous, false) and created_at >= t0),
      'guests', (select count(*) from auth.users where coalesce(is_anonymous, false)),
      'sellers', (select count(*) from public.shops where not is_demo),
      'buyers', (select count(distinct buyer_id) from public.orders o join public.shops s on s.id = o.shop_id where not s.is_demo),
      'admins', (select count(*) from public.profiles where is_platform_admin),
      'push', (select count(*) from public.push_subscriptions)),
    'shops', jsonb_build_object(
      'total', (select count(*) from public.shops),
      'real', (select count(*) from public.shops where not is_demo),
      'demo', (select count(*) from public.shops where is_demo),
      'public', (select count(*) from public.shops s where public.shop_is_public(s.id)),
      'new', (select count(*) from public.shops where not is_demo and created_at >= t0),
      'products', (select count(*) from public.products p join public.shops s on s.id = p.shop_id where p.status = 'published' and not s.is_demo),
      'products_demo', (select count(*) from public.products p join public.shops s on s.id = p.shop_id where p.status = 'published' and s.is_demo)),
    'visits', jsonb_build_object(
      'today', (select count(*) from public.site_visits where created_at >= (today::timestamp at time zone 'Africa/Dakar')),
      'period', (select count(*) from public.site_visits where created_at >= t0),
      'visitors', (select count(distinct visitor) from public.site_visits where created_at >= t0),
      'total', (select count(*) from public.site_visits),
      'pageviews', (select coalesce(sum(views), 0) from public.site_pageviews where day >= since),
      'signed_in', (select count(*) from public.site_visits where created_at >= t0 and signed_in),
      'from_search', (select count(*) from public.site_visits where created_at >= t0 and source in ('google', 'bing', 'autre_moteur')),
      'daily', (select coalesce(jsonb_agg(jsonb_build_object('day', g.day::date, 'visits', coalesce(x.n, 0), 'visitors', coalesce(x.u, 0)) order by g.day), '[]'::jsonb)
        from generate_series(since, today, interval '1 day') as g(day)
        left join (select (created_at at time zone 'Africa/Dakar')::date as day, count(*) as n, count(distinct visitor) as u
                   from public.site_visits where created_at >= t0 group by 1) x on x.day = g.day::date),
      'by_source', (select coalesce(jsonb_agg(jsonb_build_object('key', source, 'n', n) order by n desc), '[]'::jsonb)
        from (select source, count(*) n from public.site_visits where created_at >= t0 group by 1) s),
      'by_device', (select coalesce(jsonb_agg(jsonb_build_object('key', device, 'n', n) order by n desc), '[]'::jsonb)
        from (select device, count(*) n from public.site_visits where created_at >= t0 group by 1) s),
      'top_pages', (select coalesce(jsonb_agg(jsonb_build_object('key', path, 'n', n) order by n desc), '[]'::jsonb)
        from (select path, sum(views) n from public.site_pageviews where day >= since group by 1 order by 2 desc limit 12) s),
      'landing', (select coalesce(jsonb_agg(jsonb_build_object('key', landing, 'n', n) order by n desc), '[]'::jsonb)
        from (select landing, count(*) n from public.site_visits where created_at >= t0 group by 1 order by 2 desc limit 8) s)),
    'searches', jsonb_build_object(
      'period', (select count(*) from public.search_log where created_at >= t0),
      'total', (select count(*) from public.search_log),
      'no_result', (select count(*) from public.search_log where created_at >= t0 and results = 0),
      'photo', (select count(*) from public.photo_search_log where created_at >= t0),
      'top', (select coalesce(jsonb_agg(jsonb_build_object('key', term, 'n', n) order by n desc), '[]'::jsonb)
        from (select term, count(*) n from public.search_log where created_at >= t0 group by 1 order by 2 desc limit 12) s),
      'top_no_result', (select coalesce(jsonb_agg(jsonb_build_object('key', term, 'n', n) order by n desc), '[]'::jsonb)
        from (select term, count(*) n from public.search_log where created_at >= t0 and results = 0 group by 1 order by 2 desc limit 8) s)),
    'engagement', (select coalesce(jsonb_object_agg(type, n), '{}'::jsonb)
        from (select e.type::text as type, count(*) n from public.events e where e.created_at >= t0 group by 1) s),
    'activity', jsonb_build_object(
      'orders', (select count(*) from public.orders o join public.shops s on s.id = o.shop_id where o.created_at >= t0 and not s.is_demo),
      'orders_total', (select count(*) from public.orders o join public.shops s on s.id = o.shop_id where not s.is_demo),
      'sales_completed', (select coalesce(sum(o.total), 0) from public.orders o join public.shops s on s.id = o.shop_id where o.status = 'completed' and o.created_at >= t0 and not s.is_demo),
      'classifieds', (select count(*) from public.classifieds where status = 'published' and not is_demo),
      'classifieds_new', (select count(*) from public.classifieds where created_at >= t0 and not is_demo),
      'reviews', (select count(*) from public.reviews where created_at >= t0),
      'messages', (select count(*) from public.messages where created_at >= t0),
      'conversations', (select count(*) from public.conversations where created_at >= t0),
      'favorites', (select count(*) from public.favorite_products where created_at >= t0))
  );
end $$;
revoke execute on function public.admin_site_stats(int) from public, anon;
grant execute on function public.admin_site_stats(int) to authenticated;
