-- Migration 30 — Pièces d'identité et compteur anti-abus réservés au serveur du site (audit du 2026-12-01).
-- Purement additive : règle « restrictive » et fonction remplacée (même signature).

-- 1. Pièces d'identité : le serveur vérifie la taille et le vrai type du fichier (signature des octets) avant le dépôt
--    (actions/seller.ts, submitVerificationAction). Le dépôt direct depuis le navigateur est désormais refusé.
do $$ begin
  if exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'kyc_server_only_insert') then
      execute $p$ create policy kyc_server_only_insert on storage.objects as restrictive for insert to authenticated
        with check (bucket_id <> 'kyc' or public.guest_request_ok()) $p$;
    end if;
  end if;
end $$;

-- 2. rate_check : appelable par n'importe qui, il permettait de remplir la table des compteurs en boucle.
create or replace function public.rate_check(p_scope text, p_subject text) returns boolean
language plpgsql security definer set search_path = public as $$
declare lim int; win int;
begin
  if not public.guest_request_ok() then raise exception 'INTERDIT'; end if;
  select l.max_hits, l.window_seconds into lim, win from (values
    ('photo', 5, 600), ('ask', 6, 600), ('ticket', 5, 3600),
    ('guest_order', 5, 3600), ('order_lookup', 20, 3600)) l(scope, max_hits, window_seconds)
  where l.scope = p_scope;
  if lim is null or coalesce(char_length(p_subject), 0) not between 8 and 128 then raise exception 'ACTION_INVALIDE'; end if;
  return public.rate_allow('rc:' || p_scope || ':' || p_subject, lim, win);
end $$;
