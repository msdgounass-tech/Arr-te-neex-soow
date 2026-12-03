"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/i18n/client";
import { replyReviewAction } from "@/app/(site)/proprietaire/actions";

export function ReviewReply({ reviewId, initial }: { reviewId: string; initial: string | null }) {
  const { t } = useI18n();
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(initial || "");
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (initial && !editing) {
    return (
      <div className="mt-4 rounded-xl bg-surface p-3 text-sm">
        <p className="text-xs font-bold uppercase tracking-wider text-subtle">{t("reviewsPage.yourReply")}</p>
        <p className="mt-1 whitespace-pre-line">{initial}</p>
        <button className="mt-2 text-sm font-semibold text-brand-700 hover:underline" onClick={() => setEditing(true)}>{t("reviewsPage.edit")}</button>
      </div>
    );
  }
  if (!editing) return <button className="btn btn-outline btn-sm mt-4" onClick={() => setEditing(true)}>{t("reviewsPage.reply")}</button>;
  return (
    <form className="mt-4 grid gap-2" onSubmit={(e) => { e.preventDefault(); start(async () => {
      const r = await replyReviewAction(reviewId, text);
      if (!r.ok) return setMsg(r.fields ? Object.values(r.fields)[0] : r.message);
      setEditing(false); router.refresh();
    }); }}>
      <label><span className="field-label">{t("reviewsPage.yourReply")}</span>
        <textarea className="input min-h-20" maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} /></label>
      {msg && <p role="alert" className="text-sm font-semibold text-danger">{msg}</p>}
      <div className="flex gap-2">
        <button className="btn btn-dark btn-sm" disabled={pending || text.trim().length < 2}>{t("reviewsPage.send")}</button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(false)}>{t("common.cancel")}</button>
      </div>
    </form>
  );
}
