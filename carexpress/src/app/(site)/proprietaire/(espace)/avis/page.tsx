import type { Metadata } from "next";
import { currentLocale, requireOwnerPage } from "@/server/session";
import { tr } from "@/i18n";
import { ownerReviews } from "@/server/services/social";
import { PageTitle } from "@/components/layout/DashboardNav";
import { EmptyState } from "@/components/ui/Section";
import { ReviewReply } from "@/components/owner/ReviewReply";
import { Icon } from "@/components/ui/Icon";
import { date } from "@/lib/format";

export async function generateMetadata(): Promise<Metadata> {
  return { title: tr(await currentLocale(), "reviewsPage.title"), robots: { index: false } };
}

export default async function OwnerReviewsPage() {
  const user = await requireOwnerPage();
  const locale = await currentLocale();
  const t = (k: string) => tr(locale, `reviewsPage.${k}`);
  const reviews = await ownerReviews(user.id);
  return (
    <>
      <PageTitle title={t("title")} subtitle={t("subtitle")} />
      {reviews.length === 0 ? <EmptyState icon="star" title={t("empty")} /> : (
        <ul className="grid gap-4">
          {reviews.map((r) => (
            <li key={r.id} className="card min-w-0 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-bold">{r.author} · <span className="font-semibold text-muted">{r.vehicle_title}</span></p>
                <span className="flex items-center gap-0.5" aria-label={`${r.rating}/5`}>{[1, 2, 3, 4, 5].map((n) => <Icon key={n} name="star" size={16} className={n <= r.rating ? "fill-brand text-brand" : "text-line"} />)}</span>
              </div>
              <p className="mt-1 text-xs text-subtle">{date(r.created_at, locale)} · {r.reference}{r.status !== "published" && <> · <span className="font-semibold text-danger">{t("hidden")}</span></>}</p>
              {r.comment && <p className="mt-3 whitespace-pre-line text-sm">{r.comment}</p>}
              <ReviewReply reviewId={r.id} initial={r.owner_reply} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
