import { test } from "node:test";
import assert from "node:assert/strict";
import fr from "../../src/i18n/messages/fr";
import en from "../../src/i18n/messages/en";
import wo from "../../src/i18n/messages/wo";

function flatten(o: unknown, prefix = "", out: Record<string, string> = {}) {
  for (const [k, v] of Object.entries(o as Record<string, unknown>)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object") flatten(v, key, out);
    else out[key] = String(v);
  }
  return out;
}
const vars = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
const FR = flatten(fr);

for (const [name, dict] of [["en", en], ["wo", wo]] as const) {
  test(`${name} : chaque clé existe en français et garde les mêmes variables`, () => {
    const D = flatten(dict);
    for (const [k, v] of Object.entries(D)) {
      assert.ok(k in FR, `${name}: clé inconnue ${k}`);
      assert.deepEqual(vars(v), vars(FR[k]), `${name}: variables différentes pour ${k}`);
      assert.ok(v.trim().length > 0, `${name}: texte vide pour ${k}`);
    }
  });
}

test("en : traduction complète", () => {
  const D = flatten(en);
  const missing = Object.keys(FR).filter((k) => !(k in D));
  assert.deepEqual(missing, []);
});
