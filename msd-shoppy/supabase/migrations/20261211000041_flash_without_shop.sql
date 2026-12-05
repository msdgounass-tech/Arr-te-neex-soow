-- Shoppy by MSD — vente flash sans boutique.
-- Un compte réel (sans boutique) peut publier un article en vente flash : prix normal, prix réduit, durée de 6 h à 3 jours.
-- C'est une petite annonce : elle compte dans les 5 publications gratuites du mois (même plafond que les annonces),
-- passe par les mêmes contrôles (compte réel, contenus interdits, numéro protégé) et disparaît à la fin de la vente.
-- Additive : colonnes facultatives et nouvelle fonction ; rien n'est supprimé.

alter table public.classifieds add column if not exists regular_price int;
alter table public.classifieds add column if not exists flash_price int;
alter table public.classifieds add column if not exists flash_ends_at timestamptz;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'classifieds_flash_check' and conrelid = 'public.classifieds'::regclass) then
    alter table public.classifieds add constraint classifieds_flash_check check (
      (flash_price is null and regular_price is null and flash_ends_at is null)
      or (flash_price > 0 and regular_price <= 100000000 and flash_price < regular_price and flash_ends_at is not null));
  end if;
end $$;
create index if not exists classifieds_flash_idx on public.classifieds (flash_ends_at) where flash_ends_at is not null;
grant select (regular_price, flash_price, flash_ends_at) on public.classifieds to anon, authenticated;

create or replace function public.create_flash_classified(p_category text, p_title text, p_body text, p_region text, p_city text,
  p_regular int, p_flash int, p_hours int, p_phone text, p_images text[] default '{}') returns jsonb
language plpgsql security definer set search_path = public as $$
declare r jsonb; pct numeric;
begin
  if p_regular is null or p_flash is null or p_regular <= 0 or p_flash <= 0 or p_regular > 100000000 then raise exception 'PRIX_INVALIDE'; end if;
  pct := (p_regular - p_flash)::numeric / p_regular * 100;
  -- Réduction réelle et crédible : de 5 % à 90 %.
  if pct < 5 or pct > 90 then raise exception 'REDUCTION_INVALIDE'; end if;
  if p_hours is null or p_hours not in (6, 12, 24, 48, 72) then raise exception 'ACTION_INVALIDE'; end if;
  -- Mêmes règles que toute petite annonce, dont le plafond de 5 publications par mois.
  r := public.create_classified_v2('offre', p_category, p_title, p_body, p_region, p_city, p_flash, p_phone, p_images, null);
  update public.classifieds
     set regular_price = p_regular, flash_price = p_flash, flash_ends_at = now() + make_interval(hours => p_hours),
         expires_at = now() + make_interval(hours => p_hours)
   where id = (r ->> 'id')::uuid;
  return r;
end $$;
revoke execute on function public.create_flash_classified(text, text, text, text, text, int, int, int, text, text[]) from public, anon;
grant execute on function public.create_flash_classified(text, text, text, text, text, int, int, int, text, text[]) to authenticated;
