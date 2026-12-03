// Petites annonces : catégories et libellés (les règles vivent en base, migration 32).
export const CL_CATEGORIES = [
  { value: "transport", label: "Transport et chauffeurs", icon: "car" },
  { value: "services", label: "Services à domicile", icon: "settings" },
  { value: "emploi", label: "Emploi et petits boulots", icon: "badge" },
  { value: "immobilier", label: "Logement et immobilier", icon: "home" },
  { value: "vehicules", label: "Véhicules", icon: "truck" },
  { value: "evenements", label: "Événements", icon: "star" },
  { value: "cours", label: "Cours et formations", icon: "bulb" },
  { value: "autre", label: "Autre", icon: "tag" },
] as const;
export type ClCategory = (typeof CL_CATEGORIES)[number]["value"];
export const CL_KINDS = { demande: "Je cherche", offre: "Je propose" } as const;
export const clCategory = (v: string) => CL_CATEGORIES.find((c) => c.value === v) ?? CL_CATEGORIES[CL_CATEGORIES.length - 1];

export interface Classified { id: string; user_id?: string; kind: "demande" | "offre"; category: string; title: string; body: string; region: string; city: string;
  budget: number | null; images?: string[]; status?: string; flags?: string[]; expires_at?: string; created_at: string }
export const CL_COLUMNS = "id, user_id, kind, category, title, body, region, city, budget, images, status, flags, expires_at, created_at";
