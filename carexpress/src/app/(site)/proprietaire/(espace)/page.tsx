import Link from "next/link";
import type { Metadata } from "next";
import { currentLocale, requireOwnerPage } from "@/server/session";
import { tr } from "@/i18n";
import { ownerDashboard } from "@/server/services/owner";
import { PageTitle } from "@/components/layout/DashboardNav";
import { StatusChip } from "@/components/ui/StatusChip";
import { Icon } from "@/components/ui/Icon";
import { money, shortDateTime } from "@/lib/format";

export async function generateMetadata(): Promise<Metadata> {
  return { title: tr(await currentLocale(), "owner.title"), robots: { index: false } };
}

export default async function OwnerHome() {
  const user = await requireOwnerPage();
  const locale = await currentLocale();
  const t = (k: string, v?: Record<string, string | number>) => tr(locale, k, v);
  const { counts: c, monthly, next, balance } = await ownerDashboard(user.id);
  const maxGross = Math.max(1, ...monthly.map((m) => m.gross as number));
  const monthLabel = (m: string) => new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "fr-SN", { month: "short", year: "2-digit", timeZone: "UTC" }).format(new Date(`${m}-01T00:00:00Z`));

  const todo = [
    c.cash_to_declare > 0 && { href: "/proprietaire/reservations?onglet=upcoming", text: t("ownerHome.todoCash", { n: c.cash_to_declare }), icon: "cash" },
    c.to_hand_over > 0 && { href: "/proprietaire/reservations?onglet=upcoming", text: t("ownerHome.todoHandover", { n: c.to_hand_over }), icon: "key" },
    c.reviews_to_answer > 0 && { href: "/proprietaire/avis", text: t("ownerHome.todoReviews", { n: c.reviews_to_answer }), icon: "star" },
    c.docs_rejected > 0 && { href: "/compte/documents", text: t("ownerHome.todoDocs", { n: c.docs_rejected }), icon: "file" },
    c.drafts > 0 && { href: "/proprietaire/vehicules", text: t("ownerHome.todoDrafts", { n: c.drafts }), icon: "edit" },
  ].filter(Boolean) as { href: string; text: string; icon: string }[];

  const Stat = ({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: string }) => (
    <div className="card min-w-0 p-4 sm:p-5">
      <p className="text-xs font-bold uppercase tracking-wider text-subtle">{label}</p>
      <p className={`mt-1.5 font-display text-xl font-extrabold sm:text-2xl ${tone || "text-ink"}`}>{value}</p>
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </div>
  );

  return (
    <>
      <PageTitle title={t("ownerHome.hello", { name: (user.companyName || user.fullName).split(" ")[0] })} subtitle={t("ownerHome.subtitle")}
        actions={<Link href="/proprietaire/vehicules/nouveau" className="btn btn-primary"><Icon name="plus" size={17} /> {t("ownerHome.addVehicle")}</Link>} />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label={t("ownerHome.available")} value={money(balance.available, locale)} hint={t("ownerHome.availableHint")} tone="text-success" />
        <Stat label={t("ownerHome.commissionDue")} value={money(balance.commission_due, locale)} hint={t("ownerHome.commissionDueHint")} tone={balance.commission_due > 0 ? "text-brand-700" : undefined} />
        <Stat label={t("ownerHome.upcomingNet")} value={money(balance.upcoming, locale)} hint={t("ownerHome.upcomingNetHint")} />
        <Stat label={t("ownerHome.grossRevenue")} value={money(balance.gross_revenue, locale)} />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="grid min-w-0 content-start gap-6">
          <section className="card p-5">
            <div className="flex items-center justify-between gap-3"><h2 className="text-base font-bold">{t("ownerHome.next")}</h2><Link href="/proprietaire/reservations" className="text-sm font-semibold text-brand-700">{t("owner.bookings")} →</Link></div>
            {next.length === 0 ? <p className="mt-3 text-sm text-muted">{t("ownerHome.noNext")}</p> : (
              <ul className="mt-3 divide-y divide-line">
                {next.map((b) => (
                  <li key={b.id}>
                    <Link href={`/proprietaire/reservations/${b.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3 hover:bg-surface/60">
                      <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{b.vehicle_title}</span>
                        <span className="block text-sm text-muted">{b.client_name} · {shortDateTime(b.start_at, locale)} → {shortDateTime(b.end_at, locale)}</span></span>
                      <StatusChip status={b.status} label={t(`enums.bookingStatus.${b.status}`)} />
                      {["cash_pending", "deposit_paid"].includes(b.payment_status) && <StatusChip status={b.payment_status} label={t(`enums.paymentStatus.${b.payment_status}`)} />}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className="card p-5">
            <h2 className="text-base font-bold">{t("ownerHome.months")}</h2>
            <table className="mt-4 w-full text-sm">
              <thead className="sr-only"><tr><th>Mois</th><th>{t("ownerHome.monthGross")}</th><th>{t("ownerHome.monthNet")}</th></tr></thead>
              <tbody>
                {monthly.map((m) => (
                  <tr key={m.month as string} className="align-middle">
                    <td className="w-20 whitespace-nowrap py-1.5 pr-3 font-semibold capitalize text-muted">{monthLabel(m.month as string)}</td>
                    <td className="py-1.5"><div className="h-3 rounded-full bg-surface"><div className="h-3 rounded-full bg-brand" style={{ width: `${Math.max(m.gross ? 2 : 0, ((m.gross as number) / maxGross) * 100)}%` }} /></div></td>
                    <td className="w-40 py-1.5 pl-3 text-right"><span className="font-semibold">{money(m.gross as number, locale)}</span><span className="block text-xs text-subtle">{t("ownerHome.monthNet")} {money(m.net as number, locale)}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </div>
        <aside className="grid content-start gap-4">
          <section className="card p-5">
            <h2 className="text-base font-bold">{t("ownerHome.todo")}</h2>
            {todo.length === 0 ? <p className="mt-3 flex items-center gap-2 text-sm text-muted"><Icon name="checkCircle" size={18} className="text-success" /> {t("ownerHome.nothingTodo")}</p> : (
              <ul className="mt-3 grid gap-2">
                {todo.map((x, i) => <li key={i}><Link href={x.href} className="flex items-center gap-2.5 rounded-xl border border-line px-3 py-2.5 text-sm font-semibold hover:bg-surface"><Icon name={x.icon as never} size={17} className="text-brand" /> {x.text}</Link></li>)}
              </ul>
            )}
          </section>
          <section className="card grid grid-cols-3 divide-x divide-line p-0 text-center">
            {[["published", c.published], ["inReview", c.in_review], ["drafts", c.drafts]].map(([k, n]) => (
              <Link key={k as string} href="/proprietaire/vehicules" className="px-2 py-4 hover:bg-surface"><p className="font-display text-2xl font-extrabold">{n as number}</p><p className="text-xs font-semibold text-muted">{t(`ownerHome.${k}`)}</p></Link>
            ))}
          </section>
        </aside>
      </div>
    </>
  );
}
