-- Shoppy by MSD — contrôle des annonces avant publication (produits interdits, arnaques courantes).
-- Une annonce contenant un terme à risque ne peut pas être publiée tant que l'administration ne l'a pas vérifiée.

create or replace function public.listing_red_flags(p_text text) returns text[]
language sql immutable set search_path = public, extensions as $$
  select coalesce(array_agg(distinct label), '{}') from (values
    ('arme', '\m(armes? a feu|pistolets?|fusils?|revolvers?|munitions?|kalachnikov|grenades?)\M'),
    ('drogue', '\m(cannabis|yamba|chanvre indien|cocaine|heroine|crack|ecstasy|drogues?)\M'),
    ('médicament sur ordonnance', '\m(tramadol|codeine|valium|diazepam|rivotril|viagra|morphine)\M'),
    ('faux documents', '\m(faux (papiers?|passeports?|permis|diplomes?|cartes? d.identite)|permis (a|à) vendre)\M'),
    ('faux billets', '\m(faux billets?|billets? (noirs?|lave(s)?))\M'),
    ('contrefaçon', '\m(replique|first copy|copie conforme|contrefacon|fake|aaa ?quality)\M'),
    ('espèce protégée', '\m(ivoire|peau de (leopard|lion|panthere)|carapace de tortue|corne de rhinoceros)\M'),
    ('produit éclaircissant interdit', '\m(hydroquinone|mercure)\M'),
    ('paiement suspect', '\m(western union|moneygram|envoyez l.argent avant|paiement d.avance (uniquement|obligatoire))\M')
  ) as r(label, pattern)
  where lower(extensions.unaccent(coalesce(p_text, ''))) ~ r.pattern
$$;

create table if not exists public.listing_reviews (
  product_id uuid primary key references public.products(id) on delete cascade,
  shop_id uuid not null references public.shops(id) on delete cascade,
  terms text[] not null default '{}',
  text_hash text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  note text,
  requested_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid references public.profiles(id) on delete set null
);
alter table public.listing_reviews enable row level security;
create policy owner_or_admin_read on public.listing_reviews for select using (public.is_shop_owner(shop_id) or public.is_platform_admin());
revoke insert, update, delete on public.listing_reviews from anon, authenticated;

create or replace function public.listing_hash(p_title text, p_description text) returns text
language sql immutable as $$ select md5(coalesce(p_title, '') || '|' || coalesce(p_description, '')) $$;

-- Garde de publication : terme à risque → refus, sauf si l'administration a approuvé ce texte précis.
create or replace function public.products_moderation_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare flags text[];
begin
  if new.status = 'published' and (tg_op = 'INSERT' or old.status <> 'published' or old.title is distinct from new.title or old.description is distinct from new.description) then
    flags := public.listing_red_flags(new.title || ' ' || new.description);
    if cardinality(flags) > 0 and not exists (select 1 from public.listing_reviews r where r.product_id = new.id and r.status = 'approved'
        and r.text_hash = public.listing_hash(new.title, new.description)) then
      raise exception 'ANNONCE_A_VERIFIER' using detail = array_to_string(flags, ', ');
    end if;
  end if;
  return new;
end $$;
drop trigger if exists products_moderation on public.products;
create trigger products_moderation before insert or update on public.products for each row execute function public.products_moderation_guard();

-- Le vendeur demande la vérification (enregistrée dans une transaction séparée du refus).
create or replace function public.request_listing_review(p_product uuid) returns void
language plpgsql security definer set search_path = public as $$
declare p public.products; flags text[];
begin
  select * into p from public.products where id = p_product;
  if not found or not public.is_shop_owner(p.shop_id) then raise exception 'INTERDIT'; end if;
  flags := public.listing_red_flags(p.title || ' ' || p.description);
  if cardinality(flags) = 0 then return; end if;
  insert into public.listing_reviews (product_id, shop_id, terms, text_hash) values (p.id, p.shop_id, flags, public.listing_hash(p.title, p.description))
  on conflict (product_id) do update set terms = excluded.terms, text_hash = excluded.text_hash, status = 'pending', requested_at = now(), decided_at = null, note = null;
end $$;

create or replace function public.admin_review_listing(p_product uuid, p_approve boolean, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare r public.listing_reviews; owner uuid; title text;
begin
  if not public.is_platform_admin() then raise exception 'INTERDIT'; end if;
  update public.listing_reviews set status = case when p_approve then 'approved' else 'rejected' end, decided_at = now(), decided_by = auth.uid(), note = p_note
  where product_id = p_product returning * into r;
  if not found then raise exception 'ACTION_INTROUVABLE'; end if;
  select s.owner_id, p.title into owner, title from public.products p join public.shops s on s.id = p.shop_id where p.id = p_product;
  if p_approve then
    update public.products set status = 'published' where id = p_product and status = 'draft';
  end if;
  insert into public.notifications (user_id, kind, title, body, link) values (owner, 'shop',
    case when p_approve then 'Annonce approuvée' else 'Annonce refusée' end,
    case when p_approve then '« ' || title || ' » a été vérifiée et publiée.' else '« ' || title || ' » ne peut pas être publiée. ' || coalesce(p_note, 'Contactez l''assistance pour en savoir plus.') end,
    '/vendeur/produits/' || p_product);
end $$;

do $$ declare f text; begin
  foreach f in array array['public.request_listing_review(uuid)', 'public.admin_review_listing(uuid, boolean, text)'] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
revoke execute on function public.products_moderation_guard() from public, anon, authenticated;
