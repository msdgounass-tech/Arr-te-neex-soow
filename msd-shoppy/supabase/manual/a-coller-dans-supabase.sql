-- À coller dans Supabase › SQL Editor › New query, puis « Run » (projet msd-shoppy).
-- Partie 2 de la migration 33 : catégorie « Matériel », suppression des annonces et locations avec le compte, purge.
-- Sans danger : aucune donnée existante n'est supprimée (seulement les annonces d'un compte au moment où il est supprimé, et les données expirées).

alter table public.classifieds drop constraint if exists classifieds_category_check;
alter table public.classifieds add constraint classifieds_category_check
  check (category in ('transport', 'services', 'emploi', 'immobilier', 'vehicules', 'materiel', 'evenements', 'cours', 'autre'));

create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'NON_CONNECTE'; end if;
  if public.is_demo_user() then raise exception 'DEMO_LECTURE_SEULE'; end if;
  if exists(select 1 from public.shops where owner_id = uid) then raise exception 'BOUTIQUE_ACTIVE'; end if;
  if exists(select 1 from public.orders where buyer_id = uid and status in ('pending', 'confirmed', 'preparing', 'shipped')) then
    raise exception 'COMMANDES_EN_COURS';
  end if;
  if exists(select 1 from public.addresses where user_id = uid) or exists(select 1 from public.favorite_products where user_id = uid)
     or exists(select 1 from public.favorite_shops where user_id = uid) then
    raise exception 'DONNEES_PERSONNELLES_RESTANTES';
  end if;
  update public.orders set recipient_name = 'Client supprimé', phone = '—', address_details = '', note = '' where buyer_id = uid;
  delete from public.conversations where buyer_id = uid;
  delete from public.classifieds where user_id = uid;
  update public.rental_requests set status = case when status in ('pending', 'accepted') then 'cancelled' else status end,
    phone = '700000000', message = '' where requester_id = uid;
  update public.claim_messages set body = 'Message supprimé à la demande du client.', author_id = null where author_id = uid;
  delete from public.notifications where user_id = uid;
  delete from public.assistant_progress where user_id = uid;
  delete from public.learning_progress where user_id = uid;
  update public.support_tickets set email = 'supprime@shoppy.invalid', message = 'Message supprimé à la demande de l''utilisateur.', user_id = null where user_id = uid;
  update public.profiles set full_name = 'Compte supprimé', phone = null, avatar_url = null, notify_promotions = false where id = uid;
  update auth.users set email = 'supprime-' || uid || '@invalid.local', phone = null, encrypted_password = '',
    email_change = '', phone_change = '', raw_user_meta_data = '{}'::jsonb, banned_until = now() + interval '100 years' where id = uid;
  delete from auth.identities where user_id = uid;
  delete from auth.sessions where user_id = uid;
  delete from auth.refresh_tokens where user_id = uid::text;
end $$;

create or replace function public.purge_expired_data() returns jsonb
language plpgsql security definer set search_path = public as $$
declare a int; b int; c int; d int; e int; f int; g int;
begin
  delete from public.rate_hits where window_start < now() - interval '2 days'; get diagnostics a = row_count;
  delete from public.events where created_at < now() - interval '24 months'; get diagnostics b = row_count;
  delete from public.search_log where created_at < now() - interval '24 months'; get diagnostics c = row_count;
  delete from public.photo_search_log where created_at < now() - interval '12 months'; get diagnostics d = row_count;
  delete from public.notifications where read_at is not null and created_at < now() - interval '12 months'; get diagnostics e = row_count;
  delete from public.classifieds where expires_at < now() - interval '12 months'; get diagnostics f = row_count;
  delete from public.rental_requests where status <> 'pending' and updated_at < now() - interval '24 months'; get diagnostics g = row_count;
  return jsonb_build_object('rate_hits', a, 'events', b, 'search_log', c, 'photo_search_log', d, 'notifications', e, 'classifieds', f, 'rental_requests', g);
end $$;
revoke execute on function public.purge_expired_data() from public, anon, authenticated;
