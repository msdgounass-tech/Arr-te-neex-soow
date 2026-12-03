"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/i18n/client";
import { Icon } from "@/components/ui/Icon";
import { sendMessageAction } from "@/app/(site)/compte/actions";

export function MessageComposer({ conversationId }: { conversationId: string }) {
  const { t } = useI18n();
  const router = useRouter();
  const [body, setBody] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const ref = useRef<HTMLTextAreaElement>(null);
  // Nouveaux messages : rafraîchissement périodique tant que la page est visible
  useEffect(() => {
    const id = setInterval(() => { if (document.visibilityState === "visible") router.refresh(); }, 8000);
    return () => clearInterval(id);
  }, [router]);
  const send = () => {
    if (!body.trim()) return;
    start(async () => {
      const r = await sendMessageAction(conversationId, body);
      if (!r.ok) return setErr(r.message);
      setBody(""); setErr(null); router.refresh(); ref.current?.focus();
    });
  };
  return (
    <form className="border-t border-line p-3" onSubmit={(e) => { e.preventDefault(); send(); }}>
      {err && <p role="alert" className="mb-2 text-sm font-semibold text-danger">{err}</p>}
      <div className="flex items-end gap-2">
        <textarea ref={ref} aria-label={t("messagesPage.placeholder")} placeholder={t("messagesPage.placeholder")} rows={1} maxLength={4000}
          className="input max-h-40 min-h-[48px] flex-1 resize-none" value={body} onChange={(e) => setBody(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }} />
        <button className="btn btn-primary h-12 w-12 shrink-0 !p-0" disabled={pending || !body.trim()} aria-label={t("messagesPage.send")}><Icon name="arrowRight" size={20} /></button>
      </div>
    </form>
  );
}
