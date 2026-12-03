"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { clsx } from "clsx";
import { useI18n } from "@/i18n/client";
import { Icon } from "@/components/ui/Icon";
import { money } from "@/lib/format";
import { saveVehicleAction } from "@/app/(site)/proprietaire/actions";

const CATEGORIES = ["citadine", "berline", "suv", "4x4", "luxe", "minibus", "utilitaire"];
const FEATURES = [
  "air_conditioning", "bluetooth", "gps", "rear_camera", "parking_sensors", "child_seat", "usb", "cruise_control",
  "leather_seats", "sunroof", "four_wheel_drive", "apple_carplay", "android_auto", "roof_rack", "wifi",
];

type City = { id: number; name: string; zones: { id: number; name: string }[] };
type Partner = { id: number; name: string; daily_premium: number; coverage_summary: string | null };
type Policy = { slug: string; rules: { min_hours: number; refund_pct: number }[] };
type Values = Record<string, string | boolean | string[]>;

const DEFAULTS: Values = {
  title: "", make: "", model: "", year: String(new Date().getFullYear() - 3), category: "berline", transmission: "automatic", fuel: "petrol",
  seats: "5", doors: "4", luggage: "2", color: "", plateNumber: "", mileageKm: "", dailyKmLimit: "", extraKmFee: "0", description: "",
  features: ["air_conditioning"], cityId: "", zoneId: "", lat: "", lng: "", pickupAddress: "",
  offersSelfDrive: false, offersWithDriver: true, priceSelfDrive: "", priceWithDriver: "",
  weeklyDiscountPct: "0", monthlyDiscountPct: "0", securityDeposit: "0", minDays: "1", maxDays: "30", minDriverAge: "23", minLicenseYears: "2",
  pickupAvailable: true, deliveryAvailable: false, insuranceType: "owner", insurancePartnerId: "", cancellationPolicy: "moderate",
  rentalConditions: "", fuelPolicy: "same_level",
};

function toValues(initial: Record<string, unknown> | null): Values {
  if (!initial) return DEFAULTS;
  const out: Values = { ...DEFAULTS };
  for (const [k, v] of Object.entries(initial)) {
    if (v === null || v === undefined) out[k] = typeof DEFAULTS[k] === "boolean" ? false : "";
    else if (Array.isArray(v)) out[k] = v.map(String);
    else if (typeof v === "boolean") out[k] = v;
    else out[k] = String(v);
  }
  return out;
}

export function VehicleForm({ vehicleId, initial, cities, partners, policies }: {
  vehicleId: string | null; initial: Record<string, unknown> | null; cities: City[]; partners: Partner[]; policies: Policy[];
}) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const [f, setF] = useState<Values>(() => toValues(initial));
  const [fields, setFields] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [gpsMsg, setGpsMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const city = cities.find((c) => String(c.id) === f.cityId);

  const str = (k: string) => f[k] as string;
  const set = (k: string, v: string | boolean | string[]) => setF((p) => ({ ...p, [k]: v }));
  const on = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => set(k, e.target.value);
  const err = (k: string) => fields[k] && <span className="mt-1 block text-xs font-semibold text-danger">{fields[k]}</span>;
  const L = (k: string) => t(`vehicleForm.${k}`);

  const text = ({ k, label, type = "text", hint, ...rest }: { k: string; label: string; type?: string; hint?: string } & React.InputHTMLAttributes<HTMLInputElement>) => (
    <label className="min-w-0"><span className="field-label">{label}</span>
      <input className={clsx("input", fields[k] && "border-danger")} type={type} name={k} value={str(k)} onChange={on(k)} aria-invalid={!!fields[k]} {...rest} />
      {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}{err(k)}</label>
  );
  const select = ({ k, label, options }: { k: string; label: string; options: [string, string][] }) => (
    <label className="min-w-0"><span className="field-label">{label}</span>
      <select className="input" name={k} value={str(k)} onChange={on(k)}>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>{err(k)}</label>
  );
  const toggle = ({ k, label }: { k: string; label: string }) => (
    <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-line px-3 py-2.5 text-sm font-semibold">
      <input type="checkbox" className="h-5 w-5 accent-[var(--color-brand)]" checked={!!f[k]} onChange={(e) => set(k, e.target.checked)} /> {label}
    </label>
  );

  const submit = () => {
    setMsg(null); setFields({});
    start(async () => {
      const r = await saveVehicleAction(vehicleId, f);
      if (!r.ok) {
        setFields(r.fields || {});
        setMsg({ ok: false, text: r.fields ? `${r.message} ${Object.values(r.fields)[0]}` : r.message });
        return;
      }
      if (!vehicleId) { router.push(`/proprietaire/vehicules/${r.data}?cree=1`); return; }
      setMsg({ ok: true, text: L("saved") }); router.refresh();
    });
  };

  const rulesText = (p: Policy) => [...p.rules].sort((a, b) => b.min_hours - a.min_hours)
    .map((r, i, arr) => r.min_hours > 0 ? t("vehicle.policyRule", { hours: r.min_hours, pct: r.refund_pct }) : t("vehicle.policyRuleLast", { hours: arr[i - 1]?.min_hours ?? 0, pct: r.refund_pct }))
    .join(" · ");

  return (
    <form className="grid gap-6" noValidate onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <section className="card grid min-w-0 gap-4 p-5 sm:p-6"><h2 className="text-lg font-bold">{L("general")}</h2>
        {text({ k: "title", label: L("title"), placeholder: L("titlePh"), maxLength: 90, required: true })}
        <div className="grid gap-4 sm:grid-cols-3">
          {text({ k: "make", label: L("make"), maxLength: 40, required: true })}
          {text({ k: "model", label: L("model"), maxLength: 40, required: true })}
          {text({ k: "year", label: L("year"), type: "number", inputMode: "numeric", min: 1980, max: new Date().getFullYear() + 1, required: true })}
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          {select({ k: "category", label: L("category"), options: CATEGORIES.map((c) => [c, t(`enums.categoryOne.${c}`)]) })}
          {select({ k: "transmission", label: L("transmission"), options: ["automatic", "manual"].map((c) => [c, t(`enums.transmission.${c}`)]) })}
          {select({ k: "fuel", label: L("fuel"), options: ["petrol", "diesel", "hybrid", "electric"].map((c) => [c, t(`enums.fuel.${c}`)]) })}
        </div>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          {text({ k: "seats", label: L("seats"), type: "number", inputMode: "numeric", min: 1, max: 60 })}
          {text({ k: "doors", label: L("doors"), type: "number", inputMode: "numeric", min: 1, max: 6 })}
          {text({ k: "luggage", label: L("luggage"), type: "number", inputMode: "numeric", min: 0, max: 30 })}
          {text({ k: "color", label: L("color"), maxLength: 30 })}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {text({ k: "plateNumber", label: L("plate"), hint: L("plateHint"), maxLength: 20, autoCapitalize: "characters", required: true })}
          {text({ k: "mileageKm", label: L("mileage"), type: "number", inputMode: "numeric", min: 0 })}
        </div>
        <label><span className="field-label">{L("description")}</span>
          <textarea className={clsx("input min-h-28", fields.description && "border-danger")} name="description" maxLength={3000} placeholder={L("descriptionPh")} value={str("description")} onChange={on("description")} />
          <span className="mt-1 block text-right text-xs text-subtle">{str("description").length} / 3000</span>{err("description")}</label>
        <fieldset>
          <legend className="field-label">{L("features")}</legend>
          <div className="mt-1 flex flex-wrap gap-2">
            {FEATURES.map((k) => {
              const sel = (f.features as string[]).includes(k);
              return (
                <button key={k} type="button" aria-pressed={sel} onClick={() => set("features", sel ? (f.features as string[]).filter((x) => x !== k) : [...(f.features as string[]), k])}
                  className={clsx("chip border transition", sel ? "border-brand bg-brand-50 text-brand-700" : "border-line bg-white text-muted hover:text-ink")}>
                  {sel && <Icon name="check" size={13} />} {t(`enums.feature.${k}`)}
                </button>
              );
            })}
          </div>
        </fieldset>
      </section>

      <section className="card grid min-w-0 gap-4 p-5 sm:p-6"><h2 className="text-lg font-bold">{L("location")}</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="min-w-0"><span className="field-label">{L("city")}</span>
            <select className={clsx("input", fields.cityId && "border-danger")} value={str("cityId")} onChange={(e) => setF((p) => ({ ...p, cityId: e.target.value, zoneId: "" }))} required>
              <option value="">—</option>{cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>{err("cityId")}</label>
          <label className="min-w-0"><span className="field-label">{L("zone")}</span>
            <select className="input" value={str("zoneId")} onChange={on("zoneId")} disabled={!city?.zones.length}>
              <option value="">—</option>{city?.zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}
            </select></label>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {toggle({ k: "pickupAvailable", label: L("pickupAvailable") })}
          {toggle({ k: "deliveryAvailable", label: L("deliveryAvailable") })}
        </div>
        {err("pickupAvailable")}
        {f.pickupAvailable && text({ k: "pickupAddress", label: L("pickupAddress"), hint: L("pickupAddressHint"), maxLength: 300 })}
        <div>
          <span className="field-label">{L("gps")}</span>
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" className="btn btn-outline btn-sm" onClick={() => {
              if (!navigator.geolocation) return setGpsMsg(t("booking.gpsDenied"));
              navigator.geolocation.getCurrentPosition(
                (p) => { setF((v) => ({ ...v, lat: p.coords.latitude.toFixed(6), lng: p.coords.longitude.toFixed(6) })); setGpsMsg(L("positionSet")); },
                () => setGpsMsg(t("booking.gpsDenied")), { enableHighAccuracy: true, timeout: 10000 });
            }}><Icon name="locate" size={16} /> {L("useMyPosition")}</button>
            {str("lat") && <span className="text-sm text-muted">{str("lat")}, {str("lng")}</span>}
            {gpsMsg && <span className="text-sm font-semibold text-muted">{gpsMsg}</span>}
          </div>
          {(fields.lat || fields.lng) && <span className="mt-1 block text-xs font-semibold text-danger">{fields.lat || fields.lng}</span>}
        </div>
      </section>

      <section className="card grid min-w-0 gap-4 p-5 sm:p-6"><h2 className="text-lg font-bold">{L("modes")}</h2>
        <div className="grid gap-4 md:grid-cols-2">
          {([["offersSelfDrive", "priceSelfDrive", "selfDrive"], ["offersWithDriver", "priceWithDriver", "withDriver"]] as const).map(([flag, price, label]) => (
            <div key={flag} className={clsx("grid gap-3 rounded-2xl border-2 p-4", f[flag] ? "border-brand bg-brand-50/40" : "border-line")}>
              <label className="flex cursor-pointer items-center gap-3 font-bold"><input type="checkbox" className="h-5 w-5 accent-[var(--color-brand)]" checked={!!f[flag]} onChange={(e) => set(flag, e.target.checked)} /> {L(label)}</label>
              {f[flag] && text({ k: price, label: L("pricePerDay"), type: "number", inputMode: "numeric", min: 1000, step: 500, required: true })}
            </div>
          ))}
        </div>
        {err("offersSelfDrive")}
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {text({ k: "weeklyDiscountPct", label: L("weeklyDiscount"), type: "number", inputMode: "numeric", min: 0, max: 50 })}
          {text({ k: "monthlyDiscountPct", label: L("monthlyDiscount"), type: "number", inputMode: "numeric", min: 0, max: 70 })}
          {text({ k: "minDays", label: L("minDays"), type: "number", inputMode: "numeric", min: 1 })}
          {text({ k: "maxDays", label: L("maxDays"), type: "number", inputMode: "numeric", min: 1 })}
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          {text({ k: "securityDeposit", label: L("deposit"), type: "number", inputMode: "numeric", min: 0, step: 5000, hint: L("depositHint") })}
          {text({ k: "dailyKmLimit", label: L("kmLimit"), type: "number", inputMode: "numeric", min: 1, hint: L("kmLimitHint") })}
          {text({ k: "extraKmFee", label: L("extraKm"), type: "number", inputMode: "numeric", min: 0 })}
        </div>
        {f.offersSelfDrive && (
          <div className="grid gap-4 rounded-2xl bg-surface p-4 sm:grid-cols-2">
            <p className="font-bold sm:col-span-2">{L("driverRules")}</p>
            {text({ k: "minDriverAge", label: L("minAge"), type: "number", inputMode: "numeric", min: 18, max: 80 })}
            {text({ k: "minLicenseYears", label: L("minLicense"), type: "number", inputMode: "numeric", min: 0, max: 40 })}
          </div>
        )}
      </section>

      <section className="card grid min-w-0 gap-4 p-5 sm:p-6"><h2 className="text-lg font-bold">{L("conditions")}</h2>
        {select({ k: "fuelPolicy", label: L("fuelPolicy"), options: ["same_level", "full_to_full", "included"].map((c) => [c, t(`enums.fuelPolicy.${c}`)]) })}
        <fieldset>
          <legend className="field-label">{L("policy")}</legend>
          <div className="mt-1 grid gap-3 md:grid-cols-3" role="radiogroup">
            {policies.map((p) => (
              <button key={p.slug} type="button" role="radio" aria-checked={f.cancellationPolicy === p.slug} onClick={() => set("cancellationPolicy", p.slug)}
                className={clsx("rounded-2xl border-2 p-4 text-left transition", f.cancellationPolicy === p.slug ? "border-brand bg-brand-50/60" : "border-line hover:border-ink/25")}>
                <span className="block font-bold">{t(`enums.policy.${p.slug}`)}</span>
                <span className="mt-1 block text-xs text-muted">{rulesText(p)}</span>
              </button>
            ))}
          </div>
        </fieldset>
        <label><span className="field-label">{L("rentalConditions")}</span>
          <textarea className="input min-h-28" maxLength={5000} placeholder={L("rentalConditionsPh")} value={str("rentalConditions")} onChange={on("rentalConditions")} /></label>
      </section>

      <section className="card grid min-w-0 gap-4 p-5 sm:p-6"><h2 className="text-lg font-bold">{L("insurance")}</h2>
        <div className="grid gap-3 md:grid-cols-2" role="radiogroup" aria-label={L("insurance")}>
          <button type="button" role="radio" aria-checked={f.insuranceType === "owner"} onClick={() => set("insuranceType", "owner")}
            className={clsx("rounded-2xl border-2 p-4 text-left", f.insuranceType === "owner" ? "border-brand bg-brand-50/60" : "border-line")}>
            <span className="block font-bold">{L("insuranceOwner")}</span><span className="mt-1 block text-sm text-muted">{L("insuranceOwnerHint")}</span>
          </button>
          <button type="button" role="radio" aria-checked={f.insuranceType === "partner"} disabled={!partners.length} onClick={() => set("insuranceType", "partner")}
            className={clsx("rounded-2xl border-2 p-4 text-left disabled:cursor-not-allowed disabled:opacity-55", f.insuranceType === "partner" ? "border-brand bg-brand-50/60" : "border-line")}>
            <span className="block font-bold">{L("insurancePartner")}</span>
            <span className="mt-1 block text-sm text-muted">{partners.length ? L("insurancePartnerHint") : L("noPartner")}</span>
          </button>
        </div>
        {f.insuranceType === "partner" && partners.length > 0 && (
          select({ k: "insurancePartnerId", label: L("partner"), options: [["", "—"], ...partners.map((p) => [String(p.id), `${p.name} · ${t("vehicleForm.perDayPremium", { amount: money(p.daily_premium, locale) })}`] as [string, string])] })
        )}
      </section>

      <div className="sticky bottom-0 z-10 -mx-1 grid gap-3 rounded-t-2xl border-t border-line bg-white/95 px-1 py-4 backdrop-blur">
        {msg && <p role={msg.ok ? "status" : "alert"} className={clsx("rounded-xl px-4 py-3 text-sm font-semibold", msg.ok ? "bg-success-50 text-success" : "bg-danger-50 text-danger")}>{msg.text}</p>}
        <div className="flex flex-wrap items-center gap-3">
          <button className="btn btn-primary btn-lg" disabled={pending}>{pending ? t("common.loading") : vehicleId ? L("save") : L("create")}</button>
          {vehicleId && <span className="text-xs text-muted">{L("reviewNotice")}</span>}
        </div>
      </div>
    </form>
  );
}
