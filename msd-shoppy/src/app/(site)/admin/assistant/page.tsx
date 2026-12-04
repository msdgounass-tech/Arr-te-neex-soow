import Link from "next/link";
import { supabaseServer } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/auth";
import { PageTitle } from "@/components/ui/bits";
import { Icon } from "@/components/ui/Icon";
import { aiConfigured } from "@/lib/ai/provider";
import { formatDate } from "@/lib/format";
import { AgentChat, type ChatItem, type AgentActionRow } from "@/components/admin/AgentChat";
import type { AgentMessage } from "@/lib/admin-agent/run";

export const metadata = { title: "Assistant Shoppy AI" };
// Une demande peut enchaîner plusieurs consultations : temps d'exécution allongé.
export const maxDuration = 120;

const TOOL_LABEL: Record<string, string> = {
  vue_ensemble: "Vue d'ensemble", lister_boutiques: "Boutiques", lister_paiements: "Paiements", annonces_a_verifier: "Annonces à vérifier",
  lister_petites_annonces: "Petites annonces", verifications_identite: "Identités", lister_commandes: "Commandes", lister_reclamations: "Réclamations",
  lister_signalements: "Signalements", chercher_utilisateurs: "Utilisateurs", chercher_produits: "Produits", shoppy_ai_usage: "Shoppy AI",
  droits_formules: "Formules", annonces_accueil: "Bannières", messages_envoyes: "Messages", cadeaux_abonnement: "Jours offerts",
};

/** Transforme l'historique brut (format de l'API) en bulles lisibles. */
function toItems(messages: AgentMessage[]): ChatItem[] {
  const items: ChatItem[] = [];
  for (const m of messages) {
    const blocks = typeof m.content === "string" ? [{ type: "text", text: m.content }] : m.content;
    for (const b of blocks as { type: string; text?: string; name?: string }[]) {
      if (b.type === "text" && b.text) {
        if (m.role === "user" && b.text.startsWith("[Note de l'interface] ")) items.push({ kind: "note", text: b.text.slice(22) });
        else items.push({ kind: m.role === "user" ? "me" : "ai", text: b.text });
      } else if (b.type === "tool_use" && b.name && TOOL_LABEL[b.name]) {
        const last = items[items.length - 1];
        if (last?.kind === "tools") { if (!last.tools.includes(TOOL_LABEL[b.name])) last.tools.push(TOOL_LABEL[b.name]); }
        else items.push({ kind: "tools", tools: [TOOL_LABEL[b.name]] });
      }
    }
  }
  return items;
}

export default async function AdminAssistantPage({ searchParams }: { searchParams: Promise<{ c?: string }> }) {
  await requireAdmin();
  const { c } = await searchParams;
  const sb = await supabaseServer();
  const { data: convs } = await sb.from("admin_agent_conversations").select("id, title, updated_at, cost_usd").order("updated_at", { ascending: false }).limit(30);
  const current = c ? (convs ?? []).find((x) => x.id === c) : null;
  let items: ChatItem[] = [], actions: AgentActionRow[] = [];
  if (current) {
    const [{ data: conv }, { data: acts }] = await Promise.all([
      sb.from("admin_agent_conversations").select("messages").eq("id", current.id).maybeSingle(),
      sb.from("admin_agent_actions").select("id, tool, summary, status, result, created_at").eq("conversation_id", current.id).order("created_at")]);
    items = toItems((conv?.messages ?? []) as AgentMessage[]);
    actions = (acts ?? []) as AgentActionRow[];
  }

  return (
    <div className="space-y-5">
      <PageTitle title="Assistant Shoppy AI" subtitle="Demandez-lui de vérifier, analyser ou traiter : il consulte toute l'administration et prépare les actions, que vous confirmez d'un clic." />
      {!aiConfigured() && <p className="rounded-xl bg-warning-soft p-3 text-sm text-warning">Shoppy AI n'est pas configuré : ajoutez la clé du fournisseur (ANTHROPIC_API_KEY) dans les variables d'environnement.</p>}
      <div className="grid gap-5 lg:grid-cols-[15rem_1fr]">
        <aside className="space-y-2">
          <Link href="/admin/assistant" className="btn btn-secondary press w-full"><Icon name="plus" size={18} /> Nouvelle conversation</Link>
          <ul className="no-scrollbar flex gap-2 overflow-x-auto lg:block lg:space-y-1">
            {(convs ?? []).map((x) => (
              <li key={x.id} className="shrink-0">
                <Link href={`/admin/assistant?c=${x.id}`} aria-current={x.id === current?.id ? "page" : undefined}
                  className={`press block max-w-[14rem] rounded-xl px-3 py-2 text-sm ${x.id === current?.id ? "bg-orange-soft text-orange-text" : "hover:bg-mist"}`}>
                  <span className="line-clamp-1 font-medium">{x.title}</span>
                  <span className="text-xs text-slate">{formatDate(x.updated_at, true)}</span>
                </Link></li>))}
          </ul>
        </aside>
        <AgentChat key={current?.id ?? "new"} conversationId={current?.id ?? null} items={items} actions={actions}
          cost={current ? Number(current.cost_usd) : 0} />
      </div>
    </div>
  );
}
