import Image from "next/image";
import Link from "next/link";
import { getProductCardsByIds, getTrustMap } from "@/lib/queries";
import { supabasePublic } from "@/lib/supabase/public";
import { formatPrice } from "@/lib/format";
import { PageTitle, Stars } from "@/components/ui/bits";
import { ClearCompare } from "@/components/product/Compare";

export const metadata = { title: "Comparer des produits", robots: { index: false } };
const AV: Record<string, string> = { in_stock: "En stock", out_of_stock: "Rupture", on_order: "Sur commande" };

export default async function ComparePage({ searchParams }: { searchParams: Promise<{ ids?: string }> }) {
  const { ids } = await searchParams;
  const list = (ids ?? "").split(",").filter((x) => /^[0-9a-f-]{36}$/.test(x)).slice(0, 3);
  const items = list.length ? await getProductCardsByIds(list) : [];
  const [trust, { data: zones }] = await Promise.all([getTrustMap(items.map((p) => p.shop.id)),
    supabasePublic().from("shop_delivery_zones").select("shop_id, fee, min_days, max_days").in("shop_id", items.map((p) => p.shop.id)).eq("active", true)]);
  const delivery = (shopId: string) => { const z = (zones ?? []).filter((x) => x.shop_id === shopId); if (!z.length) return "À convenir";
    const fees = z.map((x) => x.fee).filter((f): f is number => f != null); const days = Math.min(...z.map((x) => x.min_days));
    return `${fees.length ? (Math.min(...fees) === 0 ? "Gratuite" : `dès ${formatPrice(Math.min(...fees))}`) : "Frais à convenir"} · ${days === 0 ? "le jour même" : `${days} j min.`}`; };
  const cheapest = items.length ? Math.min(...items.map((p) => p.price)) : 0;
  const rows: [string, (p: (typeof items)[number]) => React.ReactNode][] = [
    ["Prix", (p) => <b className={p.price === cheapest && items.length > 1 ? "text-success" : ""}>{formatPrice(p.price)}{p.price === cheapest && items.length > 1 ? " · le moins cher" : ""}</b>],
    ["Disponibilité", (p) => AV[p.availability] ?? p.availability],
    ["Boutique", (p) => <Link href={`/b/${p.shop.slug}`} className="link">{p.shop.name}</Link>],
    ["Ville", (p) => p.shop.city],
    ["Avis de la boutique", (p) => { const t = trust[p.shop.id]; return t?.reviews_count ? <span className="flex items-center gap-1"><Stars value={t.average_rating ?? 0} /> {t.average_rating} ({t.reviews_count})</span> : "Pas encore d'avis"; }],
    ["Commandes terminées", (p) => trust[p.shop.id]?.completed_orders ?? 0],
    ["Livraison", (p) => delivery(p.shop.id)],
  ];
  return (
    <div className="container-page py-6 md:py-10">
      <PageTitle title="Comparer des produits" back="/explorer" />
      {items.length < 2 ? <p className="text-slate">Ajoutez au moins 2 produits avec le bouton « Comparer » sur leur fiche.</p> : (
        <div className="overflow-x-auto"><table className="w-full min-w-[520px] border-separate border-spacing-x-2 text-left text-sm">
          <thead><tr><th className="w-28" />{items.map((p) => (
            <th key={p.id} className="align-top font-normal"><Link href={`/p/${p.slug}`} className="block">
              <span className="relative block aspect-square overflow-hidden rounded-2xl bg-mist">{p.image && <Image src={p.image.url} alt="" fill sizes="200px" className="object-cover" />}</span>
              <b className="mt-2 line-clamp-2 block">{p.title}</b></Link></th>))}</tr></thead>
          <tbody>{rows.map(([label, cell]) => (
            <tr key={label}><th scope="row" className="border-t border-line py-2 text-xs font-medium text-slate">{label}</th>
              {items.map((p) => <td key={p.id} className="border-t border-line py-2">{cell(p)}</td>)}</tr>))}</tbody>
        </table></div>)}
      <div className="mt-6"><ClearCompare /></div>
    </div>
  );
}
