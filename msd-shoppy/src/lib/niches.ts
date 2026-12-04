// Niches de l'accueil (ordre et libellés courts). Chaque niche renvoie vers un domaine, une catégorie ou les tendances.
// Images : public/images/niches (240 px, WebP, 97 Ko au total), fournies par le propriétaire.
export type Niche = { label: string; image: string; domain?: string; category?: string; trending?: boolean; pin?: number };
export const NICHES: Niche[] = [
  { image: "/images/niches/tendance.webp", label: "Tendance", trending: true, pin: 1 },
  { image: "/images/niches/vehicules.webp", label: "Véhicules", domain: "automobile" },
  { image: "/images/niches/immobilier.webp", label: "Immobilier", domain: "immobilier" },
  { image: "/images/niches/telephones.webp", label: "Téléphones et tablettes", category: "telephones" },
  { image: "/images/niches/electronique.webp", label: "Électronique", domain: "electronique" },
  { image: "/images/niches/maison.webp", label: "Maison et meubles", domain: "maison" },
  { image: "/images/niches/beaute.webp", label: "Beauté et soins", domain: "beaute" },
  { image: "/images/niches/mode.webp", label: "Mode", domain: "mode" },
  { image: "/images/niches/loisirs.webp", label: "Loisirs et sport", domain: "sport" },
  { image: "/images/niches/recherche-emploi.webp", label: "À la recherche d'emploi", category: "demandes-emploi", pin: 2 },
  { image: "/images/niches/services.webp", label: "Services", domain: "services" },
  { image: "/images/niches/emplois.webp", label: "Emplois", domain: "emplois" },
  { image: "/images/niches/bebes.webp", label: "Bébés et enfants", domain: "bebes" },
  { image: "/images/niches/animaux.webp", label: "Animaux", domain: "animaux" },
  { image: "/images/niches/alimentation.webp", label: "Alimentation", domain: "alimentation" },
  { image: "/images/niches/agriculture.webp", label: "Agriculture", domain: "agriculture" },
  { image: "/images/niches/equipement.webp", label: "Équipement et outils", domain: "equipement" },
  { image: "/images/niches/construction.webp", label: "Réparation et construction", domain: "construction" },
  { image: "/images/niches/entreprise.webp", label: "Entreprise et industrie", domain: "entreprise" },
];

export function nicheHref(n: Niche, domains: { id: number; slug: string }[], categories: { id: number; slug: string }[]): string | null {
  if (n.trending) return "/explorer?tri=popular";
  if (n.domain) { const d = domains.find((x) => x.slug === n.domain); return d ? `/explorer?domaine=${d.id}` : null; }
  const c = categories.find((x) => x.slug === n.category); return c ? `/explorer?categorie=${c.id}` : null;
}

export type HomeNiche = { key: string; label: string; image: string; href: string; pin?: number };
type NicheRow = { key: string; label: string; image_url: string; target_type: "trending" | "domain" | "category" | "link"; target_value: string | null };

/**
 * Niches de l'accueil, dans l'ordre choisi par l'administration (table home_niches).
 * Les deux premières restent fixes ; les suivantes s'adaptent aux habitudes de chaque visiteur.
 * Sans base (ou table vide), la liste par défaut ci-dessus est utilisée.
 */
export async function getHomeNiches(domains: { id: number; slug: string }[], categories: { id: number; slug: string }[]): Promise<HomeNiche[]> {
  const { isSupabaseConfigured } = await import("@/lib/env");
  let rows: NicheRow[] = [];
  if (isSupabaseConfigured) {
    const { supabasePublic } = await import("@/lib/supabase/public");
    const { data } = await supabasePublic().from("home_niches").select("key, label, image_url, target_type, target_value").eq("active", true).order("position").order("label");
    rows = (data ?? []) as NicheRow[];
  }
  const list: HomeNiche[] = rows.length
    ? rows.map((r) => {
        const href = r.target_type === "trending" ? "/explorer?tri=popular"
          : r.target_type === "link" ? r.target_value
          : r.target_type === "domain" ? ((d) => (d ? `/explorer?domaine=${d.id}` : null))(domains.find((x) => x.slug === r.target_value))
          : ((c) => (c ? `/explorer?categorie=${c.id}` : null))(categories.find((x) => x.slug === r.target_value));
        return href ? { key: r.key, label: r.label, image: r.image_url, href } : null;
      }).filter((n): n is HomeNiche => n !== null)
    : NICHES.map((n) => ({ key: n.label, label: n.label, image: n.image, href: nicheHref(n, domains, categories) ?? "" })).filter((n) => n.href);
  return list.map((n, i) => (i < 2 ? { ...n, pin: i + 1 } : n));
}
