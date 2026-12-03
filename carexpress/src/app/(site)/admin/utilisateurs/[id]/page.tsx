import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { currentLocale, hasPerm, requireAdminPage } from "@/server/session";
import { tr } from "@/i18n";
import { userDetail } from "@/server/services/admin";
import { setUserStatusAction } from "../../actions";
import { ActButton, ReasonButton } from "@/components/admin/Controls";
import { AdminRightsForm } from "@/components/admin/AdminRightsForm";
import { StatusChip } from "@/components/ui/StatusChip";
import { Icon } from "@/components/ui/Icon";
import { date, money } from "@/lib/format";

export async function generateMetadata(): Promise<Metadata> {
  return { title: tr(await currentLocale(), "adminUsers.detail"), robots: { index: false } };
}

export default async function AdminUserPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const me = await requireAdminPage("users");
  const d = await userDetail(id);
  if (!d) notFound();
  const { u, docs, vehicles, bookings } = d;
  const locale = await currentLocale();
  const t = (k: string, v?: Record<string, string | number>) => tr(locale, k, v);
  const self = me.id === u.id;
  return (
    <>
      <Link href="/admin/utilisateurs" className="mb-4 inline-flex items-center gap-1 text-sm font-semibold text-muted hover:text-ink"><Icon name="chevronLeft" size={16} /> {t("admin.users")}</Link>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-[1.5rem] font-extrabold sm:text-[1.9rem]">{u.full_name}</h1>
          <div className="mt-2 flex flex-wrap gap-2">
            <StatusChip status={u.status} label={t(`adminUsers.status.${u.status}`)} />
            {u.is_owner && <span className="chip bg-surface">{t(`enums.ownerType.${u.owner_type}`)}{u.company_name ? ` · ${u.company_name}` : ""}</span>}
          </div>
          {u.status === "suspended" && u.suspended_reason && <p className="mt-2 text-sm font-semibold text-danger">{t("adminUsers.suspendedFor", { reason: u.suspended_reason })}</p>}
        </div>
        {!self && (u.status === "active"
          ? <ReasonButton action={setUserStatusAction.bind(null, u.id, "suspended")} label={t("adminUsers.suspend")} hint={t("adminUsers.suspendHint")} className="btn btn-outline btn-sm text-danger" />
          : u.status === "suspended" && <ActButton action={setUserStatusAction.bind(null, u.id, "active", "")} label={t("adminUsers.reactivate")} className="btn btn-dark btn-sm" />)}
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="grid min-w-0 content-start gap-6">
          <section className="card grid gap-3 p-5 text-sm sm:grid-cols-2">
            <div><p className="text-xs font-bold uppercase tracking-wider text-subtle">{t("adminUsers.contact")}</p>
              <p className="mt-1 font-semibold">{u.email} {u.email_verified_at ? <Icon name="checkCircle" size={14} className="inline text-success" /> : <span className="text-xs text-muted">({t("adminUsers.notVerified")})</span>}</p>
              <p className="font-semibold">{u.phone} {u.phone_verified_at ? <Icon name="checkCircle" size={14} className="inline text-success" /> : <span className="text-xs text-muted">({t("adminUsers.notVerified")})</span>}</p></div>
            <div><p className="text-xs font-bold uppercase tracking-wider text-subtle">{t("adminUsers.identity")}</p>
              <p className="mt-1">{t("adminUsers.birthDate")} : <strong>{u.birth_date ? date(u.birth_date, locale) : "—"}</strong></p>
              <p>{t("adminUsers.city")} : <strong>{u.city_name || "—"}</strong></p>
              <p className="text-xs text-subtle">{t("adminUsers.since", { date: date(u.created_at, locale) })}</p></div>
          </section>
          <section className="card min-w-0 p-5">
            <h2 className="text-base font-bold">{t("admin.documents")}</h2>
            {docs.length === 0 ? <p className="mt-2 text-sm text-muted">{t("admin.none")}</p> : (
              <ul className="mt-2 divide-y divide-line text-sm">
                {docs.map((x) => (
                  <li key={x.id} className="flex flex-wrap items-center gap-3 py-2.5">
                    <span className="min-w-0 flex-1 font-semibold">{t(`enums.docType.${x.type}`)}{x.vehicle_id && <span className="text-muted"> · {t("adminVehicles.vehicleDoc")}</span>}</span>
                    <span className="text-xs text-subtle">{date(x.created_at, locale)}</span>
                    <StatusChip status={x.status} label={t(`enums.docStatus.${x.status}`)} />
                    <a className="font-semibold text-brand-700 hover:underline" href={`/api/v1/files/document/${x.id}`} target="_blank" rel="noreferrer">{t("admin.view")}</a>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className="card min-w-0 p-5">
            <h2 className="text-base font-bold">{t("admin.bookings")}</h2>
            {bookings.length === 0 ? <p className="mt-2 text-sm text-muted">{t("admin.none")}</p> : (
              <ul className="mt-2 divide-y divide-line text-sm">
                {bookings.map((b) => (
                  <li key={b.id}><Link href={`/admin/reservations/${b.id}`} className="flex flex-wrap items-center gap-3 py-2.5 hover:bg-surface/60">
                    <span className="min-w-0 flex-1 font-semibold">{b.reference} <span className="font-normal text-muted">· {date(b.start_at, locale)}</span></span>
                    <span className="font-semibold">{money(b.total_amount, locale)}</span>
                    <StatusChip status={b.status} label={t(`enums.bookingStatus.${b.status}`)} />
                  </Link></li>
                ))}
              </ul>
            )}
          </section>
          {vehicles.length > 0 && (
            <section className="card min-w-0 p-5">
              <h2 className="text-base font-bold">{t("admin.vehicles")}</h2>
              <ul className="mt-2 divide-y divide-line text-sm">
                {vehicles.map((v) => (
                  <li key={v.id}><Link href={`/admin/annonces/${v.id}`} className="flex items-center gap-3 py-2.5 hover:bg-surface/60">
                    <span className="min-w-0 flex-1 truncate font-semibold">{v.title}</span>
                    <StatusChip status={v.status} label={t(`enums.vehicleStatus.${v.status}`)} />
                  </Link></li>
                ))}
              </ul>
            </section>
          )}
        </div>
        <aside className="grid content-start gap-4">
          {hasPerm(me, "admins") && !self && (
            <AdminRightsForm userId={u.id} current={u.permissions ? { isSuper: !!u.is_super, permissions: u.permissions } : null} canSuper={!!me.admin?.isSuper} />
          )}
        </aside>
      </div>
    </>
  );
}
