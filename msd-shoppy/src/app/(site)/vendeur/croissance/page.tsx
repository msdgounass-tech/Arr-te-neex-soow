import { requireShop } from "@/lib/auth";
import { supabaseServer } from "@/lib/supabase/server";
import { PageTitle, Pill } from "@/components/ui/bits";
import { AdminButton as Btn } from "@/components/admin/AdminButton";
import { FeatureLauncher, RelanceForm } from "@/components/seller/GrowthTools";
import { LockedTool, toolGate, Usage } from "@/components/seller/ToolGate";
import { DataNote } from "@/components/ai/Locked";
import { unfeatureAction } from "@/app/actions/growth";
import { formatDate } from "@/lib/format";

export const metadata = { title: "Mise en avant et relances" };
const TITLE = "Mise en avant et relances";
const SUB = "Placez vos meilleurs produits « À la une » et prévenez les clients qui les ont mis en favori.";

export default async function GrowthPage() {
  const mine = await requireShop();
  const [feat, relance] = await Promise.all([toolGate(mine, "featured"), toolGate(mine, "reengage")]);
  if ((feat.level === "none" && relance.level === "none") || !mine.canManage)
    return <LockedTool title={TITLE} subtitle={SUB} feature="featured" expired={!mine.canManage} />;
  const sb = await supabaseServer();
  const monthStart = new Date(); monthStart.setUTCDate(1); monthStart.setUTCHours(0, 0, 0, 0);
  const [{ data: prods }, { count: sent }, { data: logs }] = await Promise.all([
    sb.from("products").select("id, title, price, featured_until").eq("shop_id", mine.shop.id).eq("status", "published").order("title"),
    sb.from("reengage_log").select("id", { count: "exact", head: true }).eq("shop_id", mine.shop.id).gte("created_at", monthStart.toISOString()),
    sb.from("reengage_log").select("id, recipients, created_at, product:products(title)").eq("shop_id", mine.shop.id).order("created_at", { ascending: false }).limit(10)]);
  const rows = (prods ?? []) as { id: string; title: string; price: number; featured_until: string | null }[];
  const now = new Date().toISOString();
  const featured = rows.filter((p) => p.featured_until && p.featured_until > now);
  // Nombre de clients joignables par produit (favori + accord promotionnel), sans jamais révéler leur identité.
  const interested = relance.level !== "none"
    ? await Promise.all(rows.slice(0, 60).map(async (p) => ({ ...p, interested: Number((await sb.rpc("interested_count", { p_product: p.id })).data ?? 0) })))
    : [];
  const reachable = interested.filter((p) => p.interested > 0).sort((a, b) => b.interested - a.interested);
  return (
    <div className="space-y-6">
      <PageTitle title={TITLE} subtitle={SUB} />

      <section className="card space-y-4 p-5">
        <div className="flex items-center justify-between gap-3"><h2 className="font-semibold">Mise en avant « À la une »</h2>{feat.level === "none" && <Pill>Formule Pro</Pill>}</div>
        {feat.level === "none" ? <p className="text-sm text-slate">Incluse à partir de la formule Pro.</p> : <>
          <p className="text-sm text-slate">Vos produits apparaissent dans le rail « À la une » de l'accueil, toujours signalés comme mis en avant par la boutique.</p>
          <Usage used={featured.length} quota={feat.quota} label="Produits à la une (simultanés)" />
          {rows.length ? <FeatureLauncher products={rows.filter((p) => !featured.includes(p))} /> : <p className="text-sm text-slate">Publiez d'abord un produit.</p>}
          {featured.length > 0 && <ul className="divide-y divide-line">{featured.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"><span><b>{p.title}</b><span className="block text-xs text-slate">À la une jusqu'au {formatDate(p.featured_until!, true)}</span></span>
              <Btn label="Retirer" action={unfeatureAction.bind(null, p.id)} /></li>))}</ul>}
        </>}
      </section>

      <section className="card space-y-4 p-5">
        <div className="flex items-center justify-between gap-3"><h2 className="font-semibold">Relance des clients intéressés</h2>{relance.level === "none" && <Pill>Formule Pro</Pill>}</div>
        {relance.level === "none" ? <p className="text-sm text-slate">Incluse à partir de la formule Pro.</p> : <>
          <p className="text-sm text-slate">Une notification est envoyée aux clients qui ont mis le produit en favori <b>et</b> accepté de recevoir des offres. Vous voyez seulement leur nombre, jamais leur identité.</p>
          <Usage used={sent ?? 0} quota={relance.quota} label="Relances utilisées ce mois-ci" />
          {reachable.length ? <RelanceForm products={reachable} />
            : <p className="rounded-xl bg-mist p-3 text-sm text-slate">Aucun de vos produits n'a encore de client joignable. Partagez vos fiches : chaque favori avec accord compte.</p>}
          {(logs ?? []).length > 0 && <ul className="divide-y divide-line text-sm">{(logs ?? []).map((l) => (
            <li key={l.id} className="flex justify-between gap-3 py-2"><span>{(l.product as unknown as { title: string } | null)?.title ?? "Produit retiré"}</span><span className="text-slate">{l.recipients} client(s) · {formatDate(l.created_at)}</span></li>))}</ul>}
        </>}
      </section>
      <DataNote>Limites de respect des clients : une relance par produit et par semaine, trois messages promotionnels par jour au plus pour chaque client, aucun lien externe dans le message.</DataNote>
    </div>
  );
}
