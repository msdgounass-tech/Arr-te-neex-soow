"use client";
import { useActionState, useState, useTransition } from "react";
import { createMetaAdAction, disconnectMetaAction, saveMetaTargetsAction, setMetaAdStatusAction, type MetaChoices } from "@/app/actions/meta";
import { formatNumber } from "@/lib/format";

const Msg = ({ s }: { s: { ok: boolean; error?: string; message?: string } | null }) =>
  s ? <p role={s.ok ? "status" : "alert"} className={`rounded-xl px-3 py-2 text-sm ${s.ok ? "bg-success-soft text-success" : "bg-danger-soft text-danger"}`}>{s.ok ? s.message : s.error}</p> : null;

export function TargetsForm({ choices, current }: { choices: MetaChoices; current?: { account: string | null; page: string | null } }) {
  const [state, action, pending] = useActionState(saveMetaTargetsAction, null);
  return (
    <form action={action} className="space-y-3">
      <div><label className="label" htmlFor="account">Compte publicitaire</label>
        <select id="account" name="account" className="field" defaultValue={current?.account ?? ""} required>
          <option value="" disabled>Choisir</option>
          {choices.accounts.map((a) => <option key={a.id} value={a.id} disabled={a.status !== 1}>{a.name} ({a.currency}){a.status !== 1 ? " — inactif" : ""}</option>)}
        </select>
        {!choices.accounts.length && <p className="hint">Aucun compte publicitaire trouvé. Créez-en un dans le Gestionnaire de publicités Meta, puis reconnectez-vous.</p>}</div>
      <div><label className="label" htmlFor="page">Page Facebook qui publie</label>
        <select id="page" name="page" className="field" defaultValue={current?.page ?? ""} required>
          <option value="" disabled>Choisir</option>
          {choices.pages.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        {!choices.pages.length && <p className="hint">Aucune Page trouvée. Une publicité Facebook est toujours publiée au nom d'une Page.</p>}</div>
      <Msg s={state} />
      <button type="submit" disabled={pending} className="btn btn-primary press">{pending ? "Enregistrement…" : "Enregistrer"}</button>
    </form>
  );
}

type P = { id: string; title: string; description: string };
export function AdForm({ products, currency }: { products: P[]; currency: string }) {
  const [state, action, pending] = useActionState(createMetaAdAction, null);
  const [pid, setPid] = useState(products[0]?.id ?? "");
  const prod = products.find((p) => p.id === pid);
  const [budget, setBudget] = useState("2000"); const [days, setDays] = useState("7");
  const total = Number(budget) * Number(days);
  return (
    <form action={action} className="space-y-3" key={pid}>
      <div><label className="label" htmlFor="product">Produit à promouvoir</label>
        <select id="product" name="product" className="field" value={pid} onChange={(e) => setPid(e.target.value)}>
          {products.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}</select>
        <p className="hint">La première photo du produit est utilisée ; le bouton « Acheter » mène à sa page sur Shoppy.</p></div>
      <div><label className="label" htmlFor="headline">Titre (sous l'image)</label>
        <input id="headline" name="headline" className="field" maxLength={80} required defaultValue={prod?.title.slice(0, 80)} /></div>
      <div><label className="label" htmlFor="message">Texte de la publicité</label>
        <textarea id="message" name="message" className="field" rows={4} maxLength={1000} required defaultValue={prod ? `${prod.title} — disponible sur Shoppy by MSD. ${prod.description}`.slice(0, 600) : ""} />
        <p className="hint">Besoin d'idées ? <a href={`/vendeur/ia/publicite?produit=${pid}`} className="link">Rédiger avec Shoppy AI</a>, puis collez le texte ici.</p></div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div><label className="label" htmlFor="budget">Budget par jour ({currency})</label>
          <input id="budget" name="budget" inputMode="numeric" className="field" value={budget} onChange={(e) => setBudget(e.target.value.replace(/\D/g, ""))} required /></div>
        <div><label className="label" htmlFor="days">Durée</label>
          <select id="days" name="days" className="field" value={days} onChange={(e) => setDays(e.target.value)}>{[3, 5, 7, 10, 14, 21, 30].map((n) => <option key={n} value={n}>{n} jours</option>)}</select></div>
        <div><label className="label" htmlFor="age_min">Âge minimum</label><input id="age_min" name="age_min" type="number" min={18} max={65} defaultValue={18} className="field" /></div>
        <div><label className="label" htmlFor="age_max">Âge maximum</label><input id="age_max" name="age_max" type="number" min={18} max={65} defaultValue={65} className="field" /></div>
      </div>
      <p className="rounded-xl bg-mist p-3 text-sm">Audience : Sénégal. Dépense maximale si vous l'activez : <b>{formatNumber(total || 0)} {currency}</b> ({budget || 0} × {days} jours), facturée par Meta sur votre compte publicitaire.
        La publicité est créée <b>en pause</b> : rien n'est dépensé avant que vous l'activiez.</p>
      <Msg s={state} />
      <button type="submit" disabled={pending || !products.length} className="btn btn-primary press w-full sm:w-auto">{pending ? "Création chez Meta…" : "Créer la publicité (en pause)"}</button>
    </form>
  );
}

export function AdRowActions({ id, status, budget, days, currency }: { id: string; status: string; budget: number; days: number; currency: string }) {
  const [confirm, setConfirm] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; error?: string; message?: string } | null>(null);
  const [pending, start] = useTransition();
  const run = (active: boolean) => start(async () => setMsg(await setMetaAdStatusAction(id, active, confirm)));
  if (status === "error") return null;
  return (
    <div className="mt-2 space-y-2">
      {status === "paused" ? (<>
        <label className="flex items-start gap-2 text-xs"><input type="checkbox" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} className="mt-0.5" />
          <span>J'accepte une dépense maximale de {formatNumber(budget * days)} {currency} ({formatNumber(budget)} {currency} par jour), facturée par Meta sur mon compte.</span></label>
        <button type="button" disabled={!confirm || pending} onClick={() => run(true)} className="btn btn-primary btn-sm press">{pending ? "…" : "Activer"}</button>
      </>) : <button type="button" disabled={pending} onClick={() => run(false)} className="btn btn-secondary btn-sm press">{pending ? "…" : "Mettre en pause"}</button>}
      <Msg s={msg} />
    </div>
  );
}

export function DisconnectButton() {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; error?: string; message?: string } | null>(null);
  return (<span className="inline-flex flex-col gap-1">
    <button type="button" disabled={pending} className="btn btn-ghost btn-sm press text-danger"
      onClick={() => { if (confirm("Déconnecter votre compte Facebook de Shoppy ?")) start(async () => setMsg(await disconnectMetaAction())); }}>Déconnecter</button>
    <Msg s={msg} /></span>);
}
