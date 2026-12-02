"use client";

import { useState } from "react";
import Link from "next/link";
import { VehicleCard } from "./VehicleCard";
import { useI18n } from "@/i18n/client";
import { Icon } from "@/components/ui/Icon";
import { money } from "@/lib/format";
import type { VehicleCard as Card } from "@/server/services/vehicles";

export function VehicleGrid({ items, favorites = [], loggedIn = false, query = "", comparable = false }: { items: Card[]; favorites?: string[]; loggedIn?: boolean; query?: string; comparable?: boolean }) {
  const { t, locale } = useI18n();
  const [selected, setSelected] = useState<string[]>([]);
  const [show, setShow] = useState(false);
  const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : s.length < 3 ? [...s, id] : s));
  const chosen = items.filter((i) => selected.includes(i.id));
  return (
    <>
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((v) => (
          <VehicleCard key={v.id} v={v} favorite={favorites.includes(v.id)} canFavorite={loggedIn} query={query}
            compare={comparable ? { selected: selected.includes(v.id), toggle: () => toggle(v.id), disabled: selected.length >= 3 } : undefined} />
        ))}
      </div>
      {comparable && selected.length > 0 && (
        <div className="fixed inset-x-0 bottom-4 z-30 px-4">
          <div className="mx-auto flex max-w-xl items-center justify-between gap-3 rounded-full bg-ink px-4 py-2.5 text-white shadow-lift">
            <span className="text-sm font-bold">{t("search.compareCount", { n: selected.length })}</span>
            <div className="flex gap-2">
              <button className="btn btn-sm bg-white/10 text-white hover:bg-white/20" onClick={() => setSelected([])}>{t("search.compareClear")}</button>
              <button className="btn btn-sm btn-primary !shadow-none" disabled={selected.length < 2} onClick={() => setShow(true)}>{t("search.compare")}</button>
            </div>
          </div>
        </div>
      )}
      {show && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-ink/50 p-4" role="dialog" aria-modal="true" onClick={() => setShow(false)}>
          <div className="max-h-[90vh] w-full max-w-4xl overflow-auto rounded-3xl bg-white p-5 shadow-lift" onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-xl font-bold">{t("search.compareTitle")}</h2>
              <button className="grid h-10 w-10 place-items-center rounded-full hover:bg-surface" onClick={() => setShow(false)} aria-label={t("common.close")}><Icon name="x" /></button>
            </div>
            <div className="overflow-x-auto">
              <table className="table-cx min-w-[560px]">
                <thead><tr><th></th>{chosen.map((c) => <th key={c.id} className="!normal-case !text-sm !text-ink !tracking-normal">{c.make} {c.model} {c.year}</th>)}</tr></thead>
                <tbody>
                  {([
                    [t("search.category"), (c: Card) => t(`enums.categoryOne.${c.category}`)],
                    [t("search.modeSelf"), (c: Card) => (c.priceSelfDrive ? money(c.priceSelfDrive, locale) + " " + t("common.perDay") : "—")],
                    [t("search.modeDriver"), (c: Card) => (c.priceWithDriver ? money(c.priceWithDriver, locale) + " " + t("common.perDay") : "—")],
                    [t("vehicle.seats"), (c: Card) => String(c.seats)],
                    [t("vehicle.transmission"), (c: Card) => t(`enums.transmission.${c.transmission}`)],
                    [t("vehicle.fuel"), (c: Card) => t(`enums.fuel.${c.fuel}`)],
                    [t("search.city"), (c: Card) => c.cityName],
                    [t("search.delivery"), (c: Card) => (c.deliveryAvailable ? t("common.yes") : t("common.no"))],
                    [t("vehicle.reviews"), (c: Card) => (c.ratingCount ? `${c.ratingAvg.toFixed(1)} / 5 (${c.ratingCount})` : "—")],
                  ] as [string, (c: Card) => string][]).map(([label, fn]) => (
                    <tr key={label}><td className="font-bold text-ink">{label}</td>{chosen.map((c) => <td key={c.id}>{fn(c)}</td>)}</tr>
                  ))}
                  <tr><td></td>{chosen.map((c) => <td key={c.id}><Link href={`/voitures/${c.id}${query ? `?${query}` : ""}`} className="btn btn-primary btn-sm">{t("common.view")}</Link></td>)}</tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
