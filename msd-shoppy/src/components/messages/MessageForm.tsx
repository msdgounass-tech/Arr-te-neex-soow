"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ActionForm } from "@/components/account/forms";
import { sendMessageAction } from "@/app/actions/messages";
import { Icon } from "@/components/ui/Icon";
import { toast } from "@/components/ui/toast";

/**
 * Saisie d'un message. Côté vendeur, « Vérifier avec Shoppy AI » relit le brouillon (ou en propose un) à partir du dernier
 * message du client : rien n'est envoyé sans validation du vendeur.
 */
export function MessageForm({ conversation, shop, product, placeholder = "Votre message…", label = "Envoyer", seller = false, lastClientMessage = "" }:
  { conversation?: string; shop?: string; product?: string; placeholder?: string; label?: string; seller?: boolean; lastClientMessage?: string }) {
  const router = useRouter(); const ref = useRef<HTMLTextAreaElement>(null);
  const [busy, setBusy] = useState(false);
  async function review() {
    if (!lastClientMessage) { toast("Aucun message du client à traiter.", "error"); return; }
    setBusy(true);
    try {
      const draft = ref.current?.value.trim() ?? "";
      const res = await fetch("/api/ai", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ task: "customer_reply", input: { message: lastClientMessage.slice(0, 2000), context: draft ? `Brouillon du vendeur à vérifier et améliorer : ${draft}`.slice(0, 600) : "" } }) });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.result?.reply) { toast(json.error ?? "Shoppy AI est momentanément indisponible.", "error", 5000); return; }
      if (ref.current) ref.current.value = json.result.reply;
      toast(draft ? "Réponse vérifiée : relisez avant d'envoyer." : "Réponse proposée : relisez avant d'envoyer.");
    } finally { setBusy(false); }
  }
  return (
    <ActionForm action={sendMessageAction} submitLabel={label} className="space-y-2" onDone={() => { if (ref.current) ref.current.value = ""; router.refresh(); }}>
      {conversation && <input type="hidden" name="conversation" value={conversation} />}
      {shop && <input type="hidden" name="shop" value={shop} />}
      {product && <input type="hidden" name="product" value={product} />}
      <textarea ref={ref} name="body" required maxLength={2000} rows={3} className="field" placeholder={placeholder} aria-label="Message" />
      {seller && <button type="button" onClick={() => void review()} disabled={busy} className="press inline-flex min-h-10 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-orange-text hover:bg-orange-soft">
        <Icon name="sparkles" size={16} />{busy ? "Shoppy AI relit…" : "Vérifier avec Shoppy AI"}</button>}
    </ActionForm>
  );
}
