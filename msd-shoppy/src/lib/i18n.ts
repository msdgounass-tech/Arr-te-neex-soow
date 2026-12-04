// Langues de l'interface : français (référence), wolof, anglais et pulaar (bêta : éléments clés seulement).
// Les traductions wolof et pulaar sont à faire relire par des locuteurs natifs.
export type Lang = "fr" | "wo" | "en" | "ff";
export const LANGS: { code: Lang; label: string }[] = [
  { code: "fr", label: "Français" }, { code: "en", label: "English" }, { code: "wo", label: "Wolof (bêta)" }, { code: "ff", label: "Pulaar (bêta)" },
];
export const DICT = {
  nav_home: { fr: "Accueil", wo: "Kër gi", en: "Home", ff: "Galle" },
  nav_explore: { fr: "Explorer", wo: "Seet", en: "Explore", ff: "Yiylo" },
  nav_sell: { fr: "Vendre", wo: "Jaay", en: "Sell", ff: "Yeeyde" },
  nav_flash: { fr: "Flash", wo: "Flash", en: "Flash deals", ff: "Flash" },
  nav_favorites: { fr: "Favoris", wo: "Li ma bëgg", en: "Saved", ff: "Ko njiɗ-mi" },
  nav_account: { fr: "Compte", wo: "Sama kont", en: "Account", ff: "Konte am" },
  nav_cart: { fr: "Panier", wo: "Panye", en: "Cart", ff: "Panye" },
  nav_orders: { fr: "Commandes", wo: "Komande yi", en: "Orders", ff: "Yamiroore" },
  nav_messages: { fr: "Messages", wo: "Bataaxal yi", en: "Messages", ff: "Batakeeji" },
  hero_title: { fr: "Les boutiques du Sénégal, réunies en un seul endroit.", wo: "Bitig yu Senegaal yépp, ci benn bërab.", en: "Senegal's shops, all in one place.", ff: "Bitikuuji Senegaal fof, e nokku gooto." },
  hero_text: { fr: "Trouvez un produit, comparez les vendeurs et commandez directement chez eux.", wo: "Seetal li nga soxla, méngaleel jaaykat yi te komande ci jaaykat bi ci saa si.", en: "Find a product, compare sellers and order directly from them.", ff: "Yiylo ko njiɗ-ɗaa, yeeytooɓe ɓee, yamir e maɓɓe." },
  categories: { fr: "Catégories", wo: "Xeet yi", en: "Categories", ff: "Noone" },
  add: { fr: "Ajouter", wo: "Yokk", en: "Add", ff: "Ɓeydu" },
  order: { fr: "Commander", wo: "Komande", en: "Order", ff: "Yamir" },
  search_hint: { fr: "Je cherche…", wo: "Maa ngi seet…", en: "I'm looking for…", ff: "Ko yiylotoo-mi…" },
  trending: { fr: "Produits tendance", wo: "Li ñuy jënd lool", en: "Trending products", ff: "Ko ɓuri soodeede" },
  newest: { fr: "Nouveautés", wo: "Yu bees yi", en: "New arrivals", ff: "Kesi" },
  see_all: { fr: "Tout voir", wo: "Gis lépp", en: "See all", ff: "Yiy fof" },
} as const;
export type Key = keyof typeof DICT;
export const t = (lang: Lang, k: Key) => (DICT[k] as Record<Lang, string>)[lang] ?? DICT[k].fr;
export const readLang = (cookie: string | undefined): Lang => (cookie === "wo" || cookie === "en" || cookie === "ff" ? cookie : "fr");
