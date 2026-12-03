import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { currentLocale, hasPerm, requireAdminPage } from "@/server/session";
import { tr } from "@/i18n";
import { vehicleAdminDetail } from "@/server/services/admin";
import { approveVehicleAction, rejectVehicleAction, setFeaturedAction, suspendVehicleAction } from "../../actions";
import { ActButton, InlineInput, ReasonButton } from "@/components/admin/Controls";
import { StatusChip } from "@/components/ui/StatusChip";
import { Icon } from "@/components/ui/Icon";
import { date, money, photoUrl } from "@/lib/format";

export async function generateMetadata(): Promise<Metadata> {
  return { title: tr(await currentLocale(), "admin.vehicles"), robots: { index: false } };
}

export default async function AdminVehiclePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const me = await requireAdminPage("vehicles");
  const d = await vehicleAdminDetail(id);
  if (!d) notFound();
  const { v, photos, docs, missing } = d;
  const locale = await currentLocale();
  const t = (k: string, vars?: Record<string, string | number>) => tr(locale, k, vars);
  const featured = v.featured_until && new Date(v.featured_until) > new Date();
  const rows: [string, string][] = [
    [t("vehicleForm.make"), `${v.make} ${v.model} (${v.year})`], [t("vehicleForm.plate"), v.plate_number],
    [t("vehicleForm.category"), t(`enums.categoryOne.${v.category}`)], [t("vehicleForm.transmission"), t(`enums.transmission.${v.transmission}`)],
    [t("vehicleForm.fuel"), t(`enums.fuel.${v.fuel}`)], [t("vehicleForm.seats"), String(v.seats)],
    [t("vehicleForm.city"), `${v.city_name}${v.zone_name ? ` – ${v.zone_name}` : ""}`], [t("vehicleForm.pickupAddress"), v.pickup_address || "—"],
    [t("vehicleForm.policy"), t(`enums.policy.${v.policy_slug}`)],
    [t("vehicleForm.insurance"), v.insurance_type === "partner" ? `${t("vehicleForm.insurancePartner")} : ${v.partner_name || "—"}` : t("vehicleForm.insuranceOwner")],
  ];
  return (
    <>
      <Link href="/admin/annonces" className="mb-4 inline-flex items-center gap-1 text-sm font-semibold text-muted hover:text-ink"><Icon name="chevronLeft" size={16} /> {t("admin.vehicles")}</Link>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-[1.5rem] font-extrabold sm:text-[1.9rem]">{v.title}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <StatusChip status={v.status} label={t(`enums.vehicleStatus.${v.status}`)} />
            {featured && <span className="chip chip-brand"><Icon name="sparkle" size={12} /> {date(v.featured_until, locale)}</span>}
          </div>
          {v.rejection_reason && <p className="mt-2 text-sm font-semibold text-danger">{v.rejection_reason}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          {["pending_review", "suspended"].includes(v.status) && <ActButton action={approveVehicleAction.bind(null, v.id)} label={t("adminVehicles.approve")} className="btn btn-primary btn-sm" />}
          {v.status === "pending_review" && <ReasonButton action={rejectVehicleAction.bind(null, v.id)} label={t("adminVehicles.reject")} hint={t("adminVehicles.rejectHint")} />}
          {["published", "pending_review"].includes(v.status) && <ReasonButton action={suspendVehicleAction.bind(null, v.id)} label={t("adminVehicles.suspend")} hint={t("adminVehicles.rejectHint")} className="btn btn-outline btn-sm text-danger" />}
          {v.status === "published" && <Link href={`/voitures/${v.id}`} target="_blank" className="btn btn-ghost btn-sm"><Icon name="eye" size={16} /></Link>}
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="grid min-w-0 content-start gap-6">
          <section className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {photos.map((p, i) => (
              // eslint-disable-next-line @next/next/no-img-element
              <a key={p.id} href={photoUrl(p.id)!} target="_blank" rel="noreferrer" className="aspect-[4/3] overflow-hidden rounded-xl bg-surface"><img src={photoUrl(p.id)!} alt={`Photo ${i + 1}`} className="h-full w-full object-cover" /></a>
            ))}
          </section>
          <section className="card p-5">
            <h2 className="text-base font-bold">{t("adminVehicles.details")}</h2>
            <dl className="mt-3 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
              {rows.map(([k, val]) => <div key={k} className="flex justify-between gap-3 border-b border-line/60 pb-1.5"><dt className="text-muted">{k}</dt><dd className="text-right font-semibold">{val}</dd></div>)}
            </dl>
            <p className="mt-4 whitespace-pre-line text-sm">{v.description}</p>
            {v.rental_conditions && <p className="mt-3 whitespace-pre-line rounded-xl bg-surface p-3 text-sm">{v.rental_conditions}</p>}
          </section>
          <section className="card p-5">
            <h2 className="text-base font-bold">{t("adminVehicles.prices")}</h2>
            <dl className="mt-3 grid gap-2 text-sm">
              {v.offers_self_drive && <div className="flex justify-between"><dt>{t("vehicleForm.selfDrive")}</dt><dd className="font-bold">{money(v.price_self_drive, locale)}</dd></div>}
              {v.offers_with_driver && <div className="flex justify-between"><dt>{t("vehicleForm.withDriver")}</dt><dd className="font-bold">{money(v.price_with_driver, locale)}</dd></div>}
              <div className="flex justify-between"><dt>{t("vehicleForm.deposit")}</dt><dd className="font-semibold">{money(v.security_deposit, locale)}</dd></div>
            </dl>
          </section>
        </div>
        <aside className="grid content-start gap-4">
          <section className="card p-5">
            <h2 className="text-base font-bold">{t("adminVehicles.checklist")}</h2>
            {missing.length === 0 ? <p className="mt-2 flex items-center gap-2 text-sm font-semibold text-success"><Icon name="checkCircle" size={17} /> {t("adminVehicles.checklistOk")}</p> : (
              <ul className="mt-2 grid gap-1.5 text-sm">{missing.map((m) => <li key={m} className="flex items-center gap-2"><Icon name="xCircle" size={15} className="text-danger" /> {t(`enums.missing.${m}`)}</li>)}</ul>
            )}
          </section>
          <section className="card p-5 text-sm">
            <h2 className="text-base font-bold">{t("adminVehicles.owner")}</h2>
            <Link href={`/admin/utilisateurs/${v.owner_id}`} className="mt-2 block font-semibold text-brand-700 hover:underline">{v.company_name || v.owner_name}</Link>
            <p className="text-muted">{t(`enums.ownerType.${v.owner_type}`)} · {v.owner_phone}</p>
            {v.owner_status !== "active" && <StatusChip status={v.owner_status} label={t(`adminUsers.status.${v.owner_status}`)} />}
          </section>
          <section className="card p-5">
            <h2 className="text-base font-bold">{t("adminVehicles.docs")}</h2>
            <ul className="mt-2 divide-y divide-line text-sm">
              {docs.map((x) => (
                <li key={x.id} className="flex flex-wrap items-center gap-2 py-2">
                  <span className="min-w-0 flex-1"><span className="font-semibold">{t(`enums.docType.${x.type}`)}</span> <span className="text-xs text-subtle">· {x.vehicle_id ? t("adminVehicles.vehicleDoc") : t("adminVehicles.ownerDoc")}</span></span>
                  <StatusChip status={x.status} label={t(`enums.docStatus.${x.status}`)} />
                  <a className="font-semibold text-brand-700 hover:underline" href={`/api/v1/files/document/${x.id}`} target="_blank" rel="noreferrer">{t("admin.view")}</a>
                </li>
              ))}
            </ul>
            <Link href="/admin/documents" className="mt-2 inline-block text-sm font-semibold text-brand-700">{t("admin.documents")} →</Link>
          </section>
          {hasPerm(me, "featured") && v.status === "published" && (
            <section className="card grid gap-3 p-5">
              <h2 className="text-base font-bold">{t("admin.featured")}</h2>
              <InlineInput action={setFeaturedAction.bind(null, v.id)} label={t("adminVehicles.featuredSet")} buttonLabel={t("admin.save")} type="number" />
              {featured && <ActButton action={setFeaturedAction.bind(null, v.id, null)} label={t("adminVehicles.featuredClear")} />}
            </section>
          )}
        </aside>
      </div>
    </>
  );
}
