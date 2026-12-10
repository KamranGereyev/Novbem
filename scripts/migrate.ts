import { config } from "dotenv";
config({ path: ".env.local" });
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { getDb, closeDb } from "../src/db";

async function main() {
  await migrate(getDb(), { migrationsFolder: "./drizzle" });
  console.log("migrations applied");
  await closeDb();
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
