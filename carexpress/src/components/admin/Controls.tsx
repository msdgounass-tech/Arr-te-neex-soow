"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { clsx } from "clsx";
import { useI18n } from "@/i18n/client";
import { Modal } from "@/components/ui/Modal";

type Result = { ok: boolean; message?: string; fields?: Record<string, string> } | undefined;

function errText(r: Result, t: (k: string) => string) {
  if (!r) return "";
  const miss = r.fields?._missing?.split(",").map((m) => t(`enums.missing.${m}`)).join(", ");
  if (miss) return `${r.message} ${miss}`;
  return (r.fields ? Object.values(r.fields)[0] : r.message) || "";
}

/** Bouton qui exécute une action serveur (liée côté serveur) puis rafraîchit la page. */
export function ActButton({ action, label, className = "btn btn-outline btn-sm", confirmText }: {
  action: () => Promise<Result>; label: string; className?: string; confirmText?: string;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <span className="inline-flex flex-col">
      <button type="button" className={className} disabled={pending} onClick={() => {
        if (confirmText && !window.confirm(confirmText)) return;
        setMsg(null);
        start(async () => { const r = await action(); if (r && !r.ok) setMsg(errText(r, t)); else router.refresh(); });
      }}>{pending ? t("common.loading") : label}</button>
      {msg && <span role="alert" className="mt-1 max-w-xs text-xs font-semibold text-danger">{msg}</span>}
    </span>
  );
}

/** Bouton ouvrant une fenêtre avec un motif obligatoire (refus, suspension, annulation…). */
export function ReasonButton({ action, label, title, hint, placeholder, className = "btn btn-outline btn-sm", confirmLabel, extra }: {
  action: (reason: string, extra: string) => Promise<Result>; label: string; title?: string; hint?: string; placeholder?: string;
  className?: string; confirmLabel?: string; extra?: { label: string; type?: string };
}) {
  const { t } = useI18n();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [extraVal, setExtraVal] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>{label}</button>
      <Modal open={open} onClose={() => setOpen(false)} title={title || label}>
        <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); setMsg(null); start(async () => {
          const r = await action(reason, extraVal);
          if (r && !r.ok) return setMsg(errText(r, t));
          setOpen(false); setReason(""); setExtraVal(""); router.refresh();
        }); }}>
          {hint && <p className="text-sm text-muted">{hint}</p>}
          <label><span className="field-label">{t("admin.reason")}</span>
            <textarea className="input min-h-20" required minLength={3} maxLength={500} placeholder={placeholder} value={reason} onChange={(e) => setReason(e.target.value)} /></label>
          {extra && <label><span className="field-label">{extra.label}</span><input className="input" type={extra.type || "text"} value={extraVal} onChange={(e) => setExtraVal(e.target.value)} /></label>}
          {msg && <p role="alert" className="text-sm font-semibold text-danger">{msg}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className="btn btn-ghost" onClick={() => setOpen(false)}>{t("common.cancel")}</button>
            <button className="btn btn-dark" disabled={pending || reason.trim().length < 3}>{confirmLabel || t("admin.confirm")}</button>
          </div>
        </form>
      </Modal>
    </>
  );
}

/** Mini-formulaire en ligne : un champ texte + bouton (référence de remboursement, nombre de jours…). */
export function InlineInput({ action, label, buttonLabel, type = "text", placeholder, required = true, className, buttonClass = "btn btn-dark btn-sm" }: {
  action: (value: string) => Promise<Result>; label: string; buttonLabel: string; type?: string; placeholder?: string; required?: boolean;
  className?: string; buttonClass?: string;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const [v, setV] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <form className={clsx("grid gap-1", className)} onSubmit={(e) => { e.preventDefault(); setMsg(null); start(async () => {
      const r = await action(v);
      if (r && !r.ok) return setMsg(errText(r, t));
      setV(""); router.refresh();
    }); }}>
      <div className="flex flex-wrap items-end gap-2">
        <label className="min-w-0 flex-1"><span className="field-label">{label}</span>
          <input className="input" type={type} required={required} placeholder={placeholder} value={v} onChange={(e) => setV(e.target.value)} /></label>
        <button className={buttonClass} disabled={pending}>{buttonLabel}</button>
      </div>
      {msg && <span role="alert" className="text-xs font-semibold text-danger">{msg}</span>}
    </form>
  );
}

/** Sélecteur de statut + note facultative. */
export function StatusForm({ action, options, value, withNote, noteLabel, initialNote, buttonLabel }: {
  action: (status: string, note: string) => Promise<Result>; options: [string, string][]; value: string;
  withNote?: boolean; noteLabel?: string; initialNote?: string | null; buttonLabel: string;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const [s, setS] = useState(value);
  const [note, setNote] = useState(initialNote || "");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  return (
    <form className="grid gap-2" onSubmit={(e) => { e.preventDefault(); start(async () => {
      const r = await action(s, note);
      if (r && !r.ok) return setMsg({ ok: false, text: errText(r, t) });
      setMsg({ ok: true, text: t("admin.saved") }); router.refresh();
    }); }}>
      {withNote && <label><span className="field-label">{noteLabel}</span><textarea className="input min-h-16" maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} /></label>}
      <div className="flex flex-wrap items-center gap-2">
        <select className="input w-auto" aria-label={t("admin.status")} value={s} onChange={(e) => setS(e.target.value)}>{options.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <button className="btn btn-dark btn-sm" disabled={pending}>{buttonLabel}</button>
        {msg && <span role={msg.ok ? "status" : "alert"} className={clsx("text-xs font-semibold", msg.ok ? "text-success" : "text-danger")}>{msg.text}</span>}
      </div>
    </form>
  );
}
