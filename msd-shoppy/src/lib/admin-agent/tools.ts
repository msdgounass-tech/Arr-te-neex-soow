import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import type { supabaseServer } from "@/lib/supabase/server";
import { friendlyError } from "@/lib/errors";

// Outils de l'assistant d'administration. Tout passe par la session de l'administrateur connecté :
// lectures soumises aux règles d'accès (RLS), actions par les fonctions admin_* qui vérifient elles-mêmes le rôle.
// Les données personnelles (e-mails, téléphones) ne sont jamais transmises au modèle : elles sont masquées ici.

type Sb = Awaited<ReturnType<typeof supabaseServer>>;
type Json = Record<string, unknown>;

const lim = (n: unknown, def = 20, max = 50) => Math.min(max, Math.max(1, Number(n) || def));
const mask = (email: unknown) => typeof email === "string" ? email.replace(/^(.).*(@.*)$/, "$1•••$2") : null;
const out = (data: unknown) => JSON.stringify(data ?? null).slice(0, 24_000);
async function q<T>(p: PromiseLike<{ data: T | null; error: { message: string } | null }>) {
  const { data, error } = await p;
  if (error) throw new Error(friendlyError(error));
  return data;
}

function tool(name: string, description: string, properties: Json = {}, required: string[] = []): Anthropic.Tool {
  return { name, description, input_schema: { type: "object", properties, required, additionalProperties: false } as Anthropic.Tool.InputSchema };
}
const S = (description: string, extra: Json = {}) => ({ type: "string", description, ...extra });
const N = (description: string) => ({ type: "integer", description });
const B = (description: string) => ({ type: "boolean", description });

// ───────────────────────── Lecture (exécutées directement) ─────────────────────────
interface ReadTool { def: Anthropic.Tool; run: (sb: Sb, a: Json) => Promise<string> }

export const READ_TOOLS: Record<string, ReadTool> = {
  vue_ensemble: {
    def: tool("vue_ensemble", "Chiffres clés de la plateforme (comptes, boutiques, abonnements, paiements en attente, produits, commandes, signalements)."),
    run: async (sb) => out(await q(sb.rpc("admin_overview"))),
  },
  lister_boutiques: {
    def: tool("lister_boutiques", "Liste des boutiques avec leur abonnement (statut, formule, fin d'essai, fin de période).", {
      recherche: S("Partie du nom de la boutique (facultatif)"), limite: N("Nombre maximum (défaut 20, max 50)") }),
    run: async (sb, a) => {
      let r = sb.from("shops").select("id, slug, name, city, region, is_demo, created_at, subscription:subscriptions(status, plan_code, trial_ends_at, current_period_end)")
        .order("created_at", { ascending: false }).limit(lim(a.limite));
      if (a.recherche) r = r.ilike("name", `%${String(a.recherche).slice(0, 60)}%`);
      return out(await q(r));
    },
  },
  lister_paiements: {
    def: tool("lister_paiements", "Paiements d'abonnement déclarés par les vendeurs (Wave, Orange Money).", {
      statut: S("pending (en vérification), validated ou rejected", { enum: ["pending", "validated", "rejected"] }), limite: N("Nombre maximum") }),
    run: async (sb, a) => out(await q(sb.from("subscription_payments").select("id, method, reference, status, amount, plan_code, cycle, created_at, shop:shops(id, name, slug)")
      .eq("status", String(a.statut ?? "pending")).order("created_at", { ascending: false }).limit(lim(a.limite)))),
  },
  annonces_a_verifier: {
    def: tool("annonces_a_verifier", "Produits en attente de vérification (contrôle des annonces : termes à risque détectés)."),
    run: async (sb) => out(await q(sb.from("listing_reviews").select("product_id, terms, status, requested_at, note, product:products(title, price, description), shop:shops(name, slug)")
      .eq("status", "pending").order("requested_at").limit(30))),
  },
  lister_petites_annonces: {
    def: tool("lister_petites_annonces", "Petites annonces entre particuliers.", {
      statut: S("pending, published, hidden ou closed", { enum: ["pending", "published", "hidden", "closed"] }), limite: N("Nombre maximum") }),
    run: async (sb, a) => out(await q(sb.from("classifieds").select("id, kind, category, title, body, region, city, budget, status, flags, is_demo, created_at, expires_at")
      .eq("status", String(a.statut ?? "pending")).order("created_at", { ascending: false }).limit(lim(a.limite)))),
  },
  verifications_identite: {
    def: tool("verifications_identite", "Demandes de vérification d'identité des vendeurs (badge « Boutique vérifiée »).", {
      statut: S("pending, approved ou rejected", { enum: ["pending", "approved", "rejected"] }) }),
    run: async (sb, a) => out(await q(sb.from("shop_verifications").select("shop_id, legal_name, id_type, status, submitted_at, shop:shops(name, slug)")
      .eq("status", String(a.statut ?? "pending")).order("submitted_at").limit(30))),
  },
  lister_commandes: {
    def: tool("lister_commandes", "Commandes de la plateforme (sans coordonnées des clients).", {
      statut: S("pending, confirmed, preparing, shipped, delivered, completed, cancelled ou refused (facultatif)"),
      numero: S("Numéro de commande (facultatif)"), limite: N("Nombre maximum") }),
    run: async (sb, a) => {
      let r = sb.from("orders").select("id, number, status, total, delivery_method, city, created_at, shop:shops(name, slug), items:order_items(title, quantity)")
        .order("created_at", { ascending: false }).limit(lim(a.limite));
      if (a.statut) r = r.eq("status", String(a.statut) as never);
      if (a.numero) r = r.ilike("number", `%${String(a.numero).slice(0, 30)}%`);
      return out(await q(r));
    },
  },
  lister_reclamations: {
    def: tool("lister_reclamations", "Réclamations des clients sur leurs commandes.", {
      statut: S("ouverte, reponse_vendeur, escaladee, resolue ou rejetee (facultatif)") }),
    run: async (sb, a) => {
      let r = sb.from("claims").select("id, reason, status, decision, created_at, updated_at, order:orders(number, total), shop:shops(name)").order("created_at", { ascending: false }).limit(30);
      if (a.statut) r = r.eq("status", String(a.statut));
      return out(await q(r));
    },
  },
  lister_signalements: {
    def: tool("lister_signalements", "Messages d'assistance et signalements envoyés par les utilisateurs (adresse e-mail masquée).", {
      statut: S("open ou closed", { enum: ["open", "closed"] }) }),
    run: async (sb, a) => {
      const rows = await q(sb.from("support_tickets").select("id, category, subject, message, page_url, status, created_at, email")
        .eq("status", String(a.statut ?? "open")).order("created_at", { ascending: false }).limit(30));
      return out((rows ?? []).map((t: Json) => ({ ...t, email: mask(t.email) })));
    },
  },
  chercher_utilisateurs: {
    def: tool("chercher_utilisateurs", "Recherche de comptes (nom ou e-mail) : rôle, boutique, nombre de commandes. E-mails masqués, téléphones jamais transmis.", {
      recherche: S("Nom ou partie de l'e-mail") }, ["recherche"]),
    run: async (sb, a) => {
      const rows = await q(sb.rpc("admin_users", { p_search: String(a.recherche).slice(0, 60), p_limit: 20 }));
      return out(((rows ?? []) as Json[]).map((u) => ({ id: u.id, nom: u.full_name, email: mask(u.email), inscrit: u.created_at,
        derniere_connexion: u.last_sign_in_at, admin: u.is_admin, boutique: u.shop_name, commandes: u.orders_count })));
    },
  },
  chercher_produits: {
    def: tool("chercher_produits", "Recherche de produits par titre (tous statuts).", {
      recherche: S("Partie du titre (facultatif)"), statut: S("draft, published, hidden ou archived (facultatif)"), limite: N("Nombre maximum") }),
    run: async (sb, a) => {
      let r = sb.from("products").select("id, slug, title, price, status, availability, stock, flash_percent, flash_ends_at, featured_until, shop:shops(name, slug, is_demo)")
        .order("created_at", { ascending: false }).limit(lim(a.limite));
      if (a.recherche) r = r.ilike("title", `%${String(a.recherche).slice(0, 60)}%`);
      if (a.statut) r = r.eq("status", String(a.statut) as never);
      return out(await q(r));
    },
  },
  shoppy_ai_usage: {
    def: tool("shoppy_ai_usage", "Utilisation et coût de Shoppy AI (générations, budget, modules)."),
    run: async (sb) => out(await q(sb.rpc("admin_ai_overview"))),
  },
  droits_formules: {
    def: tool("droits_formules", "Droits et plafonds de chaque formule (plan_features) : niveau et quota par fonction."),
    run: async (sb) => out(await q(sb.from("plan_features").select("plan_code, feature, level, monthly_quota").order("feature"))),
  },
  annonces_accueil: {
    def: tool("annonces_accueil", "Bannières d'annonce affichées en haut de l'accueil."),
    run: async (sb) => out(await q(sb.from("home_announcements").select("id, title, subtitle, href, emoji, active, position").order("position"))),
  },
  messages_envoyes: {
    def: tool("messages_envoyes", "Messages envoyés ou programmés aux utilisateurs (cloche et notifications du téléphone), et nombre de personnes joignables."),
    run: async (sb) => out({
      historique: await q(sb.from("admin_broadcasts").select("id, title, body, href, audience, promotional, push, scheduled_at, status, recipients, push_sent").order("created_at", { ascending: false }).limit(20)),
      joignables: await q(sb.rpc("admin_broadcast_reach", { p_audience: "all", p_promotional: false })),
      acceptent_promotions: await q(sb.rpc("admin_broadcast_reach", { p_audience: "all", p_promotional: true })),
    }),
  },
  cadeaux_abonnement: {
    def: tool("cadeaux_abonnement", "Jours gratuits déjà offerts aux boutiques."),
    run: async (sb) => out(await q(sb.from("subscription_gifts").select("plan_code, days, note, created_at, shop:shops(name, slug)").order("created_at", { ascending: false }).limit(30))),
  },
};

// ───────────────────────── Actions (proposées, exécutées après confirmation) ─────────────────────────
const label = S("Description claire de l'action pour l'administrateur, avec le nom de la boutique, du produit ou de la personne concernée.");
const id = (what: string) => S(`Identifiant (uuid) ${what}, obtenu avec un outil de lecture`);

interface ActionTool { def: Anthropic.Tool; schema: z.ZodType<Json>; run: (sb: Sb, a: Json) => Promise<string>; paths: string[] }
async function rpc(sb: Sb, fn: string, args: Json) {
  const { error } = await sb.rpc(fn, args);
  if (error) throw new Error(friendlyError(error));
}
const uuid = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, "Identifiant invalide.");

export const ACTION_TOOLS: Record<string, ActionTool> = {
  traiter_paiement: {
    def: tool("traiter_paiement", "Valider (active l'abonnement) ou refuser un paiement d'abonnement déclaré.", {
      label, paiement_id: id("du paiement"), valider: B("true pour valider, false pour refuser"), jours: N("Durée à accorder en jours (facultatif : sinon celle de la formule payée)") },
      ["label", "paiement_id", "valider"]),
    schema: z.object({ label: z.string(), paiement_id: uuid, valider: z.boolean(), jours: z.number().int().min(1).max(400).optional() }),
    run: async (sb, a) => { await rpc(sb, "admin_review_subscription_payment", { p_payment: a.paiement_id, p_approve: a.valider, p_days: a.jours ?? null }); return a.valider ? "Paiement validé, abonnement activé." : "Paiement refusé."; },
    paths: ["/admin", "/admin/paiements"],
  },
  gerer_abonnement: {
    def: tool("gerer_abonnement", "Suspendre une boutique, activer son abonnement pour N jours (geste commercial) ou prolonger son essai.", {
      label, boutique_id: id("de la boutique"), action: S("suspend, activate ou extend_trial", { enum: ["suspend", "activate", "extend_trial"] }), jours: N("Nombre de jours (activate, extend_trial)") },
      ["label", "boutique_id", "action"]),
    schema: z.object({ label: z.string(), boutique_id: uuid, action: z.enum(["suspend", "activate", "extend_trial"]), jours: z.number().int().min(1).max(400).optional() }),
    run: async (sb, a) => { await rpc(sb, "admin_set_subscription", { p_shop: a.boutique_id, p_action: a.action, p_days: a.jours ?? 30 }); return "Abonnement mis à jour, le vendeur est notifié."; },
    paths: ["/admin", "/admin/boutiques"],
  },
  badge_verifie: {
    def: tool("badge_verifie", "Attribuer ou retirer le badge « Boutique vérifiée ».", { label, boutique_id: id("de la boutique"), verifie: B("true pour attribuer") }, ["label", "boutique_id", "verifie"]),
    schema: z.object({ label: z.string(), boutique_id: uuid, verifie: z.boolean() }),
    run: async (sb, a) => { await rpc(sb, "admin_set_shop_verified", { p_shop: a.boutique_id, p_verified: a.verifie }); return a.verifie ? "Badge attribué." : "Badge retiré."; },
    paths: ["/admin/boutiques"],
  },
  decider_verification: {
    def: tool("decider_verification", "Valider ou refuser une demande de vérification d'identité.", {
      label, boutique_id: id("de la boutique"), valider: B("true pour valider"), note: S("Motif communiqué au vendeur en cas de refus (facultatif)") }, ["label", "boutique_id", "valider"]),
    schema: z.object({ label: z.string(), boutique_id: uuid, valider: z.boolean(), note: z.string().max(300).optional() }),
    run: async (sb, a) => { await rpc(sb, "admin_decide_verification", { p_shop: a.boutique_id, p_approve: a.valider, p_note: a.note ?? null }); return a.valider ? "Identité validée, badge attribué." : "Vérification refusée, vendeur prévenu."; },
    paths: ["/admin/verifications", "/admin/boutiques"],
  },
  statut_produit: {
    def: tool("statut_produit", "Masquer un produit de la vitrine ou le republier.", { label, produit_id: id("du produit"), statut: S("hidden ou published", { enum: ["hidden", "published"] }) }, ["label", "produit_id", "statut"]),
    schema: z.object({ label: z.string(), produit_id: uuid, statut: z.enum(["hidden", "published"]) }),
    run: async (sb, a) => { await rpc(sb, "admin_set_product_status", { p_product: a.produit_id, p_status: a.statut }); return a.statut === "hidden" ? "Produit masqué." : "Produit republié."; },
    paths: ["/admin/produits"],
  },
  verifier_annonce_produit: {
    def: tool("verifier_annonce_produit", "Approuver (publie) ou refuser un produit en attente de vérification.", {
      label, produit_id: id("du produit"), approuver: B("true pour approuver"), note: S("Motif en cas de refus (facultatif)") }, ["label", "produit_id", "approuver"]),
    schema: z.object({ label: z.string(), produit_id: uuid, approuver: z.boolean(), note: z.string().max(300).optional() }),
    run: async (sb, a) => { await rpc(sb, "admin_review_listing", { p_product: a.produit_id, p_approve: a.approuver, p_note: a.note ?? null }); return a.approuver ? "Annonce approuvée et publiée." : "Annonce refusée, vendeur prévenu."; },
    paths: ["/admin/moderation", "/admin"],
  },
  moderer_petite_annonce: {
    def: tool("moderer_petite_annonce", "Publier ou retirer une petite annonce.", {
      label, annonce_id: id("de la petite annonce"), action: S("publish ou hide", { enum: ["publish", "hide"] }), note: S("Motif communiqué en cas de retrait (facultatif)") }, ["label", "annonce_id", "action"]),
    schema: z.object({ label: z.string(), annonce_id: uuid, action: z.enum(["publish", "hide"]), note: z.string().max(300).optional() }),
    run: async (sb, a) => { await rpc(sb, "admin_moderate_classified", { p_id: a.annonce_id, p_action: a.action, p_note: a.note ?? null }); return a.action === "publish" ? "Petite annonce publiée." : "Petite annonce retirée."; },
    paths: ["/admin/petites-annonces"],
  },
  decider_reclamation: {
    def: tool("decider_reclamation", "Trancher une réclamation (décision définitive, les deux parties sont notifiées).", {
      label, reclamation_id: id("de la réclamation"), decision: S("en_faveur_acheteur, en_faveur_vendeur, accord_amiable ou sans_suite", { enum: ["en_faveur_acheteur", "en_faveur_vendeur", "accord_amiable", "sans_suite"] }),
      note: S("Explication de la décision") }, ["label", "reclamation_id", "decision", "note"]),
    schema: z.object({ label: z.string(), reclamation_id: uuid, decision: z.enum(["en_faveur_acheteur", "en_faveur_vendeur", "accord_amiable", "sans_suite"]), note: z.string().min(3).max(500) }),
    run: async (sb, a) => { await rpc(sb, "admin_decide_claim", { p_claim: a.reclamation_id, p_decision: a.decision, p_note: a.note }); return "Réclamation tranchée, les deux parties sont notifiées."; },
    paths: ["/admin/reclamations"],
  },
  statut_signalement: {
    def: tool("statut_signalement", "Clore ou rouvrir un message d'assistance / signalement.", { label, signalement_id: id("du signalement"), statut: S("open ou closed", { enum: ["open", "closed"] }) }, ["label", "signalement_id", "statut"]),
    schema: z.object({ label: z.string(), signalement_id: uuid, statut: z.enum(["open", "closed"]) }),
    run: async (sb, a) => { await rpc(sb, "admin_set_ticket_status", { p_ticket: a.signalement_id, p_status: a.statut }); return a.statut === "closed" ? "Signalement clos." : "Signalement rouvert."; },
    paths: ["/admin", "/admin/signalements"],
  },
  module_ia: {
    def: tool("module_ia", "Activer ou désactiver un module Shoppy AI pour toutes les boutiques.", { label, module: S("Code du module (ex. ai_content, sales, market)"), actif: B("true pour activer") }, ["label", "module", "actif"]),
    schema: z.object({ label: z.string(), module: z.string().min(2).max(40), actif: z.boolean() }),
    run: async (sb, a) => { await rpc(sb, "admin_set_ai_module", { p_feature: a.module, p_enabled: a.actif }); return a.actif ? "Module réactivé." : "Module désactivé."; },
    paths: ["/admin/ia"],
  },
  droit_formule: {
    def: tool("droit_formule", "Modifier le niveau ou le plafond d'une fonction dans une formule (ex. nombre de ventes flash en Pro).", {
      label, formule: S("starter, pro ou business", { enum: ["starter", "pro", "business"] }), fonction: S("Code de la fonction (ex. flash_sale, featured, reengage, staff, sponsored, ai_content)"),
      niveau: S("none, basic, full ou advanced", { enum: ["none", "basic", "full", "advanced"] }), plafond: N("Plafond / quota (facultatif)") }, ["label", "formule", "fonction", "niveau"]),
    schema: z.object({ label: z.string(), formule: z.enum(["starter", "pro", "business"]), fonction: z.string().min(2).max(40), niveau: z.enum(["none", "basic", "full", "advanced"]), plafond: z.number().int().min(0).max(100000).optional() }),
    run: async (sb, a) => { await rpc(sb, "admin_set_plan_feature", { p_plan: a.formule, p_feature: a.fonction, p_level: a.niveau, p_quota: a.plafond ?? null }); return "Droits de la formule mis à jour."; },
    paths: ["/admin/ia", "/vendre"],
  },
  creer_annonce_accueil: {
    def: tool("creer_annonce_accueil", "Publier une bannière d'annonce en haut de l'accueil.", {
      label, titre: S("Titre (3 à 60 caractères)"), sous_titre: S("Sous-titre (120 caractères max)"), lien: S("Lien interne commençant par / (ex. /ventes-flash)"), emoji: S("Émoji (facultatif)") },
      ["label", "titre", "lien"]),
    schema: z.object({ label: z.string(), titre: z.string().trim().min(3).max(60), sous_titre: z.string().trim().max(120).optional(), lien: z.string().regex(/^\//).max(200), emoji: z.string().max(8).optional() }),
    run: async (sb, a) => {
      const { count } = await sb.from("home_announcements").select("id", { count: "exact", head: true });
      const { error } = await sb.from("home_announcements").insert({ title: a.titre, subtitle: a.sous_titre ?? "", href: a.lien, emoji: a.emoji ?? "", position: (count ?? 0) + 1 });
      if (error) throw new Error(friendlyError(error));
      return "Annonce publiée sur l'accueil.";
    },
    paths: ["/", "/admin/annonces"],
  },
  afficher_annonce_accueil: {
    def: tool("afficher_annonce_accueil", "Afficher ou masquer une bannière d'annonce de l'accueil.", { label, annonce_id: id("de la bannière"), active: B("true pour afficher") }, ["label", "annonce_id", "active"]),
    schema: z.object({ label: z.string(), annonce_id: uuid, active: z.boolean() }),
    run: async (sb, a) => {
      const { error } = await sb.from("home_announcements").update({ active: a.active }).eq("id", a.annonce_id as string);
      if (error) throw new Error(friendlyError(error));
      return a.active ? "Bannière affichée." : "Bannière masquée.";
    },
    paths: ["/", "/admin/annonces"],
  },
  offrir_jours: {
    def: tool("offrir_jours", "Offrir des jours gratuits d'une formule à une boutique (abonnement actif, aucun paiement enregistré, le vendeur est prévenu).", {
      label, boutique_id: id("de la boutique"), formule: S("starter, pro ou business", { enum: ["starter", "pro", "business"] }), jours: N("Nombre de jours (1 à 365)"),
      raison: S("Raison interne (facultatif)") }, ["label", "boutique_id", "formule", "jours"]),
    schema: z.object({ label: z.string(), boutique_id: uuid, formule: z.enum(["starter", "pro", "business"]), jours: z.number().int().min(1).max(365), raison: z.string().max(200).optional() }),
    run: async (sb, a) => { await rpc(sb, "admin_gift_days", { p_shop: a.boutique_id, p_plan: a.formule, p_days: a.jours, p_note: a.raison ?? null }); return `${a.jours} jour(s) offert(s).`; },
    paths: ["/admin/boutiques"],
  },
  envoyer_message: {
    def: tool("envoyer_message", "Envoyer (ou programmer) un message à tous les utilisateurs, aux clients ou aux vendeurs : cloche + notification du téléphone. {prenom} est remplacé par le prénom. Une promotion ne part qu'à ceux qui acceptent les promotions.", {
      label, titre: S("Titre (3 à 80 caractères)"), message: S("Texte (300 caractères max)"), lien: S("Page ouverte au toucher, commençant par / (facultatif)"),
      destinataires: S("all, buyers ou sellers", { enum: ["all", "buyers", "sellers"] }), promotion: B("true pour promotion/fête/bon plan, false pour information importante"),
      programme_le: S("Date et heure d'envoi ISO 8601 en UTC (heure de Dakar), facultatif : sinon envoi immédiat") }, ["label", "titre", "message", "destinataires", "promotion"]),
    schema: z.object({ label: z.string(), titre: z.string().trim().min(3).max(80), message: z.string().trim().min(3).max(300), lien: z.string().regex(/^\/[^/]/).max(200).optional(),
      destinataires: z.enum(["all", "buyers", "sellers"]), promotion: z.boolean(), programme_le: z.string().datetime({ offset: true }).optional() }),
    run: async (sb, a) => {
      const at = a.programme_le ? new Date(String(a.programme_le)) : null;
      await rpc(sb, "admin_create_broadcast", { p_title: a.titre, p_body: a.message, p_href: a.lien ?? null, p_audience: a.destinataires, p_promotional: a.promotion,
        p_push: true, p_scheduled_at: at && at > new Date() ? at.toISOString() : null });
      if (!(at && at > new Date())) { try { await (await import("@/lib/push")).flushPush(); } catch { /* repris par la tâche planifiée */ } }
      return at && at > new Date() ? "Message programmé." : "Message envoyé.";
    },
    paths: ["/admin/messages", "/notifications"],
  },
};

export const ALL_TOOL_DEFS: Anthropic.Tool[] = [...Object.values(READ_TOOLS), ...Object.values(ACTION_TOOLS)].map((t) => t.def);

/** Exécute une action confirmée par l'administrateur (avec SA session). */
export async function executeAction(sb: Sb, toolName: string, args: Json): Promise<string> {
  const t = ACTION_TOOLS[toolName];
  if (!t) throw new Error("Action inconnue.");
  const parsed = t.schema.safeParse(args);
  if (!parsed.success) throw new Error("Paramètres de l'action invalides.");
  const msg = await t.run(sb, parsed.data);
  t.paths.forEach((p) => revalidatePath(p));
  return msg;
}
