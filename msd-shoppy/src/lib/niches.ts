// Niches de l'accueil (ordre et libellés courts). Chaque niche renvoie vers un domaine, une catégorie ou les tendances.
// Les pictogrammes sont des émojis : rendus en couleur par le téléphone, sans image à télécharger.
export type Niche = { label: string; emoji: string; domain?: string; category?: string; trending?: boolean };
export const NICHES: Niche[] = [
  { label: "Tendance", emoji: "🔥", trending: true },
  { label: "Véhicules", emoji: "🚗", domain: "automobile" },
  { label: "Immobilier", emoji: "🏠", domain: "immobilier" },
  { label: "Téléphones et tablettes", emoji: "📱", category: "telephones" },
  { label: "Électronique", emoji: "💻", domain: "electronique" },
  { label: "Maison et meubles", emoji: "🛋️", domain: "maison" },
  { label: "Beauté et soins", emoji: "🧴", domain: "beaute" },
  { label: "Mode", emoji: "👗", domain: "mode" },
  { label: "Loisirs et sport", emoji: "⚽", domain: "sport" },
  { label: "À la recherche d'emploi", emoji: "📋", category: "demandes-emploi" },
  { label: "Services", emoji: "🛠️", domain: "services" },
  { label: "Emplois", emoji: "💼", domain: "emplois" },
  { label: "Bébés et enfants", emoji: "🧸", domain: "bebes" },
  { label: "Animaux", emoji: "🐕", domain: "animaux" },
  { label: "Alimentation", emoji: "🧺", domain: "alimentation" },
  { label: "Agriculture", emoji: "🌱", domain: "agriculture" },
  { label: "Équipement et outils", emoji: "⚙️", domain: "equipement" },
  { label: "Réparation et construction", emoji: "👷", domain: "construction" },
  { label: "Entreprise et industrie", emoji: "🏭", domain: "entreprise" },
];

export function nicheHref(n: Niche, domains: { id: number; slug: string }[], categories: { id: number; slug: string }[]): string | null {
  if (n.trending) return "/explorer?tri=popular";
  if (n.domain) { const d = domains.find((x) => x.slug === n.domain); return d ? `/explorer?domaine=${d.id}` : null; }
  const c = categories.find((x) => x.slug === n.category); return c ? `/explorer?categorie=${c.id}` : null;
}
