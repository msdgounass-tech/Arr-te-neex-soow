import { requireShop } from "@/lib/auth";
import { supabaseServer } from "@/lib/supabase/server";
import { PageTitle, Pill } from "@/components/ui/bits";
import { AdminButton as Btn } from "@/components/admin/AdminButton";
import { FlashLauncher } from "@/components/seller/GrowthTools";
import { LockedTool, toolGate, Usage } from "@/components/seller/ToolGate";
import { DataNote } from "@/components/ai/Locked";
import { stopFlashAction } from "@/app/actions/growth";
import { flashUnit } from "@/lib/flash";
import { formatDate, formatPrice } from "@/lib/format";

export const metadata = { title: "Ventes flash" };
const TITLE = "Ventes flash";
const SUB = "Une remise limitée dans le temps, affichée avec un compte à rebours sur la page publique « Ventes flash ».";

export default async function SellerFlashPage() {
  const mine = await requireShop();
  const gate = await toolGate(mine, "flash_sale");
  if (gate.level === "none" || !mine.canManage) return <LockedTool title={TITLE} subtitle={SUB} feature="flash_sale" expired={!mine.canManage} />;
  const sb = await supabaseServer();
  const { data } = await sb.from("products").select("id, title, price, status, availability, flash_percent, flash_starts_at, flash_ends_at")
    .eq("shop_id", mine.shop.id).eq("status", "published").neq("availability", "out_of_stock").order("title");
  const now = Date.now();
  const rows = (data ?? []) as { id: string; title: string; price: number; flash_percent: number | null; flash_starts_at: string | null; flash_ends_at: string | null }[];
  const active = rows.filter((p) => p.flash_percent && p.flash_ends_at && new Date(p.flash_ends_at).getTime() > now);
  const free = rows.filter((p) => !active.includes(p));
  const { data: left } = await sb.rpc("shop_flash_left", { p_shop: mine.shop.id });
  const remaining = typeof left === "number" ? left : 0;
  return (
    <div className="space-y-6">
      <PageTitle title={TITLE} subtitle={SUB} />
      <Usage used={5 - remaining} quota={5} label="Ventes flash lancées ce mois-ci (5 par mois, toutes formules)" />
      <section className="card p-5"><h2 className="mb-3 font-semibold">Lancer une vente flash</h2>
        {remaining <= 0 ? <p className="text-sm text-slate">Vous avez utilisé vos 5 ventes flash de ce mois. Vous pourrez en lancer de nouvelles le 1er du mois prochain ; modifier une vente en cours reste possible.</p>
          : free.length ? <FlashLauncher products={free.map((p) => ({ id: p.id, title: p.title, price: p.price }))} />
          : <p className="text-sm text-slate">Aucun produit publié et disponible sans vente flash en cours.</p>}
      </section>
      <section className="card p-5"><h2 className="font-semibold">En cours</h2>
        {active.length ? <ul className="mt-3 divide-y divide-line">{active.map((p) => (
          <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
            <span><b>{p.title}</b><span className="block text-xs text-slate">{formatPrice(flashUnit(p.price, p, now))} au lieu de {formatPrice(p.price)} · jusqu'au {formatDate(p.flash_ends_at!, true)}</span></span>
            <span className="flex items-center gap-2"><Pill tone="orange">−{p.flash_percent} %</Pill><Btn label="Arrêter" confirmText="Arrêter cette vente flash ?" action={stopFlashAction.bind(null, p.id)} /></span></li>))}</ul>
          : <p className="mt-2 text-sm text-slate">Aucune vente flash en cours.</p>}
      </section>
      <DataNote>Règles anti-fausse remise appliquées par Shoppy : remise de 5 à 70 %, durée de 1 heure à 7 jours, prix de base bloqué pendant la vente, aucune vente flash si le prix a été augmenté dans les 7 derniers jours, et 48 heures d'attente entre deux ventes flash d'un même produit.</DataNote>
    </div>
  );
}
