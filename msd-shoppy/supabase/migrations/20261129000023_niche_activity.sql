-- Migration 23 — Activité des niches (30 jours) pour trier l'accueil par ce qui marche le plus.
-- Agrégats anonymes : consultations, ajouts au panier, commandes (hors annulées) et nombre de produits publiés.
create or replace function public.niche_activity() returns table (kind text, slug text, score numeric)
language sql stable security definer set search_path = public as $$
  with p as (
    select pr.id, c.slug as cat, d.slug as dom from public.products pr
    left join public.categories c on c.id = pr.category_id
    left join public.domains d on d.id = coalesce(c.domain_id, (select s.domain_id from public.shops s where s.id = pr.shop_id))
    where pr.status = 'published' and public.shop_is_public(pr.shop_id)),
  a as (
    select p.cat, p.dom,
      1 + coalesce((select count(*) from public.events e where e.product_id = p.id and e.type = 'product_view' and e.created_at > now() - interval '30 days'), 0)
        + 3 * coalesce((select count(*) from public.events e where e.product_id = p.id and e.type::text = 'cart_add' and e.created_at > now() - interval '30 days'), 0)
        + 5 * coalesce((select count(distinct oi.order_id) from public.order_items oi join public.orders o on o.id = oi.order_id
            where oi.product_id = p.id and o.created_at > now() - interval '30 days' and o.status not in ('refused', 'cancelled')), 0) as s
    from p)
  select 'domain', dom, sum(s) from a where dom is not null group by dom
  union all
  select 'category', cat, sum(s) from a where cat is not null group by cat
$$;
revoke execute on function public.niche_activity() from public;
grant execute on function public.niche_activity() to anon, authenticated;
