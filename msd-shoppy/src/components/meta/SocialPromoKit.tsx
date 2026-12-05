"use client";
import { useMemo, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { toast } from "@/components/ui/toast";
import { copyText } from "@/lib/clipboard";
import { formatPrice } from "@/lib/format";
import { SITE } from "@/lib/site";

export type PromoItem = { key: string; kind: "shop" | "product"; title: string; price?: number | null; url: string; image?: string | null };
export type Platform = "facebook" | "instagram" | "tiktok";

type Cfg = {
  name: string; icon: string; btn: string;
  text: (i: PromoItem, shop: string, link: string) => string;
  primary: { label: string; href: string; copyLink?: boolean };
  secondary: (link: string) => { label: string; href: string; icon: string };
  tips: [string, string][];
};

const price = (i: PromoItem) => (i.price ? ` — ${formatPrice(i.price)}` : "");
const tags = "#Sénégal #Dakar #ShoppyByMSD";

const CFG: Record<Platform, Cfg> = {
  facebook: {
    name: "Facebook", icon: "facebook", btn: "bg-[#1877f2] text-white hover:bg-[#166fe5]",
    text: (i, shop, link) => i.kind === "shop"
      ? `🛍️ ${shop} est sur Shoppy by MSD !\nDécouvrez nos produits et commandez en ligne, livraison ou retrait.\n👉 ${link}`
      : `🛍️ ${i.title}${price(i)}\nDisponible chez ${shop} sur Shoppy by MSD.\nCommandez ici 👉 ${link}`,
    primary: { label: "Ouvrir Facebook Ads", href: SITE.adsManagerUrl, copyLink: true },
    secondary: (link) => ({ label: "Publier sur ma Page, puis Booster", href: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(link)}`, icon: "share" }),
    tips: [["Facebook Ads", "« Créer » › objectif « Trafic » ou « Messages » › collez le lien comme site web, le texte et la photo › choisissez budget, durée et public."],
      ["Plus simple", "publiez sur votre Page, puis appuyez sur « Booster la publication » sous le post."]],
  },
  instagram: {
    name: "Instagram", icon: "instagram", btn: "bg-gradient-to-r from-[#f58529] via-[#dd2a7b] to-[#8134af] text-white hover:opacity-90",
    text: (i, shop) => i.kind === "shop"
      ? `🛍️ ${shop} est sur Shoppy by MSD !\nNos produits, commande en ligne, livraison ou retrait.\n🔗 Lien dans la bio\n${tags}`
      : `🛍️ ${i.title}${price(i)}\nDisponible chez ${shop} sur Shoppy by MSD.\n🔗 Commandez via le lien dans la bio\n${tags}`,
    primary: { label: "Ouvrir Instagram", href: "https://www.instagram.com/" },
    secondary: () => ({ label: "Publicité Instagram (Gestionnaire Meta)", href: SITE.adsManagerUrl, icon: "megaphone" }),
    tips: [["Avant tout", "collez le lien dans la bio de votre compte Instagram (Modifier le profil › Liens) : les liens ne sont pas cliquables dans les légendes."],
      ["Instagram", "enregistrez la photo, publiez-la avec le texte, puis appuyez sur « Booster » / « Promouvoir » sous la publication et choisissez « Votre site web » avec le lien."],
      ["Gestionnaire Meta", "créez une campagne « Trafic », placement Instagram, et collez le lien comme destination."]],
  },
  tiktok: {
    name: "TikTok", icon: "tiktok", btn: "bg-black text-white hover:bg-neutral-800",
    text: (i, shop) => i.kind === "shop"
      ? `🛍️ ${shop} sur Shoppy by MSD !\nCommandez en ligne, livraison ou retrait.\n🔗 Lien dans la bio\n${tags} #TikTokSénégal`
      : `🛍️ ${i.title}${price(i)}\nChez ${shop} sur Shoppy by MSD.\n🔗 Commandez via le lien dans la bio\n${tags} #TikTokSénégal`,
    primary: { label: "Ouvrir TikTok Ads Manager", href: "https://ads.tiktok.com/", copyLink: true },
    secondary: () => ({ label: "Publier une vidéo sur TikTok", href: "https://www.tiktok.com/upload", icon: "tiktok" }),
    tips: [["Vidéo", "filmez 15 à 30 secondes du produit (en main, en usage, le prix à l'écran). Shoppy AI peut écrire le script."],
      ["Promouvoir", "publiez la vidéo, mettez le lien dans votre bio, puis « … » › « Promouvoir » sous la vidéo et choisissez « Plus de visites sur le site » avec le lien."],
      ["TikTok Ads Manager", "créez une campagne « Trafic » et collez le lien comme destination."]],
  },
};

/**
 * Le vendeur fait sa publicité LUI-MÊME, sur SON compte (Facebook, Instagram ou TikTok) : Shoppy prépare le lien, le texte et la photo,
 * puis ouvre la plateforme. Aucune campagne n'est créée ni payée par Shoppy.
 */
export function SocialPromoKit({ items, shopName, platform }: { items: PromoItem[]; shopName: string; platform: Platform }) {
  const c = CFG[platform];
  const [key, setKey] = useState(items[0]?.key ?? "");
  const item = items.find((i) => i.key === key) ?? items[0];
  const link = item ? `${item.url}${item.url.includes("?") ? "&" : "?"}src=${platform}&campagne=${platform}-ads` : "";
  const initial = useMemo(() => (item ? c.text(item, shopName, link) : ""), [c, item, link, shopName]);
  const [edited, setEdited] = useState<Record<string, string>>({});
  const text = edited[key] ?? initial;
  if (!item) return null;

  const copy = async (v: string, msg: string) => { if (await copyText(v)) toast(msg); else toast("Copie impossible : sélectionnez le texte à la main."); };
  async function downloadPhoto() {
    if (!item?.image) return;
    try {
      let blob = await (await fetch(item.image)).blob();
      // JPEG : format accepté partout (Instagram et TikTok refusent parfois le WebP).
      if (blob.type !== "image/jpeg") {
        try {
          const bmp = await createImageBitmap(blob);
          const cv = document.createElement("canvas"); cv.width = bmp.width; cv.height = bmp.height;
          const ctx = cv.getContext("2d")!; ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, cv.width, cv.height); ctx.drawImage(bmp, 0, 0);
          blob = await new Promise<Blob>((ok, ko) => cv.toBlob((b) => (b ? ok(b) : ko(new Error("jpeg"))), "image/jpeg", 0.92));
        } catch { /* on garde le format d'origine */ }
      }
      const a = document.createElement("a"); a.href = URL.createObjectURL(blob);
      a.download = `${item.title.replace(/[^\p{L}\p{N}]+/gu, "-").slice(0, 60) || "photo"}.${(blob.type.split("/")[1] || "jpg").replace("jpeg", "jpg")}`;
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    } catch { window.open(item.image, "_blank", "noopener"); }
  }
  const sec = c.secondary(link);

  return (
    <section className="card space-y-4 p-5">
      <div>
        <label htmlFor={`promo-item-${platform}`} className="text-sm font-semibold">1. Que voulez-vous promouvoir ?</label>
        <select id={`promo-item-${platform}`} className="field mt-2" value={key} onChange={(e) => setKey(e.target.value)}>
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
          {item.image && <button type="button" className="btn btn-secondary btn-sm press" onClick={downloadPhoto}><Icon name="download" size={16} />Enregistrer la photo</button>}
        </div>
      </div>

      <div className="space-y-2">
        <p className="text-sm font-semibold">3. Lancez votre publicité sur votre compte {c.name}</p>
        <a href={c.primary.href} target="_blank" rel="noopener noreferrer"
          onClick={() => { void copyText(c.primary.copyLink ? link : text); toast(c.primary.copyLink ? "Lien copié : collez-le comme destination" : "Texte copié : collez-le en légende"); }}
          className={`btn press w-full ${c.btn}`}><Icon name={c.icon} size={18} />{c.primary.label}</a>
        <a href={sec.href} target="_blank" rel="noopener noreferrer"
          className="btn btn-secondary press h-auto w-full whitespace-normal py-2.5 text-center"><Icon name={sec.icon} size={18} className="shrink-0" />{sec.label}</a>
        <ul className="space-y-1 pt-1 text-xs text-slate">{c.tips.map(([t, d]) => <li key={t}>• <b>{t}</b> : {d}</li>)}</ul>
      </div>
      <p className="rounded-xl bg-mist p-3 text-xs text-slate">C'est votre publicité, sur votre compte : vous choisissez et payez le budget directement à {platform === "tiktok" ? "TikTok" : "Meta"}. Shoppy by MSD ne crée rien à votre place et ne débite rien. Les visites venues de {c.name} apparaissent dans vos statistiques.</p>
    </section>
  );
}
