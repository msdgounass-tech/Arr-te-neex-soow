-- Shoppy by MSD — outils des formules : ventes flash, mise en avant, relance des clients intéressés (avec leur accord),
-- employés de boutique et campagnes sponsorisées. Migration additive : aucune donnée existante n'est supprimée.
-- Toutes les règles (remises, durées, quotas par formule, droits) sont vérifiées ici, jamais seulement dans le site.

-- ───────────────────────── Droits par formule ─────────────────────────
-- monthly_quota sert de plafond : produits simultanés (flash, mise en avant), relances par mois,
-- employés au plus, campagnes simultanées. Modifiable par l'administration (admin_set_plan_feature).
insert into public.plan_features (plan_code, feature, level, monthly_quota) values
  ('starter', 'flash_sale', 'basic', 3), ('pro', 'flash_sale', 'full', 10), ('business', 'flash_sale', 'advanced', 30),
  ('starter', 'featured', 'none', 0), ('pro', 'featured', 'full', 3), ('business', 'featured', 'advanced', 10),
  ('starter', 'reengage', 'none', 0), ('pro', 'reengage', 'full', 8), ('business', 'reengage', 'advanced', 30),
  ('starter', 'staff', 'none', 0), ('pro', 'staff', 'none', 0), ('business', 'staff', 'full', 5),
  ('starter', 'sponsored', 'none', 0), ('pro', 'sponsored', 'none', 0), ('business', 'sponsored', 'full', 3)
on conflict (plan_code, feature) do nothing;

-- Niveau et plafond d'une fonction pour une boutique donnée (sans passer par my_shop_id, pour éviter toute boucle).
create or replace function public.shop_feature_level(p_shop uuid, p_feature text) returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select pf.level from public.plan_features pf
    where pf.plan_code = public.shop_plan(p_shop) and pf.feature = p_feature
      and coalesce((select enabled from public.ai_modules m where m.feature = p_feature), true)), 'none')
$$;
create or replace function public.shop_feature_quota(p_shop uuid, p_feature text) returns int
language sql stable security definer set search_path = public as $$
  select case when public.shop_feature_level(p_shop, p_feature) = 'none' then 0 else coalesce((
    select pf.monthly_quota from public.plan_features pf where pf.plan_code = public.shop_plan(p_shop) and pf.feature = p_feature), 0) end
$$;
revoke execute on function public.shop_feature_level(uuid, text), public.shop_feature_quota(uuid, text) from public, anon;
grant execute on function public.shop_feature_level(uuid, text), public.shop_feature_quota(uuid, text) to authenticated;

-- ───────────────────────── Employés de boutique (Business) ─────────────────────────
create table if not exists public.shop_staff (
  shop_id uuid not null references public.shops(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'invited' check (status in ('invited', 'active', 'removed')),
  invited_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  primary key (shop_id, user_id)
);
-- Un employé travaille pour une seule boutique à la fois.
create unique index if not exists shop_staff_one_active on public.shop_staff (user_id) where status = 'active';
alter table public.shop_staff enable row level security;
create policy staff_read on public.shop_staff for select
  using (user_id = auth.uid() or exists(select 1 from public.shops s where s.id = shop_id and s.owner_id = auth.uid()));
revoke insert, update, delete on public.shop_staff from anon, authenticated;

-- Accès employé valable seulement tant que la formule de la boutique l'inclut.
create or replace function public.staff_allowed(p_shop uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.shop_feature_level(p_shop, 'staff') <> 'none'
$$;

-- Propriétaire OU employé actif : gestion quotidienne (produits, commandes, messages, promotions).
create or replace function public.is_shop_owner(p_shop uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from public.shops where id = p_shop and owner_id = auth.uid())
      or exists(select 1 from public.shop_staff st where st.shop_id = p_shop and st.user_id = auth.uid()
                and st.status = 'active' and public.staff_allowed(p_shop))
$$;
create or replace function public.my_shop_id() returns uuid
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select id from public.shops where owner_id = auth.uid()),
    (select st.shop_id from public.shop_staff st where st.user_id = auth.uid() and st.status = 'active'
       and public.staff_allowed(st.shop_id) limit 1))
$$;
-- Réservé au propriétaire : abonnement, employés, réglages, vérification d'identité.
create or replace function public.is_shop_true_owner(p_shop uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from public.shops where id = p_shop and owner_id = auth.uid())
$$;
create or replace function public.my_shop_role() returns text
language sql stable security definer set search_path = public as $$
  select case when exists(select 1 from public.shops where owner_id = auth.uid()) then 'owner'
              when public.my_shop_id() is not null then 'staff' end
$$;
create or replace function public.my_staff_shop() returns uuid
language sql stable security definer set search_path = public as $$
  select st.shop_id from public.shop_staff st where st.user_id = auth.uid() and st.status = 'active'
    and public.staff_allowed(st.shop_id) limit 1
$$;
revoke execute on function public.staff_allowed(uuid), public.is_shop_true_owner(uuid), public.my_shop_role(), public.my_staff_shop() from public, anon;
grant execute on function public.staff_allowed(uuid), public.is_shop_true_owner(uuid), public.my_shop_role(), public.my_staff_shop() to authenticated;

-- Paiements d'abonnement et pièces d'identité : propriétaire uniquement (un employé ne peut pas les déclarer).
create or replace function public.owner_only_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or public.is_platform_admin() then return new; end if;
  if not public.is_shop_true_owner(new.shop_id) then raise exception 'PROPRIETAIRE_UNIQUEMENT'; end if;
  return new;
end $$;
create or replace trigger subscription_payments_owner_only before insert on public.subscription_payments for each row execute function public.owner_only_guard();
create or replace trigger shop_verifications_owner_only before insert on public.shop_verifications for each row execute function public.owner_only_guard();

create or replace function public.invite_staff(p_email text) returns void
language plpgsql security definer set search_path = public as $$
declare sid uuid; target uuid; sh public.shops;
begin
  select * into sh from public.shops where owner_id = auth.uid();
  if not found then raise exception 'PROPRIETAIRE_UNIQUEMENT'; end if;
  sid := sh.id;
  if public.is_demo_user() then raise exception 'DEMO_LIMITE'; end if;
  if public.shop_feature_level(sid, 'staff') = 'none' then raise exception 'FORMULE_INSUFFISANTE'; end if;
  if (select count(*) from public.shop_staff where shop_id = sid and status <> 'removed') >= public.shop_feature_quota(sid, 'staff') then raise exception 'QUOTA_EMPLOYES'; end if;
  select id into target from auth.users where lower(email) = lower(trim(p_email));
  if target is null then raise exception 'COMPTE_INTROUVABLE'; end if;
  if target = auth.uid() then raise exception 'ACTION_INVALIDE'; end if;
  if exists(select 1 from public.shops where owner_id = target) then raise exception 'EMPLOYE_A_DEJA_UNE_BOUTIQUE'; end if;
  if exists(select 1 from public.shop_staff where user_id = target and ((shop_id = sid and status <> 'removed') or status = 'active')) then raise exception 'EMPLOYE_DEJA_INVITE'; end if;
  insert into public.shop_staff (shop_id, user_id, invited_by) values (sid, target, auth.uid())
  on conflict (shop_id, user_id) do update set status = 'invited', invited_by = auth.uid(), created_at = now(), accepted_at = null;
  insert into public.notifications (user_id, kind, title, body, link)
  values (target, 'shop', 'Invitation : ' || sh.name, sh.name || ' vous invite à gérer sa boutique sur Shoppy by MSD.', '/compte/equipe');
end $$;

create or replace function public.accept_staff_invite(p_shop uuid) returns void
language plpgsql security definer set search_path = public as $$
declare owner uuid;
begin
  if not exists(select 1 from public.shop_staff where shop_id = p_shop and user_id = auth.uid() and status = 'invited') then raise exception 'INVITATION_INTROUVABLE'; end if;
  if exists(select 1 from public.shops where owner_id = auth.uid()) then raise exception 'EMPLOYE_A_DEJA_UNE_BOUTIQUE'; end if;
  if exists(select 1 from public.shop_staff where user_id = auth.uid() and status = 'active') then raise exception 'EMPLOYE_DEJA_INVITE'; end if;
  update public.shop_staff set status = 'active', accepted_at = now() where shop_id = p_shop and user_id = auth.uid();
  select owner_id into owner from public.shops where id = p_shop;
  insert into public.notifications (user_id, kind, title, body, link)
  values (owner, 'shop', 'Invitation acceptée', coalesce((select full_name from public.profiles where id = auth.uid()), 'Votre employé') || ' a rejoint votre boutique.', '/vendeur/equipe');
end $$;

-- Retrait par le propriétaire, ou départ / refus par l'employé lui-même.
create or replace function public.remove_staff(p_shop uuid, p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (public.is_shop_true_owner(p_shop) or p_user = auth.uid()) then raise exception 'ACTION_INVALIDE'; end if;
  -- Statut « retiré » plutôt qu'une suppression : l'historique reste, l'accès cesse immédiatement.
  update public.shop_staff set status = 'removed' where shop_id = p_shop and user_id = p_user;
end $$;

create or replace function public.shop_staff_list() returns table (user_id uuid, full_name text, email text, status text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select st.user_id, p.full_name, u.email::text, st.status, st.created_at
  from public.shop_staff st join public.profiles p on p.id = st.user_id join auth.users u on u.id = st.user_id
  where st.shop_id = (select id from public.shops where owner_id = auth.uid()) and st.status <> 'removed' order by st.created_at
$$;
create or replace function public.my_staff_invites() returns table (shop_id uuid, shop_name text, shop_slug text, status text)
language sql stable security definer set search_path = public as $$
  select st.shop_id, s.name, s.slug, st.status from public.shop_staff st join public.shops s on s.id = st.shop_id where st.user_id = auth.uid() and st.status <> 'removed'
$$;
revoke execute on function public.invite_staff(text), public.accept_staff_invite(uuid), public.remove_staff(uuid, uuid), public.shop_staff_list(), public.my_staff_invites() from public, anon;
grant execute on function public.invite_staff(text), public.accept_staff_invite(uuid), public.remove_staff(uuid, uuid), public.shop_staff_list(), public.my_staff_invites() to authenticated;

-- ───────────────────────── Ventes flash ─────────────────────────
alter table public.products
  add column if not exists flash_percent int check (flash_percent is null or flash_percent between 5 and 70),
  add column if not exists flash_starts_at timestamptz,
  add column if not exists flash_ends_at timestamptz,
  add column if not exists flash_last_end timestamptz,
  add column if not exists price_raised_at timestamptz,
  add column if not exists featured_until timestamptz;
do $$ begin
  alter table public.products add constraint products_flash_complete check (
    (flash_percent is null) = (flash_ends_at is null) and (flash_ends_at is null or (flash_starts_at is not null and flash_ends_at > flash_starts_at)));
exception when duplicate_object then null; end $$;
-- Aucune de ces colonnes n'est modifiable directement par le vendeur (pas de droit de colonne) : seules les fonctions ci-dessous les écrivent.
create index if not exists products_flash_active on public.products (flash_ends_at) where flash_percent is not null;
create index if not exists products_featured on public.products (featured_until) where featured_until is not null;

create or replace function public.flash_active(p public.products) returns boolean
language sql stable set search_path = public as $$
  select p.flash_percent is not null and now() >= p.flash_starts_at and now() < p.flash_ends_at
$$;
-- Prix unitaire appliqué à la commande : remise flash calculée par la base (arrondi au franc, jamais moins de 1).
create or replace function public.flash_unit(p_price int, p public.products) returns int
language sql stable set search_path = public as $$
  select case when public.flash_active(p) then greatest(1, (p_price * (100 - p.flash_percent) + 50) / 100) else p_price end
$$;

-- Prix verrouillé pendant une vente flash ; une hausse est datée (pas de « fausse remise » après une hausse).
create or replace function public.products_price_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.price is distinct from old.price then
    if public.flash_active(old) then raise exception 'PRIX_BLOQUE_VENTE_FLASH'; end if;
    if new.price > old.price then new.price_raised_at := now(); end if;
  end if;
  return new;
end $$;
create or replace trigger products_price_guard before update of price on public.products for each row execute function public.products_price_guard();

create or replace function public.variants_price_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.price is distinct from old.price and public.flash_active((select p from public.products p where p.id = new.product_id)) then
    raise exception 'PRIX_BLOQUE_VENTE_FLASH';
  end if;
  return new;
end $$;
create or replace trigger variants_price_guard before update of price on public.product_variants for each row execute function public.variants_price_guard();

create or replace function public.set_flash_sale(p_product uuid, p_percent int, p_hours int) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare p public.products; last_end timestamptz; ends timestamptz;
begin
  select * into p from public.products where id = p_product for update;
  if not found or not public.is_shop_owner(p.shop_id) then raise exception 'PRODUIT_INTROUVABLE'; end if;
  if not public.shop_can_manage(p.shop_id) then raise exception 'ABONNEMENT_INACTIF'; end if;
  if public.shop_feature_level(p.shop_id, 'flash_sale') = 'none' then raise exception 'FORMULE_INSUFFISANTE'; end if;
  if p.status <> 'published' or p.availability = 'out_of_stock' or not coalesce(p.sale_enabled, true) then raise exception 'PRODUIT_INDISPONIBLE'; end if;
  if p_percent is null or p_percent not between 5 and 70 then raise exception 'REMISE_INVALIDE'; end if;
  if p_hours is null or p_hours not between 1 and 168 then raise exception 'DUREE_INVALIDE'; end if;
  if p.price_raised_at is not null and p.price_raised_at > now() - interval '7 days' then raise exception 'PRIX_AUGMENTE_RECEMMENT'; end if;
  if not public.flash_active(p) then
    last_end := greatest(p.flash_last_end, case when p.flash_ends_at <= now() then p.flash_ends_at end);
    if last_end is not null and last_end > now() - interval '48 hours' then raise exception 'VENTE_FLASH_TROP_PROCHE'; end if;
    if (select count(*) from public.products x where x.shop_id = p.shop_id and x.id <> p.id and public.flash_active(x))
       >= public.shop_feature_quota(p.shop_id, 'flash_sale') then raise exception 'QUOTA_VENTES_FLASH'; end if;
    ends := now() + make_interval(hours => p_hours);
    update public.products set flash_percent = p_percent, flash_starts_at = now(), flash_ends_at = ends where id = p.id;
  else
    -- Vente en cours : on peut corriger la remise ou la durée (7 jours au plus depuis le début).
    ends := least(p.flash_starts_at + interval '7 days', now() + make_interval(hours => p_hours));
    update public.products set flash_percent = p_percent, flash_ends_at = ends where id = p.id;
  end if;
  return ends;
end $$;

create or replace function public.stop_flash_sale(p_product uuid) returns void
language plpgsql security definer set search_path = public as $$
declare p public.products;
begin
  select * into p from public.products where id = p_product for update;
  if not found or not public.is_shop_owner(p.shop_id) then raise exception 'PRODUIT_INTROUVABLE'; end if;
  update public.products set flash_last_end = case when public.flash_active(p) then now() else greatest(flash_last_end, flash_ends_at) end,
    flash_percent = null, flash_starts_at = null, flash_ends_at = null where id = p.id;
end $$;
revoke execute on function public.set_flash_sale(uuid, int, int), public.stop_flash_sale(uuid) from public, anon;
grant execute on function public.set_flash_sale(uuid, int, int), public.stop_flash_sale(uuid) to authenticated;

-- ───────────────────────── Mise en avant (Pro, Business) ─────────────────────────
create or replace function public.feature_product(p_product uuid, p_days int) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare p public.products; until timestamptz;
begin
  select * into p from public.products where id = p_product for update;
  if not found or not public.is_shop_owner(p.shop_id) then raise exception 'PRODUIT_INTROUVABLE'; end if;
  if not public.shop_can_manage(p.shop_id) then raise exception 'ABONNEMENT_INACTIF'; end if;
  if public.shop_feature_level(p.shop_id, 'featured') = 'none' then raise exception 'FORMULE_INSUFFISANTE'; end if;
  if p.status <> 'published' then raise exception 'PRODUIT_INDISPONIBLE'; end if;
  if p_days is null or p_days not between 1 and 7 then raise exception 'DUREE_INVALIDE'; end if;
  if (select count(*) from public.products x where x.shop_id = p.shop_id and x.id <> p.id and x.featured_until > now())
     >= public.shop_feature_quota(p.shop_id, 'featured') then raise exception 'QUOTA_MISE_EN_AVANT'; end if;
  until := now() + make_interval(days => p_days);
  update public.products set featured_until = until where id = p.id;
  return until;
end $$;
create or replace function public.unfeature_product(p_product uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists(select 1 from public.products where id = p_product and public.is_shop_owner(shop_id)) then raise exception 'PRODUIT_INTROUVABLE'; end if;
  update public.products set featured_until = null where id = p_product;
end $$;
revoke execute on function public.feature_product(uuid, int), public.unfeature_product(uuid) from public, anon;
grant execute on function public.feature_product(uuid, int), public.unfeature_product(uuid) to authenticated;

-- ───────────────────────── Relance des clients intéressés (avec leur accord) ─────────────────────────
-- Destinataires : comptes ayant mis le produit en favori ET accepté les communications promotionnelles,
-- jamais plus de 3 messages promotionnels par jour et par personne, aucune identité communiquée au vendeur.
create table if not exists public.reengage_log (
  id bigserial primary key,
  shop_id uuid not null references public.shops(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  recipients int not null default 0,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.reengage_log enable row level security;
create policy owner_read on public.reengage_log for select using (public.is_shop_owner(shop_id));
revoke insert, update, delete on public.reengage_log from anon, authenticated;

create or replace function public.reengage_recipients(p_product uuid) returns setof uuid
language sql stable security definer set search_path = public as $$
  select f.user_id from public.favorite_products f
  join public.profiles pr on pr.id = f.user_id
  join auth.users u on u.id = f.user_id
  join public.products p on p.id = f.product_id
  join public.shops s on s.id = p.shop_id
  where f.product_id = p_product and pr.notify_promotions
    and s.owner_id <> f.user_id
    and not exists(select 1 from public.shop_staff st where st.shop_id = s.id and st.user_id = f.user_id)
    and (u.email like '%@demo.msdshoppy.sn') = s.is_demo
    and (select count(*) from public.notifications n where n.user_id = f.user_id and n.is_promotional and n.created_at > now() - interval '1 day') < 3
$$;
revoke execute on function public.reengage_recipients(uuid) from public, anon, authenticated;

create or replace function public.interested_count(p_product uuid) returns int
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists(select 1 from public.products where id = p_product and public.is_shop_owner(shop_id)) then raise exception 'PRODUIT_INTROUVABLE'; end if;
  return (select count(*) from public.reengage_recipients(p_product));
end $$;

create or replace function public.notify_interested(p_product uuid, p_message text default '') returns int
language plpgsql security definer set search_path = public as $$
declare p public.products; sh public.shops; msg text; n int; body text;
begin
  select * into p from public.products where id = p_product;
  if not found or not public.is_shop_owner(p.shop_id) then raise exception 'PRODUIT_INTROUVABLE'; end if;
  select * into sh from public.shops where id = p.shop_id;
  if not public.shop_can_manage(sh.id) then raise exception 'ABONNEMENT_INACTIF'; end if;
  if public.shop_feature_level(sh.id, 'reengage') = 'none' then raise exception 'FORMULE_INSUFFISANTE'; end if;
  if p.status <> 'published' then raise exception 'PRODUIT_INDISPONIBLE'; end if;
  if exists(select 1 from public.reengage_log where product_id = p.id and created_at > now() - interval '7 days') then raise exception 'RELANCE_TROP_PROCHE'; end if;
  if (select count(*) from public.reengage_log where shop_id = sh.id and created_at >= date_trunc('month', now()))
     >= public.shop_feature_quota(sh.id, 'reengage') then raise exception 'QUOTA_RELANCES'; end if;
  -- Message court, sans lien externe (le lien vers la fiche est ajouté par la plateforme).
  msg := left(btrim(regexp_replace(regexp_replace(coalesce(p_message, ''), '(https?://|www\.)\S+', '', 'gi'), '\s+', ' ', 'g')), 200);
  body := case when public.flash_active(p) then 'Vente flash : -' || p.flash_percent || ' % jusqu''au ' || to_char(p.flash_ends_at at time zone 'Africa/Dakar', 'DD/MM à HH24"h"MI') || '. '
               else '' end || coalesce(nullif(msg, ''), 'Le produit que vous avez mis en favori vous attend chez ' || sh.name || '.');
  insert into public.notifications (user_id, kind, title, body, link, is_promotional)
  select r, 'announcement', left(sh.name || ' : ' || p.title, 120), body, '/p/' || p.slug, true from public.reengage_recipients(p.id) r;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'AUCUN_CLIENT_INTERESSE'; end if;
  insert into public.reengage_log (shop_id, product_id, recipients, created_by) values (sh.id, p.id, n, auth.uid());
  return n;
end $$;
revoke execute on function public.interested_count(uuid), public.notify_interested(uuid, text) from public, anon;
grant execute on function public.interested_count(uuid), public.notify_interested(uuid, text) to authenticated;

-- ───────────────────────── Campagnes sponsorisées (Business) ─────────────────────────
-- Incluses dans la formule (aucun paiement supplémentaire), toujours affichées avec la mention « Sponsorisé ».
create table if not exists public.sponsored_campaigns (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  category_id int references public.categories(id) on delete set null,
  starts_at timestamptz not null default now(),
  ends_at timestamptz not null,
  stopped_at timestamptz,
  impressions int not null default 0,
  clicks int not null default 0,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at)
);
create index if not exists sponsored_active on public.sponsored_campaigns (ends_at) where stopped_at is null;
alter table public.sponsored_campaigns enable row level security;
create policy owner_read on public.sponsored_campaigns for select using (public.is_shop_owner(shop_id));
revoke insert, update, delete on public.sponsored_campaigns from anon, authenticated;

create or replace function public.start_campaign(p_product uuid, p_days int, p_category int default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare p public.products; cid uuid;
begin
  select * into p from public.products where id = p_product;
  if not found or not public.is_shop_owner(p.shop_id) then raise exception 'PRODUIT_INTROUVABLE'; end if;
  if not public.shop_can_manage(p.shop_id) then raise exception 'ABONNEMENT_INACTIF'; end if;
  if public.shop_feature_level(p.shop_id, 'sponsored') = 'none' then raise exception 'FORMULE_INSUFFISANTE'; end if;
  if p.status <> 'published' then raise exception 'PRODUIT_INDISPONIBLE'; end if;
  if p_days is null or p_days not between 1 and 14 then raise exception 'DUREE_INVALIDE'; end if;
  if exists(select 1 from public.sponsored_campaigns where product_id = p.id and stopped_at is null and ends_at > now()) then raise exception 'CAMPAGNE_EN_COURS'; end if;
  if (select count(*) from public.sponsored_campaigns where shop_id = p.shop_id and stopped_at is null and ends_at > now())
     >= public.shop_feature_quota(p.shop_id, 'sponsored') then raise exception 'QUOTA_CAMPAGNES'; end if;
  insert into public.sponsored_campaigns (shop_id, product_id, category_id, ends_at, created_by)
  values (p.shop_id, p.id, coalesce(p_category, p.category_id), now() + make_interval(days => p_days), auth.uid()) returning id into cid;
  return cid;
end $$;
create or replace function public.stop_campaign(p_campaign uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.sponsored_campaigns set stopped_at = now()
  where id = p_campaign and stopped_at is null and public.is_shop_owner(shop_id);
  if not found then raise exception 'ACTION_INVALIDE'; end if;
end $$;
revoke execute on function public.start_campaign(uuid, int, int), public.stop_campaign(uuid) from public, anon;
grant execute on function public.start_campaign(uuid, int, int), public.stop_campaign(uuid) to authenticated;

-- Produits sponsorisés à afficher (boutiques publiques, produits publiés, campagnes en cours), ordre aléatoire.
create or replace function public.sponsored_products(p_category int default null, p_limit int default 6)
returns table (campaign_id uuid, product_id uuid)
language sql volatile security definer set search_path = public as $$
  select c.id, c.product_id from public.sponsored_campaigns c join public.products p on p.id = c.product_id
  where c.stopped_at is null and now() between c.starts_at and c.ends_at and p.status = 'published'
    and public.shop_is_public(c.shop_id) and public.shop_feature_level(c.shop_id, 'sponsored') <> 'none'
    and (p_category is null or c.category_id = p_category)
  order by random() limit least(greatest(coalesce(p_limit, 6), 1), 12)
$$;
grant execute on function public.sponsored_products(int, int) to anon, authenticated;

-- Affichages et clics comptés par le serveur du site uniquement (clé serveur), sans donnée personnelle.
create or replace function public.campaign_hit(p_campaigns uuid[], p_kind text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.guest_request_ok() then raise exception 'INTERDIT'; end if;
  if p_kind = 'view' then
    update public.sponsored_campaigns set impressions = impressions + 1 where id = any(p_campaigns[1:12]) and stopped_at is null and ends_at > now();
  elsif p_kind = 'click' then
    update public.sponsored_campaigns set clicks = clicks + 1 where id = any(p_campaigns[1:1]) and stopped_at is null and ends_at > now();
  else raise exception 'ACTION_INVALIDE'; end if;
end $$;
revoke execute on function public.campaign_hit(uuid[], text) from public;
grant execute on function public.campaign_hit(uuid[], text) to anon, authenticated;

-- ───────────────────────── Commandes : prix flash appliqué par la base ─────────────────────────
-- (reprise de la migration 29, seules les lignes de prix et le refus d'achat par un employé changent)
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
    if sh.owner_id = uid or public.is_shop_owner(sid) then raise exception 'ACHAT_PROPRE_BOUTIQUE'; end if;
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
      unit := public.flash_unit(p.price, p); label := null; v := null;
      if nullif(it ->> 'variant_id', '') is not null then
        select * into v from public.product_variants where id = (it ->> 'variant_id')::uuid and product_id = p.id and active for update;
        if not found then raise exception 'VARIANTE_INDISPONIBLE:%', p.title; end if;
        unit := public.flash_unit(coalesce(v.price, p.price), p);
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
