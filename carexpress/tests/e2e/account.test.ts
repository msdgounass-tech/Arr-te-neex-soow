import { test, after } from "node:test";
import assert from "node:assert/strict";
import { tmpdir } from "node:os";
import { assertNoOverflow, BASE, close, login, newPage, sql, tinyPdfFile } from "./helpers";

after(close);

const PAGES = ["/compte", "/compte/reservations", "/compte/messages", "/compte/notifications", "/compte/favoris", "/compte/documents", "/compte/profil", "/compte/assistance"];

for (const mobile of [false, true]) {
  test(`espace client : toutes les pages s'affichent sans erreur ni débordement (${mobile ? "mobile" : "ordinateur"})`, async () => {
    const { page, ctx, errors } = await newPage({ mobile });
    await login(page, "client@carexpress.test");
    for (const p of PAGES) {
      const res = await page.goto(`${BASE}${p}`, { waitUntil: "networkidle" });
      assert.equal(res?.status(), 200, p);
      await assertNoOverflow(page, p);
    }
    assert.deepEqual(errors, []);
    await ctx.close();
  });
}

test("favori, message au propriétaire, document, assistance, profil", async () => {
  const { page, ctx } = await newPage();
  await login(page, "client@carexpress.test");
  const [v] = await sql`select id, owner_id from cx.vehicles where model = 'Hiace'`;
  const [u] = await sql`select id from cx.users where email = 'client@carexpress.test'`;
  await sql`delete from cx.favorites where user_id = ${u.id} and vehicle_id = ${v.id}`;

  // Favori
  await page.goto(`${BASE}/voitures/${v.id}`);
  await page.getByRole("button", { name: "Favoris" }).first().click();
  await page.waitForFunction(() => document.querySelector('button[aria-pressed="true"][aria-label="Favoris"]'));
  await page.goto(`${BASE}/compte/favoris`);
  await page.getByRole("link", { name: "Toyota Hiace 15 places" }).first().waitFor();

  // Message au propriétaire depuis l'annonce
  await page.goto(`${BASE}/voitures/${v.id}`);
  await page.getByRole("button", { name: "Écrire au propriétaire" }).click();
  await page.waitForURL(/\/compte\/messages\/[0-9a-f-]+/);
  const text = `Bonjour, disponible le week-end ? ${Date.now()}`;
  await page.getByLabel("Votre message…").fill(text);
  await page.getByRole("button", { name: "Envoyer" }).click();
  await page.locator("ol li p", { hasText: text }).waitFor();
  const [m] = await sql`select count(*)::int as n from cx.messages where body = ${text}`;
  assert.equal(m.n, 1);
  const [n] = await sql`select count(*)::int as n from cx.notifications nt where nt.user_id = ${v.owner_id} and nt.type = 'message_new'`;
  assert.ok(n.n >= 1, "le propriétaire est notifié");

  // Document (pièce d'identité)
  await page.goto(`${BASE}/compte/documents`);
  await page.getByLabel("Type de document").selectOption("id_card");
  await page.locator('input[name="file"]').setInputFiles(tinyPdfFile(tmpdir()));
  await page.getByRole("button", { name: "Envoyer" }).click();
  await page.getByText("Document envoyé").waitFor();
  await page.getByText("En vérification").first().waitFor();
  // Fichier refusé s'il n'est pas un vrai PDF/image
  const fake = `${tmpdir()}/faux-${Date.now()}.pdf`;
  (await import("node:fs")).writeFileSync(fake, "<html>pas un pdf</html>");
  await page.locator('input[name="file"]').setInputFiles(fake);
  await page.getByRole("button", { name: "Envoyer" }).click();
  await page.getByText("Format de fichier non accepté.").waitFor();

  // Assistance (limite anti-abus : 5 demandes par heure ; on vieillit celles des exécutions précédentes)
  await sql`update cx.support_tickets set created_at = created_at - interval '2 hours' where user_id = ${u.id} and created_at > now() - interval '1 hour'`;
  await page.goto(`${BASE}/compte/assistance`);
  await page.getByLabel("Sujet").fill("Question sur la caution");
  await page.getByLabel("Message", { exact: true }).fill("La caution est-elle rendue le jour même ?");
  await page.getByRole("button", { name: "Envoyer" }).click();
  await page.waitForURL(/\/compte\/assistance\/[0-9a-f-]+/);
  await page.getByText("La caution est-elle rendue le jour même ?").waitFor();

  // Profil
  await page.goto(`${BASE}/compte/profil`);
  await page.getByLabel("Ville").selectOption({ label: "Dakar" });
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await page.getByText("Profil enregistré.").waitFor();
  const [p] = await sql`select c.slug from cx.users u join cx.cities c on c.id = u.city_id where u.email = 'client@carexpress.test'`;
  assert.equal(p.slug, "dakar");
  await ctx.close();
});
