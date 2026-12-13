import { config } from "dotenv";
config({ path: ".env.local" });
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { getDb, closeDb } from "../src/db";

// Migrations go through a direct (unpooled) connection when the host provides one (Neon on Vercel does).
const direct = process.env.DATABASE_URL_UNPOOLED || process.env.POSTGRES_URL_NON_POOLING;
if (direct) process.env.DATABASE_URL = direct;

async function main() {
  const hasDb = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (!hasDb && process.argv.includes("--if-configured")) {
    // First deploy before a database is connected: build the site anyway, migrate on the next deploy.
    console.warn("No DATABASE_URL yet: skipping migrations. Connect a database and redeploy.");
    return;
  }
  await migrate(getDb(), { migrationsFolder: "./drizzle" });
  console.log("migrations applied");
  await closeDb();
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
