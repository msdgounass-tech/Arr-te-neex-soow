import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

// « server-only » refuse d'être chargé hors du serveur React : on le neutralise pour tester les fonctions pures.
const require = createRequire(import.meta.url);
require.cache[require.resolve("server-only")] = { exports: {} } as NodeJS.Module;
process.env.META_APP_SECRET = "secret-de-test";
const m = await import("../../src/lib/meta/graph.ts");

test("Facebook Ads : le jeton chiffré se relit, et toute altération est détectée", () => {
  const sealed = m.sealToken("EAAB-jeton");
  assert.notEqual(sealed.includes("EAAB"), true);
  assert.equal(m.openToken(sealed), "EAAB-jeton");
  const parts = sealed.split("."); parts[3] = parts[3].slice(0, -2) + (parts[3].endsWith("A") ? "BB" : "AA");
  assert.throws(() => m.openToken(parts.join(".")));
});

test("Facebook Ads : l'état signé du retour Facebook ne peut pas être falsifié", () => {
  const s = m.signState("boutique:utilisateur:123");
  assert.equal(m.readState(s), "boutique:utilisateur:123");
  assert.equal(m.readState(s.replace("boutique", "autre")), null);
  assert.equal(m.readState("sans-signature"), null);
});

test("Facebook Ads : budget en unités Meta (XOF sans centimes, EUR en centimes)", () => {
  assert.equal(m.toMinor(2000, "XOF"), 2000);
  assert.equal(m.toMinor(5, "EUR"), 500);
});

test("Facebook Ads : les appels Meta portent le jeton, la preuve appsecret_proof et des paramètres encodés", async () => {
  const { createHmac } = await import("node:crypto");
  const calls: { url: string; method: string; body: URLSearchParams | null }[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (url: string, init: { method: string; body?: URLSearchParams }) => {
    calls.push({ url, method: init.method, body: init.body ?? null });
    return new Response(JSON.stringify({ id: "120000000000001" }), { status: 200 });
  }) as typeof fetch;
  try {
    const r = await m.graph<{ id: string }>("/act_123/campaigns", "jeton-x", { method: "POST", params: { name: "Shoppy", status: "PAUSED", special_ad_categories: [] } });
    assert.equal(r.id, "120000000000001");
    const c = calls[0];
    assert.equal(c.method, "POST");
    assert.match(c.url, /graph\.facebook\.com\/v\d+\.0\/act_123\/campaigns$/);
    assert.equal(c.body?.get("status"), "PAUSED");
    assert.equal(c.body?.get("special_ad_categories"), "[]");
    assert.equal(c.body?.get("appsecret_proof"), createHmac("sha256", "secret-de-test").update("jeton-x").digest("hex"));
  } finally { globalThis.fetch = realFetch; }
});

test("Facebook Ads : un refus de Meta devient une erreur lisible (jeton expiré = code 190)", async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async () => new Response(JSON.stringify({ error: { message: "Session expirée", code: 190, error_user_msg: "Reconnectez-vous" } }), { status: 400 })) as typeof fetch;
  try {
    await assert.rejects(m.graph("/me", "jeton"), (e: InstanceType<typeof m.MetaError>) => e.code === 190 && e.userMessage === "Reconnectez-vous");
  } finally { globalThis.fetch = realFetch; }
});
