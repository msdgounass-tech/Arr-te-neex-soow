import "server-only";
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

// Meta Marketing API (Graph API). Appels uniquement côté serveur ; le jeton du vendeur n'atteint jamais le navigateur.
export const GRAPH_VERSION = process.env.META_GRAPH_VERSION || "v27.0";
const GRAPH = `https://graph.facebook.com/${GRAPH_VERSION}`;
/** Autorisations demandées au vendeur : comptes publicitaires et Pages qu'il gère, création de publicités. */
export const META_SCOPES = ["ads_management", "ads_read", "pages_show_list", "pages_read_engagement", "pages_manage_ads", "business_management"];

export function metaConfigured() {
  return Boolean(process.env.META_APP_ID && process.env.META_APP_SECRET && process.env.GUEST_ORDER_KEY);
}

// ───────── Chiffrement du jeton (AES-256-GCM, clé dérivée du secret de l'application Meta) ─────────
function key() {
  return createHash("sha256").update(`shoppy-meta-token:${process.env.META_APP_SECRET ?? ""}`).digest();
}
export function sealToken(token: string) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const enc = Buffer.concat([c.update(token, "utf8"), c.final()]);
  return `v1.${iv.toString("base64url")}.${c.getAuthTag().toString("base64url")}.${enc.toString("base64url")}`;
}
export function openToken(sealed: string) {
  const [v, iv, tag, data] = sealed.split(".");
  if (v !== "v1" || !iv || !tag || !data) throw new Error("META_JETON_INVALIDE");
  const d = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64url"));
  d.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([d.update(Buffer.from(data, "base64url")), d.final()]).toString("utf8");
}

// ───────── État signé de la connexion (protection contre la falsification du retour Facebook) ─────────
export function signState(payload: string) {
  return `${payload}.${createHmac("sha256", key()).update(payload).digest("base64url")}`;
}
export function readState(state: string | null): string | null {
  if (!state) return null;
  const i = state.lastIndexOf(".");
  if (i < 1) return null;
  const payload = state.slice(0, i), sig = Buffer.from(state.slice(i + 1));
  const good = Buffer.from(createHmac("sha256", key()).update(payload).digest("base64url"));
  return sig.length === good.length && timingSafeEqual(sig, good) ? payload : null;
}

// ───────── Appels Graph ─────────
export class MetaError extends Error {
  code?: number;
  userMessage?: string;
  constructor(message: string, code?: number, userMessage?: string) { super(message); this.code = code; this.userMessage = userMessage; }
}
/** appsecret_proof : exigé par Meta pour les appels serveur avec un jeton utilisateur (protection en cas de fuite du jeton). */
const proof = (token: string) => createHmac("sha256", process.env.META_APP_SECRET ?? "").update(token).digest("hex");

export async function graph<T>(path: string, token: string, opts: { method?: "GET" | "POST"; params?: Record<string, unknown> } = {}): Promise<T> {
  const method = opts.method ?? "GET";
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(opts.params ?? {})) if (v !== undefined && v !== null) params.set(k, typeof v === "string" ? v : JSON.stringify(v));
  params.set("access_token", token);
  params.set("appsecret_proof", proof(token));
  const url = method === "GET" ? `${GRAPH}${path}?${params}` : `${GRAPH}${path}`;
  const res = await fetch(url, { method, body: method === "POST" ? params : undefined, cache: "no-store", signal: AbortSignal.timeout(20_000) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.error) {
    const e = json.error ?? {};
    throw new MetaError(e.message ?? `Erreur Meta ${res.status}`, e.code, e.error_user_msg ?? e.error_user_title);
  }
  return json as T;
}

/** Échange du code reçu au retour de Facebook contre un jeton longue durée (environ 60 jours). */
export async function exchangeCode(code: string, redirectUri: string) {
  const id = process.env.META_APP_ID!, secret = process.env.META_APP_SECRET!;
  const q1 = new URLSearchParams({ client_id: id, client_secret: secret, redirect_uri: redirectUri, code });
  const r1 = await fetch(`${GRAPH}/oauth/access_token?${q1}`, { cache: "no-store", signal: AbortSignal.timeout(20_000) }).then((r) => r.json());
  if (!r1.access_token) throw new MetaError(r1.error?.message ?? "Échange du code refusé");
  const q2 = new URLSearchParams({ grant_type: "fb_exchange_token", client_id: id, client_secret: secret, fb_exchange_token: r1.access_token });
  const r2 = await fetch(`${GRAPH}/oauth/access_token?${q2}`, { cache: "no-store", signal: AbortSignal.timeout(20_000) }).then((r) => r.json());
  const token: string = r2.access_token ?? r1.access_token;
  const expiresIn: number | undefined = r2.expires_in ?? r1.expires_in;
  return { token, expiresAt: expiresIn ? new Date(Date.now() + expiresIn * 1000).toISOString() : null };
}

export function dialogUrl(redirectUri: string, state: string) {
  const q = new URLSearchParams({ client_id: process.env.META_APP_ID!, redirect_uri: redirectUri, state, response_type: "code", scope: META_SCOPES.join(",") });
  return `https://www.facebook.com/${GRAPH_VERSION}/dialog/oauth?${q}`;
}

/** Devises sans centimes chez Meta (le budget s'exprime alors en unités entières, sinon en centimes). */
const ZERO_DECIMAL = new Set(["XOF", "XAF", "JPY", "KRW", "CLP", "COP", "CRC", "HUF", "ISK", "IDR", "PYG", "TWD", "VND"]);
export const toMinor = (amount: number, currency: string) => Math.round(ZERO_DECIMAL.has(currency.toUpperCase()) ? amount : amount * 100);
