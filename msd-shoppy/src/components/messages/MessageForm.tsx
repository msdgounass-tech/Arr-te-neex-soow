"use client";
import { useRef } from "react";
import { useRouter } from "next/navigation";
import { ActionForm } from "@/components/account/forms";
import { sendMessageAction } from "@/app/actions/messages";

/** Saisie d'un message (nouvelle conversation ou réponse). */
export function MessageForm({ conversation, shop, product, placeholder = "Votre message…", label = "Envoyer" }:
  { conversation?: string; shop?: string; product?: string; placeholder?: string; label?: string }) {
  const router = useRouter(); const ref = useRef<HTMLTextAreaElement>(null);
  return (
    <ActionForm action={sendMessageAction} submitLabel={label} className="space-y-2" onDone={() => { if (ref.current) ref.current.value = ""; router.refresh(); }}>
      {conversation && <input type="hidden" name="conversation" value={conversation} />}
      {shop && <input type="hidden" name="shop" value={shop} />}
      {product && <input type="hidden" name="product" value={product} />}
      <textarea ref={ref} name="body" required maxLength={2000} rows={3} className="field" placeholder={placeholder} aria-label="Message" />
    </ActionForm>
  );
}
