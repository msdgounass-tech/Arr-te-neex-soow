import { test } from "node:test";
import assert from "node:assert/strict";
import { embedUrl, parseSteps, stepsToText } from "../../src/lib/learning.ts";
import { reorderQty } from "../../src/lib/insights.ts";

test("vidéos : intégration YouTube et Vimeo, rien d'autre", () => {
  assert.equal(embedUrl("https://www.youtube.com/watch?v=abc123"), "https://www.youtube-nocookie.com/embed/abc123");
  assert.equal(embedUrl("https://youtu.be/abc123"), "https://www.youtube-nocookie.com/embed/abc123");
  assert.equal(embedUrl("https://vimeo.com/12345"), "https://player.vimeo.com/video/12345");
  assert.equal(embedUrl("https://exemple.sn/video.mp4"), null);
  assert.equal(embedUrl(null), null);
});

test("étapes de démonstration : saisie « Titre :: texte » réversible", () => {
  const s = parseSteps("Lumière :: Près d'une fenêtre\n\nFond simple :: Un drap blanc\nTexte seul");
  assert.equal(s.length, 3);
  assert.deepEqual(s[0], { title: "Lumière", text: "Près d'une fenêtre" });
  assert.deepEqual(s[2], { title: "", text: "Texte seul" });
  assert.deepEqual(parseSteps(stepsToText(s)), s);
});

test("réapprovisionnement estimé pour 30 jours", () => {
  assert.equal(reorderQty(30, 30, 5), 25);
  assert.equal(reorderQty(30, 30, 40), 0);
  assert.equal(reorderQty(0, 30, 5), null, "pas d'estimation sans vente");
  assert.equal(reorderQty(10, 30, null), null, "pas d'estimation sans stock suivi");
});
