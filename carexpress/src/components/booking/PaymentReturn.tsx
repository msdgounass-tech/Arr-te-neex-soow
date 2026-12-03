"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { clsx } from "clsx";
import { useI18n } from "@/i18n/client";
import { Icon } from "@/components/ui/Icon";
import { ProviderLogo } from "@/components/ui/PaymentLogos";
import { payAction, refreshPaymentAction } from "@/app/(site)/reserver/actions";

type State = "pending" | "success" | "failed" | "expired";

export function PaymentReturn({ bookingId, reference, state, canRetry, providers, holdExpiresAt, payKind }: {
  bookingId: string; reference: string; state: State; canRetry: boolean; providers: string[]; holdExpiresAt: string | null; payKind: "full" | "deposit";
}) {
  const { t } = useI18n();
  const router = useRouter();
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [left, setLeft] = useState<number | null>(null);

  // Tant que le paiement est en attente : on interroge le serveur (qui relit l'état chez le prestataire).
  useEffect(() => {
    if (state !== "pending") return;
    let n = 0;
    const id = setInterval(async () => {
      n++;
      await refreshPaymentAction(bookingId);
      router.refresh();
      if (n > 60) clearInterval(id);
    }, 4000);
    return () => clearInterval(id);
  }, [state, bookingId, router]);

  useEffect(() => {
    if (!holdExpiresAt) return;
    const tick = () => setLeft(Math.max(0, Math.floor((Date.parse(holdExpiresAt) - Date.now()) / 1000)));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [holdExpiresAt]);

  const view = {
    pending: { icon: "clock", cls: "bg-brand-50 text-brand", text: t("booking.returnPending") },
    success: { icon: "checkCircle", cls: "bg-success-50 text-success", text: t("booking.returnSuccess") },
    failed: { icon: "xCircle", cls: "bg-danger-50 text-danger", text: t("booking.returnFailed") },
    expired: { icon: "alert", cls: "bg-surface text-muted", text: t("booking.returnExpired") },
  }[state];

  return (
    <div className="card p-8 text-center" aria-live="polite">
      <span className={clsx("mx-auto grid h-16 w-16 place-items-center rounded-full", view.cls)}><Icon name={view.icon} size={30} className={state === "pending" ? "animate-pulse" : ""} /></span>
      <h1 className="mt-5 text-2xl font-extrabold">{t("booking.returnTitle")}</h1>
      <p className="mt-1 text-sm font-semibold text-subtle">{reference}</p>
      <p className="mt-4 text-ink/85">{view.text}</p>
      {left !== null && state !== "success" && canRetry && (
        <p className="mt-3 text-sm font-semibold text-muted">{t("booking.timeLeft", { time: `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}` })}</p>
      )}
      {state === "failed" && canRetry && providers.length > 0 && (
        <div className="mt-6 grid gap-2">
          {providers.map((p) => (
            <button key={p} className="btn btn-outline justify-between" disabled={pending} onClick={() => start(async () => {
              setErr(null);
              const r = await payAction(bookingId, p, payKind);
              if (r.ok && r.data) window.location.assign(r.data.url);
              else if (!r.ok) setErr(r.message);
            })}>
              <ProviderLogo provider={p} /> <Icon name="arrowRight" size={16} />
            </button>
          ))}
        </div>
      )}
      {err && <p role="alert" className="mt-4 text-sm font-semibold text-danger">{err}</p>}
    </div>
  );
}
