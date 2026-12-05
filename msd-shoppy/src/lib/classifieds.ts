// Petites annonces : catégories et libellés (les règles vivent en base, migration 32).
export const CL_CATEGORIES = [
  { value: "transport", label: "Transport et chauffeurs", icon: "car" },
  { value: "services", label: "Services à domicile", icon: "settings" },
  { value: "emploi", label: "Emploi et petits boulots", icon: "badge" },
  { value: "immobilier", label: "Logement et immobilier", icon: "home" },
  { value: "vehicules", label: "Véhicules", icon: "truck" },
  { value: "materiel", label: "Matériel, outils et objets", icon: "package" },
  { value: "evenements", label: "Événements", icon: "star" },
  { value: "cours", label: "Cours et formations", icon: "bulb" },
  { value: "autre", label: "Autre", icon: "tag" },
] as const;
export type ClCategory = (typeof CL_CATEGORIES)[number]["value"];
export const CL_KINDS = { demande: "Je cherche", offre: "Je propose" } as const;
/** Libellé selon le type et la location : « Je loue », « Je cherche à louer »… */
export const clKind = (c: { kind: "demande" | "offre"; rent_unit?: string | null }) =>
  c.rent_unit ? (c.kind === "offre" ? "À louer" : "Cherche à louer") : c.kind === "demande" ? "Je cherche" : "Je propose";
export const clCategory = (v: string) => CL_CATEGORIES.find((c) => c.value === v) ?? CL_CATEGORIES[CL_CATEGORIES.length - 1];

export interface Classified { id: string; user_id?: string; kind: "demande" | "offre"; category: string; title: string; body: string; region: string; city: string;
  budget: number | null; images?: string[]; rent_unit?: string | null; regular_price?: number | null; flash_price?: number | null; flash_ends_at?: string | null; status?: string; flags?: string[]; expires_at?: string; created_at: string; is_demo?: boolean }
export const CL_COLUMNS = "id, user_id, kind, category, title, body, region, city, budget, images, rent_unit, regular_price, flash_price, flash_ends_at, status, flags, expires_at, created_at, is_demo";
/** Vente flash d'un particulier encore en cours. */
export const clFlash = (c: Pick<Classified, "flash_price" | "regular_price" | "flash_ends_at">) =>
  Boolean(c.flash_price && c.regular_price && c.flash_ends_at && new Date(c.flash_ends_at).getTime() > Date.now());
