"use client";
import { useRef, useState } from "react";
import Link from "next/link";
import { ActionForm } from "@/components/account/forms";
import { Icon } from "@/components/ui/Icon";
import { formatPrice } from "@/lib/format";
import { PLANS, PLAN_ORDER, featureLabel, yearlySaving, type Limits, type PlanCode } from "@/lib/plans";
import type { ActionResult } from "@/lib/errors";

export interface PlanRow { code: string; name: string; price_xof: number | null; price_year_xof: number | null }
type Cycle = "monthly" | "yearly";

const YEAR_GIFT: Record<PlanCode, string> = { starter: "1 mois offert", pro: "1 mois et 15 jours offerts", business: "2 mois offerts" };
const BADGE: Record<PlanCode, { icon: string; label: string }> = {
  starter: { icon: "sprout", label: "Démarrage" }, pro: { icon: "rocket", label: "Recommandé" }, business: { icon: "crown", label: "Premium" },
};

/** Lignes du comparatif détaillé : niveau et plafond lus en base (plan_features). */
const COMPARE: { feature: string; label: string; unit?: string }[] = [
  { feature: "flash_sale", label: "Ventes flash", unit: "en même temps" },
  { feature: "featured", label: "Mise en avant « À la une »", unit: "en même temps" },
  { feature: "reengage", label: "Relance des clients intéressés", unit: "par mois" },
  { feature: "coupons", label: "Coupons et codes promo" },
  { feature: "staff", label: "Employés", unit: "au plus" },
  { feature: "sponsored", label: "Campagnes sponsorisées", unit: "en même temps" },
  { feature: "sales", label: "Analyse des ventes (Shoppy AI)" },
  { feature: "competitors", label: "Analyse concurrentielle" },
  { feature: "export", label: "Rapports exportables" },
];
const QUOTA_FEATURES = new Set(["flash_sale", "featured", "reengage", "staff", "sponsored"]);
const LEVEL: Record<string, string> = { basic: "Essentiel", full: "Inclus", advanced: "Avancé" };

/** Comparatif premium des formules + choix mensuel/annuel. Avec `action`, affiche aussi la déclaration de paiement. */
export function PlanPicker({ plans, current, action, canPay = true, limits, ctaHref, ctaLabel = "Essayer 7 jours gratuits" }:
  { plans: PlanRow[]; current?: string | null; action?: (s: ActionResult | null, f: FormData) => Promise<ActionResult>; canPay?: boolean;
    limits?: Limits; ctaHref?: string; ctaLabel?: string }) {
  const [cycle, setCycle] = useState<Cycle>("monthly");
  const rows = PLAN_ORDER.map((c) => plans.find((p) => p.code === c)).filter(Boolean) as PlanRow[];
  const [chosen, setChosen] = useState<string>(current && rows.some((r) => r.code === current) ? current : "pro");
  const payRef = useRef<HTMLElement>(null);
  const sel = rows.find((r) => r.code === chosen);
  const amount = sel ? (cycle === "yearly" ? sel.price_year_xof : sel.price_xof) : null;
  const choose = (code: string) => { setChosen(code); if (action && canPay) requestAnimationFrame(() => payRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })); };

  return (
    <div className="space-y-6">
      <div className="flex justify-center">
        <div role="radiogroup" aria-label="Période de paiement" className="inline-flex rounded-full border border-line bg-white p-1 text-sm font-semibold shadow-sm">
          {(["monthly", "yearly"] as Cycle[]).map((c) => (
            <button key={c} type="button" role="radio" aria-checked={cycle === c} onClick={() => setCycle(c)}
              className={`press rounded-full px-5 py-2 transition-colors ${cycle === c ? "bg-ink text-white" : "text-slate hover:text-ink"}`}>
              {c === "monthly" ? "Mensuel" : "Annuel"}{c === "yearly" && <span className={`ml-1.5 ${cycle === c ? "text-[#ffb37a]" : "text-orange-text"}`}>· jusqu'à 2 mois offerts</span>}
            </button>
          ))}
        </div>
      </div>

      <ul className="grid items-stretch gap-4 md:grid-cols-3">
        {rows.map((p) => {
          const code = p.code as PlanCode;
          const info = PLANS[code];
          const dark = code === "business";
          const monthly = p.price_xof ?? 0, yearly = p.price_year_xof ?? 0;
          const saving = yearlySaving(monthly, yearly);
          const active = chosen === p.code;
          const prev = info?.includesPrevious ? rows.find((r) => r.code === info.includesPrevious)?.name : null;
          return (
            <li key={p.code} className={`relative flex flex-col rounded-[1.75rem] p-[2px] ${info?.highlight ? "bg-gradient-to-b from-orange-strong via-[#f8a25c] to-[#fde1cc] shadow-[0_18px_40px_-18px_rgba(242,107,29,.55)] md:-translate-y-2" : dark ? "bg-gradient-to-b from-[#3a3f4b] to-ink" : "bg-line"}`}>
              <div className={`flex h-full flex-col rounded-[1.65rem] p-5 md:p-6 ${dark ? "bg-ink text-white" : "bg-white"} ${active ? "ring-2 ring-orange-strong ring-offset-2 ring-offset-transparent" : ""}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold ${info?.highlight ? "bg-orange-strong text-white" : dark ? "bg-white/10 text-[#ffcf9e]" : "bg-mist text-slate"}`}>
                    <Icon name={BADGE[code].icon} size={14} />{BADGE[code].label}</span>
                  {current === p.code && <span className="rounded-full bg-success-soft px-2 py-0.5 text-xs font-semibold text-success">Votre formule</span>}
                </div>
                <b className="mt-3 font-display text-2xl tracking-tight">{p.name}</b>
                <span className={`text-sm ${dark ? "text-white/70" : "text-slate"}`}>{info?.pitch}</span>

                {cycle === "monthly" ? (
                  <span className="mt-5"><span className="font-display text-4xl font-extrabold tracking-tight">{formatPrice(monthly)}</span><span className={`text-sm ${dark ? "text-white/70" : "text-slate"}`}> / mois</span></span>
                ) : (
                  <span className="mt-5 block">
                    <span className="font-display text-4xl font-extrabold tracking-tight">{formatPrice(yearly)}</span><span className={`text-sm ${dark ? "text-white/70" : "text-slate"}`}> / an</span>
                    <span className={`mt-1 block text-sm ${dark ? "text-white/70" : "text-slate"}`}>soit {formatPrice(Math.round(yearly / 12))} par mois</span>
                    <span className="mt-1.5 inline-block rounded-full bg-success-soft px-2 py-0.5 text-xs font-semibold text-success">{YEAR_GIFT[code]} · {formatPrice(saving)} d'économie</span>
                  </span>
                )}

                {ctaHref ? (
                  <Link href={ctaHref} className={`btn press mt-5 w-full ${info?.highlight ? "btn-primary" : dark ? "bg-white text-ink hover:bg-white/90" : "btn-secondary"}`}>{ctaLabel}</Link>
                ) : (
                  <button type="button" onClick={() => choose(p.code)} aria-pressed={active}
                    className={`btn press mt-5 w-full ${info?.highlight || active ? "btn-primary" : dark ? "bg-white text-ink hover:bg-white/90" : "btn-secondary"}`}>
                    {active ? <><Icon name="check" size={18} /> Formule choisie</> : `Choisir ${p.name}`}
                  </button>
                )}

                <div className={`my-5 h-px ${dark ? "bg-white/10" : "bg-line"}`} />
                {prev && <span className="mb-3 text-sm font-semibold">Tout {prev}, plus :</span>}
                <ul className="space-y-2.5 text-sm">
                  {info?.features.map((f) => (
                    <li key={f.label} className="flex gap-2.5">
                      <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-lg ${f.isNew ? "bg-orange-strong text-white" : dark ? "bg-white/10 text-[#ffcf9e]" : "bg-orange-soft text-orange-text"}`}>
                        <Icon name={f.icon ?? "check"} size={14} /></span>
                      <span className="pt-0.5">{featureLabel(f, code, limits)}
                        {f.isNew && <span className={`ml-1.5 rounded px-1.5 py-px text-[10px] font-bold uppercase tracking-wide ${dark ? "bg-white/15 text-white" : "bg-orange-soft text-orange-text"}`}>Nouveau</span>}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </li>
          );
        })}
      </ul>

      {limits && limits.length > 0 && (
        <details className="group card overflow-hidden">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-5 font-semibold">
            Comparer les formules en détail <Icon name="chevron-down" size={18} className="transition-transform group-open:rotate-180" />
          </summary>
          <div className="overflow-x-auto border-t border-line">
            <table className="w-full min-w-[32rem] text-sm">
              <thead><tr className="bg-mist text-left"><th className="p-3 font-semibold">Outil</th>{rows.map((r) => <th key={r.code} className="p-3 text-center font-semibold">{r.name}</th>)}</tr></thead>
              <tbody className="divide-y divide-line">
                {COMPARE.map((c) => (
                  <tr key={c.feature}><td className="p-3">{c.label}{c.unit && <span className="block text-xs text-slate">{c.unit}</span>}</td>
                    {rows.map((r) => {
                      const l = limits.find((x) => x.plan_code === r.code && x.feature === c.feature);
                      const on = l && l.level && l.level !== "none";
                      return <td key={r.code} className="p-3 text-center">{!on ? <span className="text-slate">—</span>
                        : QUOTA_FEATURES.has(c.feature) ? <b>{l.monthly_quota}</b>
                        : <span className="inline-flex items-center gap-1 text-success"><Icon name="check" size={16} />{LEVEL[l.level!] ?? "Inclus"}</span>}</td>;
                    })}</tr>))}
              </tbody>
            </table>
          </div>
        </details>
      )}

      {action && canPay && sel && (
        <section ref={payRef} className="card scroll-mt-24 p-5 md:p-6">
          <h3 className="font-display text-lg font-bold">Activer la formule {sel.name} {cycle === "yearly" ? "(annuelle)" : "(mensuelle)"}</h3>
          <ol className="mt-3 grid gap-2 text-sm sm:grid-cols-3">
            {[`Envoyez ${amount != null ? formatPrice(amount) : "le montant"} par Wave ou Orange Money`, "Indiquez la référence de la transaction ci-dessous", "Votre formule est activée après vérification"].map((t, i) => (
              <li key={t} className="flex gap-2 rounded-xl bg-mist p-3"><span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-ink text-xs font-bold text-white">{i + 1}</span><span>{t}</span></li>))}
          </ol>
          <p className="mt-3 text-xs text-slate">Durée : {cycle === "yearly" ? "12 mois" : "30 jours"}, ajoutée à la fin de votre période en cours. Aucun prélèvement automatique.</p>
          <ActionForm action={action} submitLabel="Envoyer pour vérification" className="mt-4 space-y-4">
            <input type="hidden" name="plan" value={sel.code} />
            <input type="hidden" name="cycle" value={cycle} />
            <div className="grid gap-4 sm:grid-cols-2">
              <div><label className="label" htmlFor="method">Moyen de paiement</label>
                <select id="method" name="method" className="field"><option value="wave">Wave</option><option value="orange_money">Orange Money</option><option value="autre">Autre</option></select></div>
              <div><label className="label" htmlFor="reference">Référence de la transaction</label>
                <input id="reference" name="reference" className="field" maxLength={80} placeholder="Ex. T0ABC12345" /></div>
            </div>
          </ActionForm>
        </section>
      )}
    </div>
  );
}
