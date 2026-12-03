/** Constantes de langue, sans dictionnaire : importables côté navigateur sans alourdir le bundle. */
export const LOCALES = ["fr", "en", "wo"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "fr";
export const LOCALE_COOKIE = "cx_locale";
export const LOCALE_LABELS: Record<Locale, string> = { fr: "Français", en: "English", wo: "Wolof" };
export const HTML_LANG: Record<Locale, string> = { fr: "fr-SN", en: "en", wo: "wo" };
export const isLocale = (v: unknown): v is Locale => typeof v === "string" && (LOCALES as readonly string[]).includes(v);

export type Vars = Record<string, string | number | null | undefined>;
export function interpolate(s: string, vars?: Vars) {
  if (!vars) return s;
  return s.replace(/\{(\w+)\}/g, (_, k) => (vars[k] === undefined || vars[k] === null ? "" : String(vars[k])));
}
