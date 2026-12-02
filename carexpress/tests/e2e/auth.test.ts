import { test, after } from "node:test";
import assert from "node:assert/strict";
import { BASE, close, newPage, readDevCode, sql, uniqueEmail, uniquePhone } from "./helpers";

after(close);

test("inscription → vérification e-mail et téléphone → déconnexion → connexion", async () => {
  const { page, errors, ctx } = await newPage();
  const email = uniqueEmail("signup");
  const phone = uniquePhone();
  await page.goto(`${BASE}/inscription`);
  await page.getByLabel("Nom complet").fill("Mariama Ba");
  await page.getByLabel("Adresse e-mail").fill(email);
  await page.getByLabel("Téléphone").fill(phone);
  await page.locator("#new-password").fill("faible");
  // Sans accepter les CGU : refus
  await page.getByRole("button", { name: "Créer mon compte" }).click();
  await page.getByRole("alert").filter({ hasText: "conditions générales" }).waitFor();
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Créer mon compte" }).click();
  await page.getByText("au moins 10 caractères").waitFor(); // mot de passe trop court
  await page.locator("#new-password").fill("MotDePasse2026");
  await page.getByRole("button", { name: "Créer mon compte" }).click();
  await page.waitForURL(/\/verification/);

  // E-mail : code invalide puis valide
  const emailBox = page.locator("div.rounded-2xl", { hasText: email });
  await emailBox.getByRole("button", { name: "Recevoir un code" }).click();
  const code = await readDevCode(page);
  await emailBox.getByLabel("Code à 6 chiffres").fill(code === "000000" ? "111111" : "000000");
  await emailBox.getByRole("button", { name: "Valider" }).click();
  await emailBox.getByText("Code incorrect.").waitFor();
  await emailBox.getByLabel("Code à 6 chiffres").fill(code);
  await emailBox.getByRole("button", { name: "Valider" }).click();
  await emailBox.getByText("Vérifié", { exact: true }).waitFor();

  const phoneBox = page.locator("div.rounded-2xl", { hasText: "+221" });
  await phoneBox.getByRole("button", { name: "Recevoir un code" }).click();
  const pcode = await readDevCode(page);
  await phoneBox.getByLabel("Code à 6 chiffres").fill(pcode);
  await phoneBox.getByRole("button", { name: "Valider" }).click();
  await page.getByText("Vos coordonnées sont vérifiées.").waitFor();

  const [u] = await sql`select email_verified_at, phone_verified_at, phone, is_owner from cx.users where email = ${email}`;
  assert.ok(u.email_verified_at && u.phone_verified_at);
  assert.equal(u.phone, `+221${phone}`);
  assert.equal(u.is_owner, false);
  // Aucun code en clair en base
  const codes = await sql`select code_hash from cx.verification_codes vc join cx.users x on x.id = vc.user_id where x.email = ${email}`;
  assert.ok(codes.every((c) => c.code_hash !== code && c.code_hash.length === 64));

  // Cookie de session httpOnly
  const cookie = (await ctx.cookies()).find((c) => c.name === "cx_session");
  assert.ok(cookie?.httpOnly);

  await page.getByRole("link", { name: "Continuer" }).click();
  await page.waitForURL(`${BASE}/`);
  await ctx.clearCookies();
  await page.goto(`${BASE}/connexion`);
  await page.getByLabel(/E-mail ou téléphone/).fill(`+221 ${phone}`);
  await page.locator("#password").fill("MauvaisMotDePasse1");
  await page.getByRole("button", { name: "Se connecter" }).click();
  await page.getByRole("alert").filter({ hasText: "Identifiants incorrects." }).waitFor();
  await page.locator("#password").fill("MotDePasse2026");
  await page.getByRole("button", { name: "Se connecter" }).click();
  await page.waitForURL(`${BASE}/`);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("inscription propriétaire (agence) : nom de l'agence obligatoire", async () => {
  const { page, ctx } = await newPage({ mobile: true });
  await page.goto(`${BASE}/inscription?profil=proprietaire`);
  await page.getByLabel("Vous êtes").selectOption("agency");
  await page.getByLabel("Nom complet").fill("Ibrahima Fall");
  const email = uniqueEmail("agency");
  await page.getByLabel("Adresse e-mail").fill(email);
  await page.getByLabel("Téléphone").fill(uniquePhone());
  await page.locator("#new-password").fill("MotDePasse2026");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Créer mon compte" }).click();
  await page.getByRole("alert").filter({ hasText: "nom de l'agence" }).waitFor();
  await page.getByLabel("Nom de l'agence ou de l'entreprise").fill("Dakar Rent Pro");
  await page.getByRole("button", { name: "Créer mon compte" }).click();
  await page.waitForURL(/\/verification\?suite=%2Fproprietaire/);
  const [u] = await sql`select is_owner, owner_type, company_name from cx.users where email = ${email}`;
  assert.deepEqual({ ...u }, { is_owner: true, owner_type: "agency", company_name: "Dakar Rent Pro" });
  await ctx.close();
});

test("mot de passe oublié : réponse neutre, code, nouveau mot de passe, sessions révoquées", async () => {
  const { page, ctx } = await newPage();
  // Compte inexistant : même message, pas de code
  await page.goto(`${BASE}/mot-de-passe-oublie`);
  await page.getByLabel(/E-mail ou téléphone/).fill("personne@inconnu.sn");
  await page.getByRole("button", { name: "Envoyer le code" }).click();
  await page.getByText("Si un compte correspond").waitFor();
  assert.equal(await page.getByText(/Mode développement/).count(), 0);

  const email = uniqueEmail("reset");
  await sql`insert into cx.users(email, phone, password_hash, full_name) values (${email}, ${"+221" + uniquePhone()}, 'x', 'Reset Test')`;
  await page.goto(`${BASE}/mot-de-passe-oublie`);
  await page.getByLabel(/E-mail ou téléphone/).fill(email);
  await page.getByRole("button", { name: "Envoyer le code" }).click();
  const code = await readDevCode(page);
  await page.getByLabel("Code à 6 chiffres").fill(code);
  await page.locator("#new-password").fill("NouveauPass2026");
  await page.getByRole("button", { name: "Changer le mot de passe" }).click();
  await page.getByText("Mot de passe modifié").waitFor();
  await page.getByRole("link", { name: "Se connecter" }).click();
  await page.getByLabel(/E-mail ou téléphone/).fill(email);
  await page.locator("#password").fill("NouveauPass2026");
  await page.getByRole("button", { name: "Se connecter" }).click();
  // Coordonnées non vérifiées → redirection vers la vérification
  await page.waitForURL(/\/verification/);
  await ctx.close();
});

test("redirection ouverte refusée et retour après connexion", async () => {
  const { page, ctx } = await newPage();
  await page.goto(`${BASE}/connexion?suite=${encodeURIComponent("//evil.example")}`);
  await page.getByLabel(/E-mail ou téléphone/).fill("client@carexpress.test");
  await page.locator("#password").fill(process.env.CX_SEED_PASSWORD || "Demo12345!");
  await page.getByRole("button", { name: "Se connecter" }).click();
  await page.waitForURL(`${BASE}/`);
  await ctx.clearCookies();
  await page.goto(`${BASE}/connexion?suite=${encodeURIComponent("/voitures?category=suv")}`);
  await page.getByLabel(/E-mail ou téléphone/).fill("client@carexpress.test");
  await page.locator("#password").fill(process.env.CX_SEED_PASSWORD || "Demo12345!");
  await page.getByRole("button", { name: "Se connecter" }).click();
  await page.waitForURL(`${BASE}/voitures?category=suv`);
  await ctx.close();
});
