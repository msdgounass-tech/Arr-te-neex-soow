import { notFound } from "next/navigation";
import Link from "next/link";
import { requireShop } from "@/lib/auth";
import { getCategories, getDomains } from "@/lib/queries";
import { supabaseServer } from "@/lib/supabase/server";
import { ProductForm } from "@/components/seller/ProductForm";
import { PageTitle } from "@/components/ui/bits";
import { AiShortcut } from "@/components/ai/AiShortcut";
import type { Product, ProductImage, ProductVariant } from "@/lib/types";

export const metadata = { title: "Modifier le produit" };

export default async function EditProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { shop, canManage } = await requireShop();
  const sb = await supabaseServer();
  const [{ data }, domains, categories] = await Promise.all([
    sb.from("products").select("*, images:product_images(*), variants:product_variants(*)").eq("id", id).eq("shop_id", shop.id).maybeSingle(),
    getDomains(), getCategories()]);
  if (!data) notFound();
  const { images, variants, ...product } = data as Product & { images: ProductImage[]; variants: ProductVariant[] };
  return (<><PageTitle title={product.title} back="/vendeur/produits"
      action={product.status === "published" ? <Link href={`/p/${product.slug}`} className="link shrink-0 text-sm">Voir la fiche</Link> : undefined} />
    <div className="mb-5"><AiShortcut title="Shoppy AI" text="Améliorez cette fiche à partir de vos photos, ou préparez une publicité pour ce produit."
      links={[{ href: `/vendeur/ia/creer?produit=${product.id}`, label: "Améliorer la fiche" }, { href: `/vendeur/ia/publicite?produit=${product.id}`, label: "Publicité" }, { href: "/vendeur/ia/prix", label: "Marge" }]} /></div>
    <ProductForm product={product as Product} images={images.sort((a, b) => a.position - b.position)} variants={variants.sort((a, b) => a.position - b.position)}
      domains={domains} categories={categories} canManage={canManage} firstProduct={false} /></>);
}
