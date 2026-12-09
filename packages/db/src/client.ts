import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

/** Minimal SQL surface shared by PGlite (local/tests) and postgres.js (staging/prod). Always parameterised. */
export interface Sql {
  query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<T[]>;
  /** Multi-statement script, no parameters. Migrations only. */
  exec(script: string): Promise<void>;
}

export interface Db extends Sql {
  transaction<T>(fn: (tx: Sql) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

/** Embedded Postgres (WASM). Local dev and tests only. Pass a directory to persist, omit for in-memory. */
export async function createPgliteDb(dataDir?: string): Promise<Db> {
  const { PGlite } = await import("@electric-sql/pglite");
  const pg = dataDir ? new PGlite(dataDir) : new PGlite();
  await pg.waitReady;
  const wrap = (q: { query: typeof pg.query; exec: typeof pg.exec }): Sql => ({
    async query<T>(text: string, params: unknown[] = []) {
      return (await q.query<T>(text, params)).rows;
    },
    async exec(script: string) {
      await q.exec(script);
    },
  });
  return {
    ...wrap(pg),
    transaction: (fn) => pg.transaction((tx) => fn(wrap(tx))),
    close: () => pg.close(),
  };
}

/** Real Postgres (Supabase / RDS). */
export async function createPostgresDb(url: string): Promise<Db> {
  const { default: postgres } = await import("postgres");
  // prepare:false so transaction-mode poolers (Supabase, Neon pooled) work; idle_timeout frees conns between invocations.
  const sql = postgres(url, { max: 10, prepare: false, idle_timeout: 20, types: { bigint: postgres.BigInt } });
  return {
    async query<T>(text: string, params: unknown[] = []) {
      return (await sql.unsafe(text, params as never[])) as unknown as T[];
    },
    async exec(script: string) {
      await sql.unsafe(script);
    },
    async transaction<T>(fn: (tx: Sql) => Promise<T>) {
      return (await sql.begin(async (tx) =>
        fn({
          async query<R>(text: string, params: unknown[] = []) {
            return (await tx.unsafe(text, params as never[])) as unknown as R[];
          },
          async exec(script: string) {
            await tx.unsafe(script);
          },
        }),
      )) as T;
    },
    close: () => sql.end(),
  };
}

export async function createDb(databaseUrl: string | undefined): Promise<Db> {
  return databaseUrl ? createPostgresDb(databaseUrl) : createPgliteDb(process.env.PGLITE_DIR);
}

const MIGRATIONS_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "migrations");

/** Applies pending *.sql migrations in filename order, each in its own transaction. Forward-only. */
export async function migrate(db: Db): Promise<string[]> {
  await db.query(`CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`);
  const applied = new Set((await db.query<{ name: string }>(`SELECT name FROM schema_migrations`)).map((r) => r.name));
  const files = (await readdir(MIGRATIONS_DIR)).filter((f) => f.endsWith(".sql")).sort();
  const ran: string[] = [];
  for (const file of files) {
    if (applied.has(file)) continue;
    const sqlText = await readFile(path.join(MIGRATIONS_DIR, file), "utf8");
    await db.transaction(async (tx) => {
      await tx.exec(sqlText);
      await tx.query(`INSERT INTO schema_migrations (name) VALUES ($1)`, [file]);
    });
    ran.push(file);
  }
  return ran;
}
