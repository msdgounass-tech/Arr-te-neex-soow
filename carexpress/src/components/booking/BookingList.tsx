import Link from "next/link";
import { tr, type Locale } from "@/i18n";
import { StatusChip } from "@/components/ui/StatusChip";
import { Icon } from "@/components/ui/Icon";
import { money, photoUrl, shortDateTime } from "@/lib/format";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Item = Record<string, any>;

export function BookingList({ items, hrefBase, locale, who, showNet }: { items: Item[]; hrefBase: string; locale: Locale; who: "owner" | "client"; showNet?: boolean }) {
  const t = (k: string, v?: Record<string, string | number>) => tr(locale, k, v);
  return (
    <ul className="grid gap-3">
      {items.map((b) => (
        <li key={b.id}>
          <Link href={`${hrefBase}/${b.id}`} className="card flex items-center gap-4 p-3 transition hover:shadow-card sm:p-4">
            <div className="h-16 w-20 shrink-0 overflow-hidden rounded-xl bg-surface sm:h-20 sm:w-28">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {b.photo_id && <img src={photoUrl(b.photo_id)!} alt="" className="h-full w-full object-cover" />}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="truncate font-bold text-ink">{b.vehicle_title}</p>
                <StatusChip status={b.status} label={t(`enums.bookingStatus.${b.status}`)} />
              </div>
              <p className="mt-1 text-sm text-muted">{shortDateTime(b.start_at, locale)} → {shortDateTime(b.end_at, locale)}</p>
              <p className="mt-0.5 text-xs font-semibold text-subtle">{b.reference} · {who === "owner" ? t("bookingsPage.with", { owner: b.owner_name }) : b.client_name}</p>
            </div>
            <div className="hidden text-right sm:block">
              <p className="font-display font-extrabold">{money(showNet ? b.owner_amount : b.total_amount, locale)}</p>
              <p className="text-xs text-muted">{t(`enums.paymentStatus.${b.payment_status}`)}</p>
            </div>
            <Icon name="chevronRight" size={18} className="shrink-0 text-subtle" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
