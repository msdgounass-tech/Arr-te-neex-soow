import Link from "next/link";
import { requireShop } from "@/lib/auth";
import { SITE } from "@/lib/site";
import { FacebookPromoKit, type PromoItem } from "@/components/meta/FacebookPromoKit";
import { supabaseServer } from "@/lib/supabase/server";
import { metaConfigured } from "@/lib/meta/graph";
import { metaChoices } from "@/app/actions/meta";
import { AdForm, AdRowActions, DisconnectButton, TargetsForm } from "@/components/meta/MetaForms";
import { Icon } from "@/components/ui/Icon";
import { formatDate, formatNumber } from "@/lib/format";

export const metadata = { title: "Facebook Ads" };

const ERR: Record<string, string> = {
  config: "La connexion Facebook Ads n'est pas encore activée sur Shoppy by MSD.",
  refus: "Vous avez annulé l'autorisation sur Facebook. Rien n'a été connecté.",
  etat: "La connexion a expiré ou n'a pas pu être vérifiée. Recommencez.",
  meta: "Facebook n'a pas validé la connexion. Recommencez dans un instant.",
  enregistrement: "La connexion n'a pas pu être enregistrée. Recommencez.",
  demo: "Boutique de démonstration : la connexion Facebook Ads est réservée aux vraies boutiques. Créez votre propre compte pour l'utiliser.",
};
const STATUS: Record<string, [string, string]> = { paused: ["En pause", "bg-mist text-slate"], active: ["Active", "bg-success-soft text-success"], error: ["Incomplète", "bg-danger-soft text-danger"] };

type Conn = { fb_user_name: string; token_expires_at: string | null; ad_account_id: string | null; ad_account_name: string; currency: string; page_id: string | null; page_name: string };
type AdRow = { id: string; title: string; campaign_id: string; ad_account_id: string; daily_budget: number; currency: string; days: number; status: string; error: string | null; created_at: string };

export default async function FacebookAdsPage({ searchParams }: { searchParams: Promise<{ connecte?: string; erreur?: string; changer?: string; produit?: string }> }) {
  const { shop, canManage, isOwner } = await requireShop();
  const q = await searchParams;
  const sb = await supabaseServer();
  // Kit « Promouvoir sur Facebook » : le vendeur fait lui-même sa publicité sur son compte (aucune configuration Meta requise).
  const { data: pub } = await sb.from("products").select("id, slug, title, price, images:product_images(url, position)").eq("shop_id", shop.id).eq("status", "published").order("updated_at", { ascending: false }).limit(100);
  const shopItem: PromoItem = { key: "boutique", kind: "shop", title: shop.name, url: `${SITE.url}/b/${shop.slug}`, image: shop.logo_url ?? shop.cover_url };
  const prodItems: PromoItem[] = ((pub ?? []) as { id: string; slug: string; title: string; price: number; images: { url: string; position: number }[] }[])
    .map((p) => ({ key: p.id, kind: "product", title: p.title, price: p.price, url: `${SITE.url}/p/${p.slug}`, image: [...(p.images ?? [])].sort((a, b) => a.position - b.position)[0]?.url ?? null }));
  const chosen = prodItems.find((p) => p.key === q.produit);
  const kitItems = chosen ? [chosen, shopItem, ...prodItems.filter((p) => p !== chosen)] : [shopItem, ...prodItems];
  // Connexion directe à l'API Meta : option avancée, uniquement si l'application Meta est configurée et pour le propriétaire.
  if (!metaConfigured() || !isOwner) return (
    <div className="space-y-6">
      <header className="flex items-center gap-4">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-[#1877f2] text-white"><Icon name="facebook" size={24} /></span>
        <div><h1 className="text-2xl font-bold md:text-3xl">Facebook Ads</h1>
          <p className="text-sm text-slate">Faites la publicité de votre boutique ou d'un produit sur votre propre compte Facebook, en 3 étapes.</p></div>
      </header>
      <FacebookPromoKit items={kitItems} shopName={shop.name} />
      <p className="text-sm text-slate">Besoin d'un texte accrocheur ? <Link href="/vendeur/ia/publicite" className="link">Shoppy AI rédige vos textes de pub</Link>.</p>
    </div>
  );
  const [{ data: conn }, { data: ads }] = await Promise.all([
    sb.from("meta_connections").select("fb_user_name, token_expires_at, ad_account_id, ad_account_name, currency, page_id, page_name").eq("shop_id", shop.id).maybeSingle(),
    sb.from("meta_ads").select("id, title, campaign_id, ad_account_id, daily_budget, currency, days, status, error, created_at").eq("shop_id", shop.id).order("created_at", { ascending: false }).limit(30),
  ]);
  const c = conn as Conn | null;
  const ready = Boolean(c?.ad_account_id && c.page_id) && !q.changer;
  const choices = c && !ready ? await metaChoices() : null;
  const { data: prods } = ready ? await sb.from("products").select("id, title, description, images:product_images(id)").eq("shop_id", shop.id).eq("status", "published").order("updated_at", { ascending: false }).limit(100) : { data: null };
  const products = ((prods ?? []) as { id: string; title: string; description: string; images: { id: string }[] }[]).filter((p) => p.images?.length)
    .map(({ id, title, description }) => ({ id, title, description: description ?? "" }));
  const expired = c?.token_expires_at && new Date(c.token_expires_at).getTime() < Date.now();

  return (
    <div className="space-y-6">
      <header className="flex items-center gap-4">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-[#1877f2] text-white"><Icon name="facebook" size={24} /></span>
        <div><h1 className="text-2xl font-bold md:text-3xl">Facebook Ads</h1>
          <p className="text-sm text-slate">Créez vos publicités Facebook et Instagram depuis Shoppy, sur votre propre compte publicitaire Meta.</p></div>
      </header>
      {q.connecte && <p role="status" className="rounded-2xl bg-success-soft p-4 text-sm text-success">Compte Facebook connecté. Choisissez maintenant votre compte publicitaire et votre Page.</p>}
      <details className="card p-4 text-sm"><summary className="cursor-pointer font-semibold">Promouvoir moi-même sur Facebook (copier le lien et ouvrir Facebook Ads)</summary>
        <div className="mt-3"><FacebookPromoKit items={kitItems} shopName={shop.name} /></div></details>
      {q.erreur && <p role="alert" className="rounded-2xl bg-danger-soft p-4 text-sm text-danger">{ERR[q.erreur] ?? ERR.meta}</p>}

      {!metaConfigured() ? (
        <section className="card p-5 text-sm">
          <h2 className="font-semibold">Bientôt disponible</h2>
          <p className="mt-2 text-slate">La connexion directe à Facebook Ads attend la validation de l'application Shoppy by MSD par Meta. En attendant, Shoppy AI rédige vos textes et scripts :</p>
          <Link href="/vendeur/ia/publicite" className="btn btn-secondary press mt-3">Préparer une publicité avec Shoppy AI</Link>
        </section>
      ) : !c || expired ? (
        <section className="card space-y-3 p-5 text-sm">
          <h2 className="font-semibold">{expired ? "Connexion expirée" : "Connecter votre compte Facebook"}</h2>
          <ul className="space-y-1.5 text-slate">
            <li className="flex gap-2"><Icon name="check" size={16} className="mt-0.5 shrink-0 text-success" /><span>Vous autorisez Shoppy à créer des publicités sur <b className="text-ink">votre</b> compte publicitaire Meta.</span></li>
            <li className="flex gap-2"><Icon name="check" size={16} className="mt-0.5 shrink-0 text-success" />Les publicités sont payées par vous, directement à Meta. Shoppy ne prend aucune commission.</li>
            <li className="flex gap-2"><Icon name="check" size={16} className="mt-0.5 shrink-0 text-success" />Chaque publicité est créée en pause : rien n'est diffusé ni dépensé sans votre confirmation.</li>
            <li className="flex gap-2"><Icon name="check" size={16} className="mt-0.5 shrink-0 text-success" />Vous pouvez vous déconnecter à tout moment.</li>
          </ul>
          {shop.is_demo ? <p className="text-warning">{ERR.demo}</p>
            : canManage ? <a href="/api/meta/connect" className="btn press inline-flex bg-[#1877f2] text-white hover:bg-[#166fe5]"><Icon name="facebook" size={18} />Continuer avec Facebook</a>
            : <p className="text-warning">Abonnement inactif : réactivez votre boutique pour utiliser Facebook Ads.</p>}
          <p className="text-xs text-slate">Il vous faut une Page Facebook et un compte publicitaire avec un moyen de paiement enregistré chez Meta.</p>
        </section>
      ) : (
        <>
          <section className="card flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
            <span>Connecté : <b>{c.fb_user_name || "compte Facebook"}</b>
              {c.ad_account_id && <> · {c.ad_account_name} ({c.currency}) · Page {c.page_name}</>}</span>
            <span className="flex gap-2">{ready && <Link href="?changer=1" className="btn btn-ghost btn-sm press">Changer de compte ou de Page</Link>}<DisconnectButton /></span>
          </section>
          {!ready ? (
            <section className="card p-5"><h2 className="mb-3 font-semibold">Compte publicitaire et Page</h2>
              {choices?.ok ? <TargetsForm choices={choices.data} current={{ account: c.ad_account_id, page: c.page_id }} />
                : <p className="text-sm text-danger">{choices?.error ?? "Impossible de lire vos comptes chez Meta."} <a href="/api/meta/connect" className="link">Reconnecter</a></p>}
            </section>
          ) : (
            <section className="card p-5"><h2 className="mb-3 font-semibold">Nouvelle publicité</h2>
              {products.length ? <AdForm products={products} currency={c.currency || "XOF"} />
                : <p className="text-sm text-slate">Publiez un produit avec une photo pour pouvoir le promouvoir.</p>}
            </section>
          )}
        </>
      )}

      {(ads ?? []).length > 0 && (
        <section><h2 className="mb-3 font-semibold">Mes publicités Facebook</h2>
          <ul className="space-y-3">{(ads as AdRow[]).map((a) => (
            <li key={a.id} className="card p-4 text-sm">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div><b>{a.title}</b><p className="text-xs text-slate">{formatDate(a.created_at, true)} · {formatNumber(a.daily_budget)} {a.currency}/jour · {a.days} jours</p></div>
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS[a.status]?.[1]}`}>{STATUS[a.status]?.[0]}</span>
              </div>
              {a.error && <p className="mt-1 text-xs text-danger">{a.error}</p>}
              <a href={`https://adsmanager.facebook.com/adsmanager/manage/campaigns?act=${a.ad_account_id.replace("act_", "")}&selected_campaign_ids=${a.campaign_id}`}
                target="_blank" rel="noopener noreferrer" className="link mt-1 inline-flex items-center gap-1 text-xs">Voir dans le Gestionnaire de publicités <Icon name="external" size={12} /></a>
              <AdRowActions id={a.id} status={a.status} budget={a.daily_budget} days={a.days} currency={a.currency} />
            </li>))}</ul>
        </section>
      )}
      <p className="text-xs text-slate">Meta vérifie chaque publicité avant diffusion et facture selon ses propres conditions. Les visites venues de ces publicités apparaissent dans vos statistiques (origine Facebook).</p>
    </div>
  );
}
