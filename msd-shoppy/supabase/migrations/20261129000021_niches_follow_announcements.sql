-- Migration 21 — Refonte : niches de l'accueil, notifications des boutiques suivies, recherches tendance, annonces.
-- Purement additive (insertions « on conflict do nothing », nouvelles fonctions et table) ; seul le nom affiché
-- du domaine automobile devient « Véhicules ».

-- ───────────────────────── Niches (domaines et catégories) ─────────────────────────
update public.domains set name = 'Véhicules' where slug = 'automobile' and name = 'Automobile';

insert into public.domains (slug, name, icon, position) values
  ('immobilier', 'Immobilier', 'home', 9),
  ('services', 'Services', 'wrench', 10),
  ('emplois', 'Emplois', 'briefcase', 11),
  ('bebes', 'Bébés et enfants', 'heart', 12),
  ('animaux', 'Animaux', 'heart', 13),
  ('equipement', 'Équipement et outils professionnels', 'package', 14),
  ('construction', 'Réparation et construction', 'wrench', 15),
  ('entreprise', 'Entreprise et industrie', 'store', 16)
on conflict (slug) do nothing;

insert into public.categories (domain_id, slug, name, position)
select d.id, c.slug, c.name, c.pos from (values
  ('immobilier', 'appartements-location', 'Appartements à louer', 1), ('immobilier', 'maisons-vente', 'Maisons à vendre', 2),
  ('immobilier', 'terrains', 'Terrains', 3), ('immobilier', 'bureaux-commerces', 'Bureaux et commerces', 4),
  ('services', 'services-domicile', 'Services à domicile', 1), ('services', 'evenementiel', 'Événementiel', 2),
  ('services', 'cours-formations', 'Cours et formations', 3), ('services', 'transport-demenagement', 'Transport et déménagement', 4),
  ('emplois', 'offres-emploi', 'Offres d''emploi', 1), ('emplois', 'demandes-emploi', 'À la recherche d''un emploi', 2),
  ('bebes', 'vetements-bebe', 'Vêtements bébé et enfant', 1), ('bebes', 'puericulture', 'Puériculture', 2), ('bebes', 'jouets', 'Jouets', 3),
  ('animaux', 'animaux-compagnie', 'Animaux de compagnie', 1), ('animaux', 'accessoires-animaux', 'Accessoires pour animaux', 2), ('animaux', 'betail', 'Bétail et volaille', 3),
  ('equipement', 'materiel-restauration', 'Matériel de restauration', 1), ('equipement', 'materiel-professionnel', 'Matériel professionnel', 2), ('equipement', 'outillage', 'Outillage', 3),
  ('construction', 'materiaux-construction', 'Matériaux de construction', 1), ('construction', 'plomberie-electricite', 'Plomberie et électricité', 2), ('construction', 'artisans-reparation', 'Artisans et réparation', 3),
  ('entreprise', 'machines-industrielles', 'Machines industrielles', 1), ('entreprise', 'fournitures-bureau', 'Fournitures de bureau', 2), ('entreprise', 'services-entreprises', 'Services aux entreprises', 3)
) c(domain, slug, name, pos) join public.domains d on d.slug = c.domain
on conflict (slug) do nothing;

-- ───────────────────────── Boutiques suivies : notification des nouveautés ─────────────────────────
-- Quand une boutique publiée met en ligne un produit, ses abonnés sont prévenus (au plus une fois toutes les 6 heures
-- par boutique et par abonné, pour ne pas envoyer une notification par produit lors d'un ajout en série).
create or replace function public.notify_followers_new_product() returns trigger
language plpgsql security definer set search_path = public as $$
declare sh public.shops; t text;
begin
  if new.status <> 'published' or (tg_op = 'UPDATE' and old.status = 'published') then return new; end if;
  select * into sh from public.shops where id = new.shop_id;
  if sh.id is null or not public.shop_is_public(sh.id) then return new; end if;
  t := 'Nouveauté chez ' || sh.name;
  insert into public.notifications (user_id, kind, title, body, link)
  select f.user_id, 'shop', t, left(new.title, 140), '/p/' || new.slug
  from public.favorite_shops f
  where f.shop_id = new.shop_id and f.user_id <> sh.owner_id
    and not exists (select 1 from public.notifications n where n.user_id = f.user_id and n.kind = 'shop' and n.title = t
                    and n.created_at > now() - interval '6 hours');
  return new;
end $$;
revoke execute on function public.notify_followers_new_product() from public, anon, authenticated;
do $$ begin
  if not exists (select 1 from pg_trigger where tgname = 'products_notify_followers') then
    create trigger products_notify_followers after insert or update of status on public.products
      for each row execute function public.notify_followers_new_product();
  end if;
end $$;

-- ───────────────────────── Recherches tendance (publiques, anonymes) ─────────────────────────
-- Termes recherchés par au moins 3 visiteurs distincts sur 14 jours et qui donnent des résultats.
create or replace function public.trending_searches(p_limit int default 10) returns table (term text, n bigint)
language sql stable security definer set search_path = public as $$
  select term, count(distinct coalesce(visitor, id::text)) as n from public.search_log
  where created_at > now() - interval '14 days' and results > 0
  group by term having count(distinct coalesce(visitor, id::text)) >= 3
  order by n desc, term limit least(greatest(coalesce(p_limit, 10), 1), 20)
$$;
revoke execute on function public.trending_searches(int) from public;
grant execute on function public.trending_searches(int) to anon, authenticated;

-- ───────────────────────── Annonces de l'accueil (gérées par l'administration) ─────────────────────────
create table if not exists public.home_announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 3 and 60),
  subtitle text not null default '' check (char_length(subtitle) <= 120),
  href text not null default '/explorer' check (href ~ '^/'),
  emoji text not null default '' check (char_length(emoji) <= 8),
  position int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.home_announcements enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'home_announcements' and policyname = 'public_read') then
    create policy public_read on public.home_announcements for select using (active or public.is_platform_admin());
  end if;
  if not exists (select 1 from pg_policies where tablename = 'home_announcements' and policyname = 'admin_write') then
    create policy admin_write on public.home_announcements for all using (public.is_platform_admin()) with check (public.is_platform_admin());
  end if;
end $$;
grant select on public.home_announcements to anon, authenticated;
grant insert, update, delete on public.home_announcements to authenticated;

-- Deux annonces de départ, décrivant des fonctions réelles de la plateforme (modifiables dans /admin/annonces).
insert into public.home_announcements (title, subtitle, href, emoji, position)
select * from (values
  ('Commandez sans créer de compte', 'Votre nom et votre numéro suffisent. Suivi avec un code secret.', '/explorer', '📦', 1),
  ('Cherchez avec une photo', 'Prenez le produit en photo : Shoppy trouve des articles proches.', '/recherche', '📷', 2)
) v(title, subtitle, href, emoji, position)
where not exists (select 1 from public.home_announcements);
