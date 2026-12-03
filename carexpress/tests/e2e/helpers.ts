/**
 * Outils des tests de bout en bout (navigateur réel contre l'application lancée).
 * Prérequis : `npm run dev` (ou `npm start`) avec CX_DEV_EXPOSE_CODES=1 et une base migrée + `npm run db:seed`.
 * BASE_URL par défaut : http://localhost:3100
 */
import { chromium, devices, type Browser, type BrowserContext, type Page } from "playwright";
import postgres from "postgres";

export const BASE = process.env.BASE_URL || "http://localhost:3100";
export const sql = postgres(process.env.DATABASE_URL || "postgres://cx_dev:cxdev@localhost:5432/carexpress_dev", { max: 2, onnotice: () => {} });

let browser: Browser | null = null;
export async function launch() {
  browser ??= await chromium.launch();
  return browser;
}
export async function close() {
  await browser?.close();
  browser = null;
  await sql.end();
}

export async function newPage(opts: { mobile?: boolean } = {}): Promise<{ ctx: BrowserContext; page: Page; errors: string[] }> {
  // Base de test locale : les limites anti-abus (par IP) seraient atteintes par l'enchaînement des tests.
  await sql`delete from cx.rate_limits`;
  const b = await launch();
  const ctx = await b.newContext(opts.mobile ? { ...devices["iPhone 13"] } : { viewport: { width: 1366, height: 900 } });
  // Serveur de dev : la première visite d'une route la compile (plusieurs secondes).
  ctx.setDefaultTimeout(60_000);
  const page = await ctx.newPage();
  // Après chaque navigation complète, attendre l'hydratation de React avant d'interagir.
  const goto = page.goto.bind(page);
  page.goto = async (url, o) => {
    const r = await goto(url, o);
    await page.waitForFunction(() => document.documentElement.dataset.hydrated === "1");
    return r;
  };
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error" && !/Download the React DevTools|favicon/.test(m.text())) errors.push(m.text()); });
  return { ctx, page, errors };
}

/** Numéro sénégalais unique pour un test (77 + 7 chiffres). */
export function uniquePhone() {
  return `77${String(Date.now()).slice(-7)}`;
}
export function uniqueEmail(prefix = "e2e") {
  return `${prefix}.${Date.now()}.${Math.floor(Math.random() * 1e4)}@test.sn`;
}

/** Récupère le code de dev affiché à l'écran (« Mode développement : code 123456 »). */
export async function readDevCode(page: Page) {
  const el = page.getByText(/code \d{6}/).last();
  await el.waitFor();
  return (await el.textContent())!.match(/(\d{6})/)![1];
}

export async function login(page: Page, identifier: string, password = process.env.CX_SEED_PASSWORD || "Demo12345!", next?: string) {
  // Base de test locale : la limite anti-force-brute (par IP) serait atteinte par l'enchaînement des tests.
  await sql`delete from cx.rate_limits where bucket like 'login:%'`;
  await page.goto(`${BASE}/connexion${next ? `?suite=${encodeURIComponent(next)}` : ""}`);
  await page.getByLabel(/E-mail ou téléphone/).fill(identifier);
  await page.locator("#password").fill(password);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/connexion"));
}

/** Vérifie l'absence de défilement horizontal (mise en page responsive). */
export async function assertNoOverflow(page: Page, label = page.url()) {
  const [sw, w] = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  if (sw > w + 1) throw new Error(`Débordement horizontal sur ${label} : ${sw}px > ${w}px`);
}

export function tinyPdfFile(dir: string) {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const fs = require("node:fs") as typeof import("node:fs");
  const p = `${dir}/doc-${Date.now()}.pdf`;
  fs.writeFileSync(p, "%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF");
  return p;
}
