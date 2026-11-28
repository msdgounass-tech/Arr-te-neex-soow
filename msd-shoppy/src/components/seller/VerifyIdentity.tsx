"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";
import { submitVerificationAction } from "@/app/actions/seller";
import { toast } from "@/components/ui/toast";

/** Envoi de la pièce d'identité dans un espace privé (lisible uniquement par vous et l'équipe Shoppy). */
export function VerifyIdentity({ shopId }: { shopId: string }) {
  const router = useRouter();
  const [f, setF] = useState({ name: "", type: "cni", last4: "" }); const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null);
  async function send() {
    setErr(null); if (!file) { setErr("Ajoutez une photo nette du document."); return; }
    if (file.size > 5 * 1024 * 1024) { setErr("Fichier trop lourd (5 Mo maximum)."); return; }
    setBusy(true);
    const ext = file.type === "application/pdf" ? "pdf" : file.type === "image/png" ? "png" : "jpg";
    const path = `${shopId}/${crypto.randomUUID()}.${ext}`;
    const up = await supabaseBrowser().storage.from("kyc").upload(path, file, { contentType: file.type, upsert: false });
    if (up.error) { setBusy(false); setErr("L'envoi du document a échoué. Réessayez."); return; }
    const r = await submitVerificationAction({ ...f, path: `kyc/${path}` });
    setBusy(false);
    if (!r.ok) { setErr(r.error); return; }
    toast(r.message ?? "Envoyé"); router.refresh();
  }
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block"><span className="label">Nom complet ou raison sociale</span><input className="field" maxLength={120} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
        <label className="block"><span className="label">Document</span><select className="field" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>
          <option value="cni">Carte d'identité (CNI)</option><option value="passeport">Passeport</option><option value="ninea">NINEA (entreprise)</option></select></label>
        <label className="block"><span className="label">4 derniers caractères du numéro</span><input className="field" maxLength={6} value={f.last4} onChange={(e) => setF({ ...f, last4: e.target.value })} /></label>
        <label className="block"><span className="label">Photo ou PDF du document</span><input type="file" accept="image/jpeg,image/png,application/pdf" className="field" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></label>
      </div>
      {err && <p role="alert" className="text-sm text-danger">{err}</p>}
      <button type="button" className="btn btn-primary press" disabled={busy} onClick={() => void send()}>{busy ? "Envoi…" : "Envoyer pour vérification"}</button>
      <p className="text-xs text-slate">Le document est stocké dans un espace privé : ni les clients ni les autres vendeurs n'y ont accès. Seul le badge « Boutique vérifiée » est affiché publiquement.</p>
    </div>
  );
}
