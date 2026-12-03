"use client";

import { createContext, useContext, useEffect, useMemo } from "react";
import { interpolate, type Locale, type Vars } from "./locales";
import type { Messages } from "./index";

type Ctx = { locale: Locale; messages: Messages };
const I18nContext = createContext<Ctx | null>(null);

export function I18nProvider({ locale, messages, children }: Ctx & { children: React.ReactNode }) {
  const value = useMemo(() => ({ locale, messages }), [locale, messages]);
  // Marqueur d'interactivité (utilisé par les tests de bout en bout pour ne pas cliquer avant l'hydratation).
  useEffect(() => { document.documentElement.dataset.hydrated = "1"; }, []);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

function lookup(dict: unknown, key: string): unknown {
  let cur: unknown = dict;
  for (const part of key.split(".")) {
    if (cur && typeof cur === "object" && part in (cur as object)) cur = (cur as Record<string, unknown>)[part];
    else return undefined;
  }
  return cur;
}

export function useI18n() {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error("I18nProvider manquant");
  const t = (key: string, vars?: Vars) => {
    const v = lookup(ctx.messages, key);
    return typeof v === "string" ? interpolate(v, vars) : key;
  };
  return { locale: ctx.locale, t };
}
