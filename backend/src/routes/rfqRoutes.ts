import { Router } from "express";
import type { DatabaseSync } from "node:sqlite";
import { seedDatabase } from "../db/seed.js";
import type { AuctionEventBus } from "../services/eventBus.js";
import { RfqService } from "../services/rfqService.js";

export function createRfqRouter(
  db: DatabaseSync,
  eventBus: AuctionEventBus,
  getNow: () => number = () => Date.now()
): Router {
  const router = Router();
  const service = new RfqService(db, eventBus);

  router.get("/health", (_req, res) => {
    res.json({ ok: true, serverTime: getNow() });
  });

  router.get("/events", (req, res) => {
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders?.();

    eventBus.addClient(res);
    res.write(
      `event: connected\ndata: ${JSON.stringify({
        type: "connected",
        timestamp: getNow(),
      })}\n\n`
    );

    const keepAlive = setInterval(() => {
      try {
        res.write(`: keepalive ${Date.now()}\n\n`);
      } catch {
        clearInterval(keepAlive);
      }
    }, 20_000);
    keepAlive.unref?.();

    req.on("close", () => {
      clearInterval(keepAlive);
    });
  });

  router.get("/rfqs", (req, res) => {
    const typeParam = String(req.query.type ?? "all").toLowerCase();
    const type =
      typeParam === "british" || typeParam === "standard" ? typeParam : "all";
    const status = req.query.status ? String(req.query.status) : "ALL";
    const q = req.query.q ? String(req.query.q) : "";

    const data = service.listRfqs({ type, status, q }, getNow());
    res.json(data);
  });

  router.post("/rfqs", (req, res) => {
    const created = service.createRfq(req.body ?? {}, getNow());
    res.status(201).json({ rfq: created, serverTime: getNow() });
  });

  router.get("/rfqs/:id", (req, res) => {
    const detail = service.getRfqDetail(req.params.id, getNow());
    res.json(detail);
  });

  router.post("/rfqs/:id/bids", (req, res) => {
    const result = service.submitBid(req.params.id, req.body ?? {}, getNow());
    res.status(201).json(result);
  });

  router.post("/rfqs/:id/force-close", (req, res) => {
    const actorName =
      typeof req.body?.actorName === "string" && req.body.actorName.trim()
        ? req.body.actorName.trim()
        : "Buyer";
    const reason =
      typeof req.body?.reason === "string" && req.body.reason.trim()
        ? req.body.reason.trim()
        : "Manually force-closed by Buyer prior to scheduled close.";
    const detail = service.forceCloseRfq(
      req.params.id,
      actorName,
      reason,
      getNow()
    );
    res.json(detail);
  });

  router.post("/demo/reset", (_req, res) => {
    const now = getNow();
    const result = seedDatabase(db, { forceReset: true, nowMs: now });
    eventBus.emit({
      type: "demo_reset",
      timestamp: now,
      data: { count: result.count },
    });
    res.json({
      ok: true,
      count: result.count,
      serverTime: now,
    });
  });

  return router;
}
