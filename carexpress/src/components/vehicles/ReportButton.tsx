"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useI18n } from "@/i18n/client";
import { Icon } from "@/components/ui/Icon";
import { reportAction } from "@/app/actions";

const REASONS = ["fraud", "misleading", "inappropriate", "safety", "spam", "other"] as const;

export function ReportButton({ targetType, targetId, loggedIn, label }: { targetType: "vehicle" | "user" | "review"; targetId: string; loggedIn: boolean; label: string }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<string>("misleading");
  const [details, setDetails] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  return (
    <>
      <button type="button" onClick={() => { setOpen(true); setMsg(null); }} className="inline-flex items-center gap-1.5 text-sm font-semibold text-muted underline-offset-4 hover:text-ink hover:underline">
        <Icon name="flag" size={15} /> {label}
      </button>
      {open && (
        <div className="fixed inset-0 z-50 grid place-items-end bg-ink/50 p-0 sm:place-items-center sm:p-4" role="dialog" aria-modal="true" aria-labelledby="report-title" onClick={(e) => e.target === e.currentTarget && setOpen(false)}>
          <div className="w-full max-w-md rounded-t-[26px] bg-white p-6 sm:rounded-[26px]">
            <div className="mb-4 flex items-center justify-between">
              <h2 id="report-title" className="text-lg font-bold">{t("vehicle.reportTitle")}</h2>
              <button className="grid h-9 w-9 place-items-center rounded-full hover:bg-surface" onClick={() => setOpen(false)} aria-label={t("common.close")}><Icon name="x" size={18} /></button>
            </div>
            {!loggedIn ? (
              <div className="grid gap-4"><p className="text-sm text-muted">{t("vehicle.reportLogin")}</p><Link href="/connexion" className="btn btn-primary">{t("nav.login")}</Link></div>
            ) : msg?.ok ? (
              <p className="rounded-xl bg-success-50 px-3 py-3 text-sm font-semibold text-success">{msg.text}</p>
            ) : (
              <form className="grid gap-4" onSubmit={(e) => {
                e.preventDefault();
                start(async () => {
                  const r = await reportAction({ targetType, targetId, reason, details: details || undefined });
                  setMsg(r.ok ? { ok: true, text: t("vehicle.reportSent") } : { ok: false, text: r.message });
                });
              }}>
                <label><span className="field-label">{t("vehicle.reportReason")}</span>
                  <select className="input" value={reason} onChange={(e) => setReason(e.target.value)}>
                    {REASONS.map((r) => <option key={r} value={r}>{t(`enums.reportReason.${r}`)}</option>)}
                  </select>
                </label>
                <label><span className="field-label">{t("vehicle.reportDetails")}</span>
                  <textarea className="input min-h-24" maxLength={2000} value={details} onChange={(e) => setDetails(e.target.value)} />
                </label>
                {msg && !msg.ok && <p className="text-sm font-semibold text-danger" role="alert">{msg.text}</p>}
                <button className="btn btn-dark" disabled={pending}>{pending ? t("common.sending") : t("common.send")}</button>
              </form>
            )}
          </div>
        </div>
      )}
    </>
  );
}
