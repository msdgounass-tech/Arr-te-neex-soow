"use client";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";
import { Icon } from "@/components/ui/Icon";
import { useCaptcha } from "@/components/ui/Captcha";

/** Au moment de commander sans être connecté : commande rapide sans compte, ou connexion / création de compte. */
export function GuestGate() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const captcha = useCaptcha();
  async function guest() {
    if (!captcha.ready) { setError("Patientez une seconde : vérification anti-robot en cours."); return; }
    setBusy(true); setError(null);
    const { error: e } = await supabaseBrowser().auth.signInAnonymously({ options: { captchaToken: captcha.token } });
    captcha.reset();
    if (e) { setError("La commande sans compte est momentanément indisponible. Créez un compte en une minute ou connectez-vous."); setBusy(false); return; }
    router.refresh();
  }
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <section className="card flex flex-col gap-3 border-2 border-orange-strong p-5">
        <span className="grid h-11 w-11 place-items-center rounded-2xl bg-orange-soft text-orange-text"><Icon name="package" size={22} /></span>
        <h2 className="text-lg font-semibold">Commander sans compte</h2>
        <ul className="space-y-1 text-sm text-slate">
          <li>• Votre nom et votre numéro suffisent.</li>
          <li>• Vous recevez un code secret pour suivre votre commande.</li>
          <li>• Vous pourrez créer un compte ensuite : vos commandes y seront rattachées.</li>
        </ul>
        {captcha.node}
        {error && <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">{error}</p>}
        <button type="button" className="btn btn-primary press mt-auto" disabled={busy} onClick={() => void guest()}>{busy ? "Patientez…" : "Continuer sans compte"}</button>
      </section>
      <section className="card flex flex-col gap-3 p-5">
        <span className="grid h-11 w-11 place-items-center rounded-2xl bg-mist text-ink"><Icon name="user" size={22} /></span>
        <h2 className="text-lg font-semibold">J&apos;ai un compte ou je le crée</h2>
        <p className="text-sm text-slate">Adresses enregistrées, suivi de toutes vos commandes, avis vérifiés et réclamations.</p>
        <div className="mt-auto flex flex-col gap-2 sm:flex-row">
          <Link href="/connexion?suite=/commande" className="btn btn-secondary press flex-1">Se connecter</Link>
          <Link href="/inscription?suite=/commande" className="btn btn-secondary press flex-1">Créer un compte</Link>
        </div>
      </section>
    </div>
  );
}
