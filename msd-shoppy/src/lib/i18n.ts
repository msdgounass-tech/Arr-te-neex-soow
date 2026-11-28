// Interface en wolof (bêta) : éléments clés seulement. Traductions à faire relire par un locuteur natif.
export type Lang = "fr" | "wo";
export const DICT = {
  nav_home: { fr: "Accueil", wo: "Kër gi" },
  nav_explore: { fr: "Explorer", wo: "Seet" },
  nav_sell: { fr: "Vendre", wo: "Jaay" },
  nav_favorites: { fr: "Favoris", wo: "Li ma bëgg" },
  nav_account: { fr: "Compte", wo: "Sama kont" },
  hero_title: { fr: "Les boutiques du Sénégal, réunies en un seul endroit.", wo: "Bitig yu Senegaal yépp, ci benn bërab." },
  hero_text: { fr: "Trouvez un produit, comparez les vendeurs et commandez directement chez eux.", wo: "Seetal li nga soxla, méngaleel jaaykat yi te komande ci jaaykat bi ci saa si." },
  categories: { fr: "Catégories", wo: "Xeet yi" },
  add: { fr: "Ajouter", wo: "Yokk" },
  order: { fr: "Commander", wo: "Komande" },
  search_hint: { fr: "Ex. robe moins de 15 000 F à Dakar", wo: "Ndax : robe ëppul 15 000 F ci Ndakaaru" },
} as const;
export type Key = keyof typeof DICT;
export const t = (lang: Lang, k: Key) => DICT[k][lang] ?? DICT[k].fr;
export const readLang = (cookie: string | undefined): Lang => (cookie === "wo" ? "wo" : "fr");
