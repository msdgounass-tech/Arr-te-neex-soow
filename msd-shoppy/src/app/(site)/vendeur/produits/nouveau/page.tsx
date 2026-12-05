import { requireShop } from "@/lib/auth";
import { getCategories, getDomains } from "@/lib/queries";
import { supabaseServer } from "@/lib/supabase/server";
import { ProductForm } from "@/components/seller/ProductForm";
import { PageTitle } from "@/components/ui/bits";
import { aiFillAccess } from "@/lib/ai/fill";

export const metadata = { title: "Nouveau produit" };

export default async function NewProductPage({ searchParams }: { searchParams: Promise<{ bienvenue?: string; titre?: string }> }) {
  const { bienvenue, titre } = await searchParams;
  const { shop, canManage } = await requireShop();
  const sb = await supabaseServer();
  const [domains, categories, { count }, ai] = await Promise.all([getDomains(), getCategories(),
    sb.from("products").select("id", { count: "exact", head: true }).eq("shop_id", shop.id).eq("status", "published"), aiFillAccess()]);
  return (<><PageTitle title="Nouveau produit" back="/vendeur/produits" />
    {(bienvenue || !count) && <div className="mb-4 rounded-2xl bg-orange-soft p-4 text-sm text-orange-text"><b className="block">Votre premier produit en 3 étapes</b>
      1. Ajoutez 3 photos dans « Remplir avec Shoppy AI ». 2. Indiquez le prix. 3. Relisez et publiez. Comptez environ 5 minutes.</div>}
    <ProductForm product={null} images={[]} variants={[]} domains={domains} categories={categories} canManage={canManage} firstProduct={!count} ai={ai} initialTitle={titre?.slice(0, 120)} /></>);
}
