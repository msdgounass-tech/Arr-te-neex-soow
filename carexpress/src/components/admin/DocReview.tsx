"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/i18n/client";
import { reviewDocumentAction } from "@/app/(site)/admin/actions";

export function DocReview({ id, expiresOn }: { id: string; expiresOn: string }) {
  const { t } = useI18n();
  const router = useRouter();
  const [f, setF] = useState({ documentNumber: "", issuedOn: "", expiresOn, reason: "" });
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const decide = (decision: "approved" | "rejected") => start(async () => {
    setMsg(null);
    const r = await reviewDocumentAction(id, { ...f, decision, reason: f.reason || undefined });
    if (!r.ok) return setMsg(r.fields ? Object.values(r.fields)[0] : r.message);
    router.refresh();
  });
  const on = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <div className="grid min-w-0 gap-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <label><span className="field-label">{t("adminDocs.number")}</span><input className="input" maxLength={60} value={f.documentNumber} onChange={on("documentNumber")} /></label>
        <label><span className="field-label">{t("adminDocs.issuedOn")}</span><input type="date" className="input" value={f.issuedOn} onChange={on("issuedOn")} /></label>
        <label><span className="field-label">{t("adminDocs.expiresOn")}</span><input type="date" className="input" value={f.expiresOn} onChange={on("expiresOn")} /></label>
      </div>
      <label><span className="field-label">{t("admin.reason")}</span><input className="input" maxLength={500} placeholder={t("adminDocs.rejectReasonPh")} value={f.reason} onChange={on("reason")} /></label>
      {msg && <p role="alert" className="text-sm font-semibold text-danger">{msg}</p>}
      <div className="flex flex-wrap gap-2">
        <button className="btn btn-primary btn-sm" disabled={pending} onClick={() => decide("approved")}>{t("adminDocs.approve")}</button>
        <button className="btn btn-outline btn-sm text-danger" disabled={pending || f.reason.trim().length < 3} onClick={() => decide("rejected")}>{t("adminDocs.reject")}</button>
      </div>
    </div>
  );
}
