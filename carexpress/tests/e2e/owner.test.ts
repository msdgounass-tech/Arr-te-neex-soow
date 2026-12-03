import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { BASE, assertNoOverflow, close, launch, login, newPage, sql, tinyPdfFile } from "./helpers";

after(close);

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cx-owner-"));

/** Vraies images PNG (rendues par le navigateur) pour l'envoi de photos. */
async function makePngs(n: number) {
  const b = await launch();
  const p = await b.newPage({ viewport: { width: 640, height: 480 } });
  const files: string[] = [];
  for (let i = 0; i < n; i++) {
    await p.setContent(`<body style="margin:0;background:hsl(${i * 90},70%,55%);display:grid;place-items:center;height:100vh;font:700 48px sans-serif">Test ${i + 1}</body>`);
    const f = path.join(tmp, `photo-${i}.png`);
    await p.screenshot({ path: f });
    files.push(f);
  }
  await p.close();
  return files;
}

test("propriétaire : création d'annonce, photos, documents, envoi en validation, calendrier", async () => {
  const { page, ctx, errors } = await newPage();
  await login(page, "proprio@carexpress.test");
  await page.goto(`${BASE}/proprietaire/vehicules/nouveau`);

  // Erreurs de validation affichées sans perte de saisie
  await page.getByLabel("Titre de l'annonce").fill("Test");
  await page.getByRole("button", { name: "Créer l'annonce" }).click();
  await page.getByRole("alert").first().waitFor();
  assert.equal(await page.getByLabel("Titre de l'annonce").inputValue(), "Test");

  const plate = `TS-${String(Date.now()).slice(-4)}-E2E`;
  await page.getByLabel("Titre de l'annonce").fill("Renault Duster e2e climatisé");
  await page.getByLabel("Marque").fill("Renault");
  await page.getByLabel("Modèle").fill("Duster");
  await page.getByLabel("Immatriculation").fill(plate);
  await page.getByLabel("Description").fill("SUV robuste et économique, idéal pour Dakar et les routes de la Petite-Côte. Entretien suivi.");
  await page.getByRole("combobox", { name: /^Ville/ }).selectOption({ label: "Dakar" });
  await page.getByLabel("Adresse de retrait").fill("Rue 10, Point E, Dakar");
  // Mode avec chauffeur coché par défaut : prix requis
  await page.getByLabel("Prix par jour (FCFA)").fill("40000");
  await page.getByRole("button", { name: "Climatisation" }).waitFor();
  await page.getByRole("button", { name: "GPS" }).click();
  await page.getByRole("button", { name: "Créer l'annonce" }).click();
  await page.waitForURL(/\/proprietaire\/vehicules\/[0-9a-f-]{36}\?cree=1/);
  const vehicleId = page.url().match(/vehicules\/([0-9a-f-]{36})/)![1];
  const [v] = await sql`select status, price_with_driver, offers_self_drive, features, plate_number from cx.vehicles where id = ${vehicleId}`;
  assert.equal(v.status, "draft");
  assert.equal(v.price_with_driver, 40000);
  assert.equal(v.offers_self_drive, false);
  assert.deepEqual([...v.features].sort(), ["air_conditioning", "gps"]);
  assert.equal(v.plate_number, plate);

  // Photos : 3 envois, réordonnancement, suppression
  const pngs = await makePngs(4);
  await page.locator('input[name="photos"]').setInputFiles(pngs);
  await page.getByRole("button", { name: "Envoyer" }).click();
  await page.getByText("4 / 12 photos").waitFor();
  const before = (await sql`select id from cx.vehicle_photos where vehicle_id = ${vehicleId} order by sort`).map((r) => r.id);
  await page.getByRole("button", { name: "Après (photo 1)" }).click();
  await page.waitForFunction(() => document.querySelectorAll("li img[alt='Photo 1']").length === 1);
  await new Promise((r) => setTimeout(r, 800));
  const after1 = (await sql`select id from cx.vehicle_photos where vehicle_id = ${vehicleId} order by sort`).map((r) => r.id);
  assert.deepEqual(after1.slice(0, 2), [before[1], before[0]], "photos réordonnées");
  await page.getByRole("button", { name: "Supprimer (photo 4)" }).click();
  await page.getByText("3 / 12 photos").waitFor();

  // Publication : liste des éléments manquants (documents du véhicule)
  await page.goto(`${BASE}/proprietaire/vehicules/${vehicleId}?onglet=publication`);
  await page.getByText("Carte grise du véhicule").waitFor();
  assert.equal(await page.getByRole("button", { name: "Envoyer en validation" }).isDisabled(), true);

  // Documents du véhicule (PDF)
  await page.goto(`${BASE}/proprietaire/vehicules/${vehicleId}?onglet=documents`);
  const docTypes = ["vehicle_registration", "technical_inspection", "vehicle_insurance"];
  for (let i = 0; i < docTypes.length; i++) {
    await page.getByLabel("Type de document").selectOption(docTypes[i]);
    await page.locator('input[name="file"]').setInputFiles(tinyPdfFile(tmp));
    await page.getByRole("button", { name: "Envoyer", exact: true }).click();
    await page.locator("ul.card > li").nth(i).waitFor();
  }
  const [{ n }] = await sql`select count(*)::int as n from cx.documents where vehicle_id = ${vehicleId} and status = 'pending'`;
  assert.equal(n, 3);

  await page.goto(`${BASE}/proprietaire/vehicules/${vehicleId}?onglet=publication`);
  await page.getByText("Tout est prêt pour la validation.").waitFor();
  await page.getByRole("button", { name: "Envoyer en validation" }).click();
  await page.getByText("Annonce envoyée").waitFor();
  const [s] = await sql`select status from cx.vehicles where id = ${vehicleId}`;
  assert.equal(s.status, "pending_review", "l'annonce n'est pas publiée sans validation");

  // Calendrier : blocage puis conflit
  await page.goto(`${BASE}/proprietaire/vehicules/${vehicleId}?onglet=calendar`);
  await page.getByLabel("Du").fill("2027-02-10T09:00");
  await page.getByLabel("Au").fill("2027-02-12T09:00");
  await page.getByLabel("Note (privée)").fill("Entretien");
  await page.getByRole("button", { name: "Bloquer", exact: true }).click();
  await page.getByText(/Entretien/).waitFor();
  await page.getByLabel("Du").fill("2027-02-11T09:00");
  await page.getByLabel("Au").fill("2027-02-13T09:00");
  await page.getByRole("button", { name: "Bloquer", exact: true }).click();
  await page.getByText("Cette période chevauche une réservation ou un blocage existant.").waitFor();
  await page.getByRole("button", { name: "Débloquer" }).click();
  await page.getByText("Aucune période bloquée ou réservée à venir.").waitFor();

  // Suppression (aucun historique : suppression définitive)
  await page.goto(`${BASE}/proprietaire/vehicules/${vehicleId}?onglet=publication`);
  await page.getByRole("button", { name: "Supprimer l'annonce" }).click();
  await page.getByRole("button", { name: "Confirmer la suppression" }).click();
  await page.waitForURL(/\/proprietaire\/vehicules\?supprime=1/);
  const gone = await sql`select id from cx.vehicles where id = ${vehicleId}`;
  assert.equal(gone.length, 0);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("propriétaire : espèces déclarées, remise, restitution, solde et commission due", async () => {
  const [c] = await sql`select id from cx.users where email = 'client@carexpress.test'`;
  // Départ dans 3 h (dans la fenêtre de remise de 12 h) sur un véhicule libre de l'agence
  const start = new Date(Date.now() + 3 * 3600_000);
  start.setUTCMinutes(0, 0, 0);
  const end = new Date(start.getTime() + 86400_000);
  const [v] = await sql`select v.id, v.owner_id, v.price_with_driver from cx.vehicles v join cx.users u on u.id = v.owner_id
    where u.email = 'agence@carexpress.test' and v.status = 'published' and v.offers_with_driver and v.pickup_available
      and cx.is_available(v.id, ${start}, ${end}) order by v.created_at limit 1`;
  assert.ok(v, "un véhicule libre de l'agence");
  await sql`update cx.bookings set status = 'cancelled' where client_id = ${c.id} and payment_plan = 'cash' and status = 'confirmed' and payment_status = 'cash_pending'`;
  const [b] = await sql`select cx.create_booking(${c.id}, ${v.id}, ${start}, ${end}, true, 'pickup', null, null, null, null, 'cash', true, null) as id`;
  const bookingId = b.id as string;
  // Nettoyage : la location de test est déplacée dans le passé pour libérer le calendrier des prochaines exécutions.
  const cleanup = async () => {
    const shift = `${500 + Math.floor(Math.random() * 5000)} days`;
    await sql`update cx.vehicle_calendar set period = tstzrange(lower(period) - ${shift}::interval, upper(period) - ${shift}::interval, '[)') where booking_id = ${bookingId}`;
    await sql`update cx.bookings set start_at = start_at - ${shift}::interval, end_at = end_at - ${shift}::interval where id = ${bookingId}`;
  };
  const [bal0] = await sql`select cx.owner_balance(${v.owner_id}) as b`;

  const { page, ctx, errors } = await newPage({ mobile: true });
  await login(page, "agence@carexpress.test");
  await page.goto(`${BASE}/proprietaire/reservations/${bookingId}`);
  await page.getByText(/Le locataire doit vous remettre/).waitFor();
  await assertNoOverflow(page);
  await page.getByRole("button", { name: "Déclarer les espèces reçues" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Montant reçu (FCFA)").fill(String(v.price_with_driver + 1_000_000));
  await dialog.getByRole("checkbox").check();
  await dialog.getByRole("button", { name: "Déclarer les espèces reçues" }).click();
  await dialog.getByText("Montant invalide.").waitFor();
  await dialog.getByLabel("Montant reçu (FCFA)").fill(String(v.price_with_driver));
  await dialog.getByRole("button", { name: "Déclarer les espèces reçues" }).click();
  await page.getByText(/Espèces déclarées le/).waitFor();

  await page.getByRole("button", { name: "Véhicule remis au locataire" }).click();
  await page.locator(".chip", { hasText: "En cours" }).first().waitFor();
  await page.getByRole("button", { name: "Véhicule restitué" }).click();
  await page.locator(".chip", { hasText: "Terminée" }).first().waitFor();

  const [bk] = await sql`select status, payment_status, commission_amount from cx.bookings where id = ${bookingId}`;
  assert.equal(bk.status, "completed");
  assert.equal(bk.payment_status, "cash_declared");
  const [bal1] = await sql`select cx.owner_balance(${v.owner_id}) as b`;
  assert.equal(Number(bal1.b.commission_due) - Number(bal0.b.commission_due), bk.commission_amount, "commission due enregistrée");

  await page.goto(`${BASE}/proprietaire/revenus`);
  await page.getByRole("link", { name: (await sql`select reference from cx.bookings where id = ${bookingId}`)[0].reference }).waitFor();
  await assertNoOverflow(page);
  assert.deepEqual(errors, []);
  await ctx.close();
  await cleanup();
});

test("propriétaire : zones de livraison et activation d'un client", async () => {
  const { page, ctx, errors } = await newPage();
  await login(page, "proprio@carexpress.test");
  await page.goto(`${BASE}/proprietaire/livraison`);
  await page.getByRole("combobox", { name: /^Ville/ }).selectOption({ label: "Thiès" });
  await page.getByLabel("Frais de livraison (FCFA)").fill("7500");
  await page.getByRole("button", { name: "Ajouter la zone" }).click();
  const row = page.locator("li", { hasText: "Thiès" });
  await row.getByText("7 500 FCFA").waitFor();
  await row.getByRole("button", { name: "Retirer" }).click();
  await row.waitFor({ state: "detached" });
  assert.deepEqual(errors, []);
  await ctx.close();

  // Un client devient propriétaire
  const p2 = await newPage();
  const email = `owner.${Date.now()}@test.sn`;
  const [u] = await sql`insert into cx.users(full_name, email, phone, password_hash, email_verified_at, phone_verified_at)
    select 'Ibrahima Fall', ${email}, ${`76${String(Date.now()).slice(-7)}`}, password_hash, now(), now() from cx.users where email = 'client@carexpress.test' returning id`;
  await login(p2.page, email);
  await p2.page.goto(`${BASE}/proprietaire`);
  await p2.page.waitForURL(/\/proprietaire\/activer/);
  await p2.page.getByRole("radio", { name: /Agence de location/ }).click();
  await p2.page.getByLabel("Nom de l'agence ou de l'entreprise").fill("Fall Location");
  await p2.page.getByRole("button", { name: "Activer mon espace" }).click();
  await p2.page.waitForURL((x) => x.pathname === "/proprietaire");
  await p2.page.getByText("Bonjour Fall").waitFor();
  const [o] = await sql`select is_owner, owner_type, company_name from cx.users where id = ${u.id}`;
  assert.deepEqual({ ...o }, { is_owner: true, owner_type: "agency", company_name: "Fall Location" });
  assert.deepEqual(p2.errors, []);
  await p2.ctx.close();
});
