// Informations légales de l'éditeur : À COMPLÉTER par le propriétaire (variables d'environnement Vercel ou valeurs ci-dessous).
// Aucune de ces informations n'est inventée : tant qu'un champ est vide, la page l'indique clairement.
const v = (x: string | undefined) => (x && x.trim()) || "";
export const LEGAL = {
  editor: v(process.env.NEXT_PUBLIC_LEGAL_EDITOR) || "Shoppy by MSD",
  form: v(process.env.NEXT_PUBLIC_LEGAL_FORM),            // ex. « Entreprise individuelle », « SUARL »
  ninea: v(process.env.NEXT_PUBLIC_LEGAL_NINEA),
  rccm: v(process.env.NEXT_PUBLIC_LEGAL_RCCM),
  address: v(process.env.NEXT_PUBLIC_LEGAL_ADDRESS),
  director: v(process.env.NEXT_PUBLIC_LEGAL_DIRECTOR),    // directeur ou directrice de la publication
  cdp: v(process.env.NEXT_PUBLIC_LEGAL_CDP),              // numéro de récépissé de déclaration auprès de la CDP
  email: v(process.env.NEXT_PUBLIC_SUPPORT_EMAIL),
  updated: "29 novembre 2026",
};
export const TODO = "à compléter par l'éditeur";
export const val = (x: string) => x || `(${TODO})`;
