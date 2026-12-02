/** Formats partagés (serveur et navigateur). Fuseau de référence : Africa/Dakar. */
export const TZ = "Africa/Dakar";
type L = "fr" | "en" | "wo";
const intlLocale = (l: L) => (l === "en" ? "en-GB" : "fr-SN");

export function money(amount: number | null | undefined, locale: L = "fr") {
  const n = Math.round(Number(amount || 0));
  const s = new Intl.NumberFormat(intlLocale(locale), { maximumFractionDigits: 0 }).format(n).replace(/ | /g, " ");
  return `${s} FCFA`;
}

export function date(d: string | Date | null | undefined, locale: L = "fr", opts: Intl.DateTimeFormatOptions = {}) {
  if (!d) return "—";
  return new Intl.DateTimeFormat(intlLocale(locale), { timeZone: TZ, day: "numeric", month: "short", year: "numeric", ...opts }).format(new Date(d));
}

export function dateTime(d: string | Date | null | undefined, locale: L = "fr") {
  if (!d) return "—";
  return new Intl.DateTimeFormat(intlLocale(locale), {
    timeZone: TZ, day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
  }).format(new Date(d));
}

export function shortDateTime(d: string | Date | null | undefined, locale: L = "fr") {
  if (!d) return "—";
  return new Intl.DateTimeFormat(intlLocale(locale), { timeZone: TZ, weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(d));
}

/** Valeur pour <input type="datetime-local"> dans le fuseau de Dakar (UTC+0, sans heure d'été). */
export function toLocalInput(d: Date) {
  const iso = new Date(d.getTime()).toISOString();
  return iso.slice(0, 16);
}

/** Convertit une valeur datetime-local (heure de Dakar) en ISO avec fuseau. */
export function fromLocalInput(v: string | null | undefined) {
  if (!v || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v)) return null;
  return `${v.slice(0, 16)}:00Z`; // Africa/Dakar = UTC+0 toute l'année
}

export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
}

export const photoUrl = (id: string | null | undefined) => (id ? `/api/v1/files/photo/${id}` : null);
