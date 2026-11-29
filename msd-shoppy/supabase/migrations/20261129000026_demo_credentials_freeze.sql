-- Migration 26 — Comptes de démonstration : identifiants figés (audit du 2026-11-29).
-- Le mot de passe des comptes de démonstration est public : un visiteur pouvait le changer (ou changer l'e-mail) depuis
-- son compte et priver tout le monde de la démonstration. Les modifications demandées au service d'authentification
-- (session « supabase_auth_admin ») sont ignorées pour ces comptes ; l'administration peut toujours agir en SQL.
-- Purement additive (nouvelle fonction, nouveau déclencheur).
create or replace function public.demo_credentials_freeze() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.email like '%@demo.msdshoppy.sn' and session_user = 'supabase_auth_admin' then
    new.email := old.email;
    new.encrypted_password := old.encrypted_password;
    new.phone := old.phone;
    new.email_change := old.email_change;
    new.phone_change := old.phone_change;
  end if;
  return new;
end $$;
revoke execute on function public.demo_credentials_freeze() from public, anon, authenticated;
do $$ begin
  if not exists (select 1 from pg_trigger where tgname = 'zz_demo_credentials_freeze' and tgrelid = 'auth.users'::regclass) then
    create trigger zz_demo_credentials_freeze before update on auth.users for each row execute function public.demo_credentials_freeze();
  end if;
end $$;
