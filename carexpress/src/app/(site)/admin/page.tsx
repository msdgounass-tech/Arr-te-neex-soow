import Link from "next/link";
import type { Metadata } from "next";
import { currentLocale, hasPerm, requireAdminPage } from "@/server/session";
import { tr } from "@/i18n";
import { adminStats } from "@/server/services/admin";
import { integrations } from "@/server/env";
import { PageTitle } from "@/components/layout/DashboardNav";
import { Icon } from "@/components/ui/Icon";
import { money } from "@/lib/format";

export async function generateMetadata(): Promise<Metadata> {
  return { title: tr(await currentLocale(), "admin.title"), robots: { index: false } };
}

export default async function AdminHome({ searchParams }: { searchParams: Promise<{ refus?: string }> }) {
  const user = await requireAdminPage();
  const locale = await currentLocale();
  const t = (k: string) => tr(locale, k);
  const { refus } = await searchParams;
  const s = await adminStats();
  const integ = integrations();
  const queues: [string, number, string, string][] = ([
    ["vehiclesPending", s.vehicles_pending, "/admin/annonces?statut=pending_review", "vehicles"],
    ["documentsPending", s.documents_pending, "/admin/documents", "documents"],
    ["refundsPending", s.refunds_pending, "/admin/paiements", "payments"],
    ["paymentsMismatch", s.payments_mismatch, "/admin/paiements?onglet=mismatch", "payments"],
    ["incidentsOpen", s.incidents_open, "/admin/litiges", "disputes"],
    ["reportsOpen", s.reports_open, "/admin/litiges?onglet=reports", "disputes"],
    ["featuredPending", s.featured_pending, "/admin/mises-en-avant", "featured"],
    ["ticketsOpen", s.tickets_open, "/admin/assistance", "support"],
  ] as [string, number, string, string][]).filter(([, , , p]) => hasPerm(user, p as never));
  const Tile = ({ label, value, tone }: { label: string; value: string; tone?: string }) => (
    <div className="card min-w-0 p-4 sm:p-5"><p className="text-xs font-bold uppercase tracking-wider text-subtle">{label}</p><p className={`mt-1.5 font-display text-xl font-extrabold sm:text-2xl ${tone || ""}`}>{value}</p></div>
  );
  return (
    <>
      <PageTitle title={t("admin.title")} subtitle={t("adminHome.subtitle")} />
      {refus && <p role="alert" className="mb-4 rounded-xl bg-danger-50 px-4 py-3 text-sm font-semibold text-danger">{t("admin.denied")}</p>}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Tile label={t("adminHome.gmv")} value={money(s.gmv_30d, locale)} />
        <Tile label={t("adminHome.commission")} value={money(s.commission_30d, locale)} tone="text-brand-700" />
        <Tile label={t("adminHome.online")} value={money(s.online_30d, locale)} />
        <Tile label={t("adminHome.activeBookings")} value={String(s.bookings_active)} />
      </div>
      <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <section className="card min-w-0 p-5">
          <h2 className="text-base font-bold">{t("adminHome.queues")}</h2>
          <ul className="mt-3 grid gap-2 sm:grid-cols-2">
            {queues.map(([k, n, href]) => (
              <li key={k}><Link href={href} className="flex items-center justify-between gap-3 rounded-xl border border-line px-4 py-3 hover:bg-surface">
                <span className="text-sm font-semibold">{t(`adminHome.${k}`)}</span>
                <span className={`grid h-8 min-w-8 place-items-center rounded-full px-2 text-sm font-extrabold ${n > 0 ? "bg-brand text-white" : "bg-surface text-muted"}`}>{n}</span>
              </Link></li>
            ))}
          </ul>
        </section>
        <aside className="grid content-start gap-4">
          <section className="card p-5">
            <h2 className="text-base font-bold">{t("adminHome.platform")}</h2>
            <dl className="mt-3 grid gap-2 text-sm">
              {([["users", s.users], ["owners", s.owners], ["suspended", s.suspended], ["published", s.vehicles_published], ["bookings30", s.bookings_30d]] as [string, number][]).map(([k, n]) => (
                <div key={k} className="flex justify-between"><dt className="text-muted">{t(`adminHome.${k}`)}</dt><dd className="font-bold">{n}</dd></div>
              ))}
            </dl>
          </section>
          <section className="card p-5">
            <h2 className="text-base font-bold">{t("adminHome.integrations")}</h2>
            <ul className="mt-3 grid gap-2 text-sm">
              {Object.entries(integ).map(([k, ok]) => (
                <li key={k} className="flex items-center justify-between gap-2">
                  <span className="font-semibold">{k === "orange_money" ? "Orange Money" : k === "card" ? "Carte (PayDunya)" : k.charAt(0).toUpperCase() + k.slice(1)}</span>
                  <span className={`inline-flex items-center gap-1 text-xs font-bold ${ok ? "text-success" : "text-danger"}`}><Icon name={ok ? "checkCircle" : "alert"} size={14} /> {ok ? t("adminHome.configured") : t("adminHome.notConfigured")}</span>
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>
    </>
  );
}
