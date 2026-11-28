// Libellés des réclamations (les règles elles-mêmes vivent en base, migration 19).
export const CLAIM_REASONS: Record<string, string> = {
  non_recu: "Commande non reçue", non_conforme: "Produit non conforme à la fiche", endommage: "Produit abîmé ou défectueux",
  incomplet: "Commande incomplète", retard: "Retard important", autre: "Autre problème",
};
export const CLAIM_STATUS: Record<string, { label: string; tone: "warning" | "orange" | "danger" | "success" | "neutral" }> = {
  ouverte: { label: "En attente du vendeur", tone: "warning" }, reponse_vendeur: { label: "Le vendeur a répondu", tone: "orange" },
  escaladee: { label: "Arbitrage Shoppy en cours", tone: "danger" }, resolue: { label: "Résolue", tone: "success" }, rejetee: { label: "Classée sans suite", tone: "neutral" },
};
export const CLAIM_DECISIONS: Record<string, string> = {
  en_faveur_acheteur: "En faveur du client", en_faveur_vendeur: "En faveur du vendeur", accord_amiable: "Accord amiable", sans_suite: "Sans suite",
};
export const TONE_CLASS = { warning: "bg-warning-soft text-warning", orange: "bg-orange-soft text-orange-text", danger: "bg-danger-soft text-danger",
  success: "bg-success-soft text-success", neutral: "bg-mist text-slate" } as const;
export const CLAIM_OPEN_STATUSES = ["confirmed", "preparing", "shipped", "delivered", "completed"];
