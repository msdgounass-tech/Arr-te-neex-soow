"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { clsx } from "clsx";
import { useI18n } from "@/i18n/client";
import { Icon } from "@/components/ui/Icon";
import { fromLocalInput, money } from "@/lib/format";
import type { Quote } from "@/server/services/bookings";

type Props = {
  vehicleId: string;
  offersSelf: boolean;
  offersDriver: boolean;
  priceSelf: number | null;
  priceDriver: number | null;
  pickup: boolean;
  delivery: boolean;
  zones: { id: number; label: string; fee: number }[];
  loggedIn: boolean;
  isOwnVehicle: boolean;
  bookable: boolean;
  initial: { start?: string; end?: string; mode?: string };
};

export function useQuote(body: Record<string, unknown> | null) {
  const [state, setState] = useState<{ loading: boolean; quote: Quote | null; available: boolean; error: string | null }>({ loading: false, quote: null, available: true, error: null });
  const key = body ? JSON.stringify(body) : null;
  useEffect(() => {
    if (!key) { setState({ loading: false, quote: null, available: true, error: null }); return; }
    const ctrl = new AbortController();
    setState((s) => ({ ...s, loading: true }));
    const id = setTimeout(async () => {
      try {
        const res = await fetch("/api/v1/quote", { method: "POST", headers: { "Content-Type": "application/json" }, body: key, signal: ctrl.signal });
        const json = await res.json();
        if (!res.ok) setState({ loading: false, quote: null, available: true, error: json.error?.message || "Erreur" });
        else setState({ loading: false, quote: json.data.quote, available: json.data.available, error: null });
      } catch (e) {
        if ((e as Error).name !== "AbortError") setState({ loading: false, quote: null, available: true, error: "Erreur réseau" });
      }
    }, 250);
    return () => { clearTimeout(id); ctrl.abort(); };
  }, [key]);
  return state;
}

export function BookingWidget(p: Props) {
  const { t, locale } = useI18n();
  const [withDriver, setWithDriver] = useState(p.initial.mode === "self" ? false : p.initial.mode === "driver" ? true : !p.offersSelf);
  const [start, setStart] = useState(p.initial.start?.slice(0, 16) ?? "");
  const [end, setEnd] = useState(p.initial.end?.slice(0, 16) ?? "");
  const [handover, setHandover] = useState<"pickup" | "delivery">(p.pickup ? "pickup" : "delivery");
  const [zone, setZone] = useState<string>("");
  const s = fromLocalInput(start), e = fromLocalInput(end);
  const body = useMemo(
    () => (s && e && (handover === "pickup" || zone) ? { vehicleId: p.vehicleId, start: s, end: e, withDriver, handover, deliveryZoneId: handover === "delivery" ? Number(zone) : null, plan: "full" } : null),
    [s, e, withDriver, handover, zone, p.vehicleId],
  );
  const { quote, available, error, loading } = useQuote(body);
  const minStart = new Date(Date.now() + 2 * 3600_000).toISOString().slice(0, 16);
  const price = withDriver ? p.priceDriver : p.priceSelf;
  const q = new URLSearchParams({ start: s || "", end: e || "", mode: withDriver ? "driver" : "self", handover, ...(handover === "delivery" && zone ? { zone } : {}) });
  const target = `/reserver/${p.vehicleId}?${q}`;
  const canBook = !!quote && available && !error && p.bookable && !p.isOwnVehicle;

  return (
    <div className="card overflow-hidden shadow-card">
      <div className="border-b border-line bg-surface/60 px-5 py-4">
        <p className="text-xs font-bold uppercase tracking-wider text-muted">{t("common.from")}</p>
        <p className="font-display text-[1.7rem] font-extrabold leading-tight text-ink">{money(price, locale)} <span className="text-sm font-semibold text-muted">{t("common.perDay")}</span></p>
      </div>
      <div className="grid gap-4 p-5">
        {p.offersSelf && p.offersDriver && (
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-surface p-1" role="radiogroup" aria-label={t("booking.mode")}>
            {[[true, t("booking.withDriver"), "driver"], [false, t("booking.selfDrive"), "steering"]].map(([v, l, icon]) => (
              <button key={String(v)} type="button" role="radio" aria-checked={withDriver === v} onClick={() => setWithDriver(v as boolean)}
                className={clsx("flex items-center justify-center gap-1.5 rounded-lg px-2 py-2.5 text-sm font-bold transition", withDriver === v ? "bg-white text-ink shadow-card" : "text-muted hover:text-ink")}>
                <Icon name={icon as string} size={16} /> {l as string}
              </button>
            ))}
          </div>
        )}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-1">
          <label><span className="field-label">{t("booking.start")}</span><input type="datetime-local" className="input" min={minStart} value={start} onChange={(ev) => { setStart(ev.target.value); if (end && ev.target.value >= end) setEnd(""); }} /></label>
          <label><span className="field-label">{t("booking.end")}</span><input type="datetime-local" className="input" min={start || minStart} value={end} onChange={(ev) => setEnd(ev.target.value)} /></label>
        </div>
        {p.pickup && p.delivery && (
          <div>
            <span className="field-label">{t("booking.handover")}</span>
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-surface p-1">
              {(["pickup", "delivery"] as const).map((h) => (
                <button key={h} type="button" onClick={() => setHandover(h)} aria-pressed={handover === h}
                  className={clsx("rounded-lg px-2 py-2 text-sm font-bold transition", handover === h ? "bg-white text-ink shadow-card" : "text-muted")}>{t(`booking.${h}`)}</button>
              ))}
            </div>
          </div>
        )}
        {handover === "delivery" && (
          <label><span className="field-label">{t("booking.deliveryZone")}</span>
            <select className="input" value={zone} onChange={(ev) => setZone(ev.target.value)}>
              <option value="">{t("booking.chooseZone")}</option>
              {p.zones.map((z) => <option key={z.id} value={z.id}>{z.label} — {money(z.fee, locale)}</option>)}
            </select>
          </label>
        )}

        {!body && <p className="rounded-xl bg-surface px-3 py-2.5 text-sm text-muted">{t("booking.selectDates")}</p>}
        {error && <p className="rounded-xl bg-danger-50 px-3 py-2.5 text-sm font-semibold text-danger" role="alert">{error}</p>}
        {quote && !available && <p className="rounded-xl bg-danger-50 px-3 py-2.5 text-sm font-semibold text-danger" role="alert">{t("booking.unavailable")}</p>}
        {quote && (
          <dl className={clsx("grid gap-2 text-sm", loading && "opacity-50")}>
            <Row label={t("booking.rental", { days: quote.days, rate: money(quote.daily_rate, locale) })} value={money(quote.rental_amount, locale)} />
            {quote.discount_amount > 0 && <Row label={t("booking.discount")} value={`− ${money(quote.discount_amount, locale)}`} accent />}
            {quote.delivery_fee > 0 && <Row label={t("booking.deliveryFee")} value={money(quote.delivery_fee, locale)} />}
            {quote.insurance_fee > 0 && <Row label={t("booking.insuranceFee")} value={money(quote.insurance_fee, locale)} />}
            <div className="my-1 h-px bg-line" />
            <div className="flex items-baseline justify-between"><dt className="font-bold text-ink">{t("booking.total")}</dt><dd className="font-display text-xl font-extrabold text-ink">{money(quote.total_amount, locale)}</dd></div>
            {quote.security_deposit > 0 && <Row label={t("booking.depositInfo")} value={money(quote.security_deposit, locale)} muted />}
          </dl>
        )}

        {p.isOwnVehicle ? null : p.loggedIn ? (
          canBook ? <Link href={target} className="btn btn-primary btn-lg w-full">{t("booking.book")} <Icon name="arrowRight" size={18} /></Link>
            : <button className="btn btn-primary btn-lg w-full" disabled>{t("booking.book")}</button>
        ) : (
          <Link href={`/connexion?suite=${encodeURIComponent(body ? target : `/voitures/${p.vehicleId}`)}`} className="btn btn-primary btn-lg w-full">{t("booking.loginToBook")}</Link>
        )}
        <p className="flex items-start gap-2 text-xs leading-relaxed text-muted"><Icon name="shield" size={16} className="mt-0.5 shrink-0 text-brand" /> {t("home.why4Text")}</p>
      </div>
    </div>
  );
}

function Row({ label, value, accent, muted }: { label: string; value: string; accent?: boolean; muted?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className={clsx(muted ? "text-subtle" : "text-muted")}>{label}</dt>
      <dd className={clsx("shrink-0 font-semibold", accent ? "text-success" : muted ? "text-subtle" : "text-ink")}>{value}</dd>
    </div>
  );
}
