import assert from "node:assert/strict";
import { IncomingMessage, ServerResponse } from "node:http";
import { Socket } from "node:net";
import { PassThrough } from "node:stream";
import { afterEach, beforeEach, describe, it } from "node:test";
import type { Express } from "express";
import { createApp } from "../src/app.js";
import { createDatabase } from "../src/db/connection.js";
import { initSchema } from "../src/db/schema.js";
import { seedDatabase } from "../src/db/seed.js";

const MIN = 60_000;

async function injectRequest(
  app: Express,
  method: string,
  url: string,
  body?: unknown
): Promise<{ status: number; json: any }> {
  return new Promise((resolve, reject) => {
    const socket = new Socket();
    const req = new IncomingMessage(socket);
    req.method = method;
    req.url = url;
    req.headers = {
      host: "localhost",
      "content-type": "application/json",
    };

    const payload = body !== undefined ? JSON.stringify(body) : "";
    if (payload) {
      req.headers["content-length"] = Buffer.byteLength(payload).toString();
    }

    const res = new ServerResponse(req);
    const chunks: Buffer[] = [];
    const sink = new PassThrough();
    sink.on("data", (chunk: Buffer) => chunks.push(chunk));
    res.assignSocket(sink as unknown as Socket);

    const origEnd = res.end.bind(res);
    res.end = ((...args: any[]) => {
      const result = origEnd(...args);
      const raw = Buffer.concat(chunks).toString("utf8");
      const sepIndex = raw.indexOf("\r\n\r\n");
      const bodyStr = sepIndex >= 0 ? raw.slice(sepIndex + 4) : raw;
      try {
        resolve({
          status: res.statusCode,
          json: bodyStr ? JSON.parse(bodyStr) : null,
        });
      } catch (err) {
        reject(err);
      }
      return result;
    }) as any;

    app(req, res);

    if (payload) {
      req.push(payload);
    }
    req.push(null);
  });
}

describe("British Auction RFQ API Integration", () => {
  let fakeNow = Date.UTC(2026, 11, 14, 18, 0, 0);
  let db: ReturnType<typeof createDatabase>;
  let app: Express;

  beforeEach(() => {
    fakeNow = Date.UTC(2026, 11, 14, 18, 0, 0);
    db = createDatabase(":memory:");
    initSchema(db);
    seedDatabase(db, { forceReset: true, nowMs: fakeNow });

    const created = createApp({
      db,
      getNow: () => fakeNow,
      serveStaticFrontend: false,
    });
    app = created.app;
  });

  afterEach(() => {
    db.close();
  });

  it("lists seeded RFQs with success metrics", async () => {
    const res = await injectRequest(app, "GET", "/api/rfqs");
    assert.equal(res.status, 200);
    assert.equal(res.json.rfqs.length, 6);
    assert.equal(res.json.metrics.britishAuctionCount, 5);
    assert.ok(
      res.json.metrics.avgBidsPerBritishAuction >
        res.json.metrics.avgBidsPerStandardRfq
    );
  });

  it("validates Forced Bid Close Time > Bid Close Time on POST /api/rfqs", async () => {
    const res = await injectRequest(app, "POST", "/api/rfqs", {
      referenceId: "RFQ-INVALID-1",
      name: "Invalid Close Order",
      britishAuctionEnabled: true,
      bidStartTime: fakeNow,
      originalBidCloseTime: fakeNow + 20 * MIN,
      forcedBidCloseTime: fakeNow + 15 * MIN,
      pickupServiceDate: "2026-12-22",
      triggerWindowMinutes: 5,
      extensionDurationMinutes: 3,
      extensionTriggerType: "BID_RECEIVED",
    });

    assert.equal(res.status, 400);
    assert.equal(res.json.error.code, "VALIDATION_ERROR");
  });

  it("rejects duplicate Reference ID with 409 Conflict", async () => {
    const res = await injectRequest(app, "POST", "/api/rfqs", {
      referenceId: "RFQ-2026-8401",
      name: "Duplicate Reference Test",
      britishAuctionEnabled: true,
      bidStartTime: fakeNow,
      originalBidCloseTime: fakeNow + 20 * MIN,
      forcedBidCloseTime: fakeNow + 30 * MIN,
      pickupServiceDate: "2026-12-22",
      triggerWindowMinutes: 5,
      extensionDurationMinutes: 3,
      extensionTriggerType: "BID_RECEIVED",
    });

    assert.equal(res.status, 409);
    assert.equal(res.json.error.code, "DUPLICATE_REFERENCE_ID");
  });

  it("runs complete end-to-end British Auction lifecycle: create -> bid -> extend -> cap -> force close", async () => {
    // 1. Create an active auction closing in 10m, forced close in 18m, X=5m, Y=5m, L1_RANK_CHANGE
    const createRes = await injectRequest(app, "POST", "/api/rfqs", {
      referenceId: "RFQ-E2E-900",
      name: "E2E Trans-Atlantic Route",
      originLocation: "Rotterdam",
      destinationLocation: "Newark",
      cargoDetails: "3x 40ft Containers",
      currency: "USD",
      britishAuctionEnabled: true,
      bidStartTime: fakeNow - 5 * MIN,
      originalBidCloseTime: fakeNow + 10 * MIN,
      forcedBidCloseTime: fakeNow + 18 * MIN,
      pickupServiceDate: "2026-12-24",
      triggerWindowMinutes: 5,
      extensionDurationMinutes: 5,
      extensionTriggerType: "L1_RANK_CHANGE",
    });
    assert.equal(createRes.status, 201);
    const rfq = createRes.json.rfq;
    assert.equal(rfq.status, "ACTIVE");

    // 2. Outside trigger window: Maersk bids $5,000
    const bid1 = await injectRequest(app, "POST", `/api/rfqs/${rfq.id}/bids`, {
      carrierName: "Maersk",
      freightCharges: 4400,
      originCharges: 300,
      destinationCharges: 300,
      transitTimeDays: 12,
      quoteValidityDate: "2026-12-30",
    });
    assert.equal(bid1.status, 201);
    assert.equal(bid1.json.extensionEvaluation.shouldExtend, false);

    // 3. Same carrier tries to raise price -> rejected
    const higherBid = await injectRequest(
      app,
      "POST",
      `/api/rfqs/${rfq.id}/bids`,
      {
        carrierName: "maersk",
        freightCharges: 4600,
        originCharges: 300,
        destinationCharges: 300,
        transitTimeDays: 12,
        quoteValidityDate: "2026-12-30",
      }
    );
    assert.equal(higherBid.status, 400);
    assert.equal(higherBid.json.error.code, "PRICE_NOT_LOWERED");

    // 4. Advance clock into trigger window (+7m, 3m before +10m close)
    fakeNow += 7 * MIN;

    // MSC submits $5,200 (L2, does NOT change L1) -> no extension under L1_RANK_CHANGE
    const bid2 = await injectRequest(app, "POST", `/api/rfqs/${rfq.id}/bids`, {
      carrierName: "MSC",
      freightCharges: 4600,
      originCharges: 300,
      destinationCharges: 300,
      transitTimeDays: 13,
      quoteValidityDate: "2026-12-30",
    });
    assert.equal(bid2.status, 201);
    assert.equal(bid2.json.extensionEvaluation.inTriggerWindow, true);
    assert.equal(bid2.json.extensionEvaluation.shouldExtend, false);
    assert.equal(
      bid2.json.extensionEvaluation.extensionEventType,
      "EXTENSION_SKIPPED"
    );

    // 5. MSC lowers to $4,700 -> becomes L1! Extends close from +10m to +15m
    fakeNow += 1 * MIN;
    const bid3 = await injectRequest(app, "POST", `/api/rfqs/${rfq.id}/bids`, {
      carrierName: "MSC",
      freightCharges: 4100,
      originCharges: 300,
      destinationCharges: 300,
      transitTimeDays: 13,
      quoteValidityDate: "2026-12-30",
    });
    assert.equal(bid3.status, 201);
    assert.equal(bid3.json.extensionEvaluation.shouldExtend, true);
    assert.equal(bid3.json.detail.rfq.extensionCount, 1);
    assert.equal(
      bid3.json.detail.rfq.currentBidCloseTime,
      rfq.originalBidCloseTime + 5 * MIN
    );
    assert.equal(bid3.json.detail.leaderboard.length, 2);
    assert.equal(bid3.json.detail.leaderboard[0].carrierName, "MSC");
    assert.equal(bid3.json.detail.leaderboard[0].rankLabel, "L1");
    assert.equal(bid3.json.detail.leaderboard[1].carrierName, "Maersk");
    assert.equal(bid3.json.detail.leaderboard[1].rankLabel, "L2");

    // 6. Advance into extended trigger window (+12m) and Maersk beats L1 ($4,500) -> capped at +18m (Forced Close!)
    fakeNow += 4 * MIN;
    const bid4 = await injectRequest(app, "POST", `/api/rfqs/${rfq.id}/bids`, {
      carrierName: "Maersk",
      freightCharges: 3900,
      originCharges: 300,
      destinationCharges: 300,
      transitTimeDays: 12,
      quoteValidityDate: "2026-12-30",
    });
    assert.equal(bid4.status, 201);
    assert.equal(bid4.json.extensionEvaluation.shouldExtend, true);
    assert.equal(bid4.json.extensionEvaluation.cappedByForcedClose, true);
    assert.equal(bid4.json.extensionEvaluation.addedMinutes, 3);
    assert.equal(
      bid4.json.detail.rfq.currentBidCloseTime,
      rfq.forcedBidCloseTime
    );

    // 7. Advance past Forced Close -> status becomes FORCE_CLOSED and late bids are rejected!
    fakeNow += 7 * MIN;
    const detailAfterClose = await injectRequest(
      app,
      "GET",
      `/api/rfqs/${rfq.id}`
    );
    assert.equal(detailAfterClose.status, 200);
    assert.equal(detailAfterClose.json.rfq.status, "FORCE_CLOSED");
    assert.ok(
      detailAfterClose.json.activityLogs.some(
        (log: { eventType: string }) =>
          log.eventType === "AUCTION_FORCE_CLOSED"
      )
    );

    const lateBid = await injectRequest(
      app,
      "POST",
      `/api/rfqs/${rfq.id}/bids`,
      {
        carrierName: "MSC",
        freightCharges: 3700,
        originCharges: 300,
        destinationCharges: 300,
        transitTimeDays: 13,
        quoteValidityDate: "2026-12-30",
      }
    );
    assert.equal(lateBid.status, 400);
    assert.equal(lateBid.json.error.code, "AUCTION_CLOSED");
  });
});
