import { test, after } from "node:test";
import assert from "node:assert/strict";
import { BASE, assertNoOverflow, close, login, newPage, sql, uniqueEmail } from "./helpers";

after(close);

const ADMIN = "admin@carexpress.test";

async function auditCount(action: string, entityId: string) {
  const [r] = await sql`select count(*)::int as n from cx.audit_log where action = ${action} and entity_id = ${entityId}`;
  return r.n as number;
}

test("admin : suspension puis republication d'une annonce, journal d'audit", async () => {
  const { page, ctx, errors } = await newPage();
  await login(page, ADMIN);
  const [v] = await sql`select id, title from cx.vehicles where status = 'published' and title = 'Kia Picanto citadine'`;
  assert.ok(v, "annonce de démo introuvable");
  try {
    await page.goto(`${BASE}/admin/annonces/${v.id}`);
    await page.getByRole("button", { name: "Suspendre" }).click();
    const dialog = page.getByRole("dialog");
    // Motif obligatoire : bouton désactivé tant qu'il fait moins de 3 caractères
    assert.equal(await dialog.getByRole("button", { name: "Confirmer" }).isDisabled(), true);
    await dialog.getByLabel("Motif").fill("Photos non conformes (test e2e)");
    await dialog.getByRole("button", { name: "Confirmer" }).click();
    await dialog.waitFor({ state: "hidden" });
    await page.getByRole("button", { name: "Publier l'annonce" }).waitFor();
    const [s] = await sql`select status, rejection_reason from cx.vehicles where id = ${v.id}`;
    assert.equal(s.status, "suspended");
    assert.equal(s.rejection_reason, "Photos non conformes (test e2e)");
    assert.ok((await auditCount("vehicle.suspended", v.id)) >= 1);
    // Notification au propriétaire
    const [n] = await sql`select count(*)::int as n from cx.notifications n join cx.vehicles v on v.owner_id = n.user_id
      where v.id = ${v.id} and n.type = 'vehicle_suspended' and n.created_at > now() - interval '1 minute'`;
    assert.ok(n.n >= 1);
    // Annonce absente de la recherche publique
    const res = await page.request.get(`${BASE}/voitures/${v.id}`);
    assert.equal(res.status(), 404);

    // Republication : contrôle de publication complet côté serveur
    await page.getByRole("button", { name: "Publier l'annonce" }).click();
    await page.getByRole("button", { name: "Suspendre" }).waitFor();
    const [s2] = await sql`select status from cx.vehicles where id = ${v.id}`;
    assert.equal(s2.status, "published");

    await page.goto(`${BASE}/admin/journal`);
    await page.getByText("vehicle.approve").first().waitFor();
    assert.deepEqual(errors, []);
  } finally {
    await sql`update cx.vehicles set status = 'published', rejection_reason = null where id = ${v.id}`;
    await ctx.close();
  }
});

test("admin : vérification des documents (refus motivé, validation avec dates)", async () => {
  const { page, ctx, errors } = await newPage();
  const email = uniqueEmail("docs");
  const [u] = await sql`insert into cx.users(full_name, email, phone, password_hash) values ('Doc Test E2E', ${email}, ${`78${String(Date.now()).slice(-7)}`}, 'x') returning id`;
  const [d1] = await sql`insert into cx.documents(user_id, type, storage_path, mime_type, size_bytes) values (${u.id}, 'id_card', ${`e2e/${u.id}/a.pdf`}, 'application/pdf', 100) returning id`;
  const [d2] = await sql`insert into cx.documents(user_id, type, storage_path, mime_type, size_bytes) values (${u.id}, 'driver_license', ${`e2e/${u.id}/b.pdf`}, 'application/pdf', 100) returning id`;
  try {
    await login(page, ADMIN);
    await page.goto(`${BASE}/admin/documents`);
    const items = page.locator("li").filter({ hasText: "Doc Test E2E" });
    await items.first().waitFor();
    assert.equal(await items.count(), 2);

    const first = items.filter({ hasText: /Carte d'identité|CNI/ });
    // Refus impossible sans motif
    assert.equal(await first.getByRole("button", { name: "Refuser" }).isDisabled(), true);
    await first.getByLabel("Motif").fill("Document illisible");
    await first.getByRole("button", { name: "Refuser" }).click();
    await page.locator("li").filter({ hasText: "Doc Test E2E" }).nth(1).waitFor({ state: "detached" });

    const second = page.locator("li").filter({ hasText: "Doc Test E2E" });
    await second.getByLabel("N° du document").fill("SN-12345678");
    await second.getByLabel("Expire le").fill("2030-06-30");
    await second.getByRole("button", { name: "Valider" }).click();
    await second.waitFor({ state: "detached" });

    const rows = await sql`select id, status, rejection_reason, document_number, expires_on, reviewed_by from cx.documents where user_id = ${u.id}`;
    const r1 = rows.find((r) => r.id === d1.id)!;
    const r2 = rows.find((r) => r.id === d2.id)!;
    assert.equal(r1.status, "rejected");
    assert.equal(r1.rejection_reason, "Document illisible");
    assert.equal(r2.status, "approved");
    assert.equal(r2.document_number, "SN-12345678");
    assert.equal(new Date(r2.expires_on).toISOString().slice(0, 10), "2030-06-30");
    assert.ok(r2.reviewed_by);

    await page.goto(`${BASE}/admin/documents?onglet=rejected`);
    await page.locator("li").filter({ hasText: "Doc Test E2E" }).first().waitFor();
    assert.deepEqual(errors, []);
  } finally {
    await sql`delete from cx.users where id = ${u.id}`;
    await ctx.close();
  }
});

test("admin : règlement de commission due par un propriétaire (espèces)", async () => {
  const [owner] = await sql`select id from cx.users where email = 'agence@carexpress.test'`;
  const [row] = await sql`select booking_id, reference, balance from cx.owner_ledger where owner_id = ${owner.id} and eligible and balance < 0 order by start_at limit 1`;
  if (!row) {
    console.log("  (aucune commission due : lancer d'abord tests/e2e/owner.test.ts)");
    return;
  }
  const due = -row.balance as number;
  const { page, ctx, errors } = await newPage();
  try {
    await login(page, ADMIN);
    await page.goto(`${BASE}/admin/versements/${owner.id}`);
    await page.getByRole("heading", { name: "Enregistrer un règlement" }).waitFor();
    await page.getByLabel("Sens").selectOption("from_owner");
    await page.getByLabel("Moyen").selectOption("wave");
    const item = page.locator("li").filter({ hasText: row.reference });
    await item.getByRole("checkbox").check();
    const amount = item.getByLabel(`Montant ${row.reference}`);
    assert.equal(await amount.inputValue(), String(due));
    // Montant supérieur au solde : refusé par le serveur
    await amount.fill(String(due + 1000));
    const ref = `WAVE-E2E-${Date.now()}`;
    await page.getByLabel("Référence de la transaction").fill(ref);
    await page.getByRole("button", { name: "Enregistrer un règlement" }).click();
    await page.getByRole("alert").first().waitFor();
    const [none] = await sql`select count(*)::int as n from cx.settlements where reference = ${ref}`;
    assert.equal(none.n, 0);

    await amount.fill(String(due));
    await page.getByRole("button", { name: "Enregistrer un règlement" }).click();
    await page.getByRole("status").filter({ hasText: "Règlement enregistré." }).waitFor();
    const [s] = await sql`select direction, method, amount from cx.settlements where reference = ${ref}`;
    assert.equal(s.direction, "from_owner");
    assert.equal(s.method, "wave");
    assert.equal(Number(s.amount), due);
    const [after] = await sql`select balance from cx.owner_ledger where booking_id = ${row.booking_id}`;
    assert.equal(Number(after.balance), 0);
    await page.getByText(ref).first().waitFor();
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("admin : paramètres de commission validés et audités", async () => {
  const [before] = await sql`select value from cx.settings where key = 'commission'`;
  const { page, ctx, errors } = await newPage();
  try {
    await login(page, ADMIN);
    await page.goto(`${BASE}/admin/parametres`);
    const form = page.locator("form").filter({ hasText: "Taux de commission (%)" });
    const rate = form.getByLabel("Taux de commission (%)");
    assert.equal(await rate.inputValue(), String(Math.round(Number(before.value.rate) * 10000) / 100));
    await rate.fill("150");
    await form.getByRole("button", { name: "Enregistrer" }).click();
    await form.getByRole("alert").waitFor();
    const [same] = await sql`select value from cx.settings where key = 'commission'`;
    assert.equal(Number(same.value.rate), Number(before.value.rate));

    await rate.fill("12.5");
    await form.getByRole("button", { name: "Enregistrer" }).click();
    await form.getByRole("status").waitFor();
    const [s] = await sql`select value from cx.settings where key = 'commission'`;
    assert.equal(Number(s.value.rate), 0.125);
    const [a] = await sql`select count(*)::int as n from cx.audit_log where action like 'setting%' and created_at > now() - interval '1 minute'`;
    assert.ok(a.n >= 1);
    assert.deepEqual(errors, []);
  } finally {
    await sql`update cx.settings set value = ${sql.json(before.value)} where key = 'commission'`;
    await ctx.close();
  }
});

test("admin : suspension d'un compte, droits restreints d'un administrateur", async () => {
  const email = uniqueEmail("mod");
  const [u] = await sql`insert into cx.users(full_name, email, phone, password_hash, email_verified_at, phone_verified_at)
    select 'Modérateur E2E', ${email}, ${`70${String(Date.now()).slice(-7)}`}, password_hash, now(), now() from cx.users where email = 'client@carexpress.test' returning id`;
  const adm = await newPage();
  const mod = await newPage({ mobile: true });
  try {
    await login(adm.page, ADMIN);
    // Suspension : la connexion est refusée
    await adm.page.goto(`${BASE}/admin/utilisateurs/${u.id}`);
    await adm.page.getByRole("button", { name: "Suspendre le compte" }).click();
    await adm.page.getByRole("dialog").getByLabel("Motif").fill("Comportement frauduleux (test)");
    await adm.page.getByRole("dialog").getByRole("button", { name: "Confirmer" }).click();
    await adm.page.getByRole("button", { name: "Réactiver le compte" }).waitFor();
    const [s] = await sql`select status from cx.users where id = ${u.id}`;
    assert.equal(s.status, "suspended");

    await sql`delete from cx.rate_limits where bucket like 'login:%'`;
    await mod.page.goto(`${BASE}/connexion`);
    await mod.page.getByLabel(/E-mail ou téléphone/).fill(email);
    await mod.page.locator("#password").fill(process.env.CX_SEED_PASSWORD || "Demo12345!");
    await mod.page.getByRole("button", { name: "Se connecter" }).click();
    await mod.page.getByRole("alert").first().waitFor();
    assert.match(mod.page.url(), /\/connexion/);

    await adm.page.getByRole("button", { name: "Réactiver le compte" }).click();
    await adm.page.getByRole("button", { name: "Suspendre le compte" }).waitFor();

    // Droits : uniquement « Avis »
    await adm.page.getByRole("checkbox", { name: "Avis" }).check();
    await adm.page.getByRole("button", { name: "Enregistrer les droits" }).click();
    await adm.page.getByRole("button", { name: "Retirer les droits" }).waitFor();
    const [m] = await sql`select is_super, permissions from cx.admin_members where user_id = ${u.id}`;
    assert.equal(m.is_super, false);
    assert.deepEqual(m.permissions, ["reviews"]);

    await login(mod.page, email);
    await mod.page.goto(`${BASE}/admin`);
    await mod.page.getByRole("link", { name: "Avis" }).first().waitFor();
    assert.equal(await mod.page.getByRole("link", { name: "Versements" }).count(), 0);
    await mod.page.goto(`${BASE}/admin/avis`);
    await mod.page.getByRole("heading", { name: "Avis" }).first().waitFor();
    await assertNoOverflow(mod.page);
    await mod.page.goto(`${BASE}/admin/versements`);
    await mod.page.getByText("Vous n'avez pas la permission d'accéder à cette section.").waitFor();
    await mod.page.goto(`${BASE}/admin/parametres`);
    await mod.page.getByText("Vous n'avez pas la permission d'accéder à cette section.").waitFor();

    // Retrait des droits : plus d'accès au back-office
    await adm.page.getByRole("button", { name: "Retirer les droits" }).click();
    await adm.page.getByRole("button", { name: "Retirer les droits" }).waitFor({ state: "detached" });
    const gone = await sql`select 1 from cx.admin_members where user_id = ${u.id}`;
    assert.equal(gone.length, 0);
    const res = await mod.page.goto(`${BASE}/admin`);
    assert.ok(!mod.page.url().endsWith("/admin") || res!.status() >= 400 || (await mod.page.getByText("Vous n'avez pas la permission").count()) > 0);
    assert.deepEqual([...adm.errors, ...mod.errors], []);
  } finally {
    await sql`delete from cx.admin_members where user_id = ${u.id}`;
    await sql`delete from cx.audit_log where actor_id = ${u.id}`;
    await sql`delete from cx.users where id = ${u.id}`;
    await adm.ctx.close();
    await mod.ctx.close();
  }
});
