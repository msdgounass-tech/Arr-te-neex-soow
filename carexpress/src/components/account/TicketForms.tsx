"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/i18n/client";
import { createTicketAction, ticketReplyAction } from "@/app/(site)/compte/actions";

const CATEGORIES = ["general", "booking", "payment", "payout", "account", "vehicle", "dispute", "incident"] as const;

export function NewTicketForm({ bookings, defaultBooking }: { bookings: { id: string; reference: string }[]; defaultBooking?: string }) {
  const { t } = useI18n();
  const router = useRouter();
  const [f, setF] = useState({ category: defaultBooking ? "booking" : "general", subject: "", body: "", bookingId: defaultBooking || "" });
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <form className="card grid gap-4 p-5" onSubmit={(e) => { e.preventDefault(); start(async () => {
      const r = await createTicketAction(f);
      if (!r.ok) return setErr(r.fields ? Object.values(r.fields)[0] : r.message);
      router.push(`/compte/assistance/${r.data}`);
    }); }}>
      <h2 className="text-base font-bold">{t("supportPage.newTicket")}</h2>
      <label><span className="field-label">{t("supportPage.category")}</span>
        <select className="input" value={f.category} onChange={set("category")}>{CATEGORIES.map((c) => <option key={c} value={c}>{t(`enums.ticketCategory.${c}`)}</option>)}</select></label>
      {bookings.length > 0 && (
        <label><span className="field-label">{t("supportPage.booking")}</span>
          <select className="input" value={f.bookingId} onChange={set("bookingId")}><option value="">{t("supportPage.none")}</option>{bookings.map((b) => <option key={b.id} value={b.id}>{b.reference}</option>)}</select></label>
      )}
      <label><span className="field-label">{t("supportPage.subject")}</span><input className="input" value={f.subject} onChange={set("subject")} required minLength={4} maxLength={160} /></label>
      <label><span className="field-label">{t("supportPage.message")}</span><textarea className="input min-h-28" value={f.body} onChange={set("body")} required minLength={10} maxLength={5000} /></label>
      {err && <p role="alert" className="text-sm font-semibold text-danger">{err}</p>}
      <button className="btn btn-dark justify-self-start" disabled={pending}>{t("supportPage.send")}</button>
    </form>
  );
}

export function TicketReply({ ticketId, action }: { ticketId: string; action?: (id: string, body: string) => Promise<{ ok: boolean; message?: string }> }) {
  const { t } = useI18n();
  const router = useRouter();
  const [body, setBody] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); start(async () => {
      const r = await (action || ticketReplyAction)(ticketId, body);
      if (!r.ok) return setErr(r.message || "");
      setBody(""); setErr(null); router.refresh();
    }); }}>
      <textarea aria-label={t("supportPage.reply")} className="input min-h-24" value={body} onChange={(e) => setBody(e.target.value)} required maxLength={5000} />
      {err && <p role="alert" className="text-sm font-semibold text-danger">{err}</p>}
      <button className="btn btn-dark justify-self-start" disabled={pending || !body.trim()}>{t("supportPage.reply")}</button>
    </form>
  );
}
