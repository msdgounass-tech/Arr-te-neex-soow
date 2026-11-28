"use server";
import { z } from "zod";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";
import { friendlyError, type ActionResult } from "@/lib/errors";

// Réclamations : chaque règle (qui peut écrire, quand, combien) est vérifiée en base (migration 19).
const REASONS = ["non_recu", "non_conforme", "endommage", "incomplet", "retard", "autre"] as const;

export async function openClaimAction(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const p = z.object({ order: z.uuid(), reason: z.enum(REASONS), body: z.string().trim().min(10, "Décrivez le problème en quelques mots.").max(2000) })
    .safeParse({ order: form.get("order"), reason: form.get("reason"), body: form.get("body") });
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Demande invalide." };
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc("open_claim", { p_order: p.data.order, p_reason: p.data.reason, p_body: p.data.body });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath(`/compte/commandes/${p.data.order}`);
  redirect(`/reclamations/${data}`);
}

export async function replyClaimAction(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const id = String(form.get("claim") ?? ""); const body = String(form.get("body") ?? "").trim();
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Réclamation introuvable." };
  if (body.length < 2) return { ok: false, error: "Écrivez un message." };
  const sb = await supabaseServer();
  const { error } = await sb.rpc("reply_claim", { p_claim: id, p_body: body.slice(0, 2000) });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath(`/reclamations/${id}`);
  return { ok: true, message: "Message envoyé." };
}

export async function claimStepAction(id: string, step: "escalate" | "close"): Promise<ActionResult> {
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Réclamation introuvable." };
  const sb = await supabaseServer();
  const { error } = await sb.rpc(step === "escalate" ? "escalate_claim" : "close_claim", { p_claim: id });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath(`/reclamations/${id}`);
  return { ok: true, message: step === "escalate" ? "Shoppy by MSD a été saisi de votre réclamation." : "Réclamation clôturée. Merci !" };
}

export async function decideClaimAction(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const id = String(form.get("claim") ?? "");
  const p = z.object({ decision: z.enum(["en_faveur_acheteur", "en_faveur_vendeur", "accord_amiable", "sans_suite"]), note: z.string().trim().min(5, "Indiquez le motif de la décision.").max(1500) })
    .safeParse({ decision: form.get("decision"), note: form.get("note") });
  if (!z.uuid().safeParse(id).success || !p.success) return { ok: false, error: p.success ? "Réclamation introuvable." : p.error.issues[0]?.message ?? "Demande invalide." };
  const sb = await supabaseServer();
  const { error } = await sb.rpc("admin_decide_claim", { p_claim: id, p_decision: p.data.decision, p_note: p.data.note });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath(`/reclamations/${id}`); revalidatePath("/admin/reclamations");
  return { ok: true, message: "Décision enregistrée et transmise aux deux parties." };
}
