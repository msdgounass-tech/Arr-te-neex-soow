"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "@/components/ui/toast";
import { Icon } from "@/components/ui/Icon";
import { formatPrice } from "@/lib/format";
import type { ActionResult } from "@/lib/errors";
import { featureAction, inviteStaffAction, notifyInterestedAction, setFlashAction, startCampaignAction } from "@/app/actions/growth";

export interface ToolProduct { id: string; title: string; price: number; interested?: number }

function useRun() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<ActionResult<unknown>>, after?: () => void) => start(async () => {
    const r = await fn();
    toast(r.ok ? r.message || "Fait" : r.error, r.ok ? "success" : "error");
    if (r.ok) { after?.(); router.refresh(); }
  });
  return { pending, run };
}

function ProductSelect({ products, value, onChange }: { products: ToolProduct[]; value: string; onChange: (v: string) => void }) {
  return (
    <label className="block"><span className="label">Produit</span>
      <select className="field" value={value} onChange={(e) => onChange(e.target.value)} required>
        <option value="">Choisir un produit…</option>
        {products.map((p) => <option key={p.id} value={p.id}>{p.title} · {formatPrice(p.price)}{p.interested != null ? ` · ${p.interested} intéressé(s)` : ""}</option>)}
      </select></label>
  );
}

/** Lancement d'une vente flash : aperçu du prix calculé exactement comme la base. */
export function FlashLauncher({ products }: { products: ToolProduct[] }) {
  const { pending, run } = useRun();
  const [product, setProduct] = useState("");
  const [percent, setPercent] = useState(20);
  const [hours, setHours] = useState(24);
  const p = products.find((x) => x.id === product);
  const preview = p ? Math.max(1, Math.floor((p.price * (100 - percent) + 50) / 100)) : null;
  return (
    <form className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); if (product) run(() => setFlashAction(product, percent, hours), () => setProduct("")); }}>
      <div className="sm:col-span-2"><ProductSelect products={products} value={product} onChange={setProduct} /></div>
      <label className="block"><span className="label">Remise : {percent} %</span>
        <input type="range" min={5} max={70} step={5} value={percent} onChange={(e) => setPercent(Number(e.target.value))} className="w-full accent-[var(--color-orange-strong,#f97316)]" /></label>
      <label className="block"><span className="label">Durée</span>
        <select className="field" value={hours} onChange={(e) => setHours(Number(e.target.value))}>
          {[[6, "6 heures"], [12, "12 heures"], [24, "24 heures"], [48, "2 jours"], [72, "3 jours"], [168, "7 jours"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select></label>
      {p && preview != null && (
        <p className="rounded-xl bg-orange-soft p-3 text-sm text-orange-text sm:col-span-2">
          Prix affiché pendant la vente : <b>{formatPrice(preview)}</b> au lieu de <s>{formatPrice(p.price)}</s>. Le prix de base ne peut pas être modifié pendant la vente flash.
        </p>)}
      <button className="btn btn-primary press sm:col-span-2" disabled={pending || !product}><Icon name="bolt" size={18} />{pending ? "Lancement…" : "Lancer la vente flash"}</button>
    </form>
  );
}

export function FeatureLauncher({ products }: { products: ToolProduct[] }) {
  const { pending, run } = useRun();
  const [product, setProduct] = useState("");
  const [days, setDays] = useState(3);
  return (
    <form className="grid gap-3 sm:grid-cols-[1fr_10rem]" onSubmit={(e) => { e.preventDefault(); if (product) run(() => featureAction(product, days), () => setProduct("")); }}>
      <ProductSelect products={products} value={product} onChange={setProduct} />
      <label className="block"><span className="label">Durée</span>
        <select className="field" value={days} onChange={(e) => setDays(Number(e.target.value))}>{[1, 2, 3, 5, 7].map((d) => <option key={d} value={d}>{d} jour{d > 1 ? "s" : ""}</option>)}</select></label>
      <button className="btn btn-primary press sm:col-span-2" disabled={pending || !product}><Icon name="trending" size={18} />{pending ? "…" : "Mettre en avant"}</button>
    </form>
  );
}

export function RelanceForm({ products }: { products: ToolProduct[] }) {
  const { pending, run } = useRun();
  const [product, setProduct] = useState("");
  const [message, setMessage] = useState("");
  return (
    <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); if (product) run(() => notifyInterestedAction(product, message), () => { setProduct(""); setMessage(""); }); }}>
      <ProductSelect products={products} value={product} onChange={setProduct} />
      <label className="block"><span className="label">Message (facultatif, 200 caractères, sans lien)</span>
        <textarea className="field min-h-20" maxLength={200} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Ex. : de nouveau en stock, livraison rapide à Dakar." />
        <span className="mt-1 block text-right text-xs text-slate">{message.length}/200</span></label>
      <button className="btn btn-primary press" disabled={pending || !product}><Icon name="bell" size={18} />{pending ? "Envoi…" : "Relancer les clients intéressés"}</button>
    </form>
  );
}

export function CampaignLauncher({ products, categories }: { products: ToolProduct[]; categories: { id: number; name: string }[] }) {
  const { pending, run } = useRun();
  const [product, setProduct] = useState("");
  const [days, setDays] = useState(7);
  const [category, setCategory] = useState(0);
  return (
    <form className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); if (product) run(() => startCampaignAction(product, days, category || null), () => setProduct("")); }}>
      <div className="sm:col-span-2"><ProductSelect products={products} value={product} onChange={setProduct} /></div>
      <label className="block"><span className="label">Durée</span>
        <select className="field" value={days} onChange={(e) => setDays(Number(e.target.value))}>{[3, 7, 10, 14].map((d) => <option key={d} value={d}>{d} jours</option>)}</select></label>
      <label className="block"><span className="label">Ciblage</span>
        <select className="field" value={category} onChange={(e) => setCategory(Number(e.target.value))}>
          <option value={0}>Toute la marketplace</option>
          {categories.map((c) => <option key={c.id} value={c.id}>Catégorie : {c.name}</option>)}
        </select></label>
      <button className="btn btn-primary press sm:col-span-2" disabled={pending || !product}><Icon name="megaphone" size={18} />{pending ? "…" : "Lancer la campagne"}</button>
    </form>
  );
}

export function InviteForm() {
  const { pending, run } = useRun();
  const [email, setEmail] = useState("");
  return (
    <form className="flex flex-col gap-3 sm:flex-row sm:items-end" onSubmit={(e) => { e.preventDefault(); run(() => inviteStaffAction(email), () => setEmail("")); }}>
      <label className="block flex-1"><span className="label">E-mail du compte Shoppy by MSD de l'employé</span>
        <input type="email" className="field" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="off" /></label>
      <button className="btn btn-primary press" disabled={pending}><Icon name="users" size={18} />{pending ? "…" : "Inviter"}</button>
    </form>
  );
}
