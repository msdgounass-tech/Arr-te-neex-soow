-- Migration 28 — Purge quotidienne des données techniques expirées (audit du 2026-11-29).
-- Rend effectives les durées de conservation annoncées dans la politique de confidentialité (loi n° 2008-12 :
-- données conservées pas plus longtemps que nécessaire). Ne touche qu'aux journaux techniques arrivés à échéance :
-- compteurs anti-abus de plus de 2 jours, mesure d'audience et recherches de plus de 24 mois, journaux de recherche
-- par photo de plus de 12 mois, notifications lues de plus de 12 mois (voir public.purge_expired_data).
-- Sans effet là où pg_cron n'est pas disponible (base de test locale).
do $$ begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron')
     and position('pg_cron' in coalesce(current_setting('shared_preload_libraries', true), '')) > 0 then
    create extension if not exists pg_cron;
    if not exists (select 1 from cron.job where jobname = 'shoppy-purge-donnees-expirees') then
      perform cron.schedule('shoppy-purge-donnees-expirees', '17 3 * * *', 'select public.purge_expired_data()');
    end if;
  end if;
end $$;
