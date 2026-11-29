import Link from "next/link";
import { supabaseServer } from "@/lib/supabase/server";
import { salesFindings, stockAlerts } from "@/lib/insights";
import { getSalesInsights } from "@/lib/ai/data";
import { isCampaignTime, upcomingEvents } from "@/lib/calendar";
import { Icon } from "@/components/ui/Icon";
import type { Shop } from "@/lib/types";

type Action = { title: string; text: string; href: string; cta: string; icon: string; tone: "danger" | "orange" | "success" };

/** « Vos 3 actions du jour » : priorités calculées sur les données réelles de la boutique (aucun appel d'IA payant). */
export async function TodayActions({ shop, pending }: { shop: Shop; pending: number }) {
  const sb = await supabaseServer();
  const [s, { data: domain }, { data: demand }] = await Promise.all([getSalesInsights(30), sb.from("domains").select("slug").eq("id", shop.domain_id).maybeSingle(),
    sb.rpc("demand_insights", { p_days: 7, p_domain: shop.domain_id })]);
  const unmet = ((demand as { unmet_searches?: { term: string; count: number }[] } | null)?.unmet_searches ?? [])[0];
  const out: Action[] = [];
  const push = (a: Action) => { if (out.length < 3) out.push(a); };
  const published = s?.products.filter((p) => p.status === "published") ?? [];

  if (pending > 0) push({ title: `Répondre à ${pending} commande${pending > 1 ? "s" : ""}`, text: "Un client attend votre confirmation. Répondre vite rassure et améliore votre badge.", href: "/vendeur/commandes?statut=pending", cta: "Répondre", icon: "bell", tone: "danger" });
  if (!published.length) push({ title: "Publier votre premier produit", text: "Ajoutez 3 photos : Shoppy AI rédige le titre et la description pour vous.", href: "/vendeur/produits/nouveau", cta: "Créer avec Shoppy AI", icon: "sparkles", tone: "orange" });
  if (s) for (const a of stockAlerts(s).filter((x) => x.level === "rupture" || x.level === "faible").slice(0, 1))
    push({ title: `Stock : « ${a.title} »`, text: a.text, href: `/vendeur/produits/${a.productId}`, cta: "Mettre à jour", icon: "package", tone: "danger" });
  const ev = upcomingEvents().find((e) => isCampaignTime(e) && (!domain?.slug || e.domains.includes(domain.slug)));
  if (ev) push({ title: `${ev.name} dans ${ev.daysLeft} jour(s)`, text: `${ev.angle} : c'est le moment de préparer votre campagne.`, href: "/vendeur/ia/calendrier", cta: "Préparer", icon: "clock", tone: "orange" });
  if (unmet) push({ title: `${unmet.count} personnes ont cherché « ${unmet.term} »`, text: "Cette semaine sur Shoppy, presque aucun produit ne correspond. Vous en vendez ?", href: "/vendeur/produits/nouveau", cta: "Ajouter ce produit", icon: "search", tone: "orange" });
  if (s) for (const f of salesFindings(s).filter((x) => x.kind === "views_no_orders").slice(0, 1))
    push({ title: f.title, text: f.text, href: `/vendeur/produits/${f.productId}`, cta: "Améliorer la fiche", icon: "edit", tone: "orange" });
  const weak = published.filter((p) => p.quality < 70).sort((a, b) => b.views - a.views)[0];
  if (weak) push({ title: `Améliorer « ${weak.title} »`, text: `Qualité de la fiche : ${weak.quality}/100. Une meilleure fiche se vend mieux.`, href: `/vendeur/produits/${weak.id}`, cta: "Améliorer", icon: "edit", tone: "orange" });
  if (!shop.logo_url || (shop.description ?? "").length < 40) push({ title: "Compléter votre boutique", text: "Logo et description rassurent les clients avant leur première commande.", href: "/vendeur/boutique", cta: "Compléter", icon: "store", tone: "orange" });
  push({ title: "Partager votre boutique", text: "Un statut WhatsApp avec votre affiche attire vos premiers clients.", href: "/vendeur/promouvoir", cta: "Partager", icon: "share", tone: "success" });
  push({ title: "Préparer une publicité", text: "Shoppy AI rédige vos textes WhatsApp, Facebook, Instagram et TikTok en quelques secondes.", href: "/vendeur/ia/publicite", cta: "Préparer", icon: "sparkles", tone: "success" });
  push({ title: "Consulter votre plan de la semaine", text: "Shoppy AI regroupe toutes ses recommandations.", href: "/vendeur/ia/plan", cta: "Voir", icon: "list", tone: "success" });

  return (
    <section aria-labelledby="today" className="space-y-3">
      <h2 id="today" className="flex items-center gap-2 text-lg font-bold"><Icon name="sparkles" size={20} className="text-orange-text" /> Vos 3 actions du jour</h2>
      <ol className="grid grid-cols-1 gap-3 md:grid-cols-3">{out.map((a, i) => (
        <li key={a.title}><Link href={a.href} className="card press flex h-full flex-col gap-2 p-4 hover:border-[#cfd3db]">
          <span className="flex items-center gap-2"><span className={`grid h-7 w-7 place-items-center rounded-full text-sm font-bold text-white ${a.tone === "danger" ? "bg-danger" : a.tone === "success" ? "bg-success" : "bg-orange-strong"}`}>{i + 1}</span>
            <b className="min-w-0 flex-1 text-sm">{a.title}</b></span>
          <span className="flex-1 text-sm text-slate">{a.text}</span>
          <span className="inline-flex items-center gap-0.5 text-sm font-semibold text-orange-text">{a.cta} <Icon name="chevron-right" size={15} /></span></Link></li>))}</ol>
    </section>
  );
}
