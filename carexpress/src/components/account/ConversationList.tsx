import Link from "next/link";
import { clsx } from "clsx";
import { tr, type Locale } from "@/i18n";
import { initials, shortDateTime } from "@/lib/format";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function ConversationList({ items, activeId, locale }: { items: Record<string, any>[]; activeId?: string; locale: Locale }) {
  return (
    <ul className="card divide-y divide-line overflow-hidden">
      {items.map((c) => (
        <li key={c.id}>
          <Link href={`/compte/messages/${c.id}`} aria-current={activeId === c.id ? "page" : undefined}
            className={clsx("flex items-center gap-3 px-4 py-3.5 transition", activeId === c.id ? "bg-brand-50" : "hover:bg-surface")}>
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-ink font-display text-sm font-bold text-white">{initials(c.other_name)}</span>
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline justify-between gap-2">
                <span className="truncate font-bold text-ink">{c.other_name}</span>
                <span className="shrink-0 text-xs text-subtle">{shortDateTime(c.last_message_at, locale)}</span>
              </span>
              {c.vehicle_title && <span className="block truncate text-xs font-semibold text-muted">{tr(locale, "messagesPage.about", { vehicle: c.vehicle_title })}</span>}
              <span className={clsx("block truncate text-sm", c.unread ? "font-semibold text-ink" : "text-muted")}>{c.last_body || "—"}</span>
            </span>
            {c.unread > 0 && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-brand px-1.5 text-[11px] font-bold text-white">{c.unread}</span>}
          </Link>
        </li>
      ))}
    </ul>
  );
}
