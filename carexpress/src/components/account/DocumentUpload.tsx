"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/i18n/client";
import { uploadDocumentAction, deleteDocumentAction } from "@/app/(site)/compte/actions";

export function DocumentUpload({ types }: { types: string[] }) {
  const { t } = useI18n();
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const [type, setType] = useState(types[0]);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  return (
    <form ref={form} className="card grid gap-4 p-5" onSubmit={(e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      start(async () => {
        const r = await uploadDocumentAction(fd);
        if (!r.ok) return setMsg({ ok: false, text: r.fields ? Object.values(r.fields)[0] : r.message });
        setMsg({ ok: true, text: t("documentsPage.sent") }); form.current?.reset(); router.refresh();
      });
    }}>
      <h2 className="text-base font-bold">{t("documentsPage.upload")}</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <label><span className="field-label">{t("documentsPage.type")}</span>
          <select name="type" className="input" value={type} onChange={(e) => setType(e.target.value)}>
            {types.map((d) => <option key={d} value={d}>{t(`enums.docType.${d}`)}</option>)}
          </select></label>
        <label><span className="field-label">{t("documentsPage.expiresOn")}</span><input name="expiresOn" type="date" className="input" /></label>
        {type === "driver_license" && (
          <label className="sm:col-span-2"><span className="field-label">{t("documentsPage.issuedOn")}</span><input name="issuedOn" type="date" className="input" required />
            <span className="mt-1 block text-xs text-muted">{t("documentsPage.issuedHint")}</span></label>
        )}
        <label className="sm:col-span-2"><span className="field-label">{t("documentsPage.file")}</span>
          <input name="file" type="file" required accept="image/jpeg,image/png,image/webp,application/pdf" className="input file:mr-3 file:rounded-lg file:border-0 file:bg-surface file:px-3 file:py-1.5 file:font-semibold" /></label>
      </div>
      {msg && <p role={msg.ok ? "status" : "alert"} className={`rounded-xl px-3 py-2.5 text-sm font-semibold ${msg.ok ? "bg-success-50 text-success" : "bg-danger-50 text-danger"}`}>{msg.text}</p>}
      <button className="btn btn-dark justify-self-start" disabled={pending}>{pending ? t("common.sending") : t("documentsPage.send")}</button>
    </form>
  );
}

export function DeleteDocument({ id }: { id: string }) {
  const { t } = useI18n();
  const router = useRouter();
  const [pending, start] = useTransition();
  return <button className="text-sm font-semibold text-danger hover:underline" disabled={pending} onClick={() => start(async () => { await deleteDocumentAction(id); router.refresh(); })}>{t("documentsPage.delete")}</button>;
}
