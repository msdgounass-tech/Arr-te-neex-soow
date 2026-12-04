import { requireShop } from "@/lib/auth";
import { supabaseServer } from "@/lib/supabase/server";
import { PageTitle, Pill } from "@/components/ui/bits";
import { AdminButton as Btn } from "@/components/admin/AdminButton";
import { CampaignLauncher } from "@/components/seller/GrowthTools";
import { LockedTool, toolGate, Usage } from "@/components/seller/ToolGate";
import { DataNote } from "@/components/ai/Locked";
import { stopCampaignAction } from "@/app/actions/growth";
import { formatDate, formatNumber } from "@/lib/format";

export const metadata = { title: "Campagnes sponsorisées" };
const TITLE = "Campagnes sponsorisées";
const SUB = "Vos produits dans les emplacements « Sponsorisé » de l'accueil et des catégories, avec affichages et clics mesurés.";

export default async function CampaignsPage() {
  const mine = await requireShop();
  const gate = await toolGate(mine, "sponsored");
  if (gate.level === "none" || !mine.canManage) return <LockedTool title={TITLE} subtitle={SUB} feature="sponsored" expired={!mine.canManage} />;
  const sb = await supabaseServer();
  const [{ data: prods }, { data: cats }, { data: camps }] = await Promise.all([
    sb.from("products").select("id, title, price").eq("shop_id", mine.shop.id).eq("status", "published").order("title"),
    sb.from("categories").select("id, name").eq("domain_id", mine.shop.domain_id).eq("active", true).order("position"),
    sb.from("sponsored_campaigns").select("id, starts_at, ends_at, stopped_at, impressions, clicks, product:products(title), category:categories(name)")
      .eq("shop_id", mine.shop.id).order("created_at", { ascending: false }).limit(30)]);
  const now = new Date().toISOString();
  type Camp = { id: string; starts_at: string; ends_at: string; stopped_at: string | null; impressions: number; clicks: number; product: { title: string } | null; category: { name: string } | null };
  const list = (camps ?? []) as unknown as Camp[];
  const running = list.filter((c) => !c.stopped_at && c.ends_at > now);
  return (
    <div className="space-y-6">
      <PageTitle title={TITLE} subtitle={SUB} />
      <Usage used={running.length} quota={gate.quota} label="Campagnes en cours (simultanées)" />
      <section className="card p-5"><h2 className="mb-3 font-semibold">Nouvelle campagne</h2>
        {(prods ?? []).length ? <CampaignLauncher products={(prods ?? []) as never} categories={(cats ?? []) as never} /> : <p className="text-sm text-slate">Publiez d'abord un produit.</p>}
      </section>
      <section className="card p-5"><h2 className="font-semibold">Mes campagnes</h2>
        {list.length ? <ul className="mt-3 divide-y divide-line">{list.map((c) => {
          const live = !c.stopped_at && c.ends_at > now;
          const ctr = c.impressions ? Math.round((c.clicks / c.impressions) * 1000) / 10 : null;
          return (
            <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
              <span><b>{c.product?.title ?? "Produit retiré"}</b>
                <span className="block text-xs text-slate">{c.category ? `Catégorie ${c.category.name}` : "Toute la marketplace"} · du {formatDate(c.starts_at)} au {formatDate(c.stopped_at ?? c.ends_at)}</span>
                <span className="block text-xs text-slate">{formatNumber(c.impressions)} affichage(s) · {formatNumber(c.clicks)} clic(s){ctr != null ? ` · ${String(ctr).replace(".", ",")} % de clics` : ""}</span></span>
              <span className="flex items-center gap-2"><Pill tone={live ? "success" : "neutral"}>{live ? "En cours" : "Terminée"}</Pill>
                {live && <Btn label="Arrêter" confirmText="Arrêter cette campagne ?" action={stopCampaignAction.bind(null, c.id)} />}</span></li>);
        })}</ul> : <p className="mt-2 text-sm text-slate">Aucune campagne pour le moment.</p>}
      </section>
      <DataNote>Les campagnes sont incluses dans la formule Business, sans paiement supplémentaire. Les produits sont toujours affichés avec la mention « Sponsorisé ». Les affichages et clics sont comptés par le serveur de Shoppy, sans aucune donnée personnelle.</DataNote>
    </div>
  );
}
