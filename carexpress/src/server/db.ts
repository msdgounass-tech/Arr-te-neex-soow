import postgres from "postgres";
import { env } from "./env";
import { AppError } from "./errors";

type Sql = postgres.Sql<Record<string, never>>;
const g = globalThis as unknown as { __cxSql?: Sql };

function create(): Sql {
  if (!env.databaseUrl) throw new AppError("DATABASE_NOT_CONFIGURED", 503);
  return postgres(env.databaseUrl, {
    max: env.isProd ? 5 : 10,
    idle_timeout: 20,
    prepare: false, // compatible avec le pooler transactionnel de Supabase (port 6543)
    connection: { search_path: "cx, extensions, public", timezone: "UTC" },
    transform: { undefined: null },
    onnotice: () => {},
  }) as Sql;
}

export function db(): Sql {
  if (!g.__cxSql) g.__cxSql = create();
  return g.__cxSql;
}

export const dbConfigured = () => !!env.databaseUrl;
export type { Sql };
