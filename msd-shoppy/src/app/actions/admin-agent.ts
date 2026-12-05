"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import Anthropic from "@anthropic-ai/sdk";
import { supabaseServer } from "@/lib/supabase/server";
import { getProfile, getUser } from "@/lib/auth";
import { aiConfigured } from "@/lib/ai/provider";
import { executeAction } from "@/lib/admin-agent/tools";
import { AGENT_MODEL, note, runAgent, type AgentMessage } from "@/lib/admin-agent/run";
import type { ActionResult } from "@/lib/errors";

// Assistant d'administration : conversation avec Shoppy AI et confirmation des actions qu'il propose.
// Chaque appel revérifie le rôle d'administrateur et la double authentification ; la base le revérifie aussi.

const uuid = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
const PAGE = "/admin/assistant";

async function adminSession() {
  const user = await getUser();
  const profile = user ? await getProfile() : null;
  if (!user || !profile?.is_platform_admin) return null;
  const sb = await supabaseServer();
  const { data: aal } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal?.nextLevel === "aal2" && aal.currentLevel !== "aal2") return null;
  return { sb, userId: user.id };
}

type Conv = { id: string; messages: AgentMessage[]; input_tokens: number; output_tokens: number; cost_usd: number };

/** Ajoute un message à l'historique, en le fusionnant avec le précédent s'il vient aussi de l'administrateur. */
function append(history: AgentMessage[], msg: AgentMessage): AgentMessage[] {
  const last = history[history.length - 1];
  if (last && last.role === "user" && msg.role === "user") {
    const a = typeof last.content === "string" ? [{ type: "text" as const, text: last.content }] : last.content;
    const b = typeof msg.content === "string" ? [{ type: "text" as const, text: msg.content }] : msg.content;
    return [...history.slice(0, -1), { role: "user", content: [...a, ...b] }];
  }
  return [...history, msg];
}

export async function sendAgentMessageAction(conversationId: string | null, text: string): Promise<ActionResult<{ id: string }>> {
  const s = await adminSession();
  if (!s) return { ok: false, error: "Accès réservé à l'administration (double authentification requise)." };
  if (!aiConfigured()) return { ok: false, error: "Shoppy AI n'est pas configuré (clé du fournisseur manquante)." };
  const msg = text.trim().slice(0, 4000);
  if (msg.length < 2) return { ok: false, error: "Écrivez votre demande." };
  // Le budget IA mensuel (réglé dans /admin/ia) s'applique aussi à l'assistant.
  const { data: budgetOk } = await s.sb.rpc("admin_agent_budget_ok");
  if (budgetOk === false) return { ok: false, error: "Budget IA du mois atteint : l'assistant est en pause. Ajustez le budget dans Administration › Shoppy AI." };

  let conv: Conv;
  if (conversationId) {
    if (!uuid.safeParse(conversationId).success) return { ok: false, error: "Conversation introuvable." };
    const { data } = await s.sb.from("admin_agent_conversations").select("id, messages, input_tokens, output_tokens, cost_usd").eq("id", conversationId).maybeSingle();
    if (!data) return { ok: false, error: "Conversation introuvable." };
    conv = data as Conv;
  } else {
    const { data, error } = await s.sb.from("admin_agent_conversations")
      .insert({ admin_id: s.userId, title: msg.slice(0, 80), messages: [] }).select("id, messages, input_tokens, output_tokens, cost_usd").single();
    if (error || !data) return { ok: false, error: "Impossible de créer la conversation." };
    conv = data as Conv;
  }

  const history = append(conv.messages ?? [], { role: "user", content: [{ type: "text", text: msg }] });
  let out;
  try {
    out = await runAgent(s.sb, conv.id, s.userId, history);
  } catch (e) {
    const busy = e instanceof Anthropic.RateLimitError || e instanceof Anthropic.InternalServerError || e instanceof Anthropic.APIConnectionError;
    // L'historique n'est pas modifié : la demande peut être renvoyée telle quelle.
    return { ok: false, error: busy ? "Shoppy AI est très sollicité, réessayez dans un instant." : "Shoppy AI n'a pas pu répondre. Réessayez.", data: { id: conv.id } };
  }
  // Coût enregistré à part pour le budget mensuel et le tableau de bord des coûts IA.
  await s.sb.rpc("admin_agent_log", { p_model: AGENT_MODEL(), p_in: out.inputTokens, p_out: out.outputTokens, p_cost: out.costUsd });
  if (out.stop === "max_tokens") out.messages = append(out.messages, note("La réponse a été coupée car trop longue."));
  const { error } = await s.sb.from("admin_agent_conversations").update({
    messages: out.messages, updated_at: new Date().toISOString(),
    input_tokens: Number(conv.input_tokens) + out.inputTokens, output_tokens: Number(conv.output_tokens) + out.outputTokens,
    cost_usd: Math.round((Number(conv.cost_usd) + out.costUsd) * 1e6) / 1e6,
  }).eq("id", conv.id);
  if (error) return { ok: false, error: "La réponse n'a pas pu être enregistrée." };
  revalidatePath(PAGE);
  return { ok: true, data: { id: conv.id }, message: out.proposed ? `${out.proposed} action(s) à confirmer.` : undefined };
}

async function decide(s: NonNullable<Awaited<ReturnType<typeof adminSession>>>, actionId: string, approve: boolean) {
  const { data: a } = await s.sb.from("admin_agent_actions").select("id, conversation_id, tool, args, summary, status").eq("id", actionId).maybeSingle();
  if (!a) return { ok: false as const, error: "Action introuvable." };
  if (a.status !== "proposed") return { ok: false as const, error: "Cette action a déjà été traitée." };
  // Réservation de l'action (évite une double exécution par deux clics simultanés).
  const { data: claimed } = await s.sb.from("admin_agent_actions").update({ status: approve ? "executed" : "rejected", decided_at: new Date().toISOString() })
    .eq("id", a.id).eq("status", "proposed").select("id");
  if (!claimed?.length) return { ok: false as const, error: "Cette action a déjà été traitée." };

  let line: string, result: string, ok = true;
  if (!approve) { result = "Refusée par l'administrateur."; line = `Action refusée par l'administrateur : ${a.summary}`; }
  else {
    try { result = await executeAction(s.sb, a.tool, a.args as Record<string, unknown>); line = `Action confirmée et exécutée : ${a.summary} → ${result}`; }
    catch (e) {
      ok = false; result = e instanceof Error ? e.message : "Échec.";
      line = `L'action « ${a.summary} » a échoué : ${result}`;
      await s.sb.from("admin_agent_actions").update({ status: "failed" }).eq("id", a.id);
    }
  }
  await s.sb.from("admin_agent_actions").update({ result }).eq("id", a.id);
  const { data: conv } = await s.sb.from("admin_agent_conversations").select("messages").eq("id", a.conversation_id).maybeSingle();
  if (conv) await s.sb.from("admin_agent_conversations").update({ messages: append((conv.messages ?? []) as AgentMessage[], note(line)), updated_at: new Date().toISOString() }).eq("id", a.conversation_id);
  return ok ? { ok: true as const, message: result } : { ok: false as const, error: result };
}

export async function decideAgentActionAction(actionId: string, approve: boolean): Promise<ActionResult> {
  const s = await adminSession();
  if (!s) return { ok: false, error: "Accès réservé à l'administration." };
  if (!uuid.safeParse(actionId).success) return { ok: false, error: "Action introuvable." };
  const r = await decide(s, actionId, approve);
  revalidatePath(PAGE);
  return r;
}

export async function confirmAllAgentActionsAction(conversationId: string): Promise<ActionResult> {
  const s = await adminSession();
  if (!s) return { ok: false, error: "Accès réservé à l'administration." };
  if (!uuid.safeParse(conversationId).success) return { ok: false, error: "Conversation introuvable." };
  const { data } = await s.sb.from("admin_agent_actions").select("id").eq("conversation_id", conversationId).eq("status", "proposed").order("created_at");
  let done = 0, failed = 0;
  for (const a of data ?? []) { const r = await decide(s, a.id, true); if (r.ok) done++; else failed++; }
  revalidatePath(PAGE);
  if (!done && !failed) return { ok: false, error: "Aucune action en attente." };
  return failed ? { ok: false, error: `${done} action(s) exécutée(s), ${failed} en échec.` } : { ok: true, message: `${done} action(s) exécutée(s).` };
}
