// Synonymes et variantes d'usage au Sénégal (français courant, abréviations, mots locaux), sans appel d'IA.
// Utilisés seulement quand une recherche ne donne aucun résultat, pour proposer des produits proches.
const strip = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

const GROUPS: string[][] = [
  ["telephone", "portable", "smartphone", "tel", "mobile", "iphone", "samsung", "tecno", "infinix"],
  ["ordinateur", "ordi", "pc", "laptop", "macbook"], ["television", "tele", "tv", "ecran"], ["refrigerateur", "frigo", "congelateur"],
  ["ecouteurs", "airpods", "kit", "casque"], ["chargeur", "cable", "adaptateur"], ["montre", "smartwatch"],
  ["vetement", "habit", "habits", "tenue", "linge"], ["boubou", "grand boubou", "tenue traditionnelle", "basin", "bazin"],
  ["pagne", "wax", "tissu", "tissus"], ["robe", "jupe", "ensemble"], ["chemise", "tee shirt", "t shirt", "polo"], ["pantalon", "jean", "jogging"],
  ["chaussure", "chaussures", "basket", "baskets", "sandale", "sandales", "mocassin", "babouche", "tapette"], ["sac", "sacoche", "sac a main", "pochette"],
  ["thiouraye", "encens", "churai"], ["parfum", "eau de parfum", "senteur"], ["creme", "lait corporel", "lotion", "beurre de karite", "karite"],
  ["savon", "gel douche"], ["meche", "perruque", "tissage", "cheveux"], ["maquillage", "rouge a levres", "fond de teint"],
  ["bissap", "hibiscus", "fleurs de bissap"], ["bouye", "pain de singe", "baobab"], ["arachide", "arachides", "cacahuete", "cacahuetes"],
  ["cafe", "cafe touba", "touba"], ["the", "ataya"], ["riz", "riz parfume", "brisure"], ["huile", "huile de palme"], ["miel"], ["mangue", "mangues"],
  ["poisson", "thiof", "yaboye", "kethiakh"], ["jus", "boisson", "gingembre", "ditakh"], ["lait", "lait caille", "thiakry", "sow"],
  ["voiture", "auto", "vehicule", "berline", "4x4"], ["moto", "jakarta", "scooter"], ["piece", "pieces detachees", "accessoire auto"],
  ["meuble", "canape", "salon", "fauteuil"], ["lit", "matelas"], ["table", "chaise"], ["ustensile", "casserole", "marmite", "cuisine"],
  ["ventilateur", "climatiseur", "clim"], ["bijou", "bijoux", "collier", "bracelet", "bague", "boucles d'oreilles"],
  ["jouet", "jouets", "jeu"], ["bebe", "enfant", "enfants", "layette"], ["sport", "maillot", "ballon"],
];
const INDEX = new Map<string, string[]>();
for (const g of GROUPS) for (const w of g) INDEX.set(w, g.filter((x) => x !== w));

/** Variantes de la recherche, de la plus proche à la plus large (sans doublon, 6 au plus). */
export function alternatives(q: string): string[] {
  const norm = strip(q).replace(/[^a-z0-9' ]+/g, " ").replace(/\s+/g, " ").trim();
  if (!norm) return [];
  const words = norm.split(" ").filter((w) => w.length > 1);
  const out: string[] = [];
  const push = (s: string) => { const t = s.trim(); if (t && t !== norm && !out.includes(t)) out.push(t); };
  // 1. Expression entière connue (ex. « pain de singe » → « bouye »)
  for (const [k, syn] of INDEX) if (k.includes(" ") && norm.includes(k)) syn.slice(0, 2).forEach((s) => push(norm.replace(k, s)));
  // 2. Remplacement mot par mot par un synonyme
  words.forEach((w, i) => (INDEX.get(w) ?? INDEX.get(w.replace(/s$/, "")) ?? []).slice(0, 3).forEach((s) => push([...words.slice(0, i), s, ...words.slice(i + 1)].join(" "))));
  // 3. Recherche élargie : le mot le plus long seul, puis chaque mot
  [...words].sort((a, b) => b.length - a.length).forEach((w) => { if (w.length > 2 && words.length > 1) push(w); });
  return out.slice(0, 6);
}
