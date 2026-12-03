import Link from "next/link";
import type { Metadata } from "next";
import { currentLocale, requireAdminPage } from "@/server/session";
import { tr } from "@/i18n";
import { listReviewsAdmin } from "@/server/services/admin";
import { moderateReviewAction } from "../actions";
import { PageTitle } from "@/components/layout/DashboardNav";
import { PillTabs } from "@/components/admin/Tabs";
import { ActButton, ReasonButton } from "@/components/admin/Controls";
import { Icon } from "@/components/ui/Icon";
import { date } from "@/lib/format";

export async function generateMetadata(): Promise<Metadata> {
  return { title: tr(await currentLocale(), "admin.reviews"), robots: { index: false } };
}

export default async function AdminReviewsPage({ searchParams }: { searchParams: Promise<{ statut?: string }> }) {
  await requireAdminPage("reviews");
  const locale = await currentLocale();
  const t = (k: string) => tr(locale, k);
  const { statut } = await searchParams;
  const status = statut === "hidden" ? "hidden" : statut === "published" ? "published" : undefined;
  const rows = await listReviewsAdmin(status);
  return (
    <>
      <PageTitle title={t("admin.reviews")} subtitle={t("adminReviews.subtitle")} />
      <PillTabs items={[{ href: "?", label: t("admin.all"), active: !status }, { href: "?statut=published", label: t("enums.vehicleStatus.published"), active: status === "published" }, { href: "?statut=hidden", label: t("adminReviews.hidden"), active: status === "hidden" }]} />
      {rows.length === 0 ? <p className="rounded-2xl bg-surface p-5 text-sm text-muted">{t("admin.none")}</p> : (
        <ul className="grid gap-4">
          {rows.map((r) => (
            <li key={r.id} className="card grid gap-2 p-5 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-bold">{r.client_name} · <Link href={`/admin/annonces/${r.vehicle_id}`} className="font-semibold text-brand-700 hover:underline">{r.vehicle_title}</Link></p>
                <span className="flex" aria-label={`${r.rating}/5`}>{[1, 2, 3, 4, 5].map((n) => <Icon key={n} name="star" size={15} className={n <= r.rating ? "fill-brand text-brand" : "text-line"} />)}</span>
              </div>
              <p className="text-xs text-subtle">{date(r.created_at, locale)} · {r.reference}{r.status === "hidden" && <> · <span className="font-semibold text-danger">{t("adminReviews.hidden")}</span>{r.moderation_note ? ` (${r.moderation_note})` : ""}</>}</p>
              {r.comment && <p className="whitespace-pre-line">{r.comment}</p>}
              {r.owner_reply && <p className="rounded-xl bg-surface p-3"><span className="text-xs font-bold uppercase tracking-wider text-subtle">{t("adminReviews.reply")}</span><br />{r.owner_reply}</p>}
              <div>{r.status === "published"
                ? <ReasonButton action={moderateReviewAction.bind(null, r.id, "hidden")} label={t("adminReviews.hide")} placeholder={t("adminReviews.notePh")} className="btn btn-outline btn-sm text-danger" />
                : <ActButton action={moderateReviewAction.bind(null, r.id, "published", "")} label={t("adminReviews.publish")} />}</div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
