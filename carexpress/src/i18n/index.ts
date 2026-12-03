import fr from "./messages/fr";
import en from "./messages/en";
import wo from "./messages/wo";

/**
 * Traductions centralisées. Le français est la langue de référence : chaque clé
 * existe en français, l'anglais et le wolof la traduisent. Une clé absente d'une
 * langue retombe sur le français (jamais une clé brute affichée à l'écran).
 */
import { interpolate, type Locale, type Vars } from "./locales";
export { interpolate, type Vars } from "./locales";
export { LOCALES, DEFAULT_LOCALE, LOCALE_COOKIE, LOCALE_LABELS, HTML_LANG, isLocale, type Locale } from "./locales";

export type Messages = typeof fr;
type DeepPartial<T> = { [K in keyof T]?: T[K] extends object ? DeepPartial<T[K]> : T[K] };
export type PartialMessages = DeepPartial<Messages>;

const DICTS: Record<Locale, PartialMessages> = { fr, en, wo };


function lookup(dict: unknown, key: string): unknown {
  let cur: unknown = dict;
  for (const part of key.split(".")) {
    if (cur && typeof cur === "object" && part in (cur as object)) cur = (cur as Record<string, unknown>)[part];
    else return undefined;
  }
  return cur;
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
