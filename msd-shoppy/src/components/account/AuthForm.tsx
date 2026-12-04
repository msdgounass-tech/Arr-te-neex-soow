"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/errors";
import { isSupabaseConfigured } from "@/lib/env";
import { SITE } from "@/lib/site";
import { toast } from "@/components/ui/toast";
import { useCaptcha } from "@/components/ui/Captcha";

type Mode = "signin" | "signup" | "forgot" | "reset";

const safeNext = (n: string | null) => (n && /^\/(?![\/\\])/.test(n) ? n : "/compte"); // chemin interne uniquement (pas « // » ni « /\\ »)
/** La session est-elle bien écrite dans les cookies (lue par le serveur à la page suivante) ? */
function sessionCookieReady() { return /(?:^|; )sb-[^=]+-auth-token(?:\.0)?=/.test(document.cookie); }

/**
 * Après connexion : on attend que le cookie de session soit écrit, puis le serveur choisit la destination
 * (page demandée, administration, espace vendeur ou compte) en une seule redirection. `replace` retire la page
 * de connexion de l'historique : le bouton « retour » ne ramène pas au formulaire.
 */
export async function goAfterLogin(next: string | null) {
  for (let i = 0; i < 30 && !sessionCookieReady(); i++) await new Promise((r) => setTimeout(r, 100));
  const suite = next && safeNext(next) !== "/compte" ? `?suite=${encodeURIComponent(safeNext(next))}` : "";
  window.location.replace(`/auth/destination${suite}`);
}

/** Écran affiché entre la connexion réussie et l'ouverture de la page suivante (le chargement peut prendre quelques secondes). */
export function SignedInOverlay({ label = "Connexion réussie" }: { label?: string }) {
  return (
    <div role="status" aria-live="polite" className="fixed inset-0 z-[60] grid place-items-center bg-white/95 backdrop-blur-sm">
      <div className="flex flex-col items-center px-6 text-center">
        <span className="h-12 w-12 animate-spin rounded-full border-4 border-orange-soft border-t-orange-strong" aria-hidden="true" />
        <p className="mt-5 text-lg font-bold">{label}</p>
        <p className="mt-1 text-sm text-slate">Ouverture de votre espace…</p>
      </div>
    </div>
  );
}

export function AuthForm({ mode, next }: { mode: Mode; next: string | null }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [done, setDone] = useState(false);
  const captcha = useCaptcha();

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!isSupabaseConfigured) { setError("La base de données n'est pas encore configurée."); return; }
    const f = new FormData(e.currentTarget);
    const email = String(f.get("email") ?? "").trim().toLowerCase();
    const password = String(f.get("password") ?? "");
    const fullName = String(f.get("full_name") ?? "").trim();
    setError(null);
    if (mode === "signup" && fullName.length < 2) return setError("Indiquez votre nom.");
    if ((mode === "signup" || mode === "reset") && password.length < 8) return setError("Le mot de passe doit contenir au moins 8 caractères.");
    if (mode === "signup" && !f.get("terms")) return setError("Acceptez les conditions d'utilisation pour créer votre compte.");
    if (mode !== "reset" && !captcha.ready) return setError("Patientez une seconde : vérification anti-robot en cours.");
    setPending(true);
    const sb = supabaseBrowser();
    const captchaToken = captcha.token;
    try {
      if (mode === "signin") {
        const { data, error } = await sb.auth.signInWithPassword({ email, password, options: { captchaToken } });
        if (error) throw error;
        if (!data.session) throw new Error("Connexion impossible, réessayez.");
        setDone(true); // le formulaire ne revient pas à l'état initial pendant l'ouverture de la page suivante
        await goAfterLogin(next);
        return;
      } else if (mode === "signup") {
        const { data, error } = await sb.auth.signUp({ email, password, options: { captchaToken,
          data: { full_name: fullName, terms_accepted_at: new Date().toISOString(), terms_version: "2026-11-29" }, emailRedirectTo: `${window.location.origin}/auth/callback?suite=${encodeURIComponent(safeNext(next))}` } });
        if (error) throw error;
        if (data.session) { setDone(true); await goAfterLogin(next); return; }
        else setSent(true);
      } else if (mode === "forgot") {
        const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/auth/callback?suite=/nouveau-mot-de-passe`, captchaToken });
        if (error) throw error;
        setSent(true);
      } else {
        const { error } = await sb.auth.updateUser({ password });
        if (error) throw error;
        toast("Mot de passe modifié.");
        router.replace("/compte");
      }
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setPending(false);
      captcha.reset();
    }
  }

  if (done) return <SignedInOverlay label={mode === "signup" ? "Compte créé, bienvenue !" : "Connexion réussie"} />;

  if (sent) {
    return (
      <div className="card p-6 text-center">
        <h2 className="text-lg font-semibold">Vérifiez votre boîte e-mail</h2>
        <p className="mt-2 text-sm text-slate">
          {mode === "signup" ? "Nous vous avons envoyé un lien pour confirmer votre adresse. Ouvrez-le pour activer votre compte."
            : "Si un compte existe avec cette adresse, vous recevrez un lien pour choisir un nouveau mot de passe."}
        </p>
      </div>
    );
  }

  const nextQ = next ? `?suite=${encodeURIComponent(next)}` : "";
  return (
    <form onSubmit={onSubmit} noValidate className="card space-y-4 p-5 md:p-6">
      {mode === "signup" && (
        <div><label className="label" htmlFor="full_name">Nom complet</label>
          <input id="full_name" name="full_name" autoComplete="name" required className="field" /></div>
      )}
      {mode !== "reset" && (
        <div><label className="label" htmlFor="email">Adresse e-mail</label>
          <input id="email" name="email" type="email" autoComplete="email" inputMode="email" required className="field" /></div>
      )}
      {mode !== "forgot" && (
        <div>
          <div className="flex items-baseline justify-between">
            <label className="label" htmlFor="password">{mode === "reset" ? "Nouveau mot de passe" : "Mot de passe"}</label>
            {mode === "signin" && <Link href="/mot-de-passe-oublie" className="link text-sm">Mot de passe oublié ?</Link>}
          </div>
          <input id="password" name="password" type="password" required minLength={8}
            autoComplete={mode === "signin" ? "current-password" : "new-password"} className="field" />
          {mode !== "signin" && <p className="hint">8 caractères minimum.</p>}
        </div>
      )}
      {mode === "signup" && (
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="terms" className="mt-1 h-4 w-4 accent-[var(--color-orange-strong)]" />
          <span>J'accepte les <Link href="/aide/conditions" className="link">conditions d'utilisation</Link> et la <Link href="/aide/confidentialite" className="link">politique de confidentialité</Link> de {SITE.name}.</span>
        </label>
      )}
      {error && <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">{error}</p>}
      {mode !== "reset" && captcha.node}
      <button type="submit" disabled={pending} className="btn btn-primary press w-full">
        {pending ? "Patientez…" : { signin: "Se connecter", signup: "Créer mon compte", forgot: "Recevoir le lien", reset: "Enregistrer le mot de passe" }[mode]}
      </button>
      {mode === "signin" && <p className="text-center text-sm text-slate">Pas encore de compte ? <Link href={`/inscription${nextQ}`} className="link">Créer un compte</Link></p>}
      {mode === "signup" && <p className="text-center text-sm text-slate">Déjà inscrit ? <Link href={`/connexion${nextQ}`} className="link">Se connecter</Link></p>}
    </form>
  );
}
