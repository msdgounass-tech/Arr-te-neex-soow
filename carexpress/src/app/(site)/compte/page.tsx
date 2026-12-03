import Link from "next/link";
import type { Metadata } from "next";
import { currentLocale, requireUserPage } from "@/server/session";
import { tr } from "@/i18n";
import { clientBookings } from "@/server/services/bookings";
import { verificationStatus } from "@/server/services/documents";
import { unreadCounts } from "@/server/services/social";
import { PageTitle } from "@/components/layout/DashboardNav";
import { BookingList } from "@/components/booking/BookingList";
import { EmptyState } from "@/components/ui/Section";
import { Icon } from "@/components/ui/Icon";

export async function generateMetadata(): Promise<Metadata> {
  return { title: tr(await currentLocale(), "account.title") };
}

export default async function AccountHome() {
  const user = await requireUserPage();
  const locale = await currentLocale();
  const t = (k: string, v?: Record<string, string | number>) => tr(locale, `account.${k}`, v);
  const [bookings, ver, counts] = await Promise.all([clientBookings(user.id), verificationStatus(user.id), unreadCounts(user.id)]);
  const upcoming = bookings.filter((b) => ["pending_payment", "confirmed", "in_progress"].includes(b.status)).reverse().slice(0, 3);
  const contactOk = user.emailVerified && user.phoneVerified;
  const selfOk = ver.identity === "approved" && ver.license === "approved" && !!user.birthDate;
  const Check = ({ ok, label, href }: { ok: boolean; label: string; href: string }) => (
    <Link href={href} className="flex items-center justify-between gap-3 rounded-xl border border-line px-4 py-3 hover:bg-surface">
      <span className="flex items-center gap-2.5 font-semibold"><Icon name={ok ? "checkCircle" : "clock"} size={19} className={ok ? "text-success" : "text-brand"} /> {label}</span>
      <span className={`text-sm font-bold ${ok ? "text-success" : "text-brand-700"}`}>{ok ? t("ready") : t("toComplete")}</span>
    </Link>
  );
  return (
    <>
      <PageTitle title={t("hello", { name: user.fullName.split(" ")[0] })} />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <section>
          <div className="mb-3 flex items-center justify-between"><h2 className="text-lg font-bold">{t("upcoming")}</h2><Link href="/compte/reservations" className="text-sm font-semibold text-brand-700">{t("bookings")} →</Link></div>
          {upcoming.length ? <BookingList items={upcoming} hrefBase="/compte/reservations" locale={locale} who="owner" />
            : <EmptyState icon="calendar" title={t("noUpcoming")} action={<Link href="/voitures" className="btn btn-primary">{t("findCar")}</Link>} />}
        </section>
        <aside className="grid content-start gap-4">
          <div className="card grid gap-2 p-4">
            <h2 className="mb-1 text-base font-bold">{t("verification")}</h2>
            <Check ok={contactOk} label={t("contactVerified")} href="/verification?suite=/compte" />
            <Check ok={selfOk} label={t("selfDriveReady")} href="/compte/documents" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Link href="/compte/messages" className="card p-4 hover:shadow-card"><Icon name="chat" className="text-brand" /><p className="mt-2 font-bold">{t("messages")}</p><p className="text-sm text-muted">{t("unread", { n: counts.messages })}</p></Link>
            <Link href="/compte/notifications" className="card p-4 hover:shadow-card"><Icon name="bell" className="text-brand" /><p className="mt-2 font-bold">{t("notifications")}</p><p className="text-sm text-muted">{t("unread", { n: counts.notifications })}</p></Link>
          </div>
          {!user.isOwner && (
            <div className="rounded-[22px] bg-ink p-5 text-white">
              <p className="font-semibold">{t("ownerCta")}</p>
              <Link href="/devenir-partenaire" className="btn btn-primary btn-sm mt-4">{t("ownerCtaButton")}</Link>
            </div>
          )}
        </aside>
      </div>
    </>
  );
}
