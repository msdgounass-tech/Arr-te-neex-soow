import type { Metadata } from "next";
import Link from "next/link";
import { getMyShop, getUser } from "@/lib/auth";
import { Icon } from "@/components/ui/Icon";
import { Reveal } from "@/components/motion/Reveal";
import { PlanPicker, type PlanRow } from "@/components/seller/PlanPicker";
import { ReferralCapture } from "@/components/seller/ReferralCapture";
import { PlanBenefits } from "@/components/seller/PlanBenefits";
import { supabasePublic } from "@/lib/supabase/public";

export const metadata: Metadata = { title: "Vendre au Sénégal", description: "Petite annonce gratuite, boutique en ligne avec 7 jours d'essai ou vente flash : toutes les façons de vendre au Sénégal sur Shoppy by MSD." };

const POINTS = [
  ["store", "Votre boutique en ligne", "Logo, description, catalogue et coordonnées publiques que vous choisissez."],
  ["package", "Des commandes suivies", "Confirmez, préparez, expédiez : chaque étape est notifiée au client."],
  ["shield", "Une réputation qui se construit", "Avis vérifiés, commandes terminées et badges attribués sur des faits réels."],
  ["bulb", "Un assistant à vos côtés", "Guides pas à pas et conseils pour améliorer vos fiches et vos ventes."],
  ["sparkles", "Shoppy AI", "Analyse de vos ventes, de vos prix et de votre marché, fiches produits et publicités rédigées avec vous."],
] as const;

type Option = { icon: string; tag: string; title: string; text: string; points: string[]; href: string; cta: string; tone: "light" | "orange" | "dark"; secondary?: { href: string; label: string } };

/** Hub « Vendre » : toutes les façons de vendre sur Shoppy by MSD, adaptées à la situation de chacun. */
export default async function SellPage() {
  const user = await getUser();
  const mine = user ? await getMyShop() : null;
  const [{ data }, { data: limits }] = await Promise.all([
    supabasePublic().from("subscription_plans").select("code, name, price_xof, price_year_xof").eq("active", true),
    supabasePublic().from("plan_features").select("plan_code, feature, level, monthly_quota")]);
  const plans = (data ?? []) as PlanRow[];
  const shopHref = mine ? (mine.canManage ? "/vendeur" : "/vendeur/abonnement") : user ? "/vendre/creer" : "/inscription?suite=/vendre/creer";
  const options: Option[] = [
    { icon: "tag", tag: "Gratuit pour l'instant", title: "Publier une petite annonce", tone: "light",
      text: "Vous vendez un objet, louez un bien ou proposez un service ? Une annonce suffit, sans boutique ni abonnement.",
      points: ["Publication gratuite", "Contact direct par WhatsApp ou téléphone", "Annonce vérifiée avant publication"],
      href: user ? "/petites-annonces/nouvelle" : "/connexion?suite=/petites-annonces/nouvelle", cta: "Publier une annonce gratuite",
      secondary: { href: "/petites-annonces", label: "Voir les annonces" } },
    { icon: "store", tag: mine ? "Votre boutique" : "7 jours d'essai gratuit", title: mine ? "Gérer ma boutique" : "Créer ma boutique", tone: "orange",
      text: mine ? `${mine.shop.name} : commandes, produits, statistiques et outils de vente.` : "Votre vitrine professionnelle : catalogue, commandes suivies, avis vérifiés et Shoppy AI.",
      points: ["Commandes et stock suivis", "Shoppy AI pour vos fiches et vos ventes", "Paiement par Wave ou Orange Money, sans commission"],
      href: shopHref, cta: mine ? (mine.canManage ? "Ouvrir mon espace vendeur" : "Réactiver mon abonnement") : "Créer ma boutique" },
    { icon: "bolt", tag: "Avec ou sans boutique", title: "Lancer une vente flash", tone: "dark",
      text: "Une remise limitée dans le temps, affichée avec un compte à rebours sur la page Ventes flash. Pas besoin de boutique : un compte suffit.",
      points: mine ? ["Choisissez un produit de votre boutique", "Prix garanti par Shoppy jusqu'à la fin", "5 lancements par mois"]
        : ["Sans boutique : prix normal, prix flash et durée", "Compte dans vos 5 publications gratuites du mois", "Contact direct par WhatsApp ou téléphone"],
      href: mine ? "/vendeur/ventes-flash" : user ? "/petites-annonces/nouvelle?type=flash" : "/connexion?suite=/petites-annonces/nouvelle?type=flash",
      cta: mine ? "Lancer une vente flash" : user ? "Publier ma vente flash" : "Me connecter pour lancer",
      secondary: mine ? { href: "/petites-annonces/nouvelle?type=flash", label: "Vente flash d'un article hors boutique" } : { href: "/ventes-flash", label: "Voir les ventes flash" } },
  ];
  const tone = {
    light: { card: "bg-white border border-line", icon: "bg-orange-soft text-orange-text", tag: "bg-success-soft text-success", text: "text-slate", btn: "btn-secondary", check: "text-success" },
    orange: { card: "bg-gradient-to-br from-orange-strong to-[#f8a25c] text-white shadow-[0_18px_40px_-18px_rgba(242,107,29,.6)]", icon: "bg-white/20 text-white", tag: "bg-white/20 text-white", text: "text-white/85", btn: "bg-white text-orange-text hover:bg-white/90", check: "text-white" },
    dark: { card: "bg-ink text-white", icon: "bg-orange-strong text-white", tag: "bg-white/10 text-[#ffcf9e]", text: "text-white/75", btn: "btn-primary", check: "text-[#ffb37a]" },
  } as const;

  return (
    <div className="container-page max-w-6xl py-8 md:py-12">
      <ReferralCapture />
      <div className="text-center">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-orange-soft px-3 py-1 text-xs font-semibold text-orange-text"><Icon name="store" size={14} /> Vendre sur Shoppy by MSD</span>
        <h1 className="mx-auto mt-3 max-w-3xl font-display text-3xl font-extrabold leading-tight tracking-tight md:text-5xl">Que voulez-vous vendre aujourd'hui ?</h1>
        <p className="mx-auto mt-3 max-w-xl text-slate md:text-lg">Choisissez la formule qui vous ressemble : une simple annonce, une boutique complète, ou une vente flash pour booster vos ventes.</p>
      </div>

      <ul className="mt-8 grid gap-4 md:grid-cols-3">
        {options.map((o, i) => { const t = tone[o.tone]; return (
          <Reveal as="li" key={o.title} index={i} className={`flex flex-col rounded-[1.75rem] p-5 md:p-6 ${t.card}`}>
            <div className="flex items-center justify-between gap-2">
              <span className={`grid h-12 w-12 place-items-center rounded-2xl ${t.icon}`}><Icon name={o.icon} size={24} /></span>
              <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${t.tag}`}>{o.tag}</span>
            </div>
            <h2 className="mt-4 font-display text-xl font-bold">{o.title}</h2>
            <p className={`mt-1 text-sm ${t.text}`}>{o.text}</p>
            <ul className="mt-4 space-y-2 text-sm">{o.points.map((pt) => <li key={pt} className="flex gap-2"><Icon name="check" size={16} className={`mt-0.5 shrink-0 ${t.check}`} />{pt}</li>)}</ul>
            <div className="mt-auto pt-5">
              <Link href={o.href} className={`btn press w-full ${t.btn}`}>{o.cta}</Link>
              {o.secondary && <Link href={o.secondary.href} className={`mt-2 block text-center text-sm font-semibold underline-offset-4 hover:underline ${t.text}`}>{o.secondary.label}</Link>}
            </div>
          </Reveal>); })}
      </ul>

      {!user && <p className="mt-5 text-center text-sm text-slate">Déjà inscrit ? <Link href="/connexion?suite=/vendre" className="link">Connectez-vous</Link> : vous entrez directement dans votre espace.</p>}

      <ul className="mt-12 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {POINTS.map(([icon, title, text], i) => (
          <Reveal as="li" key={title} index={i} className="card flex gap-3 p-4 lg:flex-col">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-orange-soft text-orange-text"><Icon name={icon} size={20} /></span>
            <span><b className="block">{title}</b><span className="text-sm text-slate">{text}</span></span>
          </Reveal>
        ))}
      </ul>

      <div className="mt-14"><PlanBenefits title="Les outils des formules boutique" /></div>
      <section className="mt-12">
        <div className="text-center">
          <h2 className="font-display text-2xl font-bold md:text-3xl">Trois formules, selon votre activité</h2>
          <p className="mx-auto mt-1 max-w-xl text-slate">7 jours d'essai gratuit avec toutes les fonctions Pro, sans engagement. Payez au mois ou à l'année, par Wave ou Orange Money.</p>
        </div>
        <div className="mt-6"><PlanPicker plans={plans} limits={(limits ?? []) as never} ctaHref={mine ? "/vendeur/abonnement" : shopHref} ctaLabel={mine ? "Gérer mon abonnement" : undefined} /></div>
      </section>
      <p className="mt-8 text-center text-sm text-slate">Un seul compte suffit pour acheter et pour vendre. <Link href="/aide/abonnements" className="link">Comment fonctionne l'abonnement</Link></p>
    </div>
  );
}
