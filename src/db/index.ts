import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

export type DB = NodePgDatabase<typeof schema>;

const globalForDb = globalThis as unknown as { __pool?: Pool; __db?: DB };

function create(): DB {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const pool = new Pool({ connectionString: url, max: 10 });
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
