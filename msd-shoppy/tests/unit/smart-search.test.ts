import { test } from "node:test";
import assert from "node:assert/strict";
import { understand } from "../../src/lib/smart-search.ts";

const R = ["Dakar", "Thiès", "Saint-Louis", "Ziguinchor"];

test("prix maximum, région et disponibilité", () => {
  const u = understand("robe pour tabaski moins de 15 000 f à Thiès en stock", R);
  assert.equal(u.max, 15000); assert.equal(u.region, "Thiès"); assert.equal(u.available, true);
  assert.equal(u.q, "robe tabaski");
});
test("fourchette et milliers abrégés", () => {
  const u = understand("téléphone entre 50k et 120 000 fcfa", R);
  assert.equal(u.min, 50000); assert.equal(u.max, 120000); assert.equal(u.q, "telephone");
});
test("pas cher → tri par prix, sans filtre inventé", () => {
  const u = understand("chaussures enfant pas cher", R);
  assert.equal(u.sort, "price_asc"); assert.equal(u.max, undefined); assert.equal(u.q, "chaussures enfant");
});
test("une recherche simple reste intacte", () => {
  const u = understand("sac", R);
  assert.equal(u.q, "sac"); assert.deepEqual(u.chips, []);
});
