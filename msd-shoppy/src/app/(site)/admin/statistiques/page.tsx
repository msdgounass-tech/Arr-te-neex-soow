import Link from "next/link";
import { supabaseServer } from "@/lib/supabase/server";
import { StatCard } from "@/components/seller/StatCard";
import { BarChart } from "@/components/seller/BarChart";
import { formatDate, formatNumber, formatPrice } from "@/lib/format";

export const metadata = { title: "Statistiques du site" };

type KV = { key: string; n: number };
type Stats = {
  days: number; tracking_since: string | null;
  accounts: { registered: number; registered_new: number; guests: number; sellers: number; buyers: number; admins: number; push: number };
  shops: { total: number; real: number; demo: number; public: number; new: number; products: number; products_demo: number };
  visits: { today: number; period: number; visitors: number; total: number; pageviews: number; signed_in: number; from_search: number;
    daily: { day: string; visits: number; visitors: number }[]; by_source: KV[]; by_device: KV[]; top_pages: KV[]; landing: KV[] };
  searches: { period: number; total: number; no_result: number; photo: number; top: KV[]; top_no_result: KV[] };
  engagement: Record<string, number>;
  activity: { orders: number; orders_total: number; sales_completed: number; classifieds: number; classifieds_new: number; reviews: number; messages: number; conversations: number; favorites: number };
};

const PERIODS = [[1, "Aujourd'hui"], [7, "7 jours"], [30, "30 jours"], [90, "90 jours"], [365, "1 an"]] as const;
const SOURCE: Record<string, string> = {
  direct: "Accès direct (adresse tapée, favori, application)", google: "Google (recherche)", bing: "Bing (recherche)", autre_moteur: "Autres moteurs de recherche",
  whatsapp: "WhatsApp", facebook: "Facebook", instagram: "Instagram", tiktok: "TikTok", autre_site: "Autres sites",
};
const DEVICE: Record<string, string> = { mobile: "Téléphone", tablette: "Tablette", ordinateur: "Ordinateur" };
const PAGE: Record<string, string> = {
  "/": "Accueil", "/p/*": "Fiches produit", "/b/*": "Pages boutique", "/explorer": "Explorer", "/recherche": "Recherche", "/ventes-flash": "Ventes flash",
  "/petites-annonces": "Petites annonces", "/petites-annonces/*": "Annonce (détail)", "/panier": "Panier", "/commande": "Commande", "/vendre": "Vendre",
  "/compte": "Compte", "/connexion": "Connexion", "/inscription": "Inscription", "/favoris": "Favoris", "/messages": "Messages", "/location/*": "Location (détail)",
  "/location": "Location", "/aide": "Aide", "/demo": "Démo", "/vendeur": "Espace vendeur",
};
const EVENTS: [string, string][] = [["product_view", "Produits consultés"], ["shop_view", "Boutiques consultées"], ["cart_add", "Ajouts au panier"],
  ["favorite_add", "Ajouts aux favoris"], ["whatsapp_click", "Contacts WhatsApp"], ["call_click", "Appels"], ["share_click", "Partages"]];

function Bars({ title, rows, labels, total }: { title: string; rows: KV[]; labels?: Record<string, string>; total?: number }) {
  const sum = total ?? rows.reduce((s, r) => s + Number(r.n), 0);
  const max = Math.max(1, ...rows.map((r) => Number(r.n)));
  return (
    <section className="card p-4">
      <h2 className="mb-3 font-semibold">{title}</h2>
      {rows.length ? (
        <ul className="space-y-2.5">{rows.map((r) => (
          <li key={r.key} className="text-sm">
            <div className="flex justify-between gap-3"><span className="min-w-0 truncate">{labels?.[r.key] ?? r.key}</span>
              <span className="shrink-0 font-semibold">{formatNumber(Number(r.n))}{sum > 0 && <span className="ml-1 font-normal text-slate">({Math.round((Number(r.n) / sum) * 100)} %)</span>}</span></div>
            <div className="mt-1 h-1.5 rounded-full bg-mist"><div className="h-full rounded-full bg-orange" style={{ width: `${(Number(r.n) / max) * 100}%` }} /></div>
          </li>))}</ul>
      ) : <p className="text-sm text-slate">Aucune donnée sur la période.</p>}
    </section>
  );
}

export default async function AdminStats({ searchParams }: { searchParams: Promise<{ jours?: string }> }) {
  const q = Number((await searchParams).jours);
  const days = PERIODS.some(([d]) => d === q) ? q : 30;
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc("admin_site_stats", { p_days: days });
  if (error || !data) return <p className="card p-4 text-sm text-danger">Statistiques indisponibles pour le moment.</p>;
  const s = data as Stats;
  const per = days === 1 ? "aujourd'hui" : `sur ${days} jours`;
  const e = s.engagement ?? {};
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="text-2xl font-bold md:text-3xl">Statistiques du site</h1>
          <p className="mt-1 text-sm text-slate">Chiffres réels de la base, sans estimation. Boutiques de démonstration exclues sauf mention.</p></div>
        <nav aria-label="Période" className="flex flex-wrap gap-1.5">{PERIODS.map(([d, l]) => (
          <Link key={d} href={`/admin/statistiques?jours=${d}`} aria-current={d === days ? "page" : undefined}
            className={`press rounded-full px-3 py-1.5 text-sm font-semibold ${d === days ? "bg-orange-strong text-white" : "bg-mist hover:bg-line"}`}>{l}</Link>))}</nav>
      </div>

      <section><h2 className="mb-3 font-semibold">Visites</h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard label="Visites aujourd'hui" value={s.visits.today} icon="eye" tone="orange" />
          <StatCard label={`Visites ${per}`} value={s.visits.period} icon="chart" hint={`${formatNumber(s.visits.total)} depuis le début de la mesure`} />
          <StatCard label={`Visiteurs différents ${per}`} value={s.visits.visitors} icon="user" hint={`${formatNumber(s.visits.signed_in)} visites de personnes connectées`} />
          <StatCard label={`Pages vues ${per}`} value={s.visits.pageviews} icon="list"
            hint={s.visits.period ? `${(s.visits.pageviews / s.visits.period).toFixed(1).replace(".", ",")} pages par visite` : undefined} />
        </div>
        <p className="mt-2 text-xs text-slate">
          {s.tracking_since ? `Mesure active depuis le ${formatDate(s.tracking_since, true)}. ` : "La mesure des visites vient d'être activée : les premiers chiffres apparaîtront après les prochaines visites. "}
          Une visite = une session (une même personne revenue dans les 30 minutes n'est pas recomptée). Administrateurs et robots exclus.
        </p>
      </section>

      {days > 1 && <BarChart title="Visites par jour" unit="visites" data={s.visits.daily.map((d) => ({ day: d.day, value: Number(d.visits) }))} />}

      <section className="grid gap-3 sm:grid-cols-2">
        <StatCard label={`Arrivés par un moteur de recherche ${per}`} value={s.visits.from_search} icon="search" tone="success"
          hint="Personnes venues de Google, Bing ou d'un autre moteur après avoir cherché." />
        <StatCard label={`Recherches faites sur le site ${per}`} value={s.searches.period} icon="search"
          hint={`${formatNumber(s.searches.no_result)} sans résultat · ${formatNumber(s.searches.photo)} par photo · ${formatNumber(s.searches.total)} au total`} />
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <Bars title="D'où viennent les visiteurs" rows={s.visits.by_source} labels={SOURCE} />
        <Bars title="Appareils" rows={s.visits.by_device} labels={DEVICE} />
        <Bars title="Pages les plus vues" rows={s.visits.top_pages} labels={PAGE} total={s.visits.pageviews} />
        <Bars title="Pages d'arrivée" rows={s.visits.landing} labels={PAGE} />
        <Bars title="Mots les plus recherchés sur le site" rows={s.searches.top} />
        <Bars title="Recherches sans résultat (demande à couvrir)" rows={s.searches.top_no_result} />
      </div>

      <section><h2 className="mb-3 font-semibold">Comptes</h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard label="Comptes inscrits" value={s.accounts.registered} icon="user" hint={`+${formatNumber(s.accounts.registered_new)} ${per}`} href="/admin/utilisateurs" />
          <StatCard label="Vendeurs (boutiques réelles)" value={s.accounts.sellers} icon="store" tone="orange" />
          <StatCard label="Clients ayant commandé" value={s.accounts.buyers} icon="cart" tone="success" hint="Avec ou sans compte" />
          <StatCard label="Commandes sans compte" value={s.accounts.guests} icon="user" hint="Profils invités créés au moment de commander" />
        </div>
        <p className="mt-2 text-xs text-slate">{formatNumber(s.accounts.admins)} administrateur(s) · {formatNumber(s.accounts.push)} appareil(s) abonné(s) aux notifications.</p>
      </section>

      <section><h2 className="mb-3 font-semibold">Boutiques et produits</h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard label="Boutiques réelles" value={s.shops.real} icon="store" hint={`+${formatNumber(s.shops.new)} ${per}`} href="/admin/boutiques" />
          <StatCard label="Boutiques visibles" value={s.shops.public} icon="eye" hint="Réelles et démo, abonnement en règle" />
          <StatCard label="Boutiques de démonstration" value={s.shops.demo} icon="sparkles" />
          <StatCard label="Produits publiés" value={s.shops.products} icon="tag" hint={`+ ${formatNumber(s.shops.products_demo)} produits de démo`} href="/admin/produits" />
        </div>
      </section>

      <section><h2 className="mb-3 font-semibold">Activité {per}</h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard label="Commandes" value={s.activity.orders} icon="package" hint={`${formatNumber(s.activity.orders_total)} au total`} href="/admin/commandes" />
          <StatCard label="Ventes terminées" value={formatPrice(s.activity.sales_completed)} icon="wallet" tone="success" />
          <StatCard label="Messages échangés" value={s.activity.messages} icon="message" hint={`${formatNumber(s.activity.conversations)} nouvelles conversations`} />
          <StatCard label="Petites annonces" value={s.activity.classifieds} icon="list" hint={`+${formatNumber(s.activity.classifieds_new)} ${per}`} href="/admin/petites-annonces" />
          {EVENTS.map(([k, l]) => <StatCard key={k} label={l} value={Number(e[k] ?? 0)} icon={k === "cart_add" ? "cart" : k === "favorite_add" ? "heart" : k === "whatsapp_click" || k === "call_click" ? "phone" : "eye"} />)}
          <StatCard label="Avis publiés" value={s.activity.reviews} icon="star" href="/admin/avis" />
        </div>
      </section>

      <p className="text-xs text-slate">Les recherches Google qui n'ont pas mené à un clic (affichages dans Google) ne sont pas visibles ici : elles se consultent dans Google Search Console, après validation du site par son propriétaire.</p>
    </div>
  );
}
