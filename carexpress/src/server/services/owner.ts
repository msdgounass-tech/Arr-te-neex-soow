import { db } from "../db";

/** Lectures propres à l'espace propriétaire (tableau de bord, revenus, mises en avant). */

export type OwnerBalance = {
  available: number; commission_due: number; net: number; upcoming: number; upcoming_payout: number; upcoming_commission_due: number;
  gross_revenue: number; commissions: number; paid_out: number; commission_paid_by_owner: number;
};

export async function ownerBalance(ownerId: string): Promise<OwnerBalance> {
  const [r] = await db()`select cx.owner_balance(${ownerId}) as b`;
  const b = r.b as Record<string, number>;
  return Object.fromEntries(Object.entries(b).map(([k, v]) => [k, Number(v) || 0])) as OwnerBalance;
}

export async function ownerDashboard(ownerId: string) {
  const sql = db();
  await sql`select cx.expire_holds()`;
  const [counts] = await sql`select
      (select count(*)::int from cx.vehicles where owner_id = ${ownerId} and status = 'published') as published,
      (select count(*)::int from cx.vehicles where owner_id = ${ownerId} and status in ('draft', 'rejected')) as drafts,
      (select count(*)::int from cx.vehicles where owner_id = ${ownerId} and status = 'pending_review') as in_review,
      (select count(*)::int from cx.bookings where owner_id = ${ownerId} and status = 'confirmed' and start_at > now()) as upcoming,
      (select count(*)::int from cx.bookings where owner_id = ${ownerId} and status = 'in_progress') as in_progress,
      (select count(*)::int from cx.bookings where owner_id = ${ownerId} and status in ('confirmed', 'in_progress', 'completed')
         and payment_status in ('cash_pending', 'deposit_paid') and start_at < now() + interval '1 day') as cash_to_declare,
      (select count(*)::int from cx.bookings where owner_id = ${ownerId} and status = 'confirmed' and start_at < now() + interval '12 hours') as to_hand_over,
      (select count(*)::int from cx.reviews where owner_id = ${ownerId} and owner_reply is null and status = 'published') as reviews_to_answer,
      (select count(*)::int from cx.documents where user_id = ${ownerId} and status = 'rejected') as docs_rejected`;
  // Chiffre d'affaires des 6 derniers mois (date de départ, réservations confirmées ou terminées), fuseau de Dakar.
  const monthly = await sql`
    with m as (select generate_series(date_trunc('month', now() at time zone 'Africa/Dakar') - interval '5 months',
                                      date_trunc('month', now() at time zone 'Africa/Dakar'), interval '1 month') as month)
    select to_char(m.month, 'YYYY-MM') as month,
      coalesce(sum(b.total_amount), 0)::int as gross, coalesce(sum(b.owner_amount), 0)::int as net, count(b.id)::int as bookings
    from m left join cx.bookings b on b.owner_id = ${ownerId} and b.status in ('confirmed', 'in_progress', 'completed')
      and date_trunc('month', b.start_at at time zone 'Africa/Dakar') = m.month
    group by m.month order by m.month`;
  const next = await sql`select b.id, b.reference, b.start_at, b.end_at, b.status, b.payment_status, b.handover, v.title as vehicle_title, c.full_name as client_name
    from cx.bookings b join cx.vehicles v on v.id = b.vehicle_id join cx.users c on c.id = b.client_id
    where b.owner_id = ${ownerId} and b.status in ('confirmed', 'in_progress') order by b.start_at limit 5`;
  return { counts, monthly, next, balance: await ownerBalance(ownerId) };
}

export async function ownerLedgerRows(ownerId: string) {
  return db()`select l.*, v.title as vehicle_title from cx.owner_ledger l join cx.vehicles v on v.id = l.vehicle_id
    where l.owner_id = ${ownerId} order by l.start_at desc limit 300`;
}

export async function ownerSettlements(ownerId: string) {
  return db()`select s.id, s.direction, s.amount, s.method, s.reference, s.settled_on, s.note, s.created_at,
      (select json_agg(json_build_object('reference', b.reference, 'amount', i.amount)) from cx.settlement_items i join cx.bookings b on b.id = i.booking_id where i.settlement_id = s.id) as items
    from cx.settlements s where s.owner_id = ${ownerId} order by s.settled_on desc, s.created_at desc`;
}

/** Assureurs partenaires sélectionnables : uniquement ceux dont le contrat est confirmé et actif. */
export async function activePartners() {
  return db()`select id, name, daily_premium, coverage_summary from cx.insurance_partners where active and contract_confirmed order by name`;
}

export async function featuredRequests(ownerId: string, vehicleId?: string) {
  const sql = db();
  return sql`select f.id, f.vehicle_id, f.days, f.message, f.status, f.created_at, f.decided_at, v.title as vehicle_title, v.featured_until
    from cx.featured_requests f join cx.vehicles v on v.id = f.vehicle_id
    where f.owner_id = ${ownerId} ${vehicleId ? sql`and f.vehicle_id = ${vehicleId}` : sql``} order by f.created_at desc limit 50`;
}

export async function activePolicies() {
  return db()`select slug, rules from cx.cancellation_policies where active order by id`;
}
