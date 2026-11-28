-- Shoppy by MSD — Demand Intelligence, réglages de Shoppy AI, journal d'administration, Shoppy Learning.
-- Migration additive : aucune donnée existante n'est supprimée.

-- ───────────────────────── Ajouts au panier (signal de demande, jamais confondu avec un achat) ─────────────────────────
alter type public.event_type add value if not exists 'cart_add';

-- ───────────────────────── Réglages de Shoppy AI par tâche (administration) ─────────────────────────
create table if not exists public.ai_settings (
  task text primary key check (task in ('product_content', 'ad_copy', 'translate', 'advisor', 'customer_reply')),
  model text check (model is null or model in ('claude-haiku-5-5', 'claude-sonnet-5-5', 'claude-opus-5-5')),
  extra_instructions text not null default '' check (char_length(extra_instructions) <= 2000),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null
);
insert into public.ai_settings (task) values ('product_content'), ('ad_copy'), ('translate'), ('advisor'), ('customer_reply') on conflict do nothing;
alter table public.ai_settings enable row level security;
create policy admin_read on public.ai_settings for select using (public.is_platform_admin());
revoke insert, update, delete on public.ai_settings from anon, authenticated;

-- Lu par la route serveur /api/ai (modèle et consignes complémentaires d'une tâche).
create or replace function public.ai_task_setting(p_task text) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce((select jsonb_build_object('model', model, 'extra', extra_instructions) from public.ai_settings where task = p_task), '{}'::jsonb)
$$;

create or replace function public.admin_set_ai_setting(p_task text, p_model text, p_extra text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_platform_admin() then raise exception 'INTERDIT'; end if;
  update public.ai_settings set model = nullif(p_model, ''), extra_instructions = coalesce(p_extra, ''), updated_at = now(), updated_by = auth.uid()
  where task = p_task;
  if not found then raise exception 'MODULE_INTROUVABLE'; end if;
end $$;

-- ───────────────────────── Journal des modifications d'administration ─────────────────────────
create table if not exists public.admin_audit (
  id bigserial primary key,
  actor uuid,
  table_name text not null,
  operation text not null,
  row_data jsonb,
  created_at timestamptz not null default now()
);
create index if not exists admin_audit_created on public.admin_audit (created_at desc);
alter table public.admin_audit enable row level security;
create policy admin_read on public.admin_audit for select using (public.is_platform_admin());
revoke insert, update, delete on public.admin_audit from anon, authenticated;

create or replace function public.log_admin_change() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.admin_audit (actor, table_name, operation, row_data)
  values (auth.uid(), tg_table_name, tg_op, case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end);
  return coalesce(new, old);
end $$;

do $$ declare t text; begin
  foreach t in array array['plan_features', 'ai_modules', 'ai_settings', 'subscription_plans'] loop
    execute format('drop trigger if exists audit_%1$s on public.%1$s', t);
    execute format('create trigger audit_%1$s after insert or update or delete on public.%1$s for each row execute function public.log_admin_change()', t);
  end loop;
end $$;

-- ───────────────────────── Shoppy Demand Intelligence (agrégats de toute la marketplace) ─────────────────────────
-- Aucune donnée individuelle : uniquement des comptes agrégés. Les recherches ne sont affichées qu'à partir de 2 occurrences.
-- Les vendeurs voient les catégories et les recherches ; le détail par produit est réservé à l'administration.
create or replace function public.demand_insights(p_days int default 30, p_domain int default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare d int := greatest(7, least(coalesce(p_days, 30), 180)); since timestamptz := now() - make_interval(days => d);
  prev timestamptz := now() - make_interval(days => 2 * d); is_admin boolean := public.is_platform_admin();
begin
  if auth.uid() is null then raise exception 'COMPTE_REQUIS'; end if;
  if not is_admin and public.feature_level('market') = 'none' then raise exception 'FONCTION_NON_INCLUSE'; end if;
  return jsonb_build_object(
    'days', d,
    'totals', jsonb_build_object(
      'searches', (select count(*) from public.search_log where created_at >= since),
      'searches_no_result', (select count(*) from public.search_log where created_at >= since and results = 0),
      'product_views', (select count(*) from public.events where type = 'product_view' and created_at >= since),
      'favorites', (select count(*) from public.events where type = 'favorite_add' and created_at >= since),
      'cart_adds', (select count(*) from public.events where type::text = 'cart_add' and created_at >= since),
      'orders_confirmed', (select count(*) from public.orders where created_at >= since and status in ('confirmed', 'preparing', 'shipped', 'delivered', 'completed'))),
    'series', (select coalesce(jsonb_agg(x order by x ->> 'day'), '[]'::jsonb) from (
        select jsonb_build_object('day', to_char(g.day, 'YYYY-MM-DD'),
          'views', (select count(*) from public.events e where e.type = 'product_view' and e.created_at >= g.day and e.created_at < g.day + interval '1 day'),
          'cart_adds', (select count(*) from public.events e where e.type::text = 'cart_add' and e.created_at >= g.day and e.created_at < g.day + interval '1 day'),
          'orders', (select count(*) from public.orders o where o.status in ('confirmed', 'preparing', 'shipped', 'delivered', 'completed') and o.created_at >= g.day and o.created_at < g.day + interval '1 day'),
          'searches', (select count(*) from public.search_log s where s.created_at >= g.day and s.created_at < g.day + interval '1 day')) x
        from generate_series(date_trunc('day', since), date_trunc('day', now()), interval '1 day') g(day)) t),
    'categories', (select coalesce(jsonb_agg(c order by (c ->> 'score')::numeric desc), '[]'::jsonb) from (
        select jsonb_build_object('id', cat.id, 'name', cat.name, 'domain_id', cat.domain_id, 'views', v.views, 'views_prev', v.views_prev,
          'favorites', v.favs, 'cart_adds', v.carts, 'orders', o.n, 'supply', sup.n,
          'demand_per_offer', case when sup.n > 0 then round((v.views + 3 * v.carts)::numeric / sup.n, 1) end,
          'score', (v.views + 3 * v.carts + 5 * o.n)::numeric / greatest(sup.n, 1)) as c
        from public.categories cat
        cross join lateral (select count(*) filter (where e.type = 'product_view' and e.created_at >= since) as views,
            count(*) filter (where e.type = 'product_view' and e.created_at >= prev and e.created_at < since) as views_prev,
            count(*) filter (where e.type = 'favorite_add' and e.created_at >= since) as favs,
            count(*) filter (where e.type::text = 'cart_add' and e.created_at >= since) as carts
          from public.events e join public.products p on p.id = e.product_id where p.category_id = cat.id and e.created_at >= prev) v
        cross join lateral (select count(distinct oi.order_id) as n from public.order_items oi join public.orders od on od.id = oi.order_id
          join public.products p on p.id = oi.product_id where p.category_id = cat.id and od.created_at >= since
          and od.status in ('confirmed', 'preparing', 'shipped', 'delivered', 'completed')) o
        cross join lateral (select count(*) as n from public.products p join public.shops s on s.id = p.shop_id
          where p.category_id = cat.id and p.status = 'published' and s.is_published and public.shop_can_manage(s.id)) sup
        where cat.active and (p_domain is null or cat.domain_id = p_domain) and (v.views + v.views_prev + v.carts + o.n) > 0) t),
    'top_searches', (select coalesce(jsonb_agg(jsonb_build_object('term', term, 'count', n, 'avg_results', r) order by n desc), '[]'::jsonb) from (
        select term, count(*) as n, round(avg(results), 1) as r from public.search_log where created_at >= since
        group by term having count(*) >= 2 order by count(*) desc limit 20) s),
    'unmet_searches', (select coalesce(jsonb_agg(jsonb_build_object('term', term, 'count', n, 'avg_results', r) order by n desc), '[]'::jsonb) from (
        select term, count(*) as n, round(avg(results), 1) as r from public.search_log where created_at >= since
        group by term having count(*) >= 2 and avg(results) < 3 order by count(*) desc limit 20) s),
    'top_products', case when is_admin then (select coalesce(jsonb_agg(x order by (x ->> 'views')::int desc), '[]'::jsonb) from (
        select jsonb_build_object('title', p.title, 'shop', s.name, 'views', count(*) filter (where e.type = 'product_view'),
          'cart_adds', count(*) filter (where e.type::text = 'cart_add'), 'favorites', count(*) filter (where e.type = 'favorite_add')) as x
        from public.events e join public.products p on p.id = e.product_id join public.shops s on s.id = p.shop_id
        where e.created_at >= since group by p.id, p.title, s.name order by count(*) desc limit 15) t) else null end
  );
end $$;

-- ───────────────────────── Offres groupées : produits souvent commandés ensemble (boutique connectée) ─────────────────────────
create or replace function public.ai_bundle_insights() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare sid uuid := public.my_shop_id();
begin
  if sid is null then raise exception 'AUCUNE_BOUTIQUE'; end if;
  return (select coalesce(jsonb_agg(to_jsonb(x) order by x.together desc), '[]'::jsonb) from (
    select a.product_id as a_id, pa.title as a, b.product_id as b_id, pb.title as b, count(*) as together, pa.price as price_a, pb.price as price_b
    from public.order_items a
    join public.order_items b on b.order_id = a.order_id and b.product_id > a.product_id
    join public.orders o on o.id = a.order_id and o.shop_id = sid and o.status not in ('refused', 'cancelled')
    join public.products pa on pa.id = a.product_id join public.products pb on pb.id = b.product_id
    group by a.product_id, b.product_id, pa.title, pb.title, pa.price, pb.price
    order by count(*) desc limit 10) x);
end $$;

-- ───────────────────────── Shoppy Learning ─────────────────────────
create table if not exists public.learning_courses (
  id serial primary key,
  slug text not null unique check (slug ~ '^[a-z0-9-]{2,60}$'),
  title text not null check (char_length(title) between 3 and 120),
  summary text not null default '',
  level text not null default 'debutant' check (level in ('debutant', 'avance')),
  position int not null default 0,
  video_url text check (video_url is null or video_url ~ '^https://'),
  published boolean not null default true,
  created_at timestamptz not null default now()
);
create table if not exists public.learning_lessons (
  id serial primary key,
  course_id int not null references public.learning_courses(id) on delete cascade,
  slug text not null check (slug ~ '^[a-z0-9-]{2,60}$'),
  position int not null default 0,
  title text not null check (char_length(title) between 3 and 120),
  summary text not null default '',
  steps jsonb not null default '[]'::jsonb,
  video_url text check (video_url is null or video_url ~ '^https://'),
  minutes int not null default 3 check (minutes between 1 and 120),
  action_href text,
  action_label text,
  published boolean not null default true,
  unique (course_id, slug)
);
create table if not exists public.learning_quiz (
  id serial primary key,
  lesson_id int not null references public.learning_lessons(id) on delete cascade,
  position int not null default 0,
  question text not null,
  options jsonb not null check (jsonb_typeof(options) = 'array' and jsonb_array_length(options) between 2 and 6),
  correct int not null check (correct >= 0),
  explanation text not null default ''
);
create table if not exists public.learning_progress (
  user_id uuid not null references public.profiles(id) on delete cascade,
  lesson_id int not null references public.learning_lessons(id) on delete cascade,
  score int not null default 0,
  total int not null default 0,
  completed_at timestamptz not null default now(),
  primary key (user_id, lesson_id)
);

alter table public.learning_courses enable row level security;
alter table public.learning_lessons enable row level security;
alter table public.learning_quiz enable row level security;
alter table public.learning_progress enable row level security;
create policy read_published on public.learning_courses for select using (published or public.is_platform_admin());
create policy admin_write on public.learning_courses for all using (public.is_platform_admin()) with check (public.is_platform_admin());
create policy read_published on public.learning_lessons for select using (published or public.is_platform_admin());
create policy admin_write on public.learning_lessons for all using (public.is_platform_admin()) with check (public.is_platform_admin());
create policy read_all on public.learning_quiz for select using (true);
create policy admin_write on public.learning_quiz for all using (public.is_platform_admin()) with check (public.is_platform_admin());
create policy own_read on public.learning_progress for select using (user_id = auth.uid());
revoke insert, update, delete on public.learning_progress from anon, authenticated;
-- La bonne réponse et la correction ne sont pas lisibles directement : elles sont révélées après la réponse (submit_quiz).
revoke select on public.learning_quiz from anon, authenticated;
grant select (id, lesson_id, position, question, options) on public.learning_quiz to anon, authenticated;

do $$ declare t text; begin
  foreach t in array array['learning_courses', 'learning_lessons', 'learning_quiz'] loop
    execute format('drop trigger if exists audit_%1$s on public.%1$s', t);
    execute format('create trigger audit_%1$s after insert or update or delete on public.%1$s for each row execute function public.log_admin_change()', t);
  end loop;
end $$;

-- Correction d'un exercice : renvoie pour chaque question la bonne réponse et l'explication, enregistre la progression.
create or replace function public.submit_quiz(p_lesson int, p_answers int[]) returns jsonb
language plpgsql security definer set search_path = public as $$
declare res jsonb; v_score int; v_total int;
begin
  if auth.uid() is null then raise exception 'COMPTE_REQUIS'; end if;
  if not exists (select 1 from public.learning_lessons where id = p_lesson and published) then raise exception 'ACTION_INVALIDE'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'correct', q.correct, 'given', p_answers[q.rn], 'ok', p_answers[q.rn] = q.correct,
      'explanation', q.explanation) order by q.rn), '[]'::jsonb),
    count(*) filter (where p_answers[q.rn] = q.correct), count(*)
  into res, v_score, v_total
  from (select *, row_number() over (order by position, id) as rn from public.learning_quiz where lesson_id = p_lesson) q;
  insert into public.learning_progress (user_id, lesson_id, score, total, completed_at) values (auth.uid(), p_lesson, v_score, v_total, now())
  on conflict (user_id, lesson_id) do update set score = greatest(learning_progress.score, excluded.score), total = excluded.total, completed_at = now();
  return jsonb_build_object('score', v_score, 'total', v_total, 'details', res);
end $$;

create or replace function public.admin_quiz_list(p_lesson int) returns setof public.learning_quiz
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_platform_admin() then raise exception 'INTERDIT'; end if;
  return query select * from public.learning_quiz where lesson_id = p_lesson order by position, id;
end $$;

do $$ declare f text; begin
  foreach f in array array['public.ai_task_setting(text)', 'public.admin_set_ai_setting(text, text, text)', 'public.demand_insights(int, int)',
    'public.ai_bundle_insights()', 'public.submit_quiz(int, int[])', 'public.admin_quiz_list(int)'] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
revoke execute on function public.log_admin_change() from public, anon, authenticated;
