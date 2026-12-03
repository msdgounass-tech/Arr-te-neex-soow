-- Sécurité (linter Supabase « function_search_path_mutable ») : chaque fonction du schéma cx
-- s'exécute avec un search_path fixe, indépendant de la session appelante.
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'cx' and p.prokind = 'f'
  loop
    execute format('alter function %s set search_path = cx, extensions, public', f.sig);
  end loop;
end $$;
