"use client";

import { useMemo, useState } from "react";
import { clsx } from "clsx";
import { useI18n } from "@/i18n/client";
import { Icon } from "@/components/ui/Icon";

type Range = { start: string; end: string; kind?: string; label?: string };

/** Calendrier de disponibilité (dates en heure de Dakar = UTC). Les jours chevauchés par une période sont marqués. */
export function AvailabilityCalendar({ busy, months = 2, onPick, selected }: { busy: Range[]; months?: number; onPick?: (day: Date) => void; selected?: { start?: string; end?: string } }) {
  const { locale } = useI18n();
  const today = new Date();
  const [offset, setOffset] = useState(0);
  const fmt = new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "fr-FR", { month: "long", year: "numeric", timeZone: "UTC" });
  const wk = new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "fr-FR", { weekday: "narrow", timeZone: "UTC" });
  const weekdays = Array.from({ length: 7 }, (_, i) => wk.format(new Date(Date.UTC(2024, 0, 1 + i))));
  const ranges = useMemo(() => busy.map((b) => ({ s: Date.parse(b.start), e: Date.parse(b.end), kind: b.kind })), [busy]);
  const sel = selected?.start && selected?.end ? { s: Date.parse(selected.start), e: Date.parse(selected.end) } : null;

  const grids = Array.from({ length: months }, (_, m) => {
    const first = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + offset + m, 1));
    const lead = (first.getUTCDay() + 6) % 7;
    const daysIn = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
    const cells = Array.from({ length: lead + daysIn }, (_, i) => (i < lead ? null : new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), i - lead + 1))));
    return { first, cells };
  });

  const state = (d: Date) => {
    const s = d.getTime(), e = s + 86400_000;
    if (e <= Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate())) return "past";
    const hit = ranges.find((r) => r.s < e && r.e > s);
    if (hit) return hit.kind === "block" ? "blocked" : "busy";
    if (sel && sel.s < e && sel.e > s) return "selected";
    return "free";
  };

  return (
    <div>
      <div className="mb-3 flex items-center justify-end gap-1">
        <button type="button" className="grid h-9 w-9 place-items-center rounded-full border border-line disabled:opacity-30" disabled={offset === 0} onClick={() => setOffset((o) => o - 1)} aria-label="‹"><Icon name="chevronLeft" size={16} /></button>
        <button type="button" className="grid h-9 w-9 place-items-center rounded-full border border-line disabled:opacity-30" disabled={offset >= 5} onClick={() => setOffset((o) => o + 1)} aria-label="›"><Icon name="chevronRight" size={16} /></button>
      </div>
      <div className={clsx("grid gap-6", months > 1 && "sm:grid-cols-2")}>
        {grids.map(({ first, cells }) => (
          <div key={first.toISOString()}>
            <p className="mb-2 text-center text-sm font-bold capitalize text-ink">{fmt.format(first)}</p>
            <div className="grid grid-cols-7 gap-1 text-center text-[0.7rem] font-bold text-subtle">{weekdays.map((w, i) => <span key={i}>{w}</span>)}</div>
            <div className="mt-1 grid grid-cols-7 gap-1">
              {cells.map((d, i) => {
                if (!d) return <span key={i} />;
                const st = state(d);
                return (
                  <button
                    key={i}
                    type="button"
                    disabled={!onPick || st === "past" || st === "busy" || st === "blocked"}
                    onClick={() => onPick?.(d)}
                    className={clsx(
                      "aspect-square rounded-lg text-[0.8rem] font-semibold transition",
                      st === "past" && "text-subtle/60",
                      st === "free" && "text-ink hover:bg-surface",
                      st === "busy" && "bg-brand-100 text-brand-700 line-through decoration-brand/50",
                      st === "blocked" && "bg-surface text-subtle line-through",
                      st === "selected" && "bg-ink text-white",
                      !onPick && "cursor-default",
                    )}
                  >
                    {d.getUTCDate()}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
