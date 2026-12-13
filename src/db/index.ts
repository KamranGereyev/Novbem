import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

export type DB = NodePgDatabase<typeof schema>;

const globalForDb = globalThis as unknown as { __pool?: Pool; __db?: DB };

function create(): DB {
  // POSTGRES_URL: name used by some hosting integrations (e.g. Vercel storage).
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  // Serverless hosts start many small instances, so each keeps only a few connections.
  const pool = new Pool({ connectionString: url, max: process.env.VERCEL ? 3 : 10 });
  globalForDb.__pool = pool;
  return drizzle(pool, { schema });
}

/** Lazily created so tests can set DATABASE_URL first. Reused across hot reloads in dev. */
export function getDb(): DB {
  if (!globalForDb.__db) globalForDb.__db = create();
  return globalForDb.__db;
}

export async function closeDb() {
  await globalForDb.__pool?.end();
  globalForDb.__pool = undefined;
  globalForDb.__db = undefined;
}

export { schema };
