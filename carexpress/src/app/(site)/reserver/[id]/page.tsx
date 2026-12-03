import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { currentLocale, requireUserPage } from "@/server/session";
import { tr, type Vars } from "@/i18n";
import { getPublicVehicle } from "@/server/services/vehicles";
import { getQuote, quoteSchema, type Quote } from "@/server/services/bookings";
import { publicSettings } from "@/server/services/content";
import { integrations } from "@/server/env";
import { db } from "@/server/db";
import { toAppError } from "@/server/errors";
import { errorMessage } from "@/server/http";
import { CheckoutForm } from "@/components/booking/CheckoutForm";
import { Icon } from "@/components/ui/Icon";
import { money, photoUrl, shortDateTime } from "@/lib/format";

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  return { title: tr(await currentLocale(), "booking.checkoutTitle"), robots: { index: false } };
}

type Sp = Record<string, string | undefined>;

export default async function CheckoutPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Sp> }) {
  const { id } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const here = `/reserver/${id}?${new URLSearchParams(Object.entries(sp).filter(([, v]) => v != null) as [string, string][])}`;
  const user = await requireUserPage(here);
  const locale = await currentLocale();
  const t = (k: string, v?: Vars) => tr(locale, k, v);
  const v = await getPublicVehicle(id, user.id);
  if (!v) notFound();

  const parsed = quoteSchema.safeParse({
    vehicleId: id, start: sp.start, end: sp.end, withDriver: sp.mode === "driver" || (!v.offersSelfDrive && sp.mode !== "self"),
    handover: sp.handover === "delivery" ? "delivery" : "pickup", deliveryZoneId: sp.zone ?? null, plan: "full",
  });
  const back = `/voitures/${id}?${new URLSearchParams({ ...(sp.start ? { start: sp.start } : {}), ...(sp.end ? { end: sp.end } : {}), ...(sp.mode ? { mode: sp.mode } : {}) })}`;
  const Problem = ({ text }: { text: string }) => (
    <div className="container-cx max-w-2xl py-16">
      <div className="card p-8 text-center">
        <Icon name="alert" size={30} className="mx-auto text-brand" />
        <p className="mt-4 font-semibold text-ink">{text}</p>
        <Link href={back} className="btn btn-dark mt-6">{t("booking.backToVehicle")}</Link>
      </div>
    </div>
  );
  if (!parsed.success) return <Problem text={t("booking.invalidRequest")} />;
  const q = parsed.data;

  const s = await publicSettings();
  const plans: ("full" | "deposit" | "cash")[] = ["full", ...(s.depositEnabled ? ["deposit" as const] : []), ...(s.cashEnabled ? ["cash" as const] : [])];
  const quotes: Partial<Record<"full" | "deposit" | "cash", Quote>> = {};
  try {
    for (const plan of plans) quotes[plan] = await getQuote({ ...q, plan });
  } catch (e) {
    const err = toAppError(e);
    return <Problem text={errorMessage(locale, err.code, err.detail)} />;
  }
  const [{ ok: available }] = await db()`select cx.is_available(${id}, ${q.start}, ${q.end}) as ok`;
  if (!available) return <Problem text={t("booking.unavailable")} />;

  const selfMissing = q.withDriver ? [] : ((await db()`select cx.self_drive_checklist(${user.id}, ${id}) as m`)[0].m as string[]);
  const contactOk = user.emailVerified && user.phoneVerified;
  const integ = integrations();
  const providers = (["wave", "orange_money", "card"] as const).map((p) => ({ id: p, enabled: integ[p] }));
  const full = quotes.full!;
  const zone = v.deliveryZones.find((z) => z.id === q.deliveryZoneId);
  const rules = [...v.policy.rules].sort((a, b) => b.min_hours - a.min_hours);

  return (
    <div className="container-cx py-8 md:py-10">
      <Link href={back} className="mb-4 inline-flex items-center gap-1 text-sm font-semibold text-muted hover:text-ink"><Icon name="chevronLeft" size={16} /> {t("booking.backToVehicle")}</Link>
      <h1 className="text-[1.8rem] font-extrabold sm:text-[2.2rem]">{t("booking.checkoutTitle")}</h1>

      <div className="mt-6 grid gap-8 lg:grid-cols-[1fr_380px]">
        <div className="min-w-0">
          {!contactOk ? (
            <div className="card p-6">
              <h2 className="text-lg font-bold">{t("booking.missingTitle")}</h2>
              <p className="mt-2 text-muted">{t("booking.verifyContactBlocked")}</p>
              <Link href={`/verification?suite=${encodeURIComponent(here)}`} className="btn btn-primary mt-5">{t("booking.verifyContactCta")}</Link>
            </div>
          ) : selfMissing.length > 0 ? (
            <div className="card p-6">
              <h2 className="text-lg font-bold">{t("booking.missingTitle")}</h2>
              <p className="mt-2 text-muted">{t("booking.selfDriveMissing")}</p>
              <ul className="mt-3 grid gap-2">{selfMissing.map((m) => <li key={m} className="flex items-center gap-2 font-semibold"><Icon name="xCircle" size={18} className="text-danger" /> {t(`enums.missing.${m}`)}</li>)}</ul>
              <div className="mt-5 flex flex-wrap gap-3">
                <Link href={`/compte/documents?suite=${encodeURIComponent(here)}`} className="btn btn-primary">{t("booking.selfDriveCta")}</Link>
                {v.offersWithDriver && <Link href={here.replace(/mode=self/, "mode=driver")} className="btn btn-outline">{t("booking.switchToDriver")}</Link>}
              </div>
            </div>
          ) : (
            <CheckoutForm
              base={{ vehicleId: id, start: q.start, end: q.end, withDriver: q.withDriver, handover: q.handover, deliveryZoneId: q.deliveryZoneId }}
              quotes={quotes}
              providers={providers}
              cashEnabled={s.cashEnabled}
              holdMinutes={s.holdMinutes}
              delivery={q.handover === "delivery"}
            />
          )}
        </div>

        <aside className="lg:sticky lg:top-24 lg:self-start">
          <div className="card overflow-hidden">
            <div className="flex gap-4 border-b border-line p-4">
              <div className="h-20 w-28 shrink-0 overflow-hidden rounded-xl bg-surface">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {v.photos[0] && <img src={photoUrl(v.photos[0])!} alt="" className="h-full w-full object-cover" />}
              </div>
              <div className="min-w-0">
                <p className="font-display font-bold leading-snug text-ink">{v.title}</p>
                <p className="mt-1 text-sm text-muted">{q.withDriver ? t("booking.withDriver") : t("booking.selfDrive")} · {v.cityName}</p>
              </div>
            </div>
            <dl className="grid gap-3 p-4 text-sm">
              <div><dt className="text-xs font-bold uppercase tracking-wider text-subtle">{t("booking.period")}</dt>
                <dd className="mt-1 font-semibold text-ink">{shortDateTime(q.start, locale)} → {shortDateTime(q.end, locale)} · {t("booking.days", { n: full.days })}</dd></div>
              <div><dt className="text-xs font-bold uppercase tracking-wider text-subtle">{t("booking.handover")}</dt>
                <dd className="mt-1 font-semibold text-ink">{q.handover === "delivery" ? `${t("booking.delivery")} · ${zone?.label ?? ""}` : t("vehicle.pickupArea", { area: v.zoneName ? `${v.zoneName}, ${v.cityName}` : v.cityName })}</dd></div>
              <div className="h-px bg-line" />
              <div className="flex justify-between gap-3"><dt className="text-muted">{t("booking.rental", { days: full.days, rate: money(full.daily_rate, locale) })}</dt><dd className="font-semibold">{money(full.rental_amount, locale)}</dd></div>
              {full.discount_amount > 0 && <div className="flex justify-between gap-3"><dt className="text-muted">{t("booking.discount")}</dt><dd className="font-semibold text-success">− {money(full.discount_amount, locale)}</dd></div>}
              {full.delivery_fee > 0 && <div className="flex justify-between gap-3"><dt className="text-muted">{t("booking.deliveryFee")}</dt><dd className="font-semibold">{money(full.delivery_fee, locale)}</dd></div>}
              {full.insurance_fee > 0 && <div className="flex justify-between gap-3"><dt className="text-muted">{t("booking.insuranceFee")}</dt><dd className="font-semibold">{money(full.insurance_fee, locale)}</dd></div>}
              <div className="flex items-baseline justify-between gap-3 border-t border-line pt-3"><dt className="font-bold">{t("booking.total")}</dt><dd className="font-display text-xl font-extrabold">{money(full.total_amount, locale)}</dd></div>
              {full.security_deposit > 0 && <div className="flex justify-between gap-3 text-subtle"><dt>{t("booking.depositInfo")}</dt><dd>{money(full.security_deposit, locale)}</dd></div>}
              <p className="text-xs text-muted">{t("booking.commissionNote")}</p>
            </dl>
          </div>
          <div id="conditions-location" className="card mt-4 grid gap-3 p-4 text-sm">
            <p className="font-bold">{t("vehicle.cancellation")} · {t(`enums.policy.${v.policy.slug}`)}</p>
            <ul className="grid gap-1 text-muted">
              {rules.map((r, i) => <li key={i}>{r.min_hours > 0 ? t("vehicle.policyRule", { hours: r.min_hours, pct: r.refund_pct }) : t("vehicle.policyRuleLast", { hours: rules[i - 1]?.min_hours ?? 0, pct: r.refund_pct })}</li>)}
            </ul>
            <p className="text-xs text-subtle">{t("booking.cancellationSnapshot", { policy: t(`enums.policy.${v.policy.slug}`) })}</p>
            <p className="font-bold">{t("vehicle.conditions")}</p>
            <ul className="grid gap-1 text-muted">
              <li>{t("vehicle.fuelPolicy")} : {t(`enums.fuelPolicy.${v.fuelPolicy}`)}</li>
              {v.dailyKmLimit && <li>{t("vehicle.kmLimit")} : {t("vehicle.kmLimitValue", { km: v.dailyKmLimit })}</li>}
              <li>{t("vehicle.deposit")} : {v.securityDeposit > 0 ? money(v.securityDeposit, locale) : t("vehicle.noDeposit")}</li>
            </ul>
            {v.rentalConditions && <p className="whitespace-pre-line rounded-xl bg-surface p-3 text-ink/85">{v.rentalConditions}</p>}
          </div>
        </aside>
      </div>
    </div>
  );
}
