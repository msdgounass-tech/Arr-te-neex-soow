"use client";
import { useMemo, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { toast } from "@/components/ui/toast";
import { copyText } from "@/lib/clipboard";
import { formatPrice } from "@/lib/format";
import { SITE } from "@/lib/site";

export type PromoItem = { key: string; kind: "shop" | "product"; title: string; price?: number | null; url: string; image?: string | null };

/**
 * Le vendeur fait sa publicité LUI-MÊME, sur SON compte Facebook : Shoppy prépare le lien, le texte et la photo,
 * puis ouvre Facebook Ads (ou le partage sur sa Page, à booster). Aucune campagne n'est créée ni payée par Shoppy.
 */
export function FacebookPromoKit({ items, shopName }: { items: PromoItem[]; shopName: string }) {
  const [key, setKey] = useState(items[0]?.key ?? "");
  const item = items.find((i) => i.key === key) ?? items[0];
  const link = item ? `${item.url}${item.url.includes("?") ? "&" : "?"}src=facebook&campagne=facebook-ads` : "";
  const initial = useMemo(() => !item ? "" : item.kind === "shop"
    ? `🛍️ ${shopName} est sur Shoppy by MSD !\nDécouvrez nos produits et commandez en ligne, livraison ou retrait.\n👉 ${link}`
    : `🛍️ ${item.title}${item.price ? ` — ${formatPrice(item.price)}` : ""}\nDisponible chez ${shopName} sur Shoppy by MSD.\nCommandez ici 👉 ${link}`, [item, link, shopName]);
  const [edited, setEdited] = useState<Record<string, string>>({});
  const text = edited[key] ?? initial;
  if (!item) return null;

  const copy = async (v: string, msg: string) => { if (await copyText(v)) toast(msg); else toast("Copie impossible : sélectionnez le texte à la main."); };

  return (
    <section className="card space-y-4 p-5">
      <div>
        <label htmlFor="promo-item" className="text-sm font-semibold">1. Que voulez-vous promouvoir ?</label>
        <select id="promo-item" className="field mt-2" value={key} onChange={(e) => setKey(e.target.value)}>
          {items.map((i) => <option key={i.key} value={i.key}>{i.kind === "shop" ? `Ma page boutique — ${i.title}` : `${i.title}${i.price ? ` (${formatPrice(i.price)})` : ""}`}</option>)}
        </select>
      </div>

      <div className="flex gap-3 rounded-2xl bg-mist p-3">
        {item.image ? <img src={item.image} alt="" className="h-20 w-20 shrink-0 rounded-xl object-cover" />
          : <span className="grid h-20 w-20 shrink-0 place-items-center rounded-xl bg-white text-slate"><Icon name="store" size={28} /></span>}
        <div className="min-w-0 text-sm"><p className="font-semibold">{item.title}</p>
          {item.price ? <p className="text-slate">{formatPrice(item.price)}</p> : null}
          <p className="mt-1 truncate text-xs text-slate">{link}</p></div>
      </div>

      <div>
        <p className="text-sm font-semibold">2. Copiez le lien, le texte et la photo</p>
        <div className="mt-2 flex gap-2">
          <input readOnly value={link} className="field text-sm" aria-label="Lien à promouvoir" onFocus={(e) => e.currentTarget.select()} />
          <button type="button" className="btn btn-secondary btn-sm press shrink-0" onClick={() => copy(link, "Lien copié")}><Icon name="copy" size={16} />Lien</button>
        </div>
        <textarea className="field mt-2 min-h-28 text-sm" value={text} aria-label="Texte de la publicité"
          onChange={(e) => setEdited((s) => ({ ...s, [key]: e.target.value }))} />
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" className="btn btn-secondary btn-sm press" onClick={() => copy(text, "Texte copié")}><Icon name="copy" size={16} />Copier le texte</button>
          {item.image && <a href={item.image} target="_blank" rel="noopener noreferrer" className="btn btn-secondary btn-sm press"><Icon name="image" size={16} />Ouvrir la photo (à enregistrer)</a>}
        </div>
      </div>

      <div className="space-y-2">
        <p className="text-sm font-semibold">3. Lancez votre publicité sur votre compte Facebook</p>
        <a href={SITE.adsManagerUrl} target="_blank" rel="noopener noreferrer" onClick={() => { void copyText(link); toast("Lien copié : collez-le comme destination"); }}
          className="btn press w-full bg-[#1877f2] text-white hover:bg-[#166fe5]"><Icon name="facebook" size={18} />Ouvrir Facebook Ads</a>
        <a href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(link)}`} target="_blank" rel="noopener noreferrer"
          className="btn btn-secondary press h-auto w-full whitespace-normal py-2.5 text-center"><Icon name="share" size={18} className="shrink-0" />Publier sur ma Page, puis Booster</a>
        <ul className="space-y-1 pt-1 text-xs text-slate">
          <li>• <b>Facebook Ads</b> : « Créer » › objectif « Trafic » ou « Messages » › collez le lien comme site web, le texte et la photo › choisissez budget, durée et public.</li>
          <li>• <b>Plus simple</b> : publiez sur votre Page, puis appuyez sur « Booster la publication » sous le post.</li>
        </ul>
      </div>
      <p className="rounded-xl bg-mist p-3 text-xs text-slate">C'est votre publicité, sur votre compte : vous choisissez et payez le budget directement à Meta. Shoppy by MSD ne crée rien à votre place et ne débite rien. Les visites venues de Facebook apparaissent dans vos statistiques.</p>
    </section>
  );
}
