"use client";
import { useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/errors";
import { toast } from "@/components/ui/toast";

type Factor = { id: string; friendly_name?: string | null; status: string };

/**
 * Double authentification (code à 6 chiffres d'une application comme Google Authenticator).
 * Une fois activée sur un compte administrateur, l'administration exige ce code à chaque connexion (base : is_platform_admin).
 */
export function TwoFactor() {
  const [factors, setFactors] = useState<Factor[] | null>(null);
  const [enroll, setEnroll] = useState<{ id: string; qr: string; secret: string } | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const sb = supabaseBrowser();
  async function load() { const { data } = await sb.auth.mfa.listFactors(); setFactors(((data?.totp ?? []) as Factor[]).filter((f) => f.status === "verified")); }
  useEffect(() => { void load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function start() {
    setBusy(true);
    // Une tentative d'activation abandonnée laisse un facteur « non vérifié » : on le retire avant d'en créer un nouveau.
    const { data: all } = await sb.auth.mfa.listFactors();
    for (const f of (all?.all ?? []) as Factor[]) if (f.status !== "verified") await sb.auth.mfa.unenroll({ factorId: f.id });
    const { data, error } = await sb.auth.mfa.enroll({ factorType: "totp", friendlyName: `Shoppy ${new Date().toLocaleDateString("fr-FR")}` });
    setBusy(false);
    if (error || !data) { toast(friendlyError(error), "error"); return; }
    setEnroll({ id: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
  }
  async function confirm() {
    if (!enroll || !/^\d{6}$/.test(code)) { toast("Saisissez le code à 6 chiffres affiché dans l'application.", "error"); return; }
    setBusy(true);
    const { error } = await sb.auth.mfa.challengeAndVerify({ factorId: enroll.id, code });
    setBusy(false);
    if (error) { toast("Code incorrect ou expiré. Réessayez avec le code actuel.", "error"); return; }
    setEnroll(null); setCode(""); toast("Double authentification activée."); void load();
  }
  async function remove(id: string) {
    if (!window.confirm("Désactiver la double authentification ? Votre compte sera moins protégé.")) return;
    const { error } = await sb.auth.mfa.unenroll({ factorId: id });
    if (error) { toast("Validez d'abord un code de double authentification (reconnectez-vous), puis réessayez.", "error"); return; }
    toast("Double authentification désactivée."); void load();
  }

  if (factors === null) return <p className="text-sm text-slate">Chargement…</p>;
  if (factors.length) return (
    <div className="space-y-2">
      <p className="text-sm font-semibold text-success">Activée : un code vous est demandé pour accéder à l'administration.</p>
      {factors.map((f) => <button key={f.id} type="button" className="btn btn-sm btn-secondary press" onClick={() => void remove(f.id)}>Désactiver ({f.friendly_name || "application"})</button>)}
    </div>
  );
  if (enroll) return (
    <div className="space-y-3">
      <p className="text-sm">1. Ouvrez Google Authenticator (ou une application équivalente) et scannez ce code :</p>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={enroll.qr} alt="QR code de double authentification" width={180} height={180} className="rounded-xl border border-line bg-white p-2" />
      <p className="text-xs text-slate">Ou saisissez la clé : <code className="break-all font-mono">{enroll.secret}</code></p>
      <label className="block"><span className="label">2. Code à 6 chiffres</span>
        <input className="field" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} /></label>
      <button type="button" className="btn btn-primary press" disabled={busy} onClick={() => void confirm()}>{busy ? "Vérification…" : "Activer"}</button>
    </div>
  );
  return (
    <div className="space-y-2">
      <p className="text-sm text-slate">Protégez votre compte avec un code à 6 chiffres généré par votre téléphone, en plus du mot de passe. Fortement conseillé pour les comptes administrateur et vendeur.</p>
      <button type="button" className="btn btn-secondary press" disabled={busy} onClick={() => void start()}>{busy ? "Patientez…" : "Activer la double authentification"}</button>
    </div>
  );
}

/** Étape de connexion : saisie du code de double authentification (session de niveau aal2). */
export function TwoFactorChallenge({ next }: { next: string }) {
  const [code, setCode] = useState(""); const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null);
  async function verify() {
    setErr(null);
    if (!/^\d{6}$/.test(code)) { setErr("Saisissez le code à 6 chiffres."); return; }
    setBusy(true);
    const sb = supabaseBrowser();
    const { data } = await sb.auth.mfa.listFactors();
    const f = ((data?.totp ?? []) as Factor[]).find((x) => x.status === "verified");
    if (!f) { setBusy(false); window.location.assign(next); return; }
    const { error } = await sb.auth.mfa.challengeAndVerify({ factorId: f.id, code });
    setBusy(false);
    if (error) { setErr("Code incorrect ou expiré."); setCode(""); return; }
    window.location.assign(next);
  }
  return (
    <form className="card space-y-3 p-5" onSubmit={(e) => { e.preventDefault(); void verify(); }}>
      <label className="block"><span className="label">Code de votre application d'authentification</span>
        <input className="field text-center text-lg tracking-[0.4em]" inputMode="numeric" autoComplete="one-time-code" maxLength={6} autoFocus value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} /></label>
      {err && <p role="alert" className="text-sm text-danger">{err}</p>}
      <button type="submit" className="btn btn-primary press w-full" disabled={busy}>{busy ? "Vérification…" : "Valider"}</button>
    </form>
  );
}
