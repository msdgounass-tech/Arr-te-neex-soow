"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/i18n/client";
import { savePartnerAction, updatePolicyAction, updateSettingAction } from "@/app/(site)/admin/actions";

type Field = { key: string; label: string; type: "number" | "text" | "bool" | "select" | "percent"; options?: [string, string][]; hint?: string };
type Msg = { ok: boolean; text: string } | null;
const Note = ({ m }: { m: Msg }) => m ? <p role={m.ok ? "status" : "alert"} className={`rounded-xl px-3 py-2 text-sm font-semibold ${m.ok ? "bg-success-50 text-success" : "bg-danger-50 text-danger"}`}>{m.text}</p> : null;

export function SettingForm({ settingKey, title, hint, fields, initial }: {
  settingKey: "commission" | "deposit" | "booking" | "platform"; title: string; hint?: string; fields: Field[]; initial: Record<string, unknown>;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const [v, setV] = useState<Record<string, unknown>>(() => {
    const o: Record<string, unknown> = { ...initial };
    for (const f of fields) if (f.type === "percent") o[f.key] = String(Math.round(Number(initial[f.key] ?? 0) * 10000) / 100);
    return o;
  });
  const [msg, setMsg] = useState<Msg>(null);
  const [pending, start] = useTransition();
  return (
    <form className="card grid min-w-0 gap-4 p-5" onSubmit={(e) => { e.preventDefault(); setMsg(null); start(async () => {
      const out: Record<string, unknown> = { ...v };
      for (const f of fields) if (f.type === "percent") out[f.key] = Number(String(v[f.key]).replace(",", ".")) / 100;
      const r = await updateSettingAction(settingKey, out);
      setMsg(r.ok ? { ok: true, text: t("admin.saved") } : { ok: false, text: r.fields ? `${Object.keys(r.fields)[0]} : ${Object.values(r.fields)[0]}` : r.message });
      if (r.ok) router.refresh();
    }); }}>
      <div><h2 className="text-base font-bold">{title}</h2>{hint && <p className="mt-1 text-sm text-muted">{hint}</p>}</div>
      <div className="grid gap-3 sm:grid-cols-2">
        {fields.map((f) => f.type === "bool" ? (
          <label key={f.key} className="flex items-center gap-3 rounded-xl border border-line px-3 py-2.5 text-sm font-semibold sm:col-span-2">
            <input type="checkbox" className="h-5 w-5 accent-[var(--color-brand)]" checked={!!v[f.key]} onChange={(e) => setV({ ...v, [f.key]: e.target.checked })} /> {f.label}
          </label>
        ) : f.type === "select" ? (
          <label key={f.key}><span className="field-label">{f.label}</span>
            <select className="input" value={String(v[f.key] ?? "")} onChange={(e) => setV({ ...v, [f.key]: e.target.value })}>{f.options!.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        ) : (
          <label key={f.key}><span className="field-label">{f.label}</span>
            <input className="input" type={f.type === "text" ? "text" : "number"} step={f.type === "percent" ? "0.1" : "1"} inputMode={f.type === "text" ? undefined : "decimal"}
              value={String(v[f.key] ?? "")} onChange={(e) => setV({ ...v, [f.key]: e.target.value })} />
            {f.hint && <span className="mt-1 block text-xs text-muted">{f.hint}</span>}</label>
        ))}
      </div>
      <Note m={msg} />
      <button className="btn btn-dark justify-self-start" disabled={pending}>{t("admin.save")}</button>
    </form>
  );
}

export function PolicyForm({ slug, rules, active }: { slug: string; rules: { min_hours: number; refund_pct: number }[]; active: boolean }) {
  const { t } = useI18n();
  const router = useRouter();
  const [rs, setRs] = useState(rules.map((r) => ({ min_hours: String(r.min_hours), refund_pct: String(r.refund_pct) })));
  const [on, setOn] = useState(active);
  const [msg, setMsg] = useState<Msg>(null);
  const [pending, start] = useTransition();
  return (
    <form className="grid gap-3 rounded-2xl border border-line p-4" onSubmit={(e) => { e.preventDefault(); start(async () => {
      const r = await updatePolicyAction(slug, { rules: rs, active: on });
      setMsg(r.ok ? { ok: true, text: t("admin.saved") } : { ok: false, text: r.message });
      if (r.ok) router.refresh();
    }); }}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-bold">{t(`enums.policy.${slug}`)}</p>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-[var(--color-brand)]" checked={on} onChange={(e) => setOn(e.target.checked)} /> {t("adminSettings.policyActive")}</label>
      </div>
      {rs.map((r, i) => (
        <div key={i} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-end gap-2">
          <label><span className="field-label text-xs">{t("adminSettings.minHours")}</span><input type="number" min={0} className="input" value={r.min_hours} onChange={(e) => setRs(rs.map((x, k) => k === i ? { ...x, min_hours: e.target.value } : x))} /></label>
          <label><span className="field-label text-xs">{t("adminSettings.refundPct")}</span><input type="number" min={0} max={100} className="input" value={r.refund_pct} onChange={(e) => setRs(rs.map((x, k) => k === i ? { ...x, refund_pct: e.target.value } : x))} /></label>
          <button type="button" className="btn btn-ghost btn-sm" aria-label="×" disabled={rs.length <= 1} onClick={() => setRs(rs.filter((_, k) => k !== i))}>×</button>
        </div>
      ))}
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn-outline btn-sm" disabled={rs.length >= 6} onClick={() => setRs([...rs, { min_hours: "0", refund_pct: "0" }])}>{t("adminSettings.addRule")}</button>
        <button className="btn btn-dark btn-sm" disabled={pending}>{t("admin.save")}</button>
      </div>
      <Note m={msg} />
    </form>
  );
}

export function PartnerForm({ partner }: { partner?: { id: number; name: string; contract_reference: string | null; contract_confirmed: boolean; daily_premium: number; coverage_summary: string | null; active: boolean } }) {
  const { t } = useI18n();
  const router = useRouter();
  const [f, setF] = useState({
    name: partner?.name || "", contractReference: partner?.contract_reference || "", contractConfirmed: !!partner?.contract_confirmed,
    dailyPremium: String(partner?.daily_premium ?? 0), coverageSummary: partner?.coverage_summary || "", active: !!partner?.active,
  });
  const [msg, setMsg] = useState<Msg>(null);
  const [pending, start] = useTransition();
  return (
    <form className="grid gap-3 rounded-2xl border border-line p-4" onSubmit={(e) => { e.preventDefault(); start(async () => {
      const r = await savePartnerAction(partner?.id ?? null, f);
      setMsg(r.ok ? { ok: true, text: t("admin.saved") } : { ok: false, text: r.fields ? Object.values(r.fields)[0] : r.message });
      if (r.ok) { router.refresh(); if (!partner) setF({ ...f, name: "", contractReference: "", coverageSummary: "" }); }
    }); }}>
      <div className="grid gap-3 sm:grid-cols-2">
        <label><span className="field-label">{t("adminSettings.partnerName")}</span><input className="input" required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
        <label><span className="field-label">{t("adminSettings.contractRef")}</span><input className="input" value={f.contractReference} onChange={(e) => setF({ ...f, contractReference: e.target.value })} /></label>
        <label><span className="field-label">{t("adminSettings.dailyPremium")}</span><input type="number" min={0} className="input" value={f.dailyPremium} onChange={(e) => setF({ ...f, dailyPremium: e.target.value })} /></label>
        <label className="sm:col-span-2"><span className="field-label">{t("adminSettings.coverage")}</span><textarea className="input min-h-16" value={f.coverageSummary} onChange={(e) => setF({ ...f, coverageSummary: e.target.value })} /></label>
        <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" className="h-5 w-5 accent-[var(--color-brand)]" checked={f.contractConfirmed} onChange={(e) => setF({ ...f, contractConfirmed: e.target.checked })} /> {t("adminSettings.contractConfirmed")}</label>
        <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" className="h-5 w-5 accent-[var(--color-brand)]" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> {t("adminSettings.partnerActive")}</label>
      </div>
      <Note m={msg} />
      <button className="btn btn-dark btn-sm justify-self-start" disabled={pending}>{partner ? t("admin.save") : t("adminSettings.addPartner")}</button>
    </form>
  );
}
