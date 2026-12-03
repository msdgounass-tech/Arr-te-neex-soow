"use client";

import { useState, useTransition } from "react";
import { clsx } from "clsx";
import { useI18n } from "@/i18n/client";
import { Icon } from "@/components/ui/Icon";
import { ProviderLogo } from "@/components/ui/PaymentLogos";
import { money } from "@/lib/format";
import { createBookingAction } from "@/app/(site)/reserver/actions";
import type { Quote } from "@/server/services/bookings";

type Plan = "full" | "deposit" | "cash";
type Provider = "wave" | "orange_money" | "card";

export function CheckoutForm({ base, quotes, providers, cashEnabled, holdMinutes, delivery }: {
  base: { vehicleId: string; start: string; end: string; withDriver: boolean; handover: string; deliveryZoneId: number | null };
  quotes: Partial<Record<Plan, Quote>>;
  providers: { id: Provider; enabled: boolean }[];
  cashEnabled: boolean;
  holdMinutes: number;
  delivery: boolean;
}) {
  const { t, locale } = useI18n();
  const anyOnline = providers.some((p) => p.enabled);
  const plans = (Object.keys(quotes) as Plan[]).filter((p) => p === "cash" ? cashEnabled : anyOnline);
  const [plan, setPlan] = useState<Plan | null>(plans[0] ?? null);
  const [provider, setProvider] = useState<Provider | null>(providers.find((p) => p.enabled)?.id ?? null);
  const [address, setAddress] = useState("");
  const [gps, setGps] = useState<{ lat: number; lng: number } | null>(null);
  const [gpsMsg, setGpsMsg] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [accept, setAccept] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [redirecting, setRedirecting] = useState(false);

  if (!plan) return <div className="card p-6 text-muted">{t("booking.nothingAvailable")}</div>;
  const q = quotes[plan]!;
  const due = q.amount_due_now;

  const submit = () => {
    setErr(null);
    start(async () => {
      const r = await createBookingAction({
        ...base, plan, provider: plan === "cash" ? "cash" : provider, acceptTerms: accept, note: note || null,
        deliveryAddress: delivery ? address : null, deliveryLat: gps?.lat ?? null, deliveryLng: gps?.lng ?? null,
      });
      if (!r) return;
      if (!r.ok) { setErr(r.message); return; }
      if (r.data?.url) { setRedirecting(true); window.location.assign(r.data.url); }
    });
  };

  return (
    <form className="grid gap-6" onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <section className="card p-5 sm:p-6">
        <h2 className="text-lg font-bold">{t("booking.plan")}</h2>
        {!anyOnline && <p className="mt-2 rounded-xl bg-surface px-3 py-2.5 text-sm text-muted">{t("booking.noOnlineProvider")}</p>}
        <div className="mt-4 grid gap-3" role="radiogroup" aria-label={t("booking.plan")}>
          {plans.map((p) => {
            const pq = quotes[p]!;
            const hint = p === "full" ? t("booking.planFullHint", { amount: money(pq.total_amount, locale) })
              : p === "deposit" ? t("booking.planDepositHint", { amount: money(pq.deposit_amount, locale), balance: money(pq.balance_after_deposit, locale) })
              : t("booking.planCashHint", { amount: money(pq.total_amount, locale) });
            return (
              <button key={p} type="button" role="radio" aria-checked={plan === p} onClick={() => setPlan(p)}
                className={clsx("flex items-start gap-3 rounded-2xl border-2 p-4 text-left transition", plan === p ? "border-brand bg-brand-50/60" : "border-line hover:border-ink/25")}>
                <span className={clsx("mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full border-2", plan === p ? "border-brand" : "border-line")}>{plan === p && <span className="h-2.5 w-2.5 rounded-full bg-brand" />}</span>
                <span>
                  <span className="block font-bold text-ink">{t(`booking.plan${p === "full" ? "Full" : p === "deposit" ? "Deposit" : "Cash"}`)}</span>
                  <span className="mt-0.5 block text-sm text-muted">{hint}</span>
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {plan !== "cash" && (
        <section className="card p-5 sm:p-6">
          <h2 className="text-lg font-bold">{t("booking.provider")}</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-3" role="radiogroup" aria-label={t("booking.provider")}>
            {providers.map((p) => (
              <button key={p.id} type="button" role="radio" aria-checked={provider === p.id} disabled={!p.enabled} onClick={() => setProvider(p.id)}
                className={clsx("flex flex-col items-start gap-2 rounded-2xl border-2 p-4 text-left transition disabled:cursor-not-allowed disabled:opacity-50",
                  provider === p.id ? "border-brand bg-brand-50/60" : "border-line hover:border-ink/25")}>
                <ProviderLogo provider={p.id} />
                <span className="text-sm font-bold text-ink">{t(`booking.${p.id}`)}</span>
                {!p.enabled && <span className="text-xs font-semibold text-muted">{t("booking.providerUnavailable")}</span>}
              </button>
            ))}
          </div>
        </section>
      )}

      {delivery && (
        <section className="card grid gap-3 p-5 sm:p-6">
          <label><span className="field-label">{t("booking.deliveryAddress")}</span>
            <textarea className="input min-h-20" required maxLength={300} placeholder={t("booking.deliveryAddressPh")} value={address} onChange={(e) => setAddress(e.target.value)} /></label>
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" className="btn btn-outline btn-sm" onClick={() => {
              if (!navigator.geolocation) return setGpsMsg(t("booking.gpsDenied"));
              navigator.geolocation.getCurrentPosition(
                (pos) => { setGps({ lat: pos.coords.latitude, lng: pos.coords.longitude }); setGpsMsg(t("booking.positionShared")); },
                () => setGpsMsg(t("booking.gpsDenied")), { enableHighAccuracy: true, timeout: 10000 });
            }}><Icon name="locate" size={16} /> {t("booking.shareGps")}</button>
            {gpsMsg && <span className={clsx("text-sm font-semibold", gps ? "text-success" : "text-muted")}>{gpsMsg}</span>}
          </div>
        </section>
      )}

      <section className="card grid gap-4 p-5 sm:p-6">
        <label><span className="field-label">{t("booking.note")}</span>
          <textarea className="input min-h-20" maxLength={1000} placeholder={t("booking.notePh")} value={note} onChange={(e) => setNote(e.target.value)} /></label>
        <label className="flex items-start gap-3 text-sm text-ink">
          <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--color-brand)]" checked={accept} onChange={(e) => setAccept(e.target.checked)} />
          <span>{t("booking.acceptTerms")} <a href="#conditions-location" className="font-semibold underline">{t("booking.readConditions")}</a></span>
        </label>
        <dl className="grid gap-1 rounded-xl bg-surface p-4 text-sm">
          <div className="flex justify-between gap-3"><dt className="font-semibold">{plan === "cash" ? t("bookingView.remainingCash") : t("booking.dueNow")}</dt><dd className="font-display text-lg font-extrabold">{money(plan === "cash" ? q.total_amount : due, locale)}</dd></div>
          {plan !== "cash" && q.total_amount - due > 0 && <div className="flex justify-between text-muted"><dt>{t("booking.dueLater")}</dt><dd className="font-semibold">{money(q.total_amount - due, locale)}</dd></div>}
        </dl>
        {plan === "cash" ? <p className="text-sm text-muted">{t("booking.cashNote")}</p> : <p className="text-sm text-muted">{t("booking.holdInfo", { minutes: holdMinutes })}</p>}
        {err && <p role="alert" className="rounded-xl bg-danger-50 px-4 py-3 text-sm font-semibold text-danger">{err}</p>}
        <button className="btn btn-primary btn-lg" disabled={pending || redirecting || !accept || (plan !== "cash" && !provider) || (delivery && !address.trim())}>
          {redirecting ? t("booking.redirecting") : pending ? t("common.loading") : plan === "cash" ? t("booking.confirmCash") : t("booking.confirmAndPay", { amount: money(due, locale) })}
        </button>
      </section>
    </form>
  );
}
