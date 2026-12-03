"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/i18n/client";
import { removeZoneAction, saveZoneAction } from "@/app/(site)/proprietaire/actions";

type City = { id: number; name: string; zones: { id: number; name: string }[] };

export function DeliveryZoneForm({ cities }: { cities: City[] }) {
  const { t } = useI18n();
  const router = useRouter();
  const [f, setF] = useState({ cityId: String(cities[0]?.id ?? ""), zoneId: "", fee: "5000" });
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const city = cities.find((c) => String(c.id) === f.cityId);
  return (
    <form className="card grid h-fit gap-4 p-5" onSubmit={(e) => { e.preventDefault(); setMsg(null); start(async () => {
      const r = await saveZoneAction(f);
      if (!r.ok) return setMsg(r.fields ? Object.values(r.fields)[0] : r.message);
      setF({ ...f, zoneId: "" }); router.refresh();
    }); }}>
      <label><span className="field-label">{t("deliveryPage.city")}</span>
        <select className="input" value={f.cityId} onChange={(e) => setF({ ...f, cityId: e.target.value, zoneId: "" })}>{cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      <label><span className="field-label">{t("deliveryPage.zone")}</span>
        <select className="input" value={f.zoneId} onChange={(e) => setF({ ...f, zoneId: e.target.value })}>
          <option value="">{t("deliveryPage.allCity")}</option>{city?.zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}
        </select></label>
      <label><span className="field-label">{t("deliveryPage.fee")}</span>
        <input type="number" inputMode="numeric" min={0} max={500000} step={500} className="input" value={f.fee} onChange={(e) => setF({ ...f, fee: e.target.value })} />
        <span className="mt-1 block text-xs text-muted">{t("deliveryPage.feeHint")}</span></label>
      {msg && <p role="alert" className="rounded-xl bg-danger-50 px-3 py-2.5 text-sm font-semibold text-danger">{msg}</p>}
      <button className="btn btn-dark justify-self-start" disabled={pending}>{t("deliveryPage.add")}</button>
    </form>
  );
}

export function RemoveZone({ id }: { id: number }) {
  const { t } = useI18n();
  const router = useRouter();
  const [pending, start] = useTransition();
  return <button className="text-sm font-semibold text-danger hover:underline" disabled={pending} onClick={() => start(async () => { await removeZoneAction(id); router.refresh(); })}>{t("deliveryPage.remove")}</button>;
}
