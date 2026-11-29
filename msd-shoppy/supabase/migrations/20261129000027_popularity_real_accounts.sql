-- Migration 27 — Popularité : seuls les favoris de vrais comptes comptent (audit du 2026-11-29).
-- Une session invitée (anonyme) se crée en un appel : sans ce filtre, des favoris fabriqués en série pouvaient faire
-- remonter un produit dans le tri « Populaires ». Purement additive (create or replace, même signature).
create or replace function public.product_popularity(p_product uuid) returns numeric
language sql stable security definer set search_path = public as $$
  select 5 * (select count(distinct oi.order_id) from public.order_items oi join public.orders o on o.id = oi.order_id
              where oi.product_id = p_product and o.created_at >= now() - interval '90 days' and o.status not in ('refused', 'cancelled'))
       + 2 * (select count(*) from public.favorite_products f join auth.users u on u.id = f.user_id
              where f.product_id = p_product and not coalesce(u.is_anonymous, false))
       + coalesce((select sum(case when e.type::text = 'cart_add' then 1 when e.type = 'product_view' then 0.2 else 0 end)
              from public.events e where e.product_id = p_product and e.created_at >= now() - interval '30 days'
              and e.type::text in ('cart_add', 'product_view')), 0)
$$;
