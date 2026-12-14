import crypto from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { runInTransaction } from "./connection.js";
import type { ExtensionTriggerType } from "../domain/types.js";
import { normalizeCarrierKey, roundCurrency } from "../domain/validation.js";

function id(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
}

function addDaysIso(baseMs: number, days: number): string {
  const dt = new Date(baseMs + days * 24 * 60 * 60 * 1000);
  return dt.toISOString().slice(0, 10);
}

interface SeedBidSpec {
  carrierName: string;
  freight: number;
  origin: number;
  dest: number;
  transitDays: number;
  validityDaysAhead: number;
  submittedAt: number;
  rankAtSubmission: number;
  inTriggerWindow: boolean;
  triggeredExtension: boolean;
  notes?: string;
}

interface SeedRfqSpec {
  id: string;
  referenceId: string;
  name: string;
  originLocation: string;
  destinationLocation: string;
  cargoDetails: string;
  britishAuctionEnabled: boolean;
  bidStartTime: number;
  originalBidCloseTime: number;
  currentBidCloseTime: number;
  forcedBidCloseTime: number | null;
  pickupDaysAhead: number;
  triggerWindowMinutes: number;
  extensionDurationMinutes: number;
  extensionTriggerType: ExtensionTriggerType;
  extensionCount: number;
  manualForceClosed?: boolean;
  createdAt: number;
  bids: SeedBidSpec[];
  extraLogs: Array<{
    eventType:
      | "TIME_EXTENDED"
      | "EXTENSION_CAPPED"
      | "EXTENSION_SKIPPED"
      | "AUCTION_CLOSED"
      | "AUCTION_FORCE_CLOSED";
    actorName: string;
    summary: string;
    reason: string;
    previousCloseTime: number | null;
    newCloseTime: number | null;
    extensionMinutes: number | null;
    createdAt: number;
    bidIndex?: number;
  }>;
}

export function seedDatabase(
  db: DatabaseSync,
  options: { forceReset?: boolean; nowMs?: number } = {}
): { seeded: boolean; count: number } {
  const nowMs = options.nowMs ?? Date.now();
  const min = 60_000;

  if (!options.forceReset) {
    const row = db
      .prepare("SELECT COUNT(*) as cnt FROM rfqs")
      .get() as unknown as { cnt: number };
    if (row.cnt > 0) {
      return { seeded: false, count: row.cnt };
    }
  }

  const specs: SeedRfqSpec[] = [
    // 1. Active auction currently inside its trigger window
    {
      id: "rfq_demo_trigger_live",
      referenceId: "RFQ-2026-8401",
      name: "Pacific Ocean Freight: Shanghai (SHA) → Los Angeles (LAX)",
      originLocation: "Shanghai Port, CN",
      destinationLocation: "Los Angeles, US",
      cargoDetails: "4× 40ft HC Containers — Consumer Electronics (48 MT)",
      britishAuctionEnabled: true,
      bidStartTime: nowMs - 25 * min,
      originalBidCloseTime: nowMs + 4 * min,
      currentBidCloseTime: nowMs + 4 * min,
      forcedBidCloseTime: nowMs + 16 * min,
      pickupDaysAhead: 6,
      triggerWindowMinutes: 5,
      extensionDurationMinutes: 3,
      extensionTriggerType: "L1_RANK_CHANGE",
      extensionCount: 0,
      createdAt: nowMs - 30 * min,
      bids: [
        {
          carrierName: "Maersk Line",
          freight: 4100,
          origin: 380,
          dest: 370,
          transitDays: 16,
          validityDaysAhead: 20,
          submittedAt: nowMs - 22 * min,
          rankAtSubmission: 1,
          inTriggerWindow: false,
          triggeredExtension: false,
          notes: "Direct trans-Pacific sailing, guaranteed equipment.",
        },
        {
          carrierName: "Hapag-Lloyd",
          freight: 4050,
          origin: 370,
          dest: 370,
          transitDays: 17,
          validityDaysAhead: 21,
          submittedAt: nowMs - 18 * min,
          rankAtSubmission: 1,
          inTriggerWindow: false,
          triggeredExtension: false,
        },
        {
          carrierName: "CMA CGM",
          freight: 3960,
          origin: 360,
          dest: 360,
          transitDays: 15,
          validityDaysAhead: 20,
          submittedAt: nowMs - 14 * min,
          rankAtSubmission: 1,
          inTriggerWindow: false,
          triggeredExtension: false,
          notes: "Priority berth discharge at LAX Pier 300.",
        },
        {
          carrierName: "Hapag-Lloyd",
          freight: 3890,
          origin: 350,
          dest: 350,
          transitDays: 17,
          validityDaysAhead: 21,
          submittedAt: nowMs - 10 * min,
          rankAtSubmission: 1,
          inTriggerWindow: false,
          triggeredExtension: false,
        },
        {
          carrierName: "Maersk Line",
          freight: 3830,
          origin: 345,
          dest: 345,
          transitDays: 16,
          validityDaysAhead: 20,
          submittedAt: nowMs - 6 * min,
          rankAtSubmission: 1,
          inTriggerWindow: false,
          triggeredExtension: false,
          notes: "Revised spot contract quote.",
        },
      ],
      extraLogs: [],
    },

    // 2. Active auction already extended twice (ANY_RANK_CHANGE)
    {
      id: "rfq_demo_extended_live",
      referenceId: "RFQ-2026-8402",
      name: "Air Charter Priority: Frankfurt (FRA) → Singapore (SIN)",
      originLocation: "Frankfurt Airport, DE",
      destinationLocation: "Changi Airfreight, SG",
      cargoDetails: "18 MT Temperature-Controlled Biopharma (2–8°C)",
      britishAuctionEnabled: true,
      bidStartTime: nowMs - 40 * min,
      originalBidCloseTime: nowMs - 4 * min,
      currentBidCloseTime: nowMs + 6 * min,
      forcedBidCloseTime: nowMs + 14 * min,
      pickupDaysAhead: 3,
      triggerWindowMinutes: 10,
      extensionDurationMinutes: 5,
      extensionTriggerType: "ANY_RANK_CHANGE",
      extensionCount: 2,
      createdAt: nowMs - 45 * min,
      bids: [
        {
          carrierName: "Lufthansa Cargo",
          freight: 14200,
          origin: 950,
          dest: 850,
          transitDays: 2,
          validityDaysAhead: 14,
          submittedAt: nowMs - 34 * min,
          rankAtSubmission: 1,
          inTriggerWindow: false,
          triggeredExtension: false,
        },
        {
          carrierName: "DHL Global Forwarding",
          freight: 13800,
          origin: 900,
          dest: 800,
          transitDays: 2,
          validityDaysAhead: 14,
          submittedAt: nowMs - 26 * min,
          rankAtSubmission: 1,
          inTriggerWindow: false,
          triggeredExtension: false,
        },
        {
          carrierName: "Kuehne+Nagel",
          freight: 14100,
          origin: 850,
          dest: 850,
          transitDays: 3,
          validityDaysAhead: 15,
          submittedAt: nowMs - 20 * min,
          rankAtSubmission: 2,
          inTriggerWindow: false,
          triggeredExtension: false,
        },
        {
          carrierName: "Lufthansa Cargo",
          freight: 13300,
          origin: 850,
          dest: 750,
          transitDays: 2,
          validityDaysAhead: 14,
          submittedAt: nowMs - 8 * min,
          rankAtSubmission: 1,
          inTriggerWindow: true,
          triggeredExtension: true,
          notes: "Cold-chain active Envirotainer included.",
        },
        {
          carrierName: "Kuehne+Nagel",
          freight: 13450,
          origin: 820,
          dest: 780,
          transitDays: 2,
          validityDaysAhead: 15,
          submittedAt: nowMs - 3 * min,
          rankAtSubmission: 2,
          inTriggerWindow: true,
          triggeredExtension: true,
        },
      ],
      extraLogs: [
        {
          eventType: "TIME_EXTENDED",
          actorName: "Auction Engine",
          summary: "Bid Close Time extended by 5 min",
          reason:
            "Lufthansa Cargo improved rank from L3 to L1 (USD 14,900) within the 10m trigger window. Extended Bid Close Time by 5m.",
          previousCloseTime: nowMs - 4 * min,
          newCloseTime: nowMs + 1 * min,
          extensionMinutes: 5,
          createdAt: nowMs - 8 * min + 1,
          bidIndex: 3,
        },
        {
          eventType: "TIME_EXTENDED",
          actorName: "Auction Engine",
          summary: "Bid Close Time extended by 5 min",
          reason:
            "Kuehne+Nagel improved rank from L3 to L2 (USD 15,050) within the 10m trigger window. Extended Bid Close Time by 5m.",
          previousCloseTime: nowMs + 1 * min,
          newCloseTime: nowMs + 6 * min,
          extensionMinutes: 5,
          createdAt: nowMs - 3 * min + 1,
          bidIndex: 4,
        },
      ],
    },

    // 3. Active auction in open bidding (BID_RECEIVED)
    {
      id: "rfq_demo_open_road",
      referenceId: "RFQ-2026-8403",
      name: "FTL Cross-Border Road Freight: Monterrey (MTY) → Dallas (DFW)",
      originLocation: "Monterrey, MX",
      destinationLocation: "Dallas, US",
      cargoDetails: "6× 53ft Dry Van Trailers — Automotive Stamping Parts",
      britishAuctionEnabled: true,
      bidStartTime: nowMs - 15 * min,
      originalBidCloseTime: nowMs + 42 * min,
      currentBidCloseTime: nowMs + 42 * min,
      forcedBidCloseTime: nowMs + 72 * min,
      pickupDaysAhead: 5,
      triggerWindowMinutes: 10,
      extensionDurationMinutes: 5,
      extensionTriggerType: "BID_RECEIVED",
      extensionCount: 0,
      createdAt: nowMs - 20 * min,
      bids: [
        {
          carrierName: "Werner Logistics",
          freight: 6200,
          origin: 450,
          dest: 350,
          transitDays: 3,
          validityDaysAhead: 18,
          submittedAt: nowMs - 12 * min,
          rankAtSubmission: 1,
          inTriggerWindow: false,
          triggeredExtension: false,
        },
        {
          carrierName: "Schneider National",
          freight: 5950,
          origin: 420,
          dest: 330,
          transitDays: 3,
          validityDaysAhead: 18,
          submittedAt: nowMs - 7 * min,
          rankAtSubmission: 1,
          inTriggerWindow: false,
          triggeredExtension: false,
        },
        {
          carrierName: "J.B. Hunt Transport",
          freight: 6050,
          origin: 400,
          dest: 350,
          transitDays: 4,
          validityDaysAhead: 20,
          submittedAt: nowMs - 4 * min,
          rankAtSubmission: 2,
          inTriggerWindow: false,
          triggeredExtension: false,
        },
      ],
      extraLogs: [],
    },

    // 4. Naturally closed auction (before forced close time)
    {
      id: "rfq_demo_closed_natural",
      referenceId: "RFQ-2026-8404",
      name: "European Rail-Sea Multimodal: Hamburg (HAM) → Rotterdam (RTM)",
      originLocation: "Hamburg, DE",
      destinationLocation: "Rotterdam, NL",
      cargoDetails: "10× 20ft Standard — Industrial Precision Machinery",
      britishAuctionEnabled: true,
      bidStartTime: nowMs - 110 * min,
      originalBidCloseTime: nowMs - 25 * min,
      currentBidCloseTime: nowMs - 20 * min,
      forcedBidCloseTime: nowMs - 5 * min,
      pickupDaysAhead: 8,
      triggerWindowMinutes: 10,
      extensionDurationMinutes: 5,
      extensionTriggerType: "BID_RECEIVED",
      extensionCount: 1,
      createdAt: nowMs - 120 * min,
      bids: [
        {
          carrierName: "DB Schenker",
          freight: 2450,
          origin: 260,
          dest: 240,
          transitDays: 4,
          validityDaysAhead: 25,
          submittedAt: nowMs - 95 * min,
          rankAtSubmission: 1,
          inTriggerWindow: false,
          triggeredExtension: false,
        },
        {
          carrierName: "DSV Global",
          freight: 2300,
          origin: 250,
          dest: 230,
          transitDays: 4,
          validityDaysAhead: 25,
          submittedAt: nowMs - 70 * min,
          rankAtSubmission: 1,
          inTriggerWindow: false,
          triggeredExtension: false,
        },
        {
          carrierName: "CEVA Logistics",
          freight: 2220,
          origin: 230,
          dest: 210,
          transitDays: 5,
          validityDaysAhead: 22,
          submittedAt: nowMs - 50 * min,
          rankAtSubmission: 1,
          inTriggerWindow: false,
          triggeredExtension: false,
        },
        {
          carrierName: "DB Schenker",
          freight: 2100,
          origin: 210,
          dest: 200,
          transitDays: 4,
          validityDaysAhead: 25,
          submittedAt: nowMs - 30 * min,
          rankAtSubmission: 1,
          inTriggerWindow: true,
          triggeredExtension: true,
        },
        {
          carrierName: "DSV Global",
          freight: 1990,
          origin: 200,
          dest: 190,
          transitDays: 4,
          validityDaysAhead: 25,
          submittedAt: nowMs - 26 * min,
          rankAtSubmission: 1,
          inTriggerWindow: false,
          triggeredExtension: false,
        },
      ],
      extraLogs: [
        {
          eventType: "TIME_EXTENDED",
          actorName: "Auction Engine",
          summary: "Bid Close Time extended by 5 min",
          reason:
            "DB Schenker submitted a quote (USD 2,510, L1) within the 10m trigger window. Extended Bid Close Time by 5m.",
          previousCloseTime: nowMs - 25 * min,
          newCloseTime: nowMs - 20 * min,
          extensionMinutes: 5,
          createdAt: nowMs - 30 * min + 1,
          bidIndex: 3,
        },
        {
          eventType: "AUCTION_CLOSED",
          actorName: "Auction Engine",
          summary: "Auction Closed after Bid Close Time elapsed",
          reason:
            "No further qualifying extensions occurred before Current Bid Close Time (15m before Forced Close limit).",
          previousCloseTime: nowMs - 20 * min,
          newCloseTime: nowMs - 20 * min,
          extensionMinutes: null,
          createdAt: nowMs - 20 * min,
        },
      ],
    },

    // 5. Force-closed auction (reached forced close limit)
    {
      id: "rfq_demo_force_closed",
      referenceId: "RFQ-2026-8405",
      name: "Middle East Breakbulk Charter: Jebel Ali (DXB) → Mumbai (BOM)",
      originLocation: "Jebel Ali Port, AE",
      destinationLocation: "Nhava Sheva, IN",
      cargoDetails: "Heavy Gas Turbine Skids (42 MT Out-of-Gauge)",
      britishAuctionEnabled: true,
      bidStartTime: nowMs - 85 * min,
      originalBidCloseTime: nowMs - 25 * min,
      currentBidCloseTime: nowMs - 10 * min,
      forcedBidCloseTime: nowMs - 10 * min,
      pickupDaysAhead: 10,
      triggerWindowMinutes: 10,
      extensionDurationMinutes: 5,
      extensionTriggerType: "L1_RANK_CHANGE",
      extensionCount: 3,
      createdAt: nowMs - 90 * min,
      bids: [
        {
          carrierName: "MSC Project Cargo",
          freight: 12900,
          origin: 1050,
          dest: 850,
          transitDays: 6,
          validityDaysAhead: 30,
          submittedAt: nowMs - 75 * min,
          rankAtSubmission: 1,
          inTriggerWindow: false,
          triggeredExtension: false,
        },
        {
          carrierName: "Bahri Logistics",
          freight: 12100,
          origin: 980,
          dest: 820,
          transitDays: 5,
          validityDaysAhead: 30,
          submittedAt: nowMs - 55 * min,
          rankAtSubmission: 1,
          inTriggerWindow: false,
          triggeredExtension: false,
        },
        {
          carrierName: "Höegh Autoliners",
          freight: 11500,
          origin: 920,
          dest: 780,
          transitDays: 6,
          validityDaysAhead: 28,
          submittedAt: nowMs - 30 * min,
          rankAtSubmission: 1,
          inTriggerWindow: true,
          triggeredExtension: true,
        },
        {
          carrierName: "MSC Project Cargo",
          freight: 11100,
          origin: 890,
          dest: 760,
          transitDays: 6,
          validityDaysAhead: 30,
          submittedAt: nowMs - 22 * min,
          rankAtSubmission: 1,
          inTriggerWindow: true,
          triggeredExtension: true,
        },
        {
          carrierName: "Bahri Logistics",
          freight: 10650,
          origin: 850,
          dest: 750,
          transitDays: 5,
          validityDaysAhead: 30,
          submittedAt: nowMs - 16 * min,
          rankAtSubmission: 1,
          inTriggerWindow: true,
          triggeredExtension: true,
        },
        {
          carrierName: "Höegh Autoliners",
          freight: 10400,
          origin: 820,
          dest: 730,
          transitDays: 6,
          validityDaysAhead: 28,
          submittedAt: nowMs - 12 * min,
          rankAtSubmission: 1,
          inTriggerWindow: true,
          triggeredExtension: false,
          notes: "Final best-and-final breakbulk slot.",
        },
      ],
      extraLogs: [
        {
          eventType: "TIME_EXTENDED",
          actorName: "Auction Engine",
          summary: "Bid Close Time extended by 5 min",
          reason:
            "Lowest bidder (L1) changed from Bahri Logistics (USD 13,900) to Höegh Autoliners (USD 13,200) within the 10m trigger window. Extended Bid Close Time by 5m.",
          previousCloseTime: nowMs - 25 * min,
          newCloseTime: nowMs - 20 * min,
          extensionMinutes: 5,
          createdAt: nowMs - 30 * min + 1,
          bidIndex: 2,
        },
        {
          eventType: "TIME_EXTENDED",
          actorName: "Auction Engine",
          summary: "Bid Close Time extended by 5 min",
          reason:
            "Lowest bidder (L1) changed from Höegh Autoliners (USD 13,200) to MSC Project Cargo (USD 12,750) within the 10m trigger window. Extended Bid Close Time by 5m.",
          previousCloseTime: nowMs - 20 * min,
          newCloseTime: nowMs - 15 * min,
          extensionMinutes: 5,
          createdAt: nowMs - 22 * min + 1,
          bidIndex: 3,
        },
        {
          eventType: "TIME_EXTENDED",
          actorName: "Auction Engine",
          summary: "Bid Close Time extended by 5 min",
          reason:
            "Lowest bidder (L1) changed from MSC Project Cargo (USD 12,750) to Bahri Logistics (USD 12,250) within the 10m trigger window. Extended Bid Close Time by 5m.",
          previousCloseTime: nowMs - 15 * min,
          newCloseTime: nowMs - 10 * min,
          extensionMinutes: 5,
          createdAt: nowMs - 16 * min + 1,
          bidIndex: 4,
        },
        {
          eventType: "EXTENSION_CAPPED",
          actorName: "Auction Engine",
          summary: "Extension blocked at Forced Bid Close ceiling",
          reason:
            "Lowest bidder (L1) changed from Bahri Logistics (USD 12,250) to Höegh Autoliners (USD 11,950) within the 10m trigger window. Extension blocked: Bid Close Time has reached the Forced Bid Close Time hard limit.",
          previousCloseTime: nowMs - 10 * min,
          newCloseTime: nowMs - 10 * min,
          extensionMinutes: 0,
          createdAt: nowMs - 12 * min + 1,
          bidIndex: 5,
        },
        {
          eventType: "AUCTION_FORCE_CLOSED",
          actorName: "Auction Engine",
          summary: "Auction Force Closed at Forced Bid Close Time ceiling",
          reason:
            "Extensions reached the Forced Bid Close Time hard stop; bidding halted automatically.",
          previousCloseTime: nowMs - 10 * min,
          newCloseTime: nowMs - 10 * min,
          extensionMinutes: null,
          createdAt: nowMs - 10 * min,
        },
      ],
    },

    // 6. Standard fixed-close RFQ for comparison
    {
      id: "rfq_demo_standard_baseline",
      referenceId: "RFQ-2026-8406",
      name: "Domestic Port Drayage (Fixed Close): Savannah → Atlanta",
      originLocation: "Savannah Port, US",
      destinationLocation: "Atlanta, US",
      cargoDetails: "3× 40ft Standard — Retail Footwear",
      britishAuctionEnabled: false,
      bidStartTime: nowMs - 95 * min,
      originalBidCloseTime: nowMs - 35 * min,
      currentBidCloseTime: nowMs - 35 * min,
      forcedBidCloseTime: null,
      pickupDaysAhead: 4,
      triggerWindowMinutes: 10,
      extensionDurationMinutes: 5,
      extensionTriggerType: "BID_RECEIVED",
      extensionCount: 0,
      createdAt: nowMs - 100 * min,
      bids: [
        {
          carrierName: "XPO Logistics",
          freight: 1620,
          origin: 180,
          dest: 150,
          transitDays: 2,
          validityDaysAhead: 15,
          submittedAt: nowMs - 80 * min,
          rankAtSubmission: 1,
          inTriggerWindow: false,
          triggeredExtension: false,
        },
        {
          carrierName: "Old Dominion",
          freight: 1580,
          origin: 170,
          dest: 150,
          transitDays: 2,
          validityDaysAhead: 15,
          submittedAt: nowMs - 36 * min,
          rankAtSubmission: 1,
          inTriggerWindow: false,
          triggeredExtension: false,
        },
      ],
      extraLogs: [
        {
          eventType: "AUCTION_CLOSED",
          actorName: "Auction Engine",
          summary: "Auction Closed after Bid Close Time elapsed",
          reason:
            "Fixed close deadline elapsed without extension (Standard RFQ).",
          previousCloseTime: nowMs - 35 * min,
          newCloseTime: nowMs - 35 * min,
          extensionMinutes: null,
          createdAt: nowMs - 35 * min,
        },
      ],
    },
  ];

  runInTransaction(db, () => {
    if (options.forceReset) {
      db.exec("DELETE FROM auction_activity_logs;");
      db.exec("DELETE FROM bids;");
      db.exec("DELETE FROM rfqs;");
    }

    const insertRfq = db.prepare(
      `INSERT INTO rfqs (
        id, reference_id, name, origin_location, destination_location, cargo_details,
        currency, british_auction_enabled, bid_start_time, original_bid_close_time,
        current_bid_close_time, forced_bid_close_time, pickup_service_date,
        trigger_window_minutes, extension_duration_minutes, extension_trigger_type,
        extension_count, manual_force_closed, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, 'USD', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    const insertBid = db.prepare(
      `INSERT INTO bids (
        id, rfq_id, carrier_name, carrier_key,
        freight_charges, origin_charges, destination_charges, total_price,
        transit_time_days, quote_validity_date, notes,
        is_latest_for_carrier, rank_at_submission,
        was_in_trigger_window, triggered_extension, submitted_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    const insertLog = db.prepare(
      `INSERT INTO auction_activity_logs (
        id, rfq_id, event_type, actor_name, bid_id, summary, reason,
        previous_close_time, new_close_time, extension_minutes, metadata_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    for (const spec of specs) {
      insertRfq.run(
        spec.id,
        spec.referenceId,
        spec.name,
        spec.originLocation,
        spec.destinationLocation,
        spec.cargoDetails,
        spec.britishAuctionEnabled ? 1 : 0,
        spec.bidStartTime,
        spec.originalBidCloseTime,
        spec.currentBidCloseTime,
        spec.forcedBidCloseTime,
        addDaysIso(nowMs, spec.pickupDaysAhead),
        spec.triggerWindowMinutes,
        spec.extensionDurationMinutes,
        spec.extensionTriggerType,
        spec.extensionCount,
        spec.manualForceClosed ? 1 : 0,
        spec.createdAt,
        nowMs
      );

      insertLog.run(
        id("log"),
        spec.id,
        "AUCTION_CREATED",
        "Buyer",
        null,
        spec.britishAuctionEnabled
          ? `British Auction RFQ created (${spec.referenceId})`
          : `Standard RFQ created (${spec.referenceId})`,
        spec.britishAuctionEnabled
          ? `Configured with ${spec.triggerWindowMinutes}m trigger window, +${spec.extensionDurationMinutes}m extension, rule: ${spec.extensionTriggerType}.`
          : "Fixed close deadline without automatic extensions.",
        null,
        spec.originalBidCloseTime,
        null,
        JSON.stringify({ referenceId: spec.referenceId }),
        spec.createdAt
      );

      // Determine which bid index is the latest per carrier
      const lastIndexByCarrier = new Map<string, number>();
      spec.bids.forEach((b, idx) => {
        lastIndexByCarrier.set(normalizeCarrierKey(b.carrierName), idx);
      });

      const insertedBidIds: string[] = [];

      spec.bids.forEach((b, idx) => {
        const bidId = id("bid");
        insertedBidIds.push(bidId);
        const carrierKey = normalizeCarrierKey(b.carrierName);
        const isLatest = lastIndexByCarrier.get(carrierKey) === idx ? 1 : 0;
        const totalPrice = roundCurrency(b.freight + b.origin + b.dest);

        insertBid.run(
          bidId,
          spec.id,
          b.carrierName,
          carrierKey,
          b.freight,
          b.origin,
          b.dest,
          totalPrice,
          b.transitDays,
          addDaysIso(nowMs, b.validityDaysAhead),
          b.notes ?? "",
          isLatest,
          b.rankAtSubmission,
          b.inTriggerWindow ? 1 : 0,
          b.triggeredExtension ? 1 : 0,
          b.submittedAt
        );

        insertLog.run(
          id("log"),
          spec.id,
          "BID_SUBMITTED",
          b.carrierName,
          bidId,
          `${b.carrierName} quoted USD ${totalPrice.toLocaleString("en-US")} (Ranked L${b.rankAtSubmission})`,
          `Freight ${b.freight}, Origin ${b.origin}, Dest ${b.dest}; Transit ${b.transitDays}d.`,
          null,
          null,
          null,
          JSON.stringify({
            totalPrice,
            rankAfter: b.rankAtSubmission,
            inTriggerWindow: b.inTriggerWindow,
          }),
          b.submittedAt
        );
      });

      for (const extra of spec.extraLogs) {
        const bidId =
          extra.bidIndex !== undefined
            ? insertedBidIds[extra.bidIndex] ?? null
            : null;
        insertLog.run(
          id("log"),
          spec.id,
          extra.eventType,
          extra.actorName,
          bidId,
          extra.summary,
          extra.reason,
          extra.previousCloseTime,
          extra.newCloseTime,
          extra.extensionMinutes,
          "{}",
          extra.createdAt
        );
      }
    }
  });

  return { seeded: true, count: specs.length };
}
