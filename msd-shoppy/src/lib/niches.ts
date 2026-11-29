// Niches de l'accueil (ordre et libellés courts). Chaque niche renvoie vers un domaine, une catégorie ou les tendances.
// Images : public/images/niches (240 px, WebP, 97 Ko au total), fournies par le propriétaire.
export type Niche = { label: string; emoji: string; image: string; domain?: string; category?: string; trending?: boolean };
export const NICHES: Niche[] = [
  { image: "/images/niches/tendance.webp", label: "Tendance", emoji: "🔥", trending: true },
  { image: "/images/niches/vehicules.webp", label: "Véhicules", emoji: "🚗", domain: "automobile" },
  { image: "/images/niches/immobilier.webp", label: "Immobilier", emoji: "🏠", domain: "immobilier" },
  { image: "/images/niches/telephones.webp", label: "Téléphones et tablettes", emoji: "📱", category: "telephones" },
  { image: "/images/niches/electronique.webp", label: "Électronique", emoji: "💻", domain: "electronique" },
  { image: "/images/niches/maison.webp", label: "Maison et meubles", emoji: "🛋️", domain: "maison" },
  { image: "/images/niches/beaute.webp", label: "Beauté et soins", emoji: "🧴", domain: "beaute" },
  { image: "/images/niches/mode.webp", label: "Mode", emoji: "👗", domain: "mode" },
  { image: "/images/niches/loisirs.webp", label: "Loisirs et sport", emoji: "⚽", domain: "sport" },
  { image: "/images/niches/recherche-emploi.webp", label: "À la recherche d'emploi", emoji: "📋", category: "demandes-emploi" },
  { image: "/images/niches/services.webp", label: "Services", emoji: "🛠️", domain: "services" },
  { image: "/images/niches/emplois.webp", label: "Emplois", emoji: "💼", domain: "emplois" },
  { image: "/images/niches/bebes.webp", label: "Bébés et enfants", emoji: "🧸", domain: "bebes" },
  { image: "/images/niches/animaux.webp", label: "Animaux", emoji: "🐕", domain: "animaux" },
  { image: "/images/niches/alimentation.webp", label: "Alimentation", emoji: "🧺", domain: "alimentation" },
  { image: "/images/niches/agriculture.webp", label: "Agriculture", emoji: "🌱", domain: "agriculture" },
  { image: "/images/niches/equipement.webp", label: "Équipement et outils", emoji: "⚙️", domain: "equipement" },
  { image: "/images/niches/construction.webp", label: "Réparation et construction", emoji: "👷", domain: "construction" },
  { image: "/images/niches/entreprise.webp", label: "Entreprise et industrie", emoji: "🏭", domain: "entreprise" },
];

export function nicheHref(n: Niche, domains: { id: number; slug: string }[], categories: { id: number; slug: string }[]): string | null {
  if (n.trending) return "/explorer?tri=popular";
  if (n.domain) { const d = domains.find((x) => x.slug === n.domain); return d ? `/explorer?domaine=${d.id}` : null; }
  const c = categories.find((x) => x.slug === n.category); return c ? `/explorer?categorie=${c.id}` : null;
}
