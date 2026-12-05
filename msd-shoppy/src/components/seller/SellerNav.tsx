"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { Sheet } from "@/components/ui/Sheet";

type Item = readonly [href: string, label: string, icon: string];
type Group = { id: string; label: string; icon: string; items: readonly Item[] };

/** Menu de l'espace vendeur, regroupé par usage : aucun outil supprimé, tout est rangé dans 6 menus. */
export const SELLER_GROUPS: readonly Group[] = [
  { id: "quotidien", label: "Au quotidien", icon: "grid", items: [
    ["/vendeur", "Tableau de bord", "grid"], ["/vendeur/commandes", "Commandes", "package"], ["/messages", "Messages", "message"],
    ["/vendeur/locations", "Locations", "clock"], ["/vendeur/reclamations", "Réclamations", "flag"],
  ] },
  { id: "boutique", label: "Ma boutique", icon: "store", items: [
    ["/vendeur/produits", "Produits", "tag"], ["/vendeur/boutique", "Informations de la boutique", "store"], ["/vendeur/livraison", "Livraison", "truck"],
    ["/vendeur/absence", "Mode absence", "clock"], ["/vendeur/equipe", "Employés", "users"], ["/vendeur/abonnement", "Abonnement", "wallet"],
  ] },
  { id: "analyses", label: "Ce qui marche (Shoppy AI)", icon: "sparkles", items: [
    ["/vendeur/ia", "Vue d'ensemble Shoppy AI", "sparkles"], ["/vendeur/ia/ventes", "Produits qui marchent et qui ne marchent pas", "trend-up"],
    ["/vendeur/ia/marche", "Produits gagnants (Shoppy, Facebook, TikTok)", "trending"], ["/vendeur/ia/concurrents", "Produits des concurrents", "eye"],
    ["/vendeur/ia/prix", "Mes prix", "tag"], ["/vendeur/ia/stock", "Mon stock", "package"], ["/vendeur/statistiques", "Statistiques", "chart"],
    ["/vendeur/ia/plan", "Plan d'action de la semaine", "check"], ["/vendeur/ia/calendrier", "Calendrier des fêtes", "clock"], ["/vendeur/ia/conseiller", "Poser une question", "message"],
  ] },
  { id: "publicite", label: "Publicité et promotions", icon: "megaphone", items: [
    ["/vendeur/facebook-ads", "Facebook Ads (promouvoir ma boutique)", "facebook"], ["/vendeur/instagram-ads", "Instagram (promouvoir ma boutique)", "instagram"], ["/vendeur/tiktok-ads", "TikTok Ads (promouvoir ma boutique)", "tiktok"], ["/vendeur/ia/publicite", "Textes de pub Facebook, Instagram, TikTok", "megaphone"], ["/vendeur/ia/creer", "Textes et photos produits (IA)", "image"],
    ["/vendeur/ventes-flash", "Ventes flash", "bolt"], ["/vendeur/croissance", "Mise en avant et relances", "rocket"], ["/vendeur/campagnes", "Campagnes sponsorisées", "megaphone"],
    ["/vendeur/coupons", "Coupons", "receipt"], ["/vendeur/promouvoir", "Partager (WhatsApp, affiche)", "share"],
    ["/vendeur/ia/fidelisation", "Fidéliser mes clients", "heart"], ["/vendeur/parrainage", "Parrainage", "user"],
  ] },
  { id: "confiance", label: "Confiance", icon: "shield", items: [["/vendeur/confiance", "Confiance et qualité", "shield"]] },
  { id: "aide", label: "Aide", icon: "help", items: [["/vendeur/assistant", "Assistant de démarrage", "bulb"], ["/vendeur/formation", "Formation", "badge"]] },
];
/** Liste à plat (compatibilité avec les autres écrans). */
export const SELLER_LINKS = SELLER_GROUPS.flatMap((g) => g.items);
/** Pages réservées au propriétaire : masquées pour les employés. */
const OWNER_ONLY = new Set(["/vendeur/boutique", "/vendeur/equipe", "/vendeur/abonnement", "/vendeur/parrainage", "/vendeur/confiance"]);
const QUICK = ["/vendeur", "/vendeur/commandes", "/vendeur/produits", "/vendeur/ia/ventes"];

export function SellerNav({ pending, isOwner = true }: { pending: number; isOwner?: boolean }) {
  const path = usePathname();
  const groups = SELLER_GROUPS.map((g) => ({ ...g, items: g.items.filter(([h]) => isOwner || !OWNER_ONLY.has(h)) })).filter((g) => g.items.length);
  // Lien actif : le plus précis qui correspond (« /vendeur/ia/ventes » plutôt que « /vendeur/ia »).
  const all = groups.flatMap((g) => g.items.map(([h]) => h));
  const current = all.filter((h) => (h === "/vendeur" ? path === h : path === h || path.startsWith(h + "/"))).sort((a, b) => b.length - a.length)[0];
  const currentGroup = groups.find((g) => g.items.some(([h]) => h === current))?.id ?? "quotidien";
  const [open, setOpen] = useState<Set<string>>(() => new Set([currentGroup]));
  const [sheet, setSheet] = useState(false);
  useEffect(() => { setOpen((o) => (o.has(currentGroup) ? o : new Set([...o, currentGroup]))); setSheet(false); }, [currentGroup, path]);
  const toggle = (id: string) => setOpen((o) => { const n = new Set(o); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const badge = (h: string) => (h === "/vendeur/commandes" && pending > 0 ? pending : 0);
  const label = all.length ? groups.flatMap((g) => g.items).find(([h]) => h === current)?.[1] : undefined;

  const linkRow = ([href, text, icon]: Item) => (
    <li key={href}><Link href={href} aria-current={href === current ? "page" : undefined}
      className={`press flex min-h-11 items-center gap-3 rounded-xl px-3 py-2 text-sm ${href === current ? "bg-orange-soft font-semibold text-orange-text" : "hover:bg-mist"}`}>
      <Icon name={icon} size={18} /><span className="flex-1 leading-snug">{text}</span>
      {badge(href) > 0 && <span className="rounded-full bg-orange-strong px-2 text-xs font-bold text-white">{badge(href)}</span>}
    </Link></li>
  );

  return (
    <>
      {/* Téléphone : 4 raccourcis + un seul bouton qui ouvre tout le menu, rangé par thème. */}
      <div className="md:hidden">
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setSheet(true)} className="press btn btn-secondary btn-sm shrink-0" aria-haspopup="dialog">
            <Icon name="menu" size={18} /> Menu
          </button>
          <nav aria-label="Raccourcis vendeur" className="no-scrollbar -mr-4 flex gap-2 overflow-x-auto pr-4">
            {QUICK.filter((h) => all.includes(h)).map((h) => {
              const it = SELLER_LINKS.find(([x]) => x === h)!;
              return <Link key={h} href={h} aria-current={h === current ? "page" : undefined} className="chip press shrink-0">
                {h === "/vendeur/ia/ventes" ? "Ce qui marche" : it[1]}{badge(h) ? ` (${badge(h)})` : ""}</Link>;
            })}
          </nav>
        </div>
        {label && !QUICK.includes(current ?? "") && <p className="mt-2 text-xs text-slate">Vous êtes dans : <b className="text-ink">{label}</b></p>}
        <Sheet open={sheet} onClose={() => setSheet(false)} title="Menu de la boutique">
          <div className="space-y-4 pb-4">
            {groups.map((g) => (
              <section key={g.id}><h3 className="mb-1 px-3 text-xs font-bold uppercase tracking-wide text-slate">{g.label}</h3>
                <ul className="space-y-0.5">{g.items.map(linkRow)}</ul></section>))}
          </div>
        </Sheet>
      </div>

      {/* Ordinateur : 6 menus repliables ; celui de la page en cours est ouvert. */}
      <nav aria-label="Espace vendeur" className="hidden md:block">
        <ul className="space-y-1">{groups.map((g) => {
          const isOpen = open.has(g.id);
          const count = g.items.reduce((n, [h]) => n + badge(h), 0);
          return (
            <li key={g.id}>
              <button type="button" onClick={() => toggle(g.id)} aria-expanded={isOpen}
                className={`press flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-semibold hover:bg-mist ${g.id === currentGroup ? "text-ink" : "text-slate"}`}>
                <Icon name={g.icon} size={18} /><span className="flex-1">{g.label}</span>
                {!isOpen && count > 0 && <span className="rounded-full bg-orange-strong px-2 text-xs font-bold text-white">{count}</span>}
                <Icon name="chevron-down" size={16} className={`transition-transform duration-150 ${isOpen ? "rotate-180" : ""}`} />
              </button>
              <div className="accordion" data-open={isOpen} inert={!isOpen}><div>
                <ul className="ml-3 space-y-0.5 border-l border-line pb-1 pl-2">{g.items.map(linkRow)}</ul>
              </div></div>
            </li>);
        })}</ul>
      </nav>
    </>
  );
}
