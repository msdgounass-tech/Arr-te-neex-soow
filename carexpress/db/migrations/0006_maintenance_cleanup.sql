-- Maintenance planifiée : en plus des transitions de réservations, purge des données techniques périmées.
create or replace function cx.run_maintenance() returns jsonb
language plpgsql as $$
declare expired int; started int; completed int; docs int; purged int := 0; n int;
  h int := coalesce((cx.setting('booking')->>'auto_complete_hours')::int, 24);
begin
  expired := cx.expire_holds();
  with s as (
    update cx.bookings set status = 'in_progress', picked_up_at = coalesce(picked_up_at, start_at)
    where status = 'confirmed' and start_at < now() - interval '6 hours' returning id
  ) select count(*) into started from s;
  with c as (
    update cx.bookings set status = 'completed', completed_at = now()
    where status = 'in_progress' and end_at < now() - make_interval(hours => h) returning id, client_id, reference
  ), nt as (
    insert into cx.notifications(user_id, type, data, link)
    select client_id, 'booking_completed', jsonb_build_object('reference', reference), '/compte/reservations/' || id from c
  ) select count(*) into completed from c;
  with d as (
    update cx.documents set status = 'expired' where status = 'approved' and expires_on < (now() at time zone 'Africa/Dakar')::date returning id
  ) select count(*) into docs from d;
  update cx.vehicles set featured_until = null where featured_until < now();
  delete from cx.rate_limits where window_start < now() - interval '1 day';
  get diagnostics n = row_count; purged := purged + n;
  delete from cx.sessions where coalesce(revoked_at, expires_at) < now() - interval '30 days';
  get diagnostics n = row_count; purged := purged + n;
  delete from cx.verification_codes where expires_at < now() - interval '7 days';
  get diagnostics n = row_count; purged := purged + n;
  return jsonb_build_object('expired', expired, 'started', started, 'completed', completed, 'documents_expired', docs, 'purged', purged);
end $$;
