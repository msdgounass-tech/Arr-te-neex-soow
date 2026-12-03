import Link from "next/link";
import { tr, type Locale, type Vars } from "@/i18n";
import { Icon } from "@/components/ui/Icon";
import { StatusChip } from "@/components/ui/StatusChip";
import { ProviderLogo } from "@/components/ui/PaymentLogos";
import { dateTime, money, photoUrl, shortDateTime } from "@/lib/format";
import type { bookingDetail } from "@/server/services/bookings";

export type BookingDetail = NonNullable<Awaited<ReturnType<typeof bookingDetail>>>;
type Role = "client" | "owner" | "admin";

/** Détail d'une réservation : mêmes données pour le client, le propriétaire et l'admin, montants adaptés au rôle. */
export function BookingView({ b, role, locale, actions, notice }: { b: BookingDetail; role: Role; locale: Locale; actions?: React.ReactNode; notice?: React.ReactNode }) {
  const t = (k: string, v?: Vars) => tr(locale, k, v);
  const remaining = Math.max(0, b.total_amount - b.amount_paid_online - (b.payment_plan === "cash" ? 0 : 0));
  const cash = b.payment_plan === "cash";
  const policy = b.cancellation_policy as { slug: string; rules: { min_hours: number; refund_pct: number }[] };
  const rules = [...(policy.rules || [])].sort((x, y) => y.min_hours - x.min_hours);
  const ownerName = b.owner_company || b.owner_full_name;
  const deliveryLabel = b.dz_city ? (b.dz_zone ? `${b.dz_city} – ${b.dz_zone}` : b.dz_city) : "";
  const Row = ({ k, v, strong, tone }: { k: string; v: string; strong?: boolean; tone?: string }) => (
    <div className="flex items-baseline justify-between gap-3"><dt className="text-muted">{k}</dt><dd className={`${strong ? "font-display text-lg font-extrabold" : "font-semibold"} ${tone || "text-ink"}`}>{v}</dd></div>
  );

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm font-bold text-subtle">{t("bookingView.reference", { reference: b.reference })}</p>
          <h1 className="mt-1 text-[1.5rem] font-extrabold leading-tight sm:text-[1.9rem]">{b.vehicle_title}</h1>
          <div className="mt-2 flex flex-wrap gap-2">
            <StatusChip status={b.status} label={t(`enums.bookingStatus.${b.status}`)} />
            <StatusChip status={b.payment_status} label={t(`enums.paymentStatus.${b.payment_status}`)} />
            <span className="chip bg-surface text-ink">{b.with_driver ? t("booking.withDriver") : t("booking.selfDrive")}</span>
          </div>
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
      {notice}

      <div className="grid min-w-0 gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="grid min-w-0 gap-6">
          <section className="card grid gap-5 p-5 sm:grid-cols-[160px_1fr]">
            <div className="aspect-[16/9] overflow-hidden rounded-xl bg-surface sm:aspect-[4/3]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {b.photo_id && <img src={photoUrl(b.photo_id)!} alt="" className="h-full w-full object-cover" />}
            </div>
            <dl className="grid gap-3 text-sm">
              <div><dt className="text-xs font-bold uppercase tracking-wider text-subtle">{t("bookingView.period")}</dt>
                <dd className="mt-0.5 font-semibold">{shortDateTime(b.start_at, locale)} → {shortDateTime(b.end_at, locale)} · {t("booking.days", { n: b.days })}</dd></div>
              <div><dt className="text-xs font-bold uppercase tracking-wider text-subtle">{t("bookingView.handover")}</dt>
                <dd className="mt-0.5 font-semibold">
                  {b.handover === "delivery"
                    ? t("bookingView.deliveryTo", { address: [deliveryLabel, b.delivery_address].filter(Boolean).join(" · ") })
                    : b.pickup_address ? t("bookingView.pickupAt", { address: `${b.pickup_address}${b.zone_name ? `, ${b.zone_name}` : ""}, ${b.city_name}` }) : t("bookingView.pickupHidden")}
                  {b.delivery_lat != null && role !== "client" && (
                    <a className="ml-2 text-brand-700 underline" target="_blank" rel="noreferrer" href={`https://www.openstreetmap.org/?mlat=${b.delivery_lat}&mlon=${b.delivery_lng}#map=17/${b.delivery_lat}/${b.delivery_lng}`}>GPS</a>
                  )}
                </dd></div>
              {b.plate_number && <div><dt className="text-xs font-bold uppercase tracking-wider text-subtle">{t("bookingView.plate")}</dt><dd className="mt-0.5 font-semibold">{b.plate_number}</dd></div>}
            </dl>
          </section>

          <section className="card grid gap-4 p-5 sm:grid-cols-2">
            {role !== "owner" && (
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-subtle">{t("bookingView.owner")}</p>
                <p className="mt-1 font-bold">{ownerName}</p>
                {b.owner_phone ? <p className="mt-1 text-sm"><a href={`tel:${b.owner_phone}`} className="font-semibold text-brand-700">{b.owner_phone}</a>{b.owner_email && <> · {b.owner_email}</>}</p>
                  : <p className="mt-1 text-sm text-muted">{t("bookingView.contactAfterConfirm")}</p>}
              </div>
            )}
            {role !== "client" && (
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-subtle">{t("bookingView.client")}</p>
                <p className="mt-1 font-bold">{b.client_name}</p>
                {b.client_phone && <p className="mt-1 text-sm"><a href={`tel:${b.client_phone}`} className="font-semibold text-brand-700">{b.client_phone}</a>{role === "admin" && <> · {b.client_email}</>}</p>}
              </div>
            )}
            {b.client_note && <div className="sm:col-span-2"><p className="text-xs font-bold uppercase tracking-wider text-subtle">{t("bookingView.note")}</p><p className="mt-1 whitespace-pre-line text-sm">{b.client_note}</p></div>}
          </section>

          <section className="card p-5">
            <h2 className="text-base font-bold">{t("bookingView.timeline")}</h2>
            <ol className="mt-4 grid gap-3 border-l-2 border-line pl-5">
              {b.events.map((e, i) => (
                <li key={i} className="relative text-sm">
                  <span className="absolute -left-[27px] top-1 h-3 w-3 rounded-full border-2 border-white bg-brand" />
                  <p className="font-semibold">{t(`enums.event.${e.event}`) === `enums.event.${e.event}` ? e.event : t(`enums.event.${e.event}`)}</p>
                  <p className="text-xs text-subtle">{dateTime(e.created_at, locale)}{e.actor_role ? ` · ${t(`enums.role.${e.actor_role}`)}` : ""}</p>
                </li>
              ))}
            </ol>
          </section>

          <section className="card p-5">
            <h2 className="text-base font-bold">{t("bookingView.payments")}</h2>
            {b.payments.length === 0 ? <p className="mt-3 text-sm text-muted">{t("bookingView.noPayments")}</p> : (
              <div className="mt-3 overflow-x-auto">
                <table className="table-cx min-w-[520px]">
                  <thead><tr><th>Date</th><th>{t("bookingView.payment")}</th><th>{t("bookingView.amounts")}</th><th>{t("bookingView.status")}</th></tr></thead>
                  <tbody>
                    {b.payments.map((p) => (
                      <tr key={p.id}>
                        <td>{shortDateTime(p.paid_at || p.created_at, locale)}</td>
                        <td><span className="inline-flex items-center gap-2"><ProviderLogo provider={p.provider} /> {t(`enums.paymentKind.${p.kind}`)}</span>{role === "admin" && p.provider_ref && <span className="block text-xs text-subtle">{p.provider_ref}</span>}</td>
                        <td className="font-semibold">{money(p.amount, locale)}</td>
                        <td><StatusChip status={p.status} label={t(`enums.payment.${p.status}`)} />{p.needs_refund && <span className="ml-1 chip bg-danger-50 text-danger">!</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {b.refunds.length > 0 && (
              <div className="mt-5">
                <h3 className="text-sm font-bold">{t("bookingView.refunds")}</h3>
                <ul className="mt-2 grid gap-2 text-sm">
                  {b.refunds.map((r) => (
                    <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-surface px-3 py-2">
                      <span>{t(`enums.refundReason.${r.reason}`)}</span>
                      <span className="flex items-center gap-2 font-semibold">{money(r.amount, locale)} <StatusChip status={r.status} label={t(`enums.refund.${r.status}`)} /></span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        </div>

        <aside className="grid content-start gap-6">
          <section className="card p-5">
            <h2 className="text-base font-bold">{t("bookingView.amounts")}</h2>
            <dl className="mt-3 grid gap-2 text-sm">
              <Row k={t("booking.rental", { days: b.days, rate: money(b.daily_rate, locale) })} v={money(b.rental_amount, locale)} />
              {b.discount_amount > 0 && <Row k={t("bookingView.discount")} v={`− ${money(b.discount_amount, locale)}`} tone="text-success" />}
              {b.delivery_fee > 0 && <Row k={t("bookingView.deliveryFee")} v={money(b.delivery_fee, locale)} />}
              {b.insurance_fee > 0 && <Row k={t("bookingView.insuranceFee")} v={money(b.insurance_fee, locale)} />}
              <div className="my-1 h-px bg-line" />
              <Row k={t("bookingView.total")} v={money(b.total_amount, locale)} strong />
              {!cash && <Row k={t("bookingView.paidOnline")} v={money(b.amount_paid_online, locale)} />}
              {cash ? <Row k={t("bookingView.remainingCash")} v={money(b.cash_declared_at ? 0 : b.total_amount, locale)} />
                : remaining > 0 && <Row k={t("bookingView.remaining")} v={money(remaining, locale)} tone="text-brand-700" />}
              {b.security_deposit > 0 && <Row k={t("bookingView.securityDeposit")} v={money(b.security_deposit, locale)} />}
              {role !== "client" && (
                <>
                  <div className="my-1 h-px bg-line" />
                  <Row k={t("bookingView.commission", { rate: Math.round(Number(b.commission_rate) * 1000) / 10 })} v={`− ${money(b.commission_amount, locale)}`} />
                  <Row k={t("bookingView.ownerNet")} v={money(b.owner_amount, locale)} strong />
                </>
              )}
              {b.refund_due > 0 && <Row k={t("bookingView.refunds")} v={money(b.refund_due, locale)} tone="text-danger" />}
            </dl>
          </section>
          <section className="card p-5 text-sm">
            <h2 className="text-base font-bold">{t("bookingView.conditions")}</h2>
            <p className="mt-3 font-semibold">{t("bookingView.policy")} · {t(`enums.policy.${policy.slug}`)}</p>
            <ul className="mt-1 grid gap-1 text-muted">
              {rules.map((r, i) => <li key={i}>{r.min_hours > 0 ? t("vehicle.policyRule", { hours: r.min_hours, pct: r.refund_pct }) : t("vehicle.policyRuleLast", { hours: rules[i - 1]?.min_hours ?? 0, pct: r.refund_pct })}</li>)}
            </ul>
            {b.rental_conditions && <p className="mt-3 whitespace-pre-line rounded-xl bg-surface p-3 text-ink/85">{b.rental_conditions}</p>}
            <p className="mt-3 text-xs text-subtle">{dateTime(b.terms_accepted_at, locale)}</p>
          </section>
          {role === "client" && (
            <Link href={`/voitures/${b.vehicle_id}`} className="text-sm font-semibold text-brand-700 hover:underline"><Icon name="car" size={15} className="mr-1 inline" />{b.vehicle_title}</Link>
          )}
        </aside>
      </div>
    </div>
  );
}
