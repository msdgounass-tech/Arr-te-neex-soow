// Formules Shoppy by MSD : présentation des avantages. Les prix et les droits réels vivent en base
// (tables subscription_plans et plan_features) ; ce fichier ne décide de rien côté sécurité.
// Les plafonds affichés ({n}) sont lus dans plan_features quand ils sont fournis : la page dit toujours ce que la base applique.

export type PlanCode = "starter" | "pro" | "business";
export interface PlanFeature { label: string; icon?: string; feature?: string; n?: number; isNew?: boolean }
export interface PlanInfo { code: PlanCode; tagline: string; pitch: string; highlight?: boolean; includesPrevious?: PlanCode; features: PlanFeature[] }

export const PLAN_ORDER: PlanCode[] = ["starter", "pro", "business"];

export const PLANS: Record<PlanCode, PlanInfo> = {
  starter: {
    code: "starter", tagline: "Pour lancer votre activité", pitch: "Tout l'essentiel pour vendre en ligne, sans complication.",
    features: [
      { label: "Boutique professionnelle : nom, logo, description, secteur et catégories", icon: "store" },
      { label: "Produits, commandes et stock de base", icon: "package" },
      { label: "Contact par WhatsApp et téléphone", icon: "whatsapp" },
      { label: "Statistiques essentielles et visites de la boutique", icon: "chart" },
      { label: "Favoris, avis clients vérifiés, partage", icon: "star" },
      { label: "Assistant de prise en main et conseils pour vos fiches", icon: "bulb" },
      { label: "Shoppy AI : titres, descriptions et textes publicitaires (quota mensuel limité)", icon: "sparkles" },
      { label: "Ventes flash : {n} produits en même temps", icon: "bolt", feature: "flash_sale", n: 3, isNew: true },
    ],
  },
  pro: {
    code: "pro", tagline: "Pour développer vos ventes", pitch: "Les outils pour attirer plus de clients et vendre plus souvent.", highlight: true, includesPrevious: "starter",
    features: [
      { label: "Ventes flash : {n} produits en même temps", icon: "bolt", feature: "flash_sale", n: 10, isNew: true },
      { label: "Mise en avant « À la une » sur l'accueil : {n} produits en même temps", icon: "trending", feature: "featured", n: 3, isNew: true },
      { label: "Relance des clients intéressés, avec leur accord : {n} par mois", icon: "bell", feature: "reengage", n: 8, isNew: true },
      { label: "Coupons de réduction et codes promo", icon: "tag" },
      { label: "Statistiques avancées : clics, conversions, comparaison de périodes", icon: "chart" },
      { label: "Shoppy AI : analyse des ventes, des prix et de la concurrence", icon: "sparkles" },
      { label: "Recherche de produits à potentiel et tendances du marché", icon: "search" },
      { label: "Contenus publicitaires avancés, traduction français · anglais · wolof", icon: "globe" },
      { label: "Plan d'action commercial chaque semaine", icon: "list" },
      { label: "Gestion intelligente du stock (alertes de rupture)", icon: "package" },
    ],
  },
  business: {
    code: "business", tagline: "Pour les commerces en croissance", pitch: "Une équipe, de la visibilité sponsorisée et des analyses complètes.", includesPrevious: "pro",
    features: [
      { label: "Campagnes sponsorisées incluses : {n} en même temps, affichages et clics mesurés", icon: "megaphone", feature: "sponsored", n: 3, isNew: true },
      { label: "Employés : jusqu'à {n} comptes, rôles propriétaire et employé", icon: "users", feature: "staff", n: 5, isNew: true },
      { label: "Ventes flash : {n} produits en même temps", icon: "bolt", feature: "flash_sale", n: 30 },
      { label: "Mise en avant : {n} produits · relances : {r} par mois", icon: "trending", feature: "featured", n: 10 },
      { label: "Quotas Shoppy AI étendus et conseiller commercial personnalisé", icon: "sparkles" },
      { label: "Analyses complètes : prévisions, stock avancé, concurrence approfondie", icon: "chart" },
      { label: "Exportation des statistiques et rapports (CSV)", icon: "upload" },
      { label: "Vérification d'identité et badge « Boutique vérifiée »", icon: "badge" },
      { label: "Assistance prioritaire", icon: "help" },
    ],
  },
};

export type Limits = { plan_code: string; feature: string; level?: string; monthly_quota: number | null }[];
/** Remplace {n} (et {r} pour les relances) par le plafond réellement appliqué par la base, quand il est connu. */
export function featureLabel(f: PlanFeature, plan: PlanCode, limits?: Limits): string {
  const q = (feature: string, fallback: number) => limits?.find((l) => l.plan_code === plan && l.feature === feature)?.monthly_quota ?? fallback;
  return f.label.replace("{n}", String(f.feature ? q(f.feature, f.n ?? 0) : f.n ?? "")).replace("{r}", String(q("reengage", 30)));
}

/** Économie réalisée avec le paiement annuel par rapport à 12 mois payés au mois. */
export function yearlySaving(monthly: number, yearly: number) {
  return Math.max(0, monthly * 12 - yearly);
}

export const FEATURE_LABEL: Record<string, string> = {
  ai_content: "Titres, descriptions, catégories et mots-clés",
  ai_ads: "Textes publicitaires",
  ai_translate: "Traduction",
  ai_chat: "Conversation avec Shoppy AI",
  sales: "Analyse des ventes",
  market: "Recherche de produits",
  competitors: "Analyse concurrentielle",
  pricing: "Prix et rentabilité",
  stock: "Gestion intelligente du stock",
  action_plan: "Plan d'action",
  export: "Rapports exportables",
  coupons: "Coupons de réduction",
  buyer_ask: "Assistant des acheteurs (questions sur les fiches)",
  photo_search: "Recherche par photo (acheteurs)",
  flash_sale: "Ventes flash",
  featured: "Mise en avant de produits",
  reengage: "Relance des clients intéressés",
  staff: "Employés et rôles",
  sponsored: "Campagnes sponsorisées",
};

export type Level = "none" | "basic" | "full" | "advanced";
export const LEVEL_LABEL: Record<Level, string> = { none: "Non inclus", basic: "Essentiel", full: "Inclus", advanced: "Avancé" };

/** Formule minimale qui débloque un niveau donné (pour les suggestions de mise à niveau). */
export function minPlanFor(matrix: { plan_code: string; feature: string; level: Level }[], feature: string, atLeast: Level = "basic"): PlanCode | null {
  const rank: Record<Level, number> = { none: 0, basic: 1, full: 2, advanced: 3 };
  for (const code of PLAN_ORDER) {
    const row = matrix.find((m) => m.plan_code === code && m.feature === feature);
    if (row && rank[row.level] >= rank[atLeast]) return code;
  }
  return null;
}
