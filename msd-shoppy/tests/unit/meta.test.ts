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
