"use client";
import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Captcha Cloudflare Turnstile (gratuit) devant la connexion, l'inscription, le mot de passe oublié et la commande
 * sans compte. Inactif tant que NEXT_PUBLIC_TURNSTILE_SITE_KEY n'est pas renseignée sur Vercel : rien n'est affiché
 * et les formulaires fonctionnent comme avant. Une fois la clé publique ajoutée ici ET la clé secrète enregistrée dans
 * Supabase (Authentication › Attack Protection › Captcha), Supabase refuse toute tentative sans jeton valide.
 */
export const CAPTCHA_SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? "";

type Turnstile = { render: (el: HTMLElement, o: Record<string, unknown>) => string; reset: (id: string) => void; remove: (id: string) => void };
declare global { interface Window { turnstile?: Turnstile } }

let loading: Promise<void> | null = null;
function loadScript(): Promise<void> {
  if (window.turnstile) return Promise.resolve();
  loading ??= new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    s.async = true; s.onload = () => resolve(); s.onerror = () => { loading = null; reject(new Error("captcha")); };
    document.head.appendChild(s);
  });
  return loading;
}

/** Renvoie le widget à placer dans le formulaire, le jeton courant et une fonction pour en demander un nouveau. */
export function useCaptcha() {
  const box = useRef<HTMLDivElement>(null);
  const id = useRef<string | null>(null);
  const [token, setToken] = useState<string | null>(null);
  useEffect(() => {
    if (!CAPTCHA_SITE_KEY || !box.current) return;
    let cancelled = false;
    loadScript().then(() => {
      if (cancelled || !box.current || !window.turnstile) return;
      id.current = window.turnstile.render(box.current, {
        sitekey: CAPTCHA_SITE_KEY, language: "fr", appearance: "interaction-only",
        callback: (t: string) => setToken(t), "expired-callback": () => setToken(null), "error-callback": () => setToken(null),
      });
    }).catch(() => {});
    return () => { cancelled = true; if (id.current && window.turnstile) window.turnstile.remove(id.current); id.current = null; };
  }, []);
  // Un jeton ne sert qu'une fois : après chaque tentative, on en redemande un.
  const reset = useCallback(() => { setToken(null); if (id.current && window.turnstile) window.turnstile.reset(id.current); }, []);
  const node = CAPTCHA_SITE_KEY ? <div ref={box} className="min-h-0" /> : null;
  return { node, token: token ?? undefined, ready: !CAPTCHA_SITE_KEY || Boolean(token), reset, enabled: Boolean(CAPTCHA_SITE_KEY) };
}
