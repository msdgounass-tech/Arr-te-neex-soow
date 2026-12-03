"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/i18n/client";
import { Icon } from "@/components/ui/Icon";
import { shortDateTime } from "@/lib/format";
import { addBlockAction, removeBlockAction } from "@/app/(site)/proprietaire/actions";

type Entry = { id: string; kind: "booking" | "block"; start: string; end: string; note?: string | null; reference?: string | null };

export function CalendarBlocks({ vehicleId, entries }: { vehicleId: string; entries: Entry[] }) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const [f, setF] = useState({ start: "", end: "", note: "" });
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
      <section className="min-w-0">
        <p className="mb-3 text-sm text-muted">{t("vehicleEdit.calendarHint")}</p>
        <h2 className="mb-2 text-base font-bold">{t("vehicleEdit.blocks")}</h2>
        {entries.length === 0 ? <p className="rounded-2xl bg-surface p-5 text-sm text-muted">{t("vehicleEdit.noBlocks")}</p> : (
          <ul className="card divide-y divide-line">
            {entries.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <Icon name={e.kind === "block" ? "lock" : "calendar"} size={18} className={e.kind === "block" ? "text-muted" : "text-brand"} />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{e.kind === "block" ? t("vehicleEdit.kindBlock") : t("vehicleEdit.kindBooking", { reference: e.reference || "" })}</p>
                  <p className="text-sm text-muted">{shortDateTime(e.start, locale)} → {shortDateTime(e.end, locale)}{e.note ? ` · ${e.note}` : ""}</p>
                </div>
                {e.kind === "block" && (
                  <button className="text-sm font-semibold text-danger hover:underline" disabled={pending}
                    onClick={() => start(async () => { const r = await removeBlockAction(vehicleId, e.id); if (!r.ok) setMsg(r.message); router.refresh(); })}>{t("vehicleEdit.unblock")}</button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
      <form className="card grid h-fit gap-4 p-5" onSubmit={(e) => { e.preventDefault(); setMsg(null); start(async () => {
        const r = await addBlockAction(vehicleId, f);
        if (!r.ok) return setMsg(r.message);
        setF({ start: "", end: "", note: "" }); router.refresh();
      }); }}>
        <h2 className="text-base font-bold">{t("vehicleEdit.calendar")}</h2>
        <label><span className="field-label">{t("vehicleEdit.blockStart")}</span><input type="datetime-local" className="input" required value={f.start} onChange={(e) => setF({ ...f, start: e.target.value })} /></label>
        <label><span className="field-label">{t("vehicleEdit.blockEnd")}</span><input type="datetime-local" className="input" required value={f.end} onChange={(e) => setF({ ...f, end: e.target.value })} /></label>
        <label><span className="field-label">{t("vehicleEdit.blockNote")}</span><input className="input" maxLength={200} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></label>
        {msg && <p role="alert" className="rounded-xl bg-danger-50 px-3 py-2.5 text-sm font-semibold text-danger">{msg}</p>}
        <button className="btn btn-dark justify-self-start" disabled={pending}><Icon name="lock" size={16} /> {t("vehicleEdit.addBlock")}</button>
      </form>
    </div>
  );
}
