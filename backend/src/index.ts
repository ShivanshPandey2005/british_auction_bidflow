const [major, minor] = process.versions.node.split(".").map(Number);

if (major < 22 || (major === 22 && minor < 5)) {
  console.error(
    `Error: Node.js >= 22.5.0 is required (found v${process.versions.node}) because this app uses the built-in node:sqlite module. Run "nvm use" or upgrade Node.js.`
  );
  process.exit(1);
}

const path = await import("node:path");
let createApp, createDatabase, initSchema, seedDatabase;
try {
  ({ createApp } = await import("./app.js"));
  ({ createDatabase } = await import("./db/connection.js"));
  ({ initSchema } = await import("./db/schema.js"));
  ({ seedDatabase } = await import("./db/seed.js"));
} catch (err) {
  const code = (err as { code?: string })?.code;
  if (code === "ERR_UNKNOWN_BUILTIN_MODULE") {
    console.error(
      `Error: node:sqlite requires --experimental-sqlite on Node v${process.versions.node}. Run via "npm start" or pass --experimental-sqlite (unflagged in Node >= 22.13).`
    );
    process.exit(1);
  }
  throw err;
}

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
