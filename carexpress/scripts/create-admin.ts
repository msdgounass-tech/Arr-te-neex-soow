/**
 * Crée (ou promeut) le premier super-administrateur.
 * Usage :
 *   CX_ADMIN_EMAIL=... CX_ADMIN_PHONE=77xxxxxxx CX_ADMIN_NAME="Prénom Nom" CX_ADMIN_PASSWORD=... npm run db:admin
 * Si l'utilisateur existe déjà (même e-mail), il est simplement promu super-admin (le mot de passe n'est pas modifié).
 * L'e-mail et le téléphone sont marqués vérifiés : c'est l'exploitant de la plateforme qui exécute ce script.
 */
import { db } from "../src/server/db";
import { register, registerSchema } from "../src/server/services/auth";

async function main() {
  const email = process.env.CX_ADMIN_EMAIL?.trim().toLowerCase();
  if (!process.env.DATABASE_URL || !email) {
    console.error("DATABASE_URL et CX_ADMIN_EMAIL sont requis.");
    process.exit(1);
  }
  const sql = db();
  let [u] = await sql`select id from cx.users where email = ${email}`;
  if (!u) {
    const input = registerSchema.safeParse({
      fullName: process.env.CX_ADMIN_NAME || "Administrateur CarExpress",
      email,
      phone: process.env.CX_ADMIN_PHONE,
      password: process.env.CX_ADMIN_PASSWORD,
    });
    if (!input.success) {
      console.error("Données invalides :", input.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join(", "));
      console.error("Le mot de passe doit faire au moins 10 caractères avec lettres et chiffres.");
      process.exit(1);
    }
    u = { id: await register(input.data) };
    console.log("Compte créé.");
  }
  await sql`update cx.users set email_verified_at = coalesce(email_verified_at, now()), phone_verified_at = coalesce(phone_verified_at, now()) where id = ${u.id}`;
  await sql`insert into cx.admin_members(user_id, is_super) values (${u.id}, true)
    on conflict (user_id) do update set is_super = true`;
  await sql`insert into cx.audit_log(actor_id, action, entity, entity_id, data)
    values (${u.id}, 'admin.bootstrap', 'user', ${u.id}, ${sql.json({ source: "cli" })})`;
  console.log(`✓ ${email} est super-administrateur.`);
  await sql.end();
}

main().catch((e) => { console.error(e); process.exit(1); });
