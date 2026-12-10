import { config } from "dotenv";
config({ path: ".env.local" });
import { getDb, closeDb } from "../src/db";
import { processDueNotifications } from "../src/lib/notifications/outbox";

processDueNotifications(getDb())
  .then((r) => console.log(r))
  .finally(() => closeDb());
