-- ═══════════════════════════════════════════════════════════════════════
--  CarExpress — accès
--  Le schéma « cx » n'est accessible qu'au serveur applicatif. Sur Supabase,
--  les rôles anon / authenticated (clé publique) n'y ont aucun droit.
-- ═══════════════════════════════════════════════════════════════════════
revoke all on schema cx from public;
do $$
declare r text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke all on schema cx from %I', r);
      execute format('revoke all on all tables in schema cx from %I', r);
      execute format('revoke all on all functions in schema cx from %I', r);
      execute format('revoke all on all sequences in schema cx from %I', r);
    end if;
  end loop;
end $$;
revoke execute on all functions in schema cx from public;
alter default privileges in schema cx revoke execute on functions from public;
