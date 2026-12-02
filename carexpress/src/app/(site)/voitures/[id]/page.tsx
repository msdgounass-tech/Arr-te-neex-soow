import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { currentLocale, currentUser } from "@/server/session";
import { tr, type Vars } from "@/i18n";
import { calendar, getPublicVehicle } from "@/server/services/vehicles";
import { favoriteIds } from "@/server/services/social";
import { contactOwnerAction } from "@/app/actions";
import { Gallery } from "@/components/vehicles/Gallery";
import { FavoriteButton } from "@/components/vehicles/FavoriteButton";
import { AvailabilityCalendar } from "@/components/vehicles/AvailabilityCalendar";
import { ReportButton } from "@/components/vehicles/ReportButton";
import { BookingWidget } from "@/components/booking/BookingWidget";
import { Icon } from "@/components/ui/Icon";
import { date, initials, money } from "@/lib/format";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> };
const UUID = /^[0-9a-f-]{36}$/i;

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { id } = await params;
  if (!UUID.test(id)) return {};
  const v = await getPublicVehicle(id, null).catch(() => null);
  if (!v) return { title: tr(await currentLocale(), "vehicle.notFound") };
  return { title: `${v.title} · ${v.cityName}`, description: v.description?.slice(0, 160) || undefined };
}

export default async function VehiclePage({ params, searchParams }: Params) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const sp = await searchParams;
  const locale = await currentLocale();
  const t = (k: string, vars?: Vars) => tr(locale, k, vars);
  const user = await currentUser();
  const v = await getPublicVehicle(id, user?.id);
  if (!v) notFound();
  const now = new Date();
  const [busy, favs] = await Promise.all([
    calendar(v.id, now, new Date(now.getTime() + 183 * 86400_000)),
    user ? favoriteIds(user.id) : Promise.resolve([] as string[]),
  ]);
  const isOwner = user?.id === v.owner.id;
  const partnerBlocked = v.insuranceType === "partner" && !v.partner?.active;
  const bookable = v.status === "published" && !partnerBlocked;
  const rules = [...v.policy.rules].sort((a, b) => b.min_hours - a.min_hours);

  const specs: [string, string, string][] = [
    ["calendar", t("vehicle.year"), String(v.year)],
    ["gear", t("vehicle.transmission"), t(`enums.transmission.${v.transmission}`)],
    ["fuel", t("vehicle.fuel"), t(`enums.fuel.${v.fuel}`)],
    ["seat", t("vehicle.seats"), String(v.seats)],
    ...(v.doors ? [["door", t("vehicle.doors"), String(v.doors)] as [string, string, string]] : []),
    ...(v.luggage != null ? [["bag", t("vehicle.luggage"), String(v.luggage)] as [string, string, string]] : []),
    ...(v.color ? [["sparkle", t("vehicle.color"), v.color] as [string, string, string]] : []),
    ...(v.mileageKm ? [["route", t("vehicle.mileage"), `${v.mileageKm.toLocaleString("fr-FR")} km`] as [string, string, string]] : []),
  ];

  const conditions: [string, string][] = [
    [t("vehicle.duration"), t("vehicle.durationValue", { min: v.minDays, max: v.maxDays })],
    [t("vehicle.kmLimit"), v.dailyKmLimit ? `${t("vehicle.kmLimitValue", { km: v.dailyKmLimit })}${v.extraKmFee ? ` · ${t("vehicle.extraKm", { fee: money(v.extraKmFee, locale) })}` : ""}` : "∞"],
    [t("vehicle.fuelPolicy"), t(`enums.fuelPolicy.${v.fuelPolicy}`)],
    [t("vehicle.deposit"), v.securityDeposit > 0 ? t("vehicle.depositValue", { amount: money(v.securityDeposit, locale) }) : t("vehicle.noDeposit")],
    ...(v.offersSelfDrive ? [
      [t("vehicle.minAge"), t("vehicle.minAgeValue", { n: v.minDriverAge })] as [string, string],
      [t("vehicle.minLicense"), t("vehicle.minLicenseValue", { n: v.minLicenseYears })] as [string, string],
    ] : []),
  ];

  return (
    <div className="container-cx pb-28 pt-6 md:py-8">
      {v.status !== "published" && (
        <p className="mb-4 flex items-center gap-2 rounded-xl bg-brand-50 px-4 py-3 text-sm font-semibold text-brand-700"><Icon name="eye" size={18} /> {t("vehicle.preview")}</p>
      )}
      <nav className="mb-4 text-sm font-semibold text-muted" aria-label="Fil d'Ariane">
        <Link href={`/voitures?city=${v.citySlug}`} className="inline-flex items-center gap-1 hover:text-ink"><Icon name="chevronLeft" size={16} /> {t("vehicle.backToResults")}</Link>
      </nav>

      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow">{t(`enums.categoryOne.${v.category}`)}</p>
          <h1 className="mt-1 text-[1.8rem] font-extrabold leading-tight sm:text-[2.4rem]">{v.title}</h1>
          <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm font-semibold text-muted">
            <span className="inline-flex items-center gap-1"><Icon name="pin" size={16} className="text-brand" /> {v.zoneName ? `${v.zoneName}, ${v.cityName}` : v.cityName}</span>
            {v.ratingCount > 0
              ? <a href="#avis" className="inline-flex items-center gap-1 text-ink"><Icon name="star" size={16} className="text-brand" /> {v.ratingAvg.toFixed(1)} <span className="text-muted">· {t("vehicle.reviewCount", { n: v.ratingCount })}</span></a>
              : <span className="chip chip-brand">{t("vehicle.newListing")}</span>}
            {v.offersWithDriver && <span className="inline-flex items-center gap-1"><Icon name="driver" size={16} /> {t("booking.withDriver")}</span>}
            {v.offersSelfDrive && <span className="inline-flex items-center gap-1"><Icon name="steering" size={16} /> {t("booking.selfDrive")}</span>}
          </p>
        </div>
        {!isOwner && <FavoriteButton vehicleId={v.id} initial={favs.includes(v.id)} loggedIn={!!user} className="h-11 w-11 border border-line" />}
      </div>

      <Gallery photos={v.photos} title={v.title} />

      <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_380px] lg:gap-12">
        <div className="grid min-w-0 gap-10">
          <section aria-labelledby="specs">
            <h2 id="specs" className="mb-4 text-xl font-bold">{t("vehicle.specs")}</h2>
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {specs.map(([icon, label, value]) => (
                <div key={label} className="rounded-2xl border border-line p-3.5">
                  <dt className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-subtle"><Icon name={icon} size={15} /> {label}</dt>
                  <dd className="mt-1 font-semibold text-ink">{value}</dd>
                </div>
              ))}
            </dl>
          </section>

          {v.description && (
            <section aria-labelledby="desc">
              <h2 id="desc" className="mb-3 text-xl font-bold">{t("vehicle.description")}</h2>
              <p className="whitespace-pre-line leading-relaxed text-ink/85">{v.description}</p>
            </section>
          )}

          {v.features.length > 0 && (
            <section aria-labelledby="feat">
              <h2 id="feat" className="mb-4 text-xl font-bold">{t("vehicle.features")}</h2>
              <ul className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {v.features.map((f) => <li key={f} className="flex items-center gap-2.5 text-ink"><span className="grid h-7 w-7 place-items-center rounded-full bg-brand-50 text-brand"><Icon name="check" size={15} /></span> {t(`enums.feature.${f}`)}</li>)}
              </ul>
            </section>
          )}

          {(v.weeklyDiscountPct > 0 || v.monthlyDiscountPct > 0) && (
            <section aria-labelledby="disc" className="flex flex-wrap items-center gap-2">
              <h2 id="disc" className="mr-2 text-base font-bold">{t("vehicle.discounts")}</h2>
              {v.weeklyDiscountPct > 0 && <span className="chip chip-brand"><Icon name="percent" size={14} /> {t("vehicle.weeklyDiscount", { pct: v.weeklyDiscountPct })}</span>}
              {v.monthlyDiscountPct > 0 && <span className="chip chip-brand"><Icon name="percent" size={14} /> {t("vehicle.monthlyDiscount", { pct: v.monthlyDiscountPct })}</span>}
            </section>
          )}

          <section aria-labelledby="cond" id="conditions">
            <h2 id="cond" className="mb-4 text-xl font-bold">{t("vehicle.conditions")}</h2>
            <dl className="divide-y divide-line rounded-2xl border border-line">
              {conditions.map(([k, val]) => (
                <div key={k} className="grid gap-1 px-4 py-3 sm:grid-cols-[220px_1fr] sm:gap-4">
                  <dt className="text-sm font-semibold text-muted">{k}</dt><dd className="text-sm font-semibold text-ink">{val}</dd>
                </div>
              ))}
            </dl>
            {v.offersWithDriver && <p className="mt-3 flex items-start gap-2 text-sm text-muted"><Icon name="driver" size={17} className="mt-0.5 text-brand" /> {t("vehicle.driverIncluded")}</p>}
            {v.offersSelfDrive && <p className="mt-2 flex items-start gap-2 text-sm text-muted"><Icon name="key" size={17} className="mt-0.5 text-brand" /> {t("vehicle.selfDriveRequirements")}</p>}
            {v.rentalConditions && <p className="mt-4 whitespace-pre-line rounded-2xl bg-surface p-4 text-sm leading-relaxed text-ink/85">{v.rentalConditions}</p>}
          </section>

          <section aria-labelledby="cancel">
            <h2 id="cancel" className="mb-1 text-xl font-bold">{t("vehicle.cancellation")}</h2>
            <p className="mb-4 text-sm font-semibold text-brand-700">{t(`enums.policy.${v.policy.slug}`)}</p>
            <ol className="grid gap-2">
              {rules.map((r, i) => {
                const last = i === rules.length - 1 && r.min_hours === 0;
                const text = rules.length === 1 && r.min_hours === 0 ? t("vehicle.policyRuleAny", { pct: r.refund_pct })
                  : last ? t("vehicle.policyRuleLast", { hours: rules[i - 1].min_hours, pct: r.refund_pct })
                  : t("vehicle.policyRule", { hours: r.min_hours, pct: r.refund_pct });
                return (
                  <li key={i} className="flex items-center gap-3 rounded-xl border border-line px-4 py-3 text-sm">
                    <span className={`grid h-9 w-12 shrink-0 place-items-center rounded-lg font-display text-sm font-bold ${r.refund_pct === 100 ? "bg-success-50 text-success" : r.refund_pct === 0 ? "bg-danger-50 text-danger" : "bg-brand-50 text-brand-700"}`}>{r.refund_pct}%</span>
                    <span className="text-ink">{text}</span>
                  </li>
                );
              })}
            </ol>
            <p className="mt-3 text-sm text-muted">{t("vehicle.policyOwner")} {t("vehicle.policyFees")}</p>
          </section>

          <section aria-labelledby="hand">
            <h2 id="hand" className="mb-4 text-xl font-bold">{t("vehicle.handover")}</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {v.pickupAvailable && (
                <div className="rounded-2xl border border-line p-4">
                  <p className="flex items-center gap-2 font-bold"><Icon name="key" size={18} className="text-brand" /> {t("vehicle.pickup")}</p>
                  <p className="mt-1.5 text-sm text-muted">{t("vehicle.pickupArea", { area: v.zoneName ? `${v.zoneName}, ${v.cityName}` : v.cityName })}</p>
                </div>
              )}
              {v.deliveryAvailable && (
                <div className="rounded-2xl border border-line p-4">
                  <p className="flex items-center gap-2 font-bold"><Icon name="truck" size={18} className="text-brand" /> {t("vehicle.delivery")}</p>
                  {v.deliveryZones.length > 0 && (
                    <ul className="mt-2 grid gap-1 text-sm">
                      {v.deliveryZones.map((z) => <li key={z.id} className="flex justify-between gap-3"><span className="text-muted">{z.label}</span><span className="font-semibold">{money(z.fee, locale)}</span></li>)}
                    </ul>
                  )}
                </div>
              )}
            </div>
          </section>

          <section aria-labelledby="ins">
            <h2 id="ins" className="mb-3 text-xl font-bold">{t("vehicle.insurance")}</h2>
            <p className="flex items-start gap-3 rounded-2xl border border-line p-4 text-sm leading-relaxed">
              <Icon name="shield" size={20} className={partnerBlocked ? "text-danger" : "text-brand"} />
              <span>
                {v.insuranceType === "owner" && t("vehicle.insuranceOwner")}
                {v.insuranceType === "partner" && (v.partner?.active
                  ? <>{t("vehicle.insurancePartner", { name: v.partner.name, premium: money(v.partner.premium, locale) })}{v.partner.coverage && <span className="mt-1 block text-muted">{v.partner.coverage}</span>}</>
                  : <span className="font-semibold text-danger">{t("vehicle.insurancePartnerInactive")}</span>)}
              </span>
            </p>
          </section>

          <section aria-labelledby="avail">
            <h2 id="avail" className="mb-1 text-xl font-bold">{t("vehicle.availability")}</h2>
            <p className="mb-4 text-sm text-muted">{t("vehicle.availabilityHint")}</p>
            <div className="rounded-2xl border border-line p-4"><AvailabilityCalendar busy={busy} months={2} /></div>
          </section>

          <section aria-labelledby="own" className="rounded-[22px] border border-line p-5">
            <h2 id="own" className="mb-4 text-sm font-bold uppercase tracking-wider text-muted">{t("vehicle.owner")}</h2>
            <div className="flex flex-wrap items-center gap-4">
              <span className="grid h-14 w-14 place-items-center rounded-full bg-ink font-display text-lg font-bold text-white">{initials(v.owner.name)}</span>
              <div className="min-w-0 flex-1">
                <p className="font-display text-lg font-bold text-ink">{v.owner.name}</p>
                <p className="text-sm text-muted">{t(`enums.ownerType.${v.owner.type}`)} · {t("vehicle.ownerSince", { date: date(v.owner.since, locale, { month: "long", year: "numeric" }) })} · {t("vehicle.ownerVehicles", { n: v.owner.vehicles })}</p>
              </div>
              {!isOwner && (
                <form action={contactOwnerAction.bind(null, v.id)}>
                  <button className="btn btn-outline"><Icon name="chat" size={18} /> {t("vehicle.contactOwner")}</button>
                </form>
              )}
            </div>
          </section>

          <section aria-labelledby="rev" id="avis">
            <h2 id="rev" className="mb-4 flex items-center gap-2 text-xl font-bold">
              {t("vehicle.reviews")} {v.ratingCount > 0 && <span className="inline-flex items-center gap-1 text-base text-muted"><Icon name="star" size={17} className="text-brand" />{v.ratingAvg.toFixed(1)} · {v.ratingCount}</span>}
            </h2>
            {v.reviews.length === 0 ? <p className="rounded-2xl bg-surface p-5 text-sm text-muted">{t("vehicle.noReviews")}</p> : (
              <ul className="grid gap-4">
                {v.reviews.map((r) => (
                  <li key={r.id} className="rounded-2xl border border-line p-4">
                    <div className="flex items-center justify-between gap-3">
                      <p className="font-bold text-ink">{r.author}</p>
                      <span className="flex items-center gap-0.5 text-brand" aria-label={`${r.rating}/5`}>{Array.from({ length: 5 }, (_, i) => <Icon key={i} name="star" size={14} className={i < r.rating ? "" : "opacity-20"} />)}</span>
                    </div>
                    <p className="text-xs text-subtle">{date(r.createdAt, locale, { month: "long", year: "numeric" })}</p>
                    {r.comment && <p className="mt-2 text-sm leading-relaxed text-ink/85">{r.comment}</p>}
                    {r.ownerReply && <div className="mt-3 rounded-xl bg-surface p-3 text-sm"><p className="mb-1 text-xs font-bold text-muted">{t("vehicle.ownerReply")}</p>{r.ownerReply}</div>}
                  </li>
                ))}
              </ul>
            )}
          </section>

          {!isOwner && <div><ReportButton targetType="vehicle" targetId={v.id} loggedIn={!!user} label={t("vehicle.report")} /></div>}
        </div>

        <aside className="scroll-mt-20 lg:sticky lg:top-24 lg:self-start" id="reserver">
          <BookingWidget
            vehicleId={v.id}
            offersSelf={v.offersSelfDrive} offersDriver={v.offersWithDriver}
            priceSelf={v.priceSelfDrive} priceDriver={v.priceWithDriver}
            pickup={v.pickupAvailable} delivery={v.deliveryAvailable && v.deliveryZones.length > 0}
            zones={v.deliveryZones}
            loggedIn={!!user} isOwnVehicle={isOwner} bookable={bookable}
            initial={{ start: toLocal(sp.start), end: toLocal(sp.end), mode: sp.mode }}
          />
        </aside>
      </div>

      {!isOwner && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-white/95 px-4 py-3 backdrop-blur lg:hidden">
          <div className="flex items-center justify-between gap-3">
            <p className="leading-tight">
              <span className="block text-xs font-semibold text-muted">{t("common.from")}</span>
              <span className="font-display text-lg font-extrabold text-ink">{money(Math.min(...[v.priceSelfDrive, v.priceWithDriver].filter((x): x is number => x != null)), locale)}</span>
              <span className="text-xs font-semibold text-muted"> {t("common.perDay")}</span>
            </p>
            <a href="#reserver" className="btn btn-primary">{t("booking.book")}</a>
          </div>
        </div>
      )}
    </div>
  );
}

/** ISO → valeur datetime-local en heure de Dakar (UTC+0). */
function toLocal(v?: string) {
  if (!v) return undefined;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString().slice(0, 16);
}
