-- Migration 31 — Double authentification des administrateurs (audit du 2026-12-01).
-- Si un administrateur a activé la double authentification (facteur vérifié), ses droits d'administration n'existent
-- que dans une session validée par le code (niveau « aal2 » du jeton). Sans facteur activé : comportement inchangé,
-- donc aucun risque de se retrouver bloqué. Toutes les règles et fonctions d'administration passent par is_platform_admin().
-- Purement additive : fonction remplacée, même signature.
create or replace function public.is_platform_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select is_platform_admin from public.profiles where id = auth.uid()), false)
     and (not exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status::text = 'verified')
          or coalesce(auth.jwt() ->> 'aal', '') = 'aal2')
$$;
