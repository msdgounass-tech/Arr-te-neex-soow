/**
 * Applique les migrations SQL (db/migrations/*.sql) dans l'ordre, une seule fois chacune.
 * Usage : DATABASE_URL=postgres://... npm run db:migrate
 */
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import postgres from "postgres";

export async function migrate(url: string, dir = join(process.cwd(), "db", "migrations"), log = console.log) {
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  try {
    await sql`create table if not exists public.cx_migrations (name text primary key, applied_at timestamptz not null default now())`;
    const done = new Set((await sql`select name from public.cx_migrations`).map((r) => r.name as string));
    const files = (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort();
    for (const f of files) {
      if (done.has(f)) continue;
      const body = await readFile(join(dir, f), "utf8");
      await sql.begin(async (tx) => {
        await tx.unsafe(body);
        await tx`insert into public.cx_migrations(name) values (${f})`;
      });
      log(`✓ ${f}`);
    }
  } finally {
    await sql.end();
  }
}

if (process.argv[1]?.endsWith("migrate.ts")) {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("DATABASE_URL manquante");
    process.exit(1);
  }
  migrate(url).then(
    () => console.log("Migrations à jour."),
    (e) => {
      console.error(e);
      process.exit(1);
    },
  );
}
