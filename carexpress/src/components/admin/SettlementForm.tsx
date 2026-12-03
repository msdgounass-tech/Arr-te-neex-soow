"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/i18n/client";
import { money } from "@/lib/format";
import { recordSettlementAction } from "@/app/(site)/admin/actions";

type Row = { id: string; reference: string; balance: number; vehicle: string; start: string };

export function SettlementForm({ ownerId, eligible }: { ownerId: string; eligible: Row[] }) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const today = new Date().toISOString().slice(0, 10);
  const [direction, setDirection] = useState<"to_owner" | "from_owner">(eligible.some((e) => e.balance > 0) || !eligible.length ? "to_owner" : "from_owner");
  const [method, setMethod] = useState("wave");
  const [reference, setReference] = useState("");
  const [day, setDay] = useState(today);
  const [note, setNote] = useState("");
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const rows = eligible.filter((e) => (direction === "to_owner" ? e.balance > 0 : e.balance < 0));
  const items = rows.filter((r) => amounts[r.id] && Number(amounts[r.id]) > 0).map((r) => ({ bookingId: r.id, amount: Number(amounts[r.id]) }));
  const total = items.reduce((s, i) => s + i.amount, 0);
  return (
    <form className="card grid h-fit gap-4 p-5" onSubmit={(e) => { e.preventDefault(); setMsg(null); start(async () => {
      const r = await recordSettlementAction({ ownerId, direction, method, reference, date: day, note: note || undefined, items });
      if (!r.ok) return setMsg({ ok: false, text: r.fields ? Object.values(r.fields)[0] : r.message });
      setMsg({ ok: true, text: t("adminPayouts.recorded") }); setAmounts({}); setReference(""); router.refresh();
    }); }}>
      <h2 className="text-base font-bold">{t("adminPayouts.record")}</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <label><span className="field-label">{t("adminPayouts.direction")}</span>
          <select className="input" value={direction} onChange={(e) => { setDirection(e.target.value as never); setAmounts({}); }}>
            {(["to_owner", "from_owner"] as const).map((d) => <option key={d} value={d}>{t(`enums.direction.${d}`)}</option>)}</select></label>
        <label><span className="field-label">{t("adminPayouts.method")}</span>
          <select className="input" value={method} onChange={(e) => setMethod(e.target.value)}>
            {["wave", "orange_money", "bank_transfer", "cash", "offset"].map((m) => <option key={m} value={m}>{t(`enums.settlementMethod.${m}`)}</option>)}</select></label>
        <label><span className="field-label">{t("adminPayouts.reference")}</span><input className="input" required minLength={3} maxLength={120} value={reference} onChange={(e) => setReference(e.target.value)} /></label>
        <label><span className="field-label">{t("adminPayouts.date")}</span><input type="date" className="input" max={today} required value={day} onChange={(e) => setDay(e.target.value)} /></label>
      </div>
      <fieldset>
        <legend className="field-label">{t("adminPayouts.select")}</legend>
        <p className="mb-2 text-xs text-muted">{t("adminPayouts.selectHint")}</p>
        {rows.length === 0 ? <p className="rounded-xl bg-surface p-3 text-sm text-muted">{t("adminPayouts.noEligible")}</p> : (
          <ul className="grid gap-2">
            {rows.map((r) => {
              const max = Math.abs(r.balance);
              return (
                <li key={r.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-line p-2.5 text-sm">
                  <label className="flex min-w-0 flex-1 items-center gap-2">
                    <input type="checkbox" className="h-4 w-4 accent-[var(--color-brand)]" checked={!!amounts[r.id]} onChange={(e) => setAmounts({ ...amounts, [r.id]: e.target.checked ? String(max) : "" })} />
                    <span className="min-w-0"><strong>{r.reference}</strong> <span className="text-muted">· {money(max, locale)}</span><span className="block truncate text-xs text-subtle">{r.vehicle}</span></span>
                  </label>
                  {amounts[r.id] !== undefined && amounts[r.id] !== "" && (
                    <input type="number" className="input w-32" min={1} max={max} aria-label={`${t("admin.amount")} ${r.reference}`} value={amounts[r.id]} onChange={(e) => setAmounts({ ...amounts, [r.id]: e.target.value })} />
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </fieldset>
      <label><span className="field-label">{t("adminPayouts.note")}</span><input className="input" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} /></label>
      <p className="font-display text-lg font-extrabold">{t("adminPayouts.total", { amount: money(total, locale) })}</p>
      {msg && <p role={msg.ok ? "status" : "alert"} className={`rounded-xl px-3 py-2.5 text-sm font-semibold ${msg.ok ? "bg-success-50 text-success" : "bg-danger-50 text-danger"}`}>{msg.text}</p>}
      <button className="btn btn-dark justify-self-start" disabled={pending || items.length === 0 || reference.trim().length < 3}>{t("adminPayouts.record")}</button>
    </form>
  );
}
