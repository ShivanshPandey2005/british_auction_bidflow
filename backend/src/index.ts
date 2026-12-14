import path from "node:path";
import { createApp } from "./app.js";
import { createDatabase } from "./db/connection.js";
import { initSchema } from "./db/schema.js";
import { seedDatabase } from "./db/seed.js";

const PORT = Number(process.env.PORT ?? 4000);
const DB_PATH =
  process.env.DB_PATH ??
  path.resolve(import.meta.dirname, "../../data/british_auction.db");

const db = createDatabase(DB_PATH);
initSchema(db);
const seedResult = seedDatabase(db);

const { app, service } = createApp({
  db,
  serveStaticFrontend: true,
});

// Background lifecycle reconciliation so live browser dashboards receive
// real-time SSE status transitions the instant an auction closes or force-closes.
const reconcileTimer = setInterval(() => {
  try {
    service.reconcileExpiredAuctions(Date.now());
  } catch (err) {
    console.error("Lifecycle reconciliation error:", err);
  }
}, 2_000);
reconcileTimer.unref?.();

const server = app.listen(PORT, () => {
  console.log(
    `[British Auction RFQ API] listening on http://localhost:${PORT} (DB: ${DB_PATH}, seeded: ${seedResult.seeded}, total RFQs: ${seedResult.count})`
  );
});

function shutdown() {
  clearInterval(reconcileTimer);
  server.close(() => {
    db.close();
    process.exit(0);
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
