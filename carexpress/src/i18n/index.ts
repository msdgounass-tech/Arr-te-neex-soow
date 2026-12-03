import fr from "./messages/fr";
import en from "./messages/en";
import wo from "./messages/wo";

/**
 * Traductions centralisées. Le français est la langue de référence : chaque clé
 * existe en français, l'anglais et le wolof la traduisent. Une clé absente d'une
 * langue retombe sur le français (jamais une clé brute affichée à l'écran).
 */
export const LOCALES = ["fr", "en", "wo"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "fr";
export const LOCALE_COOKIE = "cx_locale";
export const LOCALE_LABELS: Record<Locale, string> = { fr: "Français", en: "English", wo: "Wolof" };
export const HTML_LANG: Record<Locale, string> = { fr: "fr-SN", en: "en", wo: "wo" };

export type Messages = typeof fr;
type DeepPartial<T> = { [K in keyof T]?: T[K] extends object ? DeepPartial<T[K]> : T[K] };
export type PartialMessages = DeepPartial<Messages>;

const DICTS: Record<Locale, PartialMessages> = { fr, en, wo };

export const isLocale = (v: unknown): v is Locale => typeof v === "string" && (LOCALES as readonly string[]).includes(v);

function lookup(dict: unknown, key: string): unknown {
  let cur: unknown = dict;
  for (const part of key.split(".")) {
    if (cur && typeof cur === "object" && part in (cur as object)) cur = (cur as Record<string, unknown>)[part];
    else return undefined;
  }
  return cur;
}

export type Vars = Record<string, string | number | null | undefined>;

export function interpolate(s: string, vars?: Vars) {
  if (!vars) return s;
  return s.replace(/\{(\w+)\}/g, (_, k) => (vars[k] === undefined || vars[k] === null ? "" : String(vars[k])));
}

/** Traduit une clé « section.cle » avec repli sur le français. */
export function tr(locale: Locale, key: string, vars?: Vars): string {
  const v = lookup(DICTS[locale], key) ?? lookup(fr, key);
  if (typeof v !== "string") return key;
  return interpolate(v, vars);
}

/** Dictionnaire complet d'une langue (repli sur le français pour les clés manquantes). */
export function messagesFor(locale: Locale): Messages {
  if (locale === "fr") return fr;
  return deepMerge(fr, DICTS[locale]) as Messages;
}

function deepMerge(base: unknown, over: unknown): unknown {
  if (!over || typeof over !== "object") return base;
  const out: Record<string, unknown> = { ...(base as Record<string, unknown>) };
  for (const [k, v] of Object.entries(over as Record<string, unknown>)) {
    out[k] = v && typeof v === "object" && !Array.isArray(v) ? deepMerge(out[k], v) : v;
  }
  return out;
}

/** Messages envoyés au navigateur : sans les longs textes des pages de contenu (rendus côté serveur). */
export function clientMessagesFor(locale: Locale): Messages {
  const { pages: _omit, ...rest } = messagesFor(locale) as Messages & { pages?: unknown };
  void _omit;
  return rest as Messages;
}
