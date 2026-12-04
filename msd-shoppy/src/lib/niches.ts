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
