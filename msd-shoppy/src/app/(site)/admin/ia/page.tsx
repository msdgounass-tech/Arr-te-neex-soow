import { supabaseServer } from "@/lib/supabase/server";
import { aiConfigured } from "@/lib/ai/provider";
import { AdminButton } from "@/components/admin/AdminButton";
import { ActionForm } from "@/components/account/forms";
import { setAiModuleAction, setAiSettingAction, setPlanFeatureAction } from "@/app/actions/admin";
import { formatDate } from "@/lib/format";
import { PageTitle } from "@/components/ui/bits";
import { FEATURE_LABEL, LEVEL_LABEL, PLAN_ORDER, type Level } from "@/lib/plans";

export const metadata = { title: "Shoppy AI — administration" };
type Overview = { month_calls: number; month_errors: number; month_cost_usd: number; by_feature: { feature: string; calls: number; cost_usd: number }[]; top_shops: { shop: string; calls: number; cost_usd: number }[] };
const usd = (n: number) => `${Number(n).toFixed(2)} $`;
const TASK_LABEL: Record<string, string> = { product_content: "Fiches produits", ad_copy: "Publicités", translate: "Traduction", advisor: "Conseiller (questions)", customer_reply: "Réponses aux clients" };
const TABLE_LABEL: Record<string, string> = { plan_features: "Droits et quotas", ai_modules: "Modules", ai_settings: "Réglage IA", subscription_plans: "Formules",
  learning_courses: "Formation : parcours", learning_lessons: "Formation : leçon", learning_quiz: "Formation : exercice" };

export default async function AdminAiPage() {
  const sb = await supabaseServer();
  const [{ data: ov }, { data: features }, { data: modules }, { data: settings }, { data: logs }, { data: audit }] = await Promise.all([
    sb.rpc("admin_ai_overview"), sb.from("plan_features").select("*"), sb.from("ai_modules").select("*").order("feature"),
    sb.from("ai_settings").select("*").order("task"),
    sb.from("ai_usage").select("id, created_at, task, status, model, input_tokens, output_tokens, cost_usd, error, shop:shops(name)").order("created_at", { ascending: false }).limit(40),
    sb.from("admin_audit").select("id, created_at, table_name, operation, row_data").order("created_at", { ascending: false }).limit(40)]);
  const { data: votes } = await sb.from("ai_usage").select("task, feedback").not("feedback", "is", null).limit(5000);
  const sat = new Map<string, { up: number; down: number }>();
  for (const v of votes ?? []) { const c = sat.get(v.task) ?? { up: 0, down: 0 }; if (v.feedback === 1) c.up++; else c.down++; sat.set(v.task, c); }
  const o = ov as Overview | null;
  const keys = [...new Set((features ?? []).map((f) => f.feature as string))];
  return (
    <div className="space-y-6">
      <PageTitle title="Shoppy AI" subtitle="Coûts, quotas par formule et interrupteurs des modules." />
      <p className={`rounded-xl p-3 text-sm ${aiConfigured() ? "bg-success-soft text-success" : "bg-warning-soft text-warning"}`}>
        {aiConfigured() ? `Fournisseur d'IA connecté (modèle ${process.env.SHOPPY_AI_MODEL || "claude-opus-5-5"}).`
          : "Fournisseur d'IA non configuré : ajoutez ANTHROPIC_API_KEY dans les variables d'environnement Vercel. Les analyses calculées fonctionnent sans."}</p>
      {o && (
        <section className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          <div className="card p-4"><span className="text-sm text-slate">Générations ce mois</span><b className="block font-display text-2xl">{o.month_calls}</b></div>
          <div className="card p-4"><span className="text-sm text-slate">Erreurs ce mois</span><b className="block font-display text-2xl">{o.month_errors}</b></div>
          <div className="card p-4"><span className="text-sm text-slate">Coût estimé ce mois</span><b className="block font-display text-2xl">{usd(o.month_cost_usd)}</b><span className="text-xs text-slate">Calculé à partir des jetons consommés</span></div>
        </section>
      )}
      {o && o.top_shops.length > 0 && (
        <section className="card p-5"><h2 className="font-semibold">Boutiques les plus consommatrices</h2>
          <ul className="mt-3 divide-y divide-line text-sm">{o.top_shops.map((s) => <li key={s.shop} className="flex justify-between py-2"><span>{s.shop}</span><span className="text-slate">{s.calls} appels · {usd(s.cost_usd)}</span></li>)}</ul></section>
      )}
      <section className="card p-5"><h2 className="font-semibold">Satisfaction des vendeurs (👍/👎)</h2>
        {sat.size ? <ul className="mt-3 space-y-1 text-sm">{[...sat.entries()].map(([t, c]) => (
          <li key={t} className="flex justify-between"><span>{TASK_LABEL[t] ?? t}</span><span className={c.down > c.up ? "text-danger" : "text-success"}>{Math.round((c.up / (c.up + c.down)) * 100)} % utiles · {c.up + c.down} avis</span></li>))}</ul>
          : <p className="mt-2 text-sm text-slate">Pas encore d'avis. Ils apparaîtront quand les vendeurs noteront les textes générés.</p>}
        <p className="mt-2 text-xs text-slate">Une tâche souvent notée 👎 : ajustez ses consignes complémentaires ci-dessous.</p>
      </section>
      <section className="card p-5"><h2 className="font-semibold">Modèle et consignes par tâche</h2>
        <p className="mt-1 text-sm text-slate">Sans choix, le modèle par défaut s'applique ({process.env.SHOPPY_AI_MODEL || "claude-opus-5-5"}). Coût estimé d'une fiche produit : Haiku ≈ 0,4 F, Sonnet ≈ 8 F, Opus ≈ 17 F.
          Les consignes complémentaires s'ajoutent aux règles de base (qui interdisent d'inventer des données).</p>
        <div className="mt-3 space-y-3">{(settings ?? []).map((st) => (
          <ActionForm key={st.task} action={setAiSettingAction} submitLabel="Enregistrer" className="space-y-2 rounded-xl border border-line p-3">
            <input type="hidden" name="task" value={st.task} />
            <b className="block text-sm">{TASK_LABEL[st.task] ?? st.task}</b>
            <select name="model" defaultValue={st.model ?? ""} className="field"><option value="">Modèle par défaut</option>
              <option value="claude-haiku-5-5">Claude Haiku 5.5 (le plus économique)</option><option value="claude-sonnet-5-5">Claude Sonnet 5.5 (équilibré)</option><option value="claude-opus-5-5">Claude Opus 5.5 (le plus capable)</option></select>
            <textarea name="extra" defaultValue={st.extra_instructions} maxLength={2000} className="field min-h-16 text-sm" placeholder="Ex. : toujours proposer une version courte pour WhatsApp" />
          </ActionForm>))}</div>
      </section>
      <section className="card p-5"><h2 className="font-semibold">Modules</h2>
        <ul className="mt-3 divide-y divide-line">{(modules ?? []).map((m) => (
          <li key={m.feature} className="flex items-center justify-between gap-3 py-2 text-sm"><span>{FEATURE_LABEL[m.feature] ?? m.feature}</span>
            <AdminButton tone={m.enabled ? "secondary" : "primary"} label={m.enabled ? "Désactiver" : "Réactiver"} action={setAiModuleAction.bind(null, m.feature, !m.enabled)}
              confirmText={m.enabled ? "Désactiver ce module pour toutes les boutiques ?" : undefined} /></li>))}</ul></section>
      <section className="card overflow-x-auto p-5"><h2 className="font-semibold">Droits et quotas mensuels par formule</h2>
        <p className="mt-1 text-sm text-slate">Le quota ne concerne que les fonctions qui appellent le fournisseur d'IA (titres, publicités, traduction, conversation). Laisser vide pour les analyses calculées.</p>
        <div className="mt-3 space-y-4">{keys.map((k) => (
          <div key={k}><b className="text-sm">{FEATURE_LABEL[k] ?? k}</b>
            <div className="mt-2 grid gap-2 md:grid-cols-3">{PLAN_ORDER.map((plan) => { const f = (features ?? []).find((x) => x.plan_code === plan && x.feature === k); return (
              <ActionForm key={plan} action={setPlanFeatureAction} submitLabel="Enregistrer" className="space-y-2 rounded-xl border border-line p-3">
                <input type="hidden" name="plan" value={plan} /><input type="hidden" name="feature" value={k} />
                <span className="block text-xs font-semibold capitalize">{plan}</span>
                <select name="level" defaultValue={f?.level ?? "none"} className="field">{(["none", "basic", "full", "advanced"] as Level[]).map((l) => <option key={l} value={l}>{LEVEL_LABEL[l]}</option>)}</select>
                <input name="quota" type="number" min={0} max={100000} defaultValue={f?.monthly_quota ?? ""} placeholder="Quota / mois" className="field" />
              </ActionForm>); })}</div></div>))}</div>
      </section>
      <section className="card overflow-x-auto p-5"><h2 className="font-semibold">Journal d'utilisation (40 derniers appels)</h2>
        {(logs ?? []).length ? <table className="mt-3 w-full min-w-[640px] text-left text-xs">
          <thead className="text-slate"><tr><th className="py-2">Date</th><th>Boutique</th><th>Tâche</th><th>Statut</th><th>Modèle</th><th>Jetons</th><th>Coût</th></tr></thead>
          <tbody className="divide-y divide-line">{(logs ?? []).map((l) => (
            <tr key={l.id} title={l.error ?? ""}><td className="py-1.5">{formatDate(l.created_at, true)}</td><td>{(l.shop as unknown as { name: string } | null)?.name}</td><td>{TASK_LABEL[l.task] ?? l.task}</td>
              <td className={l.status === "error" ? "text-danger" : l.status === "ok" ? "text-success" : "text-slate"}>{l.status === "ok" ? "réussi" : l.status === "error" ? "erreur" : "en cours"}</td>
              <td>{l.model?.replace("claude-", "") ?? "—"}</td><td>{l.input_tokens + l.output_tokens}</td><td>{usd(l.cost_usd)}</td></tr>))}</tbody></table>
          : <p className="mt-2 text-sm text-slate">Aucun appel pour le moment.</p>}</section>
      <section className="card p-5"><h2 className="font-semibold">Historique des modifications</h2>
        {(audit ?? []).length ? <ul className="mt-3 divide-y divide-line text-sm">{(audit ?? []).map((a) => {
          const r = (a.row_data ?? {}) as Record<string, unknown>;
          const what = [r.plan_code, r.feature, r.task, r.code, r.title, r.question].filter(Boolean).join(" · ");
          return <li key={a.id} className="flex flex-wrap justify-between gap-2 py-2"><span><b>{TABLE_LABEL[a.table_name] ?? a.table_name}</b> {a.operation === "INSERT" ? "ajouté" : a.operation === "DELETE" ? "supprimé" : "modifié"}{what ? ` — ${what}` : ""}</span>
            <span className="text-xs text-slate">{formatDate(a.created_at, true)}</span></li>; })}</ul>
          : <p className="mt-2 text-sm text-slate">Aucune modification enregistrée.</p>}</section>
    </div>
  );
}
