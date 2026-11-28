// Recherche intelligente (acheteurs) : comprend une phrase en français courant et en déduit des filtres.
// Sans appel d'IA : instantané, gratuit, prévisible. Ex. « robe pour tabaski moins de 15 000 f à thiès en stock ».

export interface Understood { q: string; min?: number; max?: number; region?: string; available?: boolean; sort?: "price_asc"; chips: string[] }

const strip = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const STOP = new Set(["pour", "un", "une", "des", "de", "du", "le", "la", "les", "a", "au", "aux", "en", "et", "je", "cherche", "veux", "voudrais",
  "acheter", "avec", "sur", "dans", "moi", "me", "svp", "s'il", "vous", "plait", "qui", "est", "pas", "cher", "chere", "bon", "prix", "marche"]);

function amount(raw: string): number | null {
  const m = strip(raw).replace(/\s/g, "").match(/^(\d+(?:[.,]\d+)?)(k|mille|000)?$/);
  if (!m) return null;
  let n = Number(m[1].replace(",", "."));
  if (m[2] === "k" || m[2] === "mille") n *= 1000;
  return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
}

export function understand(input: string, regions: string[]): Understood {
  let text = ` ${input.trim()} `;
  const chips: string[] = []; const out: Understood = { q: "", chips };
  const NUM = String.raw`(\d[\d\s.,]*\s?(?:k|mille)?)\s*(?:f\b|fcfa|francs?|cfa|xof)?`;
  const take = (re: RegExp, fn: (m: RegExpMatchArray) => void) => { const m = text.match(re); if (m) { fn(m); text = text.replace(m[0], " "); } };

  take(new RegExp(String.raw`entre\s+${NUM}\s+et\s+${NUM}`, "i"), (m) => { const a = amount(m[1]), b = amount(m[2]); if (a && b) { out.min = Math.min(a, b); out.max = Math.max(a, b); } });
  take(new RegExp(String.raw`(?:moins de|max(?:imum)?|jusqu'?a|jusqu’à|inferieur a|pas plus de|budget(?: de)?|<)\s*${NUM}`, "i"), (m) => { const a = amount(m[1]); if (a) out.max = a; });
  take(new RegExp(String.raw`(?:plus de|min(?:imum)?|a partir de|à partir de|au moins|>)\s*${NUM}`, "i"), (m) => { const a = amount(m[1]); if (a) out.min = a; });
  take(/\b(?:en stock|disponibles?|dispo)\b/i, () => { out.available = true; });
  if (/\b(?:pas cher|pas chere|bon marche|bon marché|petit prix|moins cher)\b/i.test(text)) { out.sort = "price_asc"; text = text.replace(/\b(?:pas cher|pas chere|bon marche|bon marché|petit prix|moins cher)\b/gi, " "); }
  const norm = strip(text);
  for (const r of [...regions].sort((a, b) => b.length - a.length)) {
    const rr = strip(r);
    const re = new RegExp(String.raw`(?:\ba |\ben |\bsur |\bvers |\bde |\b)${rr.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\b`);
    if (re.test(norm)) { out.region = r; text = strip(text).replace(re, " "); break; }
  }
  out.q = strip(text).split(/[^a-z0-9'’-]+/).filter((w) => w && !STOP.has(w) && !/^\d+$/.test(w)).join(" ").trim();
  if (out.max != null && out.min != null) chips.push(`Entre ${fmt(out.min)} et ${fmt(out.max)}`);
  else if (out.max != null) chips.push(`Jusqu'à ${fmt(out.max)}`);
  else if (out.min != null) chips.push(`À partir de ${fmt(out.min)}`);
  if (out.region) chips.push(out.region);
  if (out.available) chips.push("Disponible");
  if (out.sort) chips.push("Prix croissants");
  return out;
}
const fmt = (n: number) => `${new Intl.NumberFormat("fr-FR").format(n)} F`;
