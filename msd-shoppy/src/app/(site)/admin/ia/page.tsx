import { supabaseServer } from "@/lib/supabase/server";
import { aiConfigured, defaultModel } from "@/lib/ai/provider";
import { AdminButton } from "@/components/admin/AdminButton";
import { ActionForm } from "@/components/account/forms";
import { setAiBudgetAction, setAiModuleAction, setAiSettingAction, setPlanFeatureAction } from "@/app/actions/admin";
import { formatDate } from "@/lib/format";
import { PageTitle } from "@/components/ui/bits";
import { FEATURE_LABEL, LEVEL_LABEL, PLAN_ORDER, type Level } from "@/lib/plans";

export const metadata = { title: "Shoppy AI — administration" };
type Overview = { month_calls: number; month_errors: number; month_cost_usd: number;
  budget: { monthly_usd: number; alert_pct: number; hard_stop: boolean; used_pct: number | null };
  by_feature: { feature: string; calls: number; errors: number; cost_usd: number; avg_cost_usd: number }[];
  by_task: { task: string; calls: number; avg_cost_usd: number; model: string | null }[];
  top_shops: { shop: string; calls: number; cost_usd: number }[];
  photo_recent: { created_at: string; status: string; query: string | null; cost_usd: number; error?: string | null }[] };
const usd = (n: number) => `${Number(n).toFixed(2)} $`;
// Conversion indicative pour la lecture (le fournisseur facture en dollars).
const FCFA_PER_USD = 600;
const fcfa = (n: number) => `≈ ${Math.round(Number(n) * FCFA_PER_USD).toLocaleString("fr-FR")} F`;
const unitF = (n: number) => `≈ ${(Number(n) * FCFA_PER_USD).toLocaleString("fr-FR", { maximumFractionDigits: 2 })} F`;

// Inventaire réel des fonctions : génératives (clé du fournisseur requise) ou calculées en base (aucune clé).
const GENERATIVE: { feature: string; what: string; tasks: string[]; model?: string }[] = [
  { feature: "ai_content", what: "Fiches produits depuis photos (titre, description, catégorie)", tasks: ["product_content"] },
  { feature: "ai_ads", what: "Publicités et pack de la semaine", tasks: ["ad_copy", "weekly_pack"] },
  { feature: "ai_translate", what: "Traduction français · anglais · wolof", tasks: ["translate"] },
  { feature: "ai_chat", what: "Conseiller et réponses aux clients", tasks: ["advisor", "customer_reply"] },
  { feature: "buyer_ask", what: "Questions des acheteurs sur une fiche (500/jour max)", tasks: ["buyer_ask"] },
  { feature: "photo_search", what: "Recherche par photo des acheteurs (500/jour max, cache 7 jours)", tasks: [] },
  { feature: "classified_ai", what: "Rédaction des petites annonces (5 aides par jour et par compte)", tasks: [] },
  { feature: "admin_agent", what: "Assistant d'administration (modèle le plus capable : chaque échange compte dans le budget)", tasks: [], model: "claude-opus-5-5" },
];
const COMPUTED = ["sales", "market", "competitors", "pricing", "stock", "action_plan", "export", "coupons"];
const TASK_LABEL: Record<string, string> = { product_content: "Fiches produits", ad_copy: "Publicités", weekly_pack: "Pack de la semaine", translate: "Traduction",
  advisor: "Conseiller (questions)", customer_reply: "Réponses aux clients", buyer_ask: "Questions des acheteurs" };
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
  const b = o?.budget ?? null;
  const mod = new Map((modules ?? []).map((m) => [m.feature as string, m.enabled as boolean]));
  const byFeature = new Map((o?.by_feature ?? []).map((f) => [f.feature, f]));
  const keys = [...new Set((features ?? []).map((f) => f.feature as string))];
  return (
    <div className="space-y-6">
      <PageTitle title="Shoppy AI" subtitle="Coûts, quotas par formule et interrupteurs des modules." />
      <p className={`rounded-xl p-3 text-sm ${aiConfigured() ? "bg-success-soft text-success" : "bg-warning-soft text-warning"}`}>
        {aiConfigured() ? `Fournisseur d'IA connecté. Modèle par défaut : ${defaultModel()} (le plus économique).`
          : "Fournisseur d'IA non configuré : ajoutez ANTHROPIC_API_KEY dans les variables d'environnement Vercel. Les analyses calculées fonctionnent sans."}</p>
      {o && b && b.used_pct != null && b.used_pct >= b.alert_pct && (
        <p role="alert" className={`rounded-xl p-3 text-sm font-semibold ${b.used_pct >= 100 ? "bg-danger-soft text-danger" : "bg-warning-soft text-warning"}`}>
          {b.used_pct >= 100 ? (b.hard_stop ? "Budget du mois atteint : les nouvelles générations sont suspendues jusqu'au 1er du mois prochain ou jusqu'à ce que vous releviez le budget."
            : "Budget du mois dépassé (arrêt automatique désactivé) : les dépenses continuent.")
            : `Alerte : ${b.used_pct} % du budget mensuel Shoppy AI est consommé.`}</p>)}
      {o && (
        <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="card p-4"><span className="text-sm text-slate">Appels IA ce mois</span><b className="block font-display text-2xl">{o.month_calls}</b><span className="text-xs text-slate">vendeurs, acheteurs et photos</span></div>
          <div className="card p-4"><span className="text-sm text-slate">Erreurs ce mois</span><b className="block font-display text-2xl">{o.month_errors}</b></div>
          <div className="card p-4"><span className="text-sm text-slate">Coût estimé ce mois</span><b className="block font-display text-2xl">{usd(o.month_cost_usd)}</b><span className="text-xs text-slate">{fcfa(o.month_cost_usd)} · calculé à partir des jetons</span></div>
          <div className="card p-4"><span className="text-sm text-slate">Budget mensuel</span><b className="block font-display text-2xl">{usd(b?.monthly_usd ?? 0)}</b>
            <div className="mt-2 h-2 rounded-full bg-mist"><div className={`h-2 rounded-full ${(b?.used_pct ?? 0) >= (b?.alert_pct ?? 80) ? "bg-danger" : "bg-orange-strong"}`} style={{ width: `${Math.min(100, b?.used_pct ?? 0)}%` }} /></div>
            <span className="text-xs text-slate">{b?.used_pct ?? 0} % utilisé</span></div>
        </section>
      )}
      {b && (
        <ActionForm action={setAiBudgetAction} submitLabel="Enregistrer le budget" className="card space-y-3 p-5">
          <h2 className="font-semibold">Budget et alertes</h2>
          <p className="text-sm text-slate">Le budget couvre tous les appels au fournisseur d&apos;IA (vendeurs, assistant acheteur, recherche par photo). Les quotas par formule s&apos;appliquent en plus, boutique par boutique.</p>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="block text-sm"><span className="label">Budget mensuel (USD)</span><input name="monthly_usd" type="number" min={0} max={10000} step="0.5" defaultValue={b.monthly_usd} className="field" /></label>
            <label className="block text-sm"><span className="label">Alerte à (%)</span><input name="alert_pct" type="number" min={10} max={100} defaultValue={b.alert_pct} className="field" /></label>
            <label className="flex items-center gap-2 self-end pb-3 text-sm"><input name="hard_stop" type="checkbox" defaultChecked={b.hard_stop} className="h-5 w-5 accent-[var(--color-orange-strong)]" /> Arrêt automatique au budget</label>
          </div>
        </ActionForm>
      )}
      <section className="card overflow-x-auto p-5"><h2 className="font-semibold">État des fonctions Shoppy AI</h2>
        <p className="mt-1 text-sm text-slate">Fonctions génératives : elles appellent le fournisseur d&apos;IA et nécessitent la clé. Coût moyen observé ce mois.</p>
        <table className="mt-3 w-full min-w-[620px] text-left text-sm">
          <thead className="text-xs text-slate"><tr><th className="py-2">Fonction</th><th>État</th><th>Modèle</th><th>Appels</th><th>Coût moyen</th><th>Total</th></tr></thead>
          <tbody className="divide-y divide-line">{GENERATIVE.map((g) => {
            const on = mod.get(g.feature) ?? true; const f = byFeature.get(g.feature);
            const models = g.tasks.length ? [...new Set(g.tasks.map((t) => (settings ?? []).find((st) => st.task === t)?.model || (t === "buyer_ask" ? "claude-haiku-5-5" : defaultModel())))] : [g.model ?? "claude-haiku-5-5"];
            const state = !aiConfigured() ? ["Clé manquante", "text-warning"] : !on ? ["Désactivé", "text-slate"] : ["Opérationnel", "text-success"];
            return (<tr key={g.feature}><td className="py-2"><b className="block">{FEATURE_LABEL[g.feature] ?? g.feature}</b><span className="text-xs text-slate">{g.what}</span></td>
              <td className={state[1]}>{state[0]}</td><td className="text-xs">{models.map((m) => m.replace("claude-", "")).join(", ")}</td>
              <td>{f?.calls ?? 0}{f?.errors ? <span className="text-danger"> · {f.errors} err.</span> : null}</td>
              <td>{f?.calls ? unitF(f.avg_cost_usd) : "—"}</td><td>{f ? usd(f.cost_usd) : "—"}</td></tr>); })}</tbody></table>
        <p className="mt-3 text-sm text-slate"><b>Analyses calculées</b> (aucune clé, aucun coût) : {COMPUTED.map((c) => FEATURE_LABEL[c] ?? c).join(" · ")}.</p>
        <p className="mt-1 text-xs text-slate">Économies déjà en place : cache de 7 jours sur les demandes identiques des vendeurs et sur les photos identiques, effort de réflexion « faible », Haiku par défaut, plafonds par visiteur et par jour.</p>
      </section>
      {o && o.top_shops.length > 0 && (
        <section className="card p-5"><h2 className="font-semibold">Boutiques les plus consommatrices</h2>
          <ul className="mt-3 divide-y divide-line text-sm">{o.top_shops.map((s) => <li key={s.shop} className="flex justify-between py-2"><span>{s.shop}</span><span className="text-slate">{s.calls} appels · {usd(s.cost_usd)}</span></li>)}</ul></section>
      )}
      {o && o.photo_recent.length > 0 && (
        <section className="card overflow-x-auto p-5"><h2 className="font-semibold">Recherches par photo récentes</h2>
          <p className="mt-1 text-xs text-slate">Les photos ne sont jamais conservées : seule la requête produite est enregistrée.</p>
          <ul className="mt-3 divide-y divide-line text-sm">{o.photo_recent.map((r, i) => (
            <li key={i} className="flex flex-wrap justify-between gap-2 py-2"><span className={r.status === "error" ? "text-danger" : ""}>{r.query ?? (r.status === "error" ? `Échec${r.error ? ` : ${r.error.slice(0, 90)}` : ""}` : "—")}</span>
              <span className="text-xs text-slate">{formatDate(r.created_at, true)} · {usd(r.cost_usd)}</span></li>))}</ul></section>
      )}
      <section className="card p-5"><h2 className="font-semibold">Satisfaction des vendeurs (utile / pas utile)</h2>
        {sat.size ? <ul className="mt-3 space-y-1 text-sm">{[...sat.entries()].map(([t, c]) => (
          <li key={t} className="flex justify-between"><span>{TASK_LABEL[t] ?? t}</span><span className={c.down > c.up ? "text-danger" : "text-success"}>{Math.round((c.up / (c.up + c.down)) * 100)} % utiles · {c.up + c.down} avis</span></li>))}</ul>
          : <p className="mt-2 text-sm text-slate">Pas encore d'avis. Ils apparaîtront quand les vendeurs noteront les textes générés.</p>}
        <p className="mt-2 text-xs text-slate">Une tâche souvent jugée « pas utile » : ajustez ses consignes complémentaires ci-dessous.</p>
      </section>
      <section className="card p-5"><h2 className="font-semibold">Modèle et consignes par tâche</h2>
        <p className="mt-1 text-sm text-slate">Sans choix, le modèle par défaut s&apos;applique ({defaultModel()}). Réservez Sonnet ou Opus aux tâches où Haiku ne suffit pas : coût estimé d&apos;une fiche produit, Haiku ≈ 0,4 F, Sonnet ≈ 8 F, Opus ≈ 17 F.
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
