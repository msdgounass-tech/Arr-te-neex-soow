"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { clsx } from "clsx";
import { useI18n } from "@/i18n/client";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { ProviderLogo } from "@/components/ui/PaymentLogos";
import { money } from "@/lib/format";
import { cancelBookingAction, incidentAction, openBookingConversationAction, reviewAction } from "@/app/(site)/compte/actions";
import { payAction } from "@/app/(site)/reserver/actions";

const err = (r: { ok: boolean; message?: string; fields?: Record<string, string> }) => (r.fields ? Object.values(r.fields)[0] : r.message) || "";

export function CancelButton({ bookingId, role, preview }: {
  bookingId: string; role: "client" | "owner";
  preview: { refund_pct: number; refund_amount: number; amount_paid_online: number; policy: string } | null;
}) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <>
      <button className="btn btn-outline btn-sm" onClick={() => setOpen(true)}><Icon name="xCircle" size={16} /> {t("bookingView.cancel")}</button>
      <Modal open={open} onClose={() => setOpen(false)} title={t("bookingView.cancelTitle")}>
        <div className="grid gap-4">
          {role === "owner" && <p className="rounded-xl bg-brand-50 p-3 text-sm font-semibold text-brand-700">{t("ownerBookings.cancelOwnerHint")}</p>}
          {preview && (
            <p className="rounded-xl bg-surface p-3 text-sm">
              {preview.amount_paid_online > 0
                ? t("bookingView.cancelPreview", { amount: money(preview.refund_amount, locale), pct: preview.refund_pct, policy: t(`enums.policy.${preview.policy}`) })
                : t("bookingView.cancelNothingPaid")}
            </p>
          )}
          <label><span className="field-label">{t("bookingView.cancelReason")}</span>
            <textarea className="input min-h-20" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} /></label>
          {msg && <p role="alert" className="text-sm font-semibold text-danger">{msg}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <button className="btn btn-ghost" onClick={() => setOpen(false)}>{t("bookingView.keep")}</button>
            <button className="btn btn-dark" disabled={pending || reason.trim().length < 3} onClick={() => start(async () => {
              const r = await cancelBookingAction(bookingId, reason, role);
              if (!r.ok) return setMsg(err(r));
              setOpen(false); router.refresh();
            })}>{t("bookingView.cancelConfirm")}</button>
          </div>
        </div>
      </Modal>
    </>
  );
}

export function PayButton({ bookingId, kind, amount, providers }: { bookingId: string; kind: "full" | "deposit" | "balance"; amount: number; providers: string[] }) {
  const { t, locale } = useI18n();
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!providers.length) return null;
  return (
    <>
      <button className="btn btn-primary btn-sm" onClick={() => setOpen(true)}><Icon name="wallet" size={16} /> {kind === "balance" ? t("booking.payBalance", { amount: money(amount, locale) }) : t("booking.payNow", { amount: money(amount, locale) })}</button>
      <Modal open={open} onClose={() => setOpen(false)} title={t("booking.provider")}>
        <div className="grid gap-2">
          {providers.map((p) => (
            <button key={p} className="btn btn-outline justify-between" disabled={pending} onClick={() => start(async () => {
              setMsg(null);
              const r = await payAction(bookingId, p, kind);
              if (r.ok && r.data) window.location.assign(r.data.url); else if (!r.ok) setMsg(err(r));
            })}><ProviderLogo provider={p} /> <Icon name="arrowRight" size={16} /></button>
          ))}
          {msg && <p role="alert" className="text-sm font-semibold text-danger">{msg}</p>}
        </div>
      </Modal>
    </>
  );
}

export function MessageButton({ bookingId, label }: { bookingId: string; label: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <>
      <button className="btn btn-outline btn-sm" disabled={pending} onClick={() => start(async () => {
        const r = await openBookingConversationAction(bookingId);
        if (r.ok) router.push(`/compte/messages/${r.data}`); else setMsg(err(r));
      })}><Icon name="chat" size={16} /> {label}</button>
      {msg && <span role="alert" className="text-sm text-danger">{msg}</span>}
    </>
  );
}

export function ReviewForm({ bookingId }: { bookingId: string }) {
  const { t } = useI18n();
  const router = useRouter();
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <form className="card grid gap-4 p-5" onSubmit={(e) => { e.preventDefault(); start(async () => {
      const r = await reviewAction(bookingId, { rating, comment });
      if (!r.ok) return setMsg(err(r));
      router.refresh();
    }); }}>
      <h2 className="text-base font-bold">{t("bookingView.reviewTitle")}</h2>
      <div role="radiogroup" aria-label={t("bookingView.reviewRating")} className="flex gap-1">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={`${n}/5`} onClick={() => setRating(n)}
            className={clsx("grid h-11 w-11 place-items-center rounded-xl transition", n <= rating ? "bg-brand-50 text-brand" : "bg-surface text-subtle")}>
            <Icon name="star" size={22} />
          </button>
        ))}
      </div>
      <label><span className="field-label">{t("bookingView.reviewComment")}</span>
        <textarea className="input min-h-24" maxLength={2000} value={comment} onChange={(e) => setComment(e.target.value)} /></label>
      {msg && <p role="alert" className="text-sm font-semibold text-danger">{msg}</p>}
      <button className="btn btn-dark justify-self-start" disabled={pending || rating === 0}>{t("bookingView.reviewSend")}</button>
    </form>
  );
}

const INCIDENTS = ["damage", "accident", "breakdown", "theft", "fine", "other"] as const;
export function IncidentButton({ bookingId }: { bookingId: string }) {
  const { t } = useI18n();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <>
      <button className="btn btn-outline btn-sm" onClick={() => { setOpen(true); setDone(false); }}><Icon name="alert" size={16} /> {t("bookingView.incident")}</button>
      <Modal open={open} onClose={() => setOpen(false)} title={t("bookingView.incidentTitle")}>
        {done ? <p className="rounded-xl bg-success-50 p-3 text-sm font-semibold text-success">{t("bookingView.incidentDone")}</p> : (
          <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); start(async () => {
            const r = await incidentAction(bookingId, fd);
            if (!r.ok) return setMsg(err(r));
            setDone(true); router.refresh();
          }); }}>
            <label><span className="field-label">{t("bookingView.incidentType")}</span>
              <select name="type" className="input">{INCIDENTS.map((i) => <option key={i} value={i}>{t(`enums.incidentType.${i}`)}</option>)}</select></label>
            <label><span className="field-label">{t("bookingView.incidentDescription")}</span>
              <textarea name="description" className="input min-h-24" required minLength={10} maxLength={5000} /></label>
            <label><span className="field-label">{t("bookingView.incidentPhotos")}</span>
              <input name="photos" type="file" accept="image/jpeg,image/png,image/webp" multiple className="input" /></label>
            {msg && <p role="alert" className="text-sm font-semibold text-danger">{msg}</p>}
            <button className="btn btn-dark" disabled={pending}>{t("bookingView.incidentSend")}</button>
          </form>
        )}
      </Modal>
    </>
  );
}
