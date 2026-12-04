import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getProductBySlug, getShopBySlug, getTrustMap, searchProducts } from "@/lib/queries";
import { Gallery } from "@/components/product/Gallery";
import { BuyBox } from "@/components/product/BuyBox";
import { ContactButtons } from "@/components/product/ContactButtons";
import { ShareButton } from "@/components/product/ShareButtons";
import { FavoriteButton } from "@/components/product/FavoriteButton";
import { ProductGrid } from "@/components/product/ProductCard";
import { TrustMini } from "@/components/shop/Trust";
import { ShopAvatar } from "@/components/shop/ShopCard";
import { Icon } from "@/components/ui/Icon";
import { flashActive, flashUnit } from "@/lib/flash";
import { formatPrice } from "@/lib/format";
import { ReviewSummary } from "@/components/shop/ReviewSummary";
import { AskProduct } from "@/components/product/AskProduct";
import { CompareButton } from "@/components/product/Compare";
import { SITE } from "@/lib/site";
import { RecordView } from "@/components/product/RecordView";
import { DemoGate } from "@/components/product/DemoGate";
import { RentalBox } from "@/components/product/RentalBox";

export const revalidate = 60;

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const data = await getProductBySlug(slug);
  if (!data) return { title: "Produit introuvable" };
  const { product, images, shop } = data;
  const description = (product.description || `${product.title} chez ${shop.name}`).slice(0, 160);
  return {
    title: `${product.title} — ${formatPrice(product.price)}`,
    description,
    alternates: { canonical: `/p/${product.slug}` },
    openGraph: { title: product.title, description, url: `/p/${product.slug}`, images: images[0] ? [{ url: images[0].url, width: images[0].width || undefined, height: images[0].height || undefined }] : undefined },
  };
}

export default async function ProductPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const data = await getProductBySlug(slug);
  if (!data) notFound();
  const { product, images, variants, shop, category, trust } = data;
  const [shopInfo, similar] = await Promise.all([
    getShopBySlug(shop.slug),
    searchProducts({ category: product.category_id ?? undefined, perPage: 11, sort: "popular", available: true }),
  ]);
  // Produits similaires : même catégorie d'abord, complétés par le même rayon puis les produits tendance (jamais vide).
  let others = similar.items.filter((p) => p.id !== product.id);
  if (others.length < 6) {
    const more = await searchProducts({ domain: category?.domain_id ?? undefined, perPage: 12, sort: "popular", available: true });
    const fill = more.items.length > 1 ? more.items : (await searchProducts({ perPage: 12, sort: "popular", available: true })).items;
    others = [...others, ...fill.filter((p) => p.id !== product.id && !others.some((o) => o.id === p.id))];
  }
  others = others.slice(0, 10);
  const similarTrust = await getTrustMap(others.map((p) => p.shop.id));
  const url = `${SITE.url}/p/${product.slug}`;
  const waMessage = `Bonjour ${shop.name}, je suis intéressé(e) par « ${product.title} »${product.sku ? ` (réf. ${product.sku})` : ""} à ${formatPrice(product.price)}. ${url}`;
  const jsonLd = {
    "@context": "https://schema.org", "@type": "Product", name: product.title, description: product.description || undefined,
    image: images.map((i) => i.url), sku: product.sku || undefined, category: category?.name,
    brand: { "@type": "Brand", name: shop.name },
    offers: { "@type": "Offer", url, priceCurrency: "XOF", price: flashActive(product) ? flashUnit(product.price, product) : product.price,
      availability: product.availability === "out_of_stock" ? "https://schema.org/OutOfStock" : product.availability === "on_order" ? "https://schema.org/PreOrder" : "https://schema.org/InStock",
      seller: { "@type": "Organization", name: shop.name } },
    ...(trust && trust.reviews_count > 0 ? { aggregateRating: { "@type": "AggregateRating", ratingValue: trust.average_rating, reviewCount: trust.reviews_count } } : {}),
  };

  return (
    <div className="container-page py-4 md:py-8">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <nav aria-label="Fil d'Ariane" className="mb-4 flex items-center gap-1 overflow-hidden text-sm text-slate">
        <Link href="/explorer" className="hover:text-ink">Explorer</Link>
        {category && <><Icon name="chevron-right" size={14} /><Link href={`/explorer?categorie=${category.id}`} className="truncate hover:text-ink">{category.name}</Link></>}
      </nav>
      <div className="grid gap-6 md:grid-cols-2 md:gap-10">
        <Gallery images={images} title={product.title} />
        <div>
          <RecordView slug={product.slug} title={product.title} price={product.price} image={images[0]?.url ?? null} />
          <div className="flex items-start justify-between gap-3">
            <h1 className="text-[1.45rem] font-bold leading-tight md:text-3xl">{product.title}</h1>
            <div className="flex shrink-0 gap-1"><ShareButton url={`/p/${product.slug}`} title={product.title} shopId={shop.id} productId={product.id} compact /></div>
          </div>
          {shop.is_demo && <p className="mt-2 inline-flex rounded-full bg-mist px-3 py-1 text-xs font-semibold text-slate">Produit de démonstration</p>}
          <div className="mt-2"><TrustMini trust={trust} shopSlug={shop.slug} /></div>
          {product.rent_enabled && product.rent_price && product.rent_unit && !shop.is_demo && (
            <div className="mt-5"><RentalBox productId={product.id} price={product.rent_price} unit={product.rent_unit} deposit={product.rent_deposit ?? null} signedIn={false} path={`/p/${product.slug}`} /></div>)}
          {shop.is_demo ? (
            // Boutique fictive : numéros non affichés (ils pourraient appartenir à de vraies personnes), commande réservée à la démo.
            <div className="mt-5"><DemoGate>
              {product.rent_enabled && product.rent_price && product.rent_unit && <div className="mb-3"><RentalBox productId={product.id} price={product.rent_price} unit={product.rent_unit} deposit={product.rent_deposit ?? null} signedIn path={`/p/${product.slug}`} /></div>}
              {product.sale_enabled !== false && <BuyBox product={product} variants={variants} shop={shop} image={images[0]?.url ?? null} flash={flashActive(product)} />}
              <Link href={`/messages/ecrire?b=${shop.id}&p=${product.id}`} className="btn btn-secondary press mt-3 w-full"><Icon name="message" size={18} /> Écrire au vendeur</Link>
            </DemoGate></div>
          ) : (<>
            {product.sale_enabled !== false && <div className="mt-5"><BuyBox product={product} variants={variants} shop={shop} image={images[0]?.url ?? null} flash={flashActive(product)} /></div>}
            <div className="mt-3"><ContactButtons shopId={shop.id} productId={product.id} phone={shop.public_phone} whatsapp={shop.public_whatsapp} message={waMessage} /></div>
            <Link href={`/messages/ecrire?b=${shop.id}&p=${product.id}`} className="btn btn-secondary press mt-2 w-full"><Icon name="message" size={18} /> Écrire au vendeur</Link>
          </>)}
          <div className="mt-3 flex flex-wrap gap-2"><FavoriteButton productId={product.id} shopId={shop.id} variant="button" /><CompareButton productId={product.id} /></div>

          <Link href={`/b/${shop.slug}`} className="card press mt-6 flex items-center gap-3 p-3">
            <ShopAvatar shop={shop} size={48} />
            <div className="min-w-0 flex-1"><p className="truncate font-semibold">{shop.name}</p>
              <p className="flex items-center gap-1 text-xs text-slate"><Icon name="map-pin" size={12} />{shop.city}, {shop.region}</p></div>
            <span className="text-sm font-semibold text-orange-text">Voir la boutique</span>
          </Link>

          {shopInfo && shopInfo.zones.length > 0 && (
            <section className="mt-6"><h2 className="mb-2 font-semibold">Livraison et retrait</h2>
              <ul className="space-y-2 text-sm">{shopInfo.zones.map((z) => (
                <li key={z.id} className="flex items-start gap-2"><Icon name={z.method === "pickup" ? "store" : "truck"} size={18} className="mt-0.5 text-orange-text" />
                  <span><b>{z.name}</b> — {z.fee == null ? "frais à convenir avec le vendeur" : z.fee === 0 ? "gratuit" : formatPrice(z.fee)}, {z.min_days === z.max_days ? `${z.min_days} j` : `${z.min_days} à ${z.max_days} jours`}
                    {z.regions.length ? <span className="text-slate"> ({z.regions.join(", ")})</span> : null}</span></li>))}</ul>
            </section>
          )}
          {(!shopInfo || shopInfo.zones.length === 0) && (
            <section className="mt-6"><h2 className="mb-2 font-semibold">Livraison et retrait</h2>
              <p className="flex items-start gap-2 text-sm"><Icon name="truck" size={18} className="mt-0.5 text-orange-text" /><span>Le vendeur n&apos;a pas encore indiqué ses zones et tarifs de livraison : les frais et le délai sont à convenir avec lui avant la confirmation.</span></p>
            </section>
          )}
          <section className="mt-6"><h2 className="mb-2 font-semibold">Retours et échanges</h2>
            <p className="flex items-start gap-2 text-sm"><Icon name="shield" size={18} className="mt-0.5 text-orange-text" />
              <span className="whitespace-pre-line">{shop.return_policy || "Le vendeur n'a pas précisé sa politique de retour. Demandez-lui les conditions d'échange avant de commander."}</span></p>
          </section>
          <section className="mt-6"><h2 className="mb-2 font-semibold">Description</h2>
            <div className="whitespace-pre-line text-[0.95rem] leading-relaxed text-ink/90">{product.description || "Le vendeur n'a pas encore ajouté de description. Contactez-le pour plus de détails."}</div>
          </section>
          <AskProduct productId={product.id} title={product.title} whatsapp={shop.is_demo ? null : shop.public_whatsapp} />
          <ReviewSummary shopId={shop.id} />
        </div>
      </div>
      {others.length > 0 && (
        <section className="mt-10 border-t border-line pt-6"><h2 className="section-title mb-3 text-lg md:text-xl">Vous aimerez aussi</h2><ProductGrid items={others} trust={similarTrust} /></section>
      )}
    </div>
  );
}
