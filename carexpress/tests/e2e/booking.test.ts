import { test, after } from "node:test";
import assert from "node:assert/strict";
import { BASE, close, login, newPage, sql } from "./helpers";

after(close);

/** Dates libres dans le futur, différentes à chaque exécution. */
async function freeDates(vehicleId: string, days = 3) {
  for (let offset = 5; offset < 170; offset += days + 1) {
    const start = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate() + offset, 9));
    const end = new Date(start.getTime() + days * 86400_000);
    const [r] = await sql`select cx.is_available(${vehicleId}, ${start}, ${end}) as ok`;
    if (r.ok) return { start, end };
  }
  throw new Error("aucune date libre");
}
const local = (d: Date) => d.toISOString().slice(0, 16);

test("réservation avec chauffeur payée en espèces : devis, conditions, confirmation, commission 10 %, annulation", async () => {
  const [v] = await sql`select id, price_with_driver from cx.vehicles where model = 'Corolla' and status = 'published'`;
  const { start, end } = await freeDates(v.id, 3);
  const { page, ctx, errors } = await newPage();
  await login(page, "client@carexpress.test");

  await page.goto(`${BASE}/voitures/${v.id}`);
  await page.getByRole("radio", { name: "Avec chauffeur" }).click();
  await page.getByLabel("Départ").fill(local(start));
  await page.getByLabel("Retour").fill(local(end));
  // Devis : 3 jours × prix avec chauffeur
  const total = 3 * v.price_with_driver;
  await page.getByText(`${new Intl.NumberFormat("fr-FR").format(total).replace(/\s/g, " ")}`, { exact: false }).first().waitFor();
  await page.getByRole("link", { name: "Réserver" }).first().click();
  await page.waitForURL(/\/reserver\//);

  // Aucun prestataire en ligne configuré : seule l'option espèces est sélectionnable
  await page.getByText("Aucun moyen de paiement en ligne n'est encore activé").waitFor();
  await page.getByRole("radio", { name: /Espèces au propriétaire/ }).click();
  const submit = page.getByRole("button", { name: "Confirmer la réservation" });
  assert.equal(await submit.isDisabled(), true, "bouton désactivé tant que les conditions ne sont pas acceptées");
  await page.getByRole("checkbox").check();
  await page.getByLabel("Message au propriétaire").fill("Arrivée vers 9 h, merci !");
  await submit.click();
  await page.waitForURL(/\/compte\/reservations\/[0-9a-f-]+\?nouvelle=1/);
  await page.getByText("Réservation enregistrée.").waitFor();
  await page.getByText(/Paiement en espèces : remettez/).waitFor();

  const bookingId = page.url().match(/reservations\/([0-9a-f-]+)/)![1];
  const [b] = await sql`select status, payment_status, payment_plan, total_amount, commission_amount, owner_amount, client_note from cx.bookings where id = ${bookingId}`;
  assert.equal(b.status, "confirmed");
  assert.equal(b.payment_status, "cash_pending");
  assert.equal(b.total_amount, total);
  assert.equal(b.commission_amount, Math.round(total * 0.1));
  assert.equal(b.owner_amount, total - Math.round(total * 0.1));
  assert.equal(b.client_note, "Arrivée vers 9 h, merci !");

  // Les mêmes dates ne sont plus réservables
  await page.goto(`${BASE}/reserver/${v.id}?start=${start.toISOString()}&end=${end.toISOString()}&mode=driver&handover=pickup`);
  await page.getByText("Ces dates ne sont pas disponibles.").waitFor();

  // Annulation par le client
  await page.goto(`${BASE}/compte/reservations/${bookingId}`);
  await page.getByRole("button", { name: "Annuler la réservation" }).click();
  await page.getByText("Aucun paiement en ligne : rien à rembourser.").waitFor();
  await page.getByLabel("Motif de l'annulation").fill("Changement de programme");
  await page.getByRole("button", { name: "Confirmer l'annulation" }).click();
  await page.locator(".chip", { hasText: "Annulée" }).first().waitFor();
  const [c] = await sql`select status, cancelled_by_role from cx.bookings where id = ${bookingId}`;
  assert.equal(c.status, "cancelled");
  assert.equal(c.cancelled_by_role, "client");
  const [cal] = await sql`select count(*)::int as n from cx.vehicle_calendar where booking_id = ${bookingId}`;
  assert.equal(cal.n, 0, "dates libérées");
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("sans chauffeur : documents exigés avant de réserver", async () => {
  const [v] = await sql`select id from cx.vehicles where model = 'Corolla' and status = 'published'`;
  const { start, end } = await freeDates(v.id, 2);
  const { page, ctx } = await newPage({ mobile: true });
  await login(page, "client@carexpress.test");
  await page.goto(`${BASE}/reserver/${v.id}?start=${start.toISOString()}&end=${end.toISOString()}&mode=self&handover=pickup`);
  await page.getByText("Pour louer ce véhicule sans chauffeur, il manque :").waitFor();
  await page.getByText("Pièce d'identité vérifiée").waitFor();
  await page.getByText("Permis de conduire vérifié").waitFor();
  await page.getByRole("link", { name: "Réserver avec chauffeur à la place" }).click();
  await page.getByRole("radio", { name: /Espèces au propriétaire/ }).waitFor();
  await ctx.close();
});

test("visiteur non connecté renvoyé vers la connexion puis vers le paiement", async () => {
  const [v] = await sql`select id from cx.vehicles where model = 'Tucson' and status = 'published'`;
  const { start, end } = await freeDates(v.id, 2);
  const { page, ctx } = await newPage();
  const target = `/reserver/${v.id}?start=${start.toISOString()}&end=${end.toISOString()}&mode=driver&handover=pickup`;
  await page.goto(`${BASE}${target}`);
  await page.waitForURL(/\/connexion\?suite=/);
  await page.getByLabel(/E-mail ou téléphone/).fill("client@carexpress.test");
  await page.locator("#password").fill("Demo12345!");
  await page.getByRole("button", { name: "Se connecter" }).click();
  await page.waitForURL((u) => u.pathname.startsWith(`/reserver/${v.id}`));
  await page.getByText("Finaliser la réservation").waitFor();
  await ctx.close();
});
