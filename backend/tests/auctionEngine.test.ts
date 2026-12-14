import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  computeAuctionStatus,
  evaluateBidExtension,
  isInsideTriggerWindow,
  rankActiveQuotes,
} from "../src/domain/auctionEngine.js";
import type { BidRow, ExtensionTriggerType, RfqRow } from "../src/domain/types.js";
import {
  validateCreateRfqInput,
  validateSubmitBidInput,
} from "../src/domain/validation.js";

const MIN = 60_000;
const BASE_NOW = Date.UTC(2026, 11, 14, 17, 55, 0); // 17:55 UTC

function makeRfq(overrides: Partial<RfqRow> = {}): RfqRow {
  return {
    id: "rfq_test",
    reference_id: "RFQ-TEST-001",
    name: "Test Freight RFQ",
    origin_location: "Shanghai",
    destination_location: "Rotterdam",
    cargo_details: "2x 40ft HC",
    currency: "USD",
    british_auction_enabled: 1,
    bid_start_time: BASE_NOW - 55 * MIN,
    original_bid_close_time: BASE_NOW + 5 * MIN, // 18:00
    current_bid_close_time: BASE_NOW + 5 * MIN, // 18:00
    forced_bid_close_time: BASE_NOW + 15 * MIN, // 18:10
    pickup_service_date: "2026-12-20",
    trigger_window_minutes: 10, // 17:50 - 18:00
    extension_duration_minutes: 5,
    extension_trigger_type: "BID_RECEIVED",
    extension_count: 0,
    manual_force_closed: 0,
    created_at: BASE_NOW - 60 * MIN,
    updated_at: BASE_NOW - 60 * MIN,
    ...overrides,
  };
}

function makeBid(
  carrierName: string,
  totalPrice: number,
  submittedAt: number,
  idSuffix: string = carrierName.toLowerCase().replace(/\s+/g, "_")
): BidRow {
  return {
    id: `bid_${idSuffix}_${submittedAt}`,
    rfq_id: "rfq_test",
    carrier_name: carrierName,
    carrier_key: carrierName.trim().toLowerCase(),
    freight_charges: totalPrice - 200,
    origin_charges: 100,
    destination_charges: 100,
    total_price: totalPrice,
    transit_time_days: 14,
    quote_validity_date: "2026-12-30",
    notes: "",
    is_latest_for_carrier: 1,
    rank_at_submission: null,
    was_in_trigger_window: 0,
    triggered_extension: 0,
    submitted_at: submittedAt,
  };
}

describe("RFQ and bid validation", () => {
  it("rejects Forced Bid Close Time <= Bid Close Time", () => {
    const res = validateCreateRfqInput({
      referenceId: "RFQ-100",
      name: "Ocean Freight",
      britishAuctionEnabled: true,
      bidStartTime: BASE_NOW,
      originalBidCloseTime: BASE_NOW + 30 * MIN,
      forcedBidCloseTime: BASE_NOW + 30 * MIN,
      pickupServiceDate: "2026-12-20",
      triggerWindowMinutes: 10,
      extensionDurationMinutes: 5,
      extensionTriggerType: "BID_RECEIVED",
    });
    assert.equal(res.valid, false);
    if (!res.valid) {
      assert.ok(res.errors.forcedBidCloseTime);
    }
  });

  it("rejects Bid Close Time <= Bid Start Time", () => {
    const res = validateCreateRfqInput({
      referenceId: "RFQ-101",
      name: "Air Freight",
      britishAuctionEnabled: true,
      bidStartTime: BASE_NOW,
      originalBidCloseTime: BASE_NOW - 5 * MIN,
      forcedBidCloseTime: BASE_NOW + 10 * MIN,
      pickupServiceDate: "2026-12-20",
    });
    assert.equal(res.valid, false);
    if (!res.valid) {
      assert.ok(res.errors.originalBidCloseTime);
    }
  });

  it("computes rounded total quote price cleanly", () => {
    const res = validateSubmitBidInput(
      {
        carrierName: "Maersk Line",
        freightCharges: 1200.1,
        originCharges: 200.2,
        destinationCharges: 150.05,
        transitTimeDays: 12,
        quoteValidityDate: "2026-12-25",
      },
      BASE_NOW
    );
    assert.equal(res.valid, true);
    if (res.valid) {
      assert.equal(res.data.totalPrice, 1550.35);
    }
  });
});

describe("Auction status lifecycle", () => {
  it("distinguishes UPCOMING, ACTIVE, CLOSED, and FORCE_CLOSED", () => {
    const rfq = makeRfq(); // Start 17:00, Close 18:00, Forced 18:10

    assert.equal(computeAuctionStatus(rfq, rfq.bid_start_time - 1000), "UPCOMING");
    assert.equal(computeAuctionStatus(rfq, BASE_NOW), "ACTIVE");

    // Expired naturally before Forced Close Time -> CLOSED
    assert.equal(
      computeAuctionStatus(rfq, rfq.current_bid_close_time + 1000),
      "CLOSED"
    );

    // Extended up to Forced Close Time and expired -> FORCE_CLOSED
    const extendedToForce = makeRfq({
      current_bid_close_time: rfq.forced_bid_close_time!,
      extension_count: 2,
    });
    assert.equal(
      computeAuctionStatus(extendedToForce, rfq.forced_bid_close_time! - 1000),
      "ACTIVE"
    );
    assert.equal(
      computeAuctionStatus(extendedToForce, rfq.forced_bid_close_time!),
      "FORCE_CLOSED"
    );
  });
});

describe("Supplier ranking and tie-breaking", () => {
  it("breaks exact price ties by earliest submission timestamp", () => {
    const b1 = makeBid("Carrier A", 1000, BASE_NOW - 10 * MIN);
    const b2 = makeBid("Carrier B", 1000, BASE_NOW - 5 * MIN);
    const b3 = makeBid("Carrier C", 950, BASE_NOW - 2 * MIN);

    const ranked = rankActiveQuotes([b2, b1, b3]);
    assert.deepEqual(
      ranked.map((r) => [r.rank, r.carrierName, r.totalPrice]),
      [
        [1, "Carrier C", 950],
        [2, "Carrier A", 1000],
        [3, "Carrier B", 1000],
      ]
    );
  });
});

describe("Extension triggers and forced close cap", () => {
  it("does NOT extend outside Trigger Window (X)", () => {
    const rfq = makeRfq({ extension_trigger_type: "BID_RECEIVED" });
    const outsideTime = rfq.current_bid_close_time - 11 * MIN; // 17:49 < 17:50
    assert.equal(isInsideTriggerWindow(rfq, outsideTime), false);

    const evalRes = evaluateBidExtension({
      rfq,
      beforeActiveBids: [makeBid("Carrier A", 2000, outsideTime - 5 * MIN)],
      newBid: makeBid("Carrier B", 1800, outsideTime),
      submittedAtMs: outsideTime,
    });

    assert.equal(evalRes.inTriggerWindow, false);
    assert.equal(evalRes.shouldExtend, false);
    assert.equal(evalRes.newCloseTime, rfq.current_bid_close_time);
  });

  it("extends on any bid received inside trigger window", () => {
    const rfq = makeRfq({ extension_trigger_type: "BID_RECEIVED" });
    const bidTime = BASE_NOW; // 17:55 (within 17:50-18:00)

    const evalRes = evaluateBidExtension({
      rfq,
      beforeActiveBids: [makeBid("Carrier A", 1000, BASE_NOW - 20 * MIN)],
      newBid: makeBid("Carrier B", 1200, bidTime), // Higher than L1, still valid!
      submittedAtMs: bidTime,
    });

    assert.equal(evalRes.inTriggerWindow, true);
    assert.equal(evalRes.shouldExtend, true);
    assert.equal(evalRes.newCloseTime, rfq.current_bid_close_time + 5 * MIN);
    assert.equal(evalRes.extensionEventType, "TIME_EXTENDED");
  });

  it("extends on rank change and skips when ranks remain same", () => {
    const rfq = makeRfq({ extension_trigger_type: "ANY_RANK_CHANGE" });
    const before = [
      makeBid("Carrier A", 1000, BASE_NOW - 20 * MIN),
      makeBid("Carrier B", 1100, BASE_NOW - 18 * MIN),
      makeBid("Carrier C", 1300, BASE_NOW - 16 * MIN),
    ];

    // Carrier C bids 1200: still L3 (1000, 1100, 1200) -> no rank change -> no extension
    const sameRank = evaluateBidExtension({
      rfq,
      beforeActiveBids: before,
      newBid: makeBid("Carrier C", 1200, BASE_NOW),
      submittedAtMs: BASE_NOW,
    });
    assert.equal(sameRank.anyRankChanged, false);
    assert.equal(sameRank.shouldExtend, false);
    assert.equal(sameRank.extensionEventType, "EXTENSION_SKIPPED");

    // Carrier C bids 1050: climbs L3 -> L2 (L1 remains Carrier A) -> extends!
    const rankChanged = evaluateBidExtension({
      rfq,
      beforeActiveBids: before,
      newBid: makeBid("Carrier C", 1050, BASE_NOW),
      submittedAtMs: BASE_NOW,
    });
    assert.equal(rankChanged.anyRankChanged, true);
    assert.equal(rankChanged.l1Changed, false);
    assert.equal(rankChanged.shouldExtend, true);
    assert.equal(rankChanged.bidRankAfter, 2);
  });

  it("extends only when L1 lowest bidder changes", () => {
    const rfq = makeRfq({ extension_trigger_type: "L1_RANK_CHANGE" });
    const before = [
      makeBid("Carrier A", 1000, BASE_NOW - 20 * MIN),
      makeBid("Carrier B", 1200, BASE_NOW - 18 * MIN),
      makeBid("Carrier C", 1300, BASE_NOW - 16 * MIN),
    ];

    // Carrier C underbids Carrier B (1050) -> climbs L3 -> L2, but L1 is still Carrier A -> NO extension!
    const l2ChangeOnly = evaluateBidExtension({
      rfq,
      beforeActiveBids: before,
      newBid: makeBid("Carrier C", 1050, BASE_NOW),
      submittedAtMs: BASE_NOW,
    });
    assert.equal(l2ChangeOnly.anyRankChanged, true);
    assert.equal(l2ChangeOnly.l1Changed, false);
    assert.equal(l2ChangeOnly.shouldExtend, false);
    assert.equal(l2ChangeOnly.extensionEventType, "EXTENSION_SKIPPED");

    // Carrier A lowers own price (980) -> L1 is still Carrier A -> NO extension!
    const l1SelfImprove = evaluateBidExtension({
      rfq,
      beforeActiveBids: before,
      newBid: makeBid("Carrier A", 980, BASE_NOW),
      submittedAtMs: BASE_NOW,
    });
    assert.equal(l1SelfImprove.l1Changed, false);
    assert.equal(l1SelfImprove.shouldExtend, false);

    // Carrier C underbids L1 (950) -> L1 changes from Carrier A -> Carrier C -> EXTENDS!
    const newL1 = evaluateBidExtension({
      rfq,
      beforeActiveBids: before,
      newBid: makeBid("Carrier C", 950, BASE_NOW),
      submittedAtMs: BASE_NOW,
    });
    assert.equal(newL1.l1Changed, true);
    assert.equal(newL1.shouldExtend, true);
    assert.equal(newL1.newCloseTime, rfq.current_bid_close_time + 5 * MIN);
  });

  it("strictly caps extensions at Forced Bid Close Time and blocks further extensions at ceiling", () => {
    // Current close is 2 min before forced close, extension duration is 5 min
    const closeAt = BASE_NOW + 3 * MIN;
    const forcedAt = BASE_NOW + 5 * MIN;
    const rfq = makeRfq({
      current_bid_close_time: closeAt,
      forced_bid_close_time: forcedAt,
      extension_duration_minutes: 5,
      extension_trigger_type: "BID_RECEIVED" as ExtensionTriggerType,
    });

    const capped = evaluateBidExtension({
      rfq,
      beforeActiveBids: [makeBid("Carrier A", 1000, BASE_NOW - 10 * MIN)],
      newBid: makeBid("Carrier B", 950, BASE_NOW),
      submittedAtMs: BASE_NOW,
    });

    assert.equal(capped.shouldExtend, true);
    assert.equal(capped.cappedByForcedClose, true);
    assert.equal(capped.newCloseTime, forcedAt); // Only +2m added, never exceeds forcedAt
    assert.equal(capped.addedMinutes, 2);
    assert.equal(capped.extensionEventType, "EXTENSION_CAPPED");

    // Next bid when current_bid_close_time === forced_bid_close_time -> blocked!
    const atCeilingRfq = makeRfq({
      current_bid_close_time: forcedAt,
      forced_bid_close_time: forcedAt,
      extension_duration_minutes: 5,
      extension_trigger_type: "BID_RECEIVED",
    });

    const blocked = evaluateBidExtension({
      rfq: atCeilingRfq,
      beforeActiveBids: [makeBid("Carrier B", 950, BASE_NOW)],
      newBid: makeBid("Carrier A", 900, BASE_NOW + 1 * MIN),
      submittedAtMs: BASE_NOW + 1 * MIN,
    });

    assert.equal(blocked.shouldExtend, false);
    assert.equal(blocked.blockedByForcedClose, true);
    assert.equal(blocked.newCloseTime, forcedAt);
    assert.equal(blocked.extensionEventType, "EXTENSION_CAPPED");
  });
});
