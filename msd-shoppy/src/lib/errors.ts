const MESSAGES: Record<string, string> = {
  NON_CONNECTE: "Connectez-vous pour continuer.",
  INTERDIT: "Vous n'avez pas accès à cette action.",
  BOUTIQUE_EXISTANTE: "Vous avez déjà une boutique.",
  NOM_INVALIDE: "Le nom de la boutique doit contenir au moins 2 caractères.",
  DOMAINE_INVALIDE: "Choisissez un domaine d'activité.",
  CONTACT_REQUIS: "Indiquez au moins un numéro public : téléphone ou WhatsApp.",
  CATEGORIE_REQUISE: "Choisissez une catégorie avant de publier.",
  PHOTO_REQUISE: "Ajoutez au moins une photo avant de publier.",
  ABONNEMENT_INACTIF: "Votre abonnement n'est pas actif. Réactivez-le pour gérer votre boutique.",
  PANIER_VIDE: "Votre panier est vide.",
  DEMO_LECTURE_SEULE: "Compte de démonstration partagé : la vitrine publique (produits, photos, boutique, avis écrits, nom) et le compte ne peuvent pas être modifiés. Créez votre propre compte pour essayer.",
  BOUTIQUE_DEMO: "Boutique de démonstration : ses produits sont fictifs, la commande et les messages sont désactivés.",
  DEMO_LIMITE: "Les comptes de démonstration ne peuvent ni commander ni écrire aux vraies boutiques. Créez votre propre compte.",
  TROP_DE_COMMANDES: "Trop de commandes en cours avec ce numéro. Attendez la réponse des vendeurs ou créez un compte.",
  CODE_DEJA_CREE: "Le code de suivi de cette commande a déjà été délivré.",
  CODE_INVALIDE: "Numéro de commande ou code de suivi incorrect.",
  SUIVI_BLOQUE: "Trop d'essais avec un code incorrect : réessayez dans une heure.",
  COMMANDE_DEJA_RATTACHEE: "Cette commande est déjà rattachée à un compte.",
  RECLAMATION_IMPOSSIBLE: "Une réclamation est possible une fois la commande confirmée par le vendeur.",
  RECLAMATION_TROP_TARDIVE: "Le délai de 60 jours pour signaler un problème sur cette commande est dépassé.",
  RECLAMATION_EN_COURS: "Une réclamation est déjà en cours pour cette commande.",
  RECLAMATION_CLOSE: "Cette réclamation est close.",
  DESCRIPTION_TROP_COURTE: "Décrivez le problème en quelques mots (10 caractères au moins).",
  ESCALADE_TROP_TOT: "Vous pourrez demander l'arbitrage de Shoppy après la réponse du vendeur, ou 48 heures sans réponse.",
  MESSAGE_VIDE: "Écrivez un message.",
  PANIER_TROP_GRAND: "Votre panier contient trop d'articles.",
  NOM_REQUIS: "Indiquez le nom de la personne qui reçoit la commande.",
  TELEPHONE_INVALIDE: "Indiquez un numéro de téléphone valide.",
  ADRESSE_REQUISE: "Indiquez la région et la ville de livraison.",
  PRODUIT_INTROUVABLE: "Un produit de votre panier n'existe plus.",
  ACHAT_PROPRE_BOUTIQUE: "Vous ne pouvez pas commander dans votre propre boutique.",
  BOUTIQUE_INDISPONIBLE: "Une boutique de votre panier n'accepte pas de commandes pour le moment.",
  PRODUIT_INDISPONIBLE: "Ce produit n'est plus disponible",
  RUPTURE: "Ce produit est en rupture de stock",
  VARIANTE_INDISPONIBLE: "Cette variante n'est plus disponible",
  VARIANTE_REQUISE: "Choisissez une taille, une couleur ou un modèle pour",
  STOCK_INSUFFISANT: "Stock insuffisant pour",
  COMMANDE_INTROUVABLE: "Commande introuvable.",
  TRANSITION_INTERDITE: "Ce changement de statut n'est pas possible à cette étape.",
  MOTIF_REQUIS: "Indiquez un motif pour le client.",
  COMMANDE_NON_TERMINEE: "Vous pourrez laisser un avis une fois la commande terminée.",
  NOTE_INVALIDE: "Choisissez une note de 1 à 5 étoiles.",
  AUCUNE_BOUTIQUE: "Créez d'abord votre boutique.",
  PAIEMENT_DEJA_EN_ATTENTE: "Un paiement est déjà en cours de vérification.",
  BOUTIQUE_ACTIVE: "Fermez d'abord votre boutique avant de supprimer votre compte. Contactez l'assistance.",
  COMMANDES_EN_COURS: "Vous avez des commandes en cours. Attendez qu'elles soient terminées ou annulées.",
  DONNEES_PERSONNELLES_RESTANTES: "La suppression n'a pas pu effacer toutes vos données. Réessayez.",
  COMPTE_REQUIS: "Créez un compte (e-mail et mot de passe) pour effectuer cette action.",
  ACTION_INVALIDE: "Action non reconnue.",
  BOUTIQUE_INTROUVABLE: "Boutique introuvable.",
  PAIEMENT_INTROUVABLE: "Ce paiement a déjà été traité.",
  SLUG_INDISPONIBLE: "Ce nom est déjà très utilisé. Essayez une variante.",
  FORMULE_INVALIDE: "Choisissez une formule disponible.",
  PERIODE_INVALIDE: "Choisissez un paiement mensuel ou annuel.",
  BOUTIQUE_SUSPENDUE: "Votre boutique est suspendue. Contactez l'assistance.",
  MODULE_DESACTIVE: "Ce module de Shoppy AI est momentanément désactivé.",
  FONCTION_NON_INCLUSE: "Cette fonction n'est pas incluse dans votre formule.",
  QUOTA_EPUISE: "Vous avez utilisé tout votre quota Shoppy AI de ce mois pour cette fonction.",
  BUDGET_IA_ATTEINT: "Shoppy AI a atteint son budget du mois : les nouvelles générations reprendront bientôt. Les analyses calculées restent disponibles.",
  TROP_DE_REQUETES: "Trop de demandes en peu de temps. Patientez une minute.",
  STATUT_INVALIDE: "Statut non reconnu.",
  ACTION_INTROUVABLE: "Recommandation introuvable.",
  NIVEAU_INVALIDE: "Niveau non reconnu.",
  QUOTA_INVALIDE: "Quota invalide.",
  MODULE_INTROUVABLE: "Module introuvable.",
  ANNONCES_LIMITE_JOUR: "Vous avez déjà publié 5 petites annonces aujourd'hui. Réessayez demain.",
  ANNONCES_LIMITE: "Vous avez déjà 10 petites annonces en ligne. Clôturez-en une avant d'en publier une nouvelle.",
  ANNONCE_INTROUVABLE: "Cette annonce n'existe plus ou n'est plus en ligne.",
  LOCATION_INDISPONIBLE: "Ce produit n'est pas proposé à la location.",
  DATES_INVALIDES: "Choisissez des dates à venir (90 jours au plus, dans l'année).",
  LOCATIONS_LIMITE: "Vous avez déjà 5 demandes de location en attente. Attendez les réponses des loueurs.",
  LOCATION_DEJA_DEMANDEE: "Vous avez déjà une demande en attente pour ce produit.",
  VENTE_DESACTIVEE: "Ce produit est proposé uniquement à la location :",
  COUPON_DEJA_UTILISE: "Vous avez déjà utilisé ce code promo chez",
  TROP_DE_COMMANDES_COMPTE: "Vous avez déjà 10 commandes en attente de réponse. Attendez la réponse des vendeurs avant d'en passer d'autres.",
  COUPON_INVALIDE: "Code promo invalide ou expiré pour",
  COUPON_MINIMUM: "Montant minimum non atteint pour le code promo de",
  PARRAIN_DEJA_INDIQUE: "Un parrain est déjà enregistré pour votre boutique.",
  PARRAINAGE_EXPIRE: "Le code parrain doit être saisi dans les 7 jours après la création de la boutique.",
  CODE_PARRAIN_INVALIDE: "Code parrain introuvable.",
  ANNONCE_A_VERIFIER: "Votre annonce contient un terme à vérifier (produit réglementé ou paiement à risque). Elle est enregistrée en brouillon et envoyée à l'équipe Shoppy, qui vous répond rapidement par notification.",
  PRODUIT_INACCESSIBLE: "Ce produit n'appartient pas à votre boutique.",
};

/** Traduit une erreur Supabase / PostgreSQL en message clair pour l'utilisateur. */
export function friendlyError(error: unknown): string {
  const raw = typeof error === "string" ? error : (error as { message?: string })?.message ?? "";
  const [code, detail] = raw.split(":");
  const msg = MESSAGES[code?.trim()];
  if (msg) return detail ? `${msg} : ${detail.trim()}.` : msg;
  if (/duplicate key/.test(raw)) return "Cet élément existe déjà.";
  if (/violates check constraint/.test(raw)) return "Une information saisie n'est pas valide.";
  if (/row-level security|permission denied/.test(raw)) return "Vous n'avez pas accès à cette action.";
  if (/Invalid login credentials/.test(raw)) return "E-mail ou mot de passe incorrect.";
  if (/User already registered/.test(raw)) return "Un compte existe déjà avec cet e-mail. Connectez-vous.";
  if (/Password should be/.test(raw)) return "Le mot de passe doit contenir au moins 8 caractères.";
  if (/Email not confirmed/.test(raw)) return "Confirmez votre e-mail avec le lien reçu avant de vous connecter.";
  if (/fetch failed|Failed to fetch|NetworkError/.test(raw)) return "Connexion impossible. Vérifiez votre réseau et réessayez.";
  return "Une erreur est survenue. Réessayez dans un instant.";
}

export type ActionResult<T = undefined> = { ok: true; data?: T; message?: string } | { ok: false; error: string; fields?: Record<string, string>; data?: T };
