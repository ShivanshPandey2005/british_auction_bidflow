import crypto from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { runInTransaction } from "../db/connection.js";
import {
  computeAuctionStatus,
  evaluateBidExtension,
  getTriggerWindowStart,
  isInsideTriggerWindow,
  rankActiveQuotes,
} from "../domain/auctionEngine.js";
import type {
  ActivityLogDto,
  ActivityLogRow,
  AuctionStatus,
  BidDto,
  BidRow,
  CreateRfqInput,
  ExtensionEvaluation,
  LeaderboardEntry,
  PriceSeriesPoint,
  RfqAnalytics,
  RfqDetailResponse,
  RfqDto,
  RfqListResponse,
  RfqRow,
  SubmitBidInput,
  SuccessMetricsSummary,
} from "../domain/types.js";
import {
  roundCurrency,
  validateCreateRfqInput,
  validateSubmitBidInput,
} from "../domain/validation.js";
import type { AuctionEventBus } from "./eventBus.js";

export class AppError extends Error {
  statusCode: number;
  code: string;
  fieldErrors?: Record<string, string>;

  constructor(
    statusCode: number,
    code: string,
    message: string,
    fieldErrors?: Record<string, string>
  ) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.fieldErrors = fieldErrors;
  }
}

function makeId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
}

function mapBidRow(row: BidRow): BidDto {
  return {
    id: row.id,
    rfqId: row.rfq_id,
    carrierName: row.carrier_name,
    carrierKey: row.carrier_key,
    freightCharges: row.freight_charges,
    originCharges: row.origin_charges,
    destinationCharges: row.destination_charges,
    totalPrice: row.total_price,
    transitTimeDays: row.transit_time_days,
    quoteValidityDate: row.quote_validity_date,
    notes: row.notes,
    isLatestForCarrier: row.is_latest_for_carrier === 1,
    rankAtSubmission: row.rank_at_submission,
    wasInTriggerWindow: row.was_in_trigger_window === 1,
    triggeredExtension: row.triggered_extension === 1,
    submittedAt: row.submitted_at,
  };
}

function mapActivityRow(row: ActivityLogRow): ActivityLogDto {
  let metadata: Record<string, unknown> = {};
  try {
    metadata = JSON.parse(row.metadata_json || "{}");
  } catch {
    metadata = {};
  }
  return {
    id: row.id,
    rfqId: row.rfq_id,
    eventType: row.event_type,
    actorName: row.actor_name,
    bidId: row.bid_id,
    summary: row.summary,
    reason: row.reason,
    previousCloseTime: row.previous_close_time,
    newCloseTime: row.new_close_time,
    extensionMinutes: row.extension_minutes,
    metadata,
    createdAt: row.created_at,
  };
}

export interface SubmitBidResult {
  detail: RfqDetailResponse;
  submittedBid: BidDto;
  extensionEvaluation: ExtensionEvaluation;
}

export class RfqService {
  private db: DatabaseSync;
  private eventBus?: AuctionEventBus;

  constructor(db: DatabaseSync, eventBus?: AuctionEventBus) {
    this.db = db;
    this.eventBus = eventBus;
  }

  /**
   * Ensures any auction that has crossed its close / forced close timestamp
   * has a durable AUCTION_CLOSED or AUCTION_FORCE_CLOSED audit log entry.
   */
  reconcileExpiredAuctions(nowMs: number = Date.now()): string[] {
    const rfqs = this.db
      .prepare("SELECT * FROM rfqs WHERE manual_force_closed = 0")
      .all() as unknown as RfqRow[];

    const transitioned: Array<{ rfqId: string; status: AuctionStatus }> = [];

    for (const rfq of rfqs) {
      const status = computeAuctionStatus(rfq, nowMs);
      if (status !== "CLOSED" && status !== "FORCE_CLOSED") continue;

      const existingClose = this.db
        .prepare(
          `SELECT 1 FROM auction_activity_logs
           WHERE rfq_id = ? AND event_type IN ('AUCTION_CLOSED', 'AUCTION_FORCE_CLOSED')
           LIMIT 1`
        )
        .get(rfq.id);

      if (existingClose) continue;

      const eventType =
        status === "FORCE_CLOSED" ? "AUCTION_FORCE_CLOSED" : "AUCTION_CLOSED";
      const closedAt =
        status === "FORCE_CLOSED" && rfq.forced_bid_close_time !== null
          ? Math.min(rfq.forced_bid_close_time, nowMs)
          : Math.min(rfq.current_bid_close_time, nowMs);

      const summary =
        status === "FORCE_CLOSED"
          ? "Auction Force Closed at Forced Bid Close Time ceiling"
          : "Auction Closed after Bid Close Time elapsed";

      const reason =
        status === "FORCE_CLOSED"
          ? "Extensions reached the Forced Bid Close Time hard stop; bidding halted automatically."
          : "No further qualifying extensions occurred before Current Bid Close Time.";

      runInTransaction(this.db, () => {
        const doubleCheck = this.db
          .prepare(
            `SELECT 1 FROM auction_activity_logs
             WHERE rfq_id = ? AND event_type IN ('AUCTION_CLOSED', 'AUCTION_FORCE_CLOSED')
             LIMIT 1`
          )
          .get(rfq.id);
        if (doubleCheck) return;

        this.db
          .prepare(
            `INSERT INTO auction_activity_logs (
              id, rfq_id, event_type, actor_name, bid_id, summary, reason,
              previous_close_time, new_close_time, extension_minutes, metadata_json, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            makeId("log"),
            rfq.id,
            eventType,
            "Auction Engine",
            null,
            summary,
            reason,
            rfq.current_bid_close_time,
            closedAt,
            null,
            JSON.stringify({ status }),
            closedAt
          );
      });

      transitioned.push({ rfqId: rfq.id, status });
    }

    for (const item of transitioned) {
      this.eventBus?.emit({
        type: "auction_closed",
        rfqId: item.rfqId,
        timestamp: nowMs,
        data: { status: item.status },
      });
    }

    return transitioned.map((t) => t.rfqId);
  }

  private buildRfqDto(rfq: RfqRow, bids: BidRow[], nowMs: number): RfqDto {
    const status = computeAuctionStatus(rfq, nowMs);
    const activeBids = bids.filter((b) => b.is_latest_for_carrier === 1);
    const ranked = rankActiveQuotes(activeBids);
    const l1 = ranked[0] ?? null;

    // Opening L1 = lowest quote among initial bids, or first quote placed chronologically
    const chronological = [...bids].sort(
      (a, b) => a.submitted_at - b.submitted_at
    );
    const initialLowestBid =
      chronological.length > 0 ? chronological[0].total_price : null;

    const currentLowestBid = l1 ? l1.totalPrice : null;
    const savingsAmount =
      initialLowestBid !== null && currentLowestBid !== null
        ? roundCurrency(Math.max(0, initialLowestBid - currentLowestBid))
        : 0;
    const savingsPercent =
      initialLowestBid && initialLowestBid > 0
        ? roundCurrency((savingsAmount / initialLowestBid) * 100)
        : 0;

    const totalExtendedMinutes = roundCurrency(
      Math.max(0, rfq.current_bid_close_time - rfq.original_bid_close_time) /
        60_000
    );

    const canExtendFurther =
      rfq.british_auction_enabled === 1 &&
      status === "ACTIVE" &&
      rfq.forced_bid_close_time !== null &&
      rfq.current_bid_close_time < rfq.forced_bid_close_time;

    return {
      id: rfq.id,
      referenceId: rfq.reference_id,
      name: rfq.name,
      originLocation: rfq.origin_location,
      destinationLocation: rfq.destination_location,
      cargoDetails: rfq.cargo_details,
      currency: rfq.currency,
      britishAuctionEnabled: rfq.british_auction_enabled === 1,
      bidStartTime: rfq.bid_start_time,
      originalBidCloseTime: rfq.original_bid_close_time,
      currentBidCloseTime: rfq.current_bid_close_time,
      forcedBidCloseTime: rfq.forced_bid_close_time,
      pickupServiceDate: rfq.pickup_service_date,
      triggerWindowMinutes: rfq.trigger_window_minutes,
      extensionDurationMinutes: rfq.extension_duration_minutes,
      extensionTriggerType: rfq.extension_trigger_type,
      extensionCount: rfq.extension_count,
      manualForceClosed: rfq.manual_force_closed === 1,
      status,
      isInTriggerWindow: isInsideTriggerWindow(rfq, nowMs),
      triggerWindowStart: getTriggerWindowStart(rfq),
      canExtendFurther,
      wasExtended: rfq.current_bid_close_time > rfq.original_bid_close_time,
      totalExtendedMinutes,
      currentLowestBid,
      currentLowestCarrier: l1 ? l1.carrierName : null,
      initialLowestBid,
      savingsAmount,
      savingsPercent,
      bidCount: bids.length,
      supplierCount: activeBids.length,
      createdAt: rfq.created_at,
      updatedAt: rfq.updated_at,
    };
  }

  private buildLeaderboardAndAnalytics(
    rfq: RfqRow,
    allBids: BidRow[]
  ): {
    leaderboard: LeaderboardEntry[];
    analytics: RfqAnalytics;
  } {
    const activeBids = allBids.filter((b) => b.is_latest_for_carrier === 1);
    const ranked = rankActiveQuotes(activeBids);
    const l1Price = ranked[0]?.totalPrice ?? null;

    const bidsByCarrier = new Map<string, BidRow[]>();
    for (const bid of allBids) {
      const list = bidsByCarrier.get(bid.carrier_key) ?? [];
      list.push(bid);
      bidsByCarrier.set(bid.carrier_key, list);
    }

    const activeBidMap = new Map(activeBids.map((b) => [b.id, b]));

    const leaderboard: LeaderboardEntry[] = ranked.map((entry) => {
      const row = activeBidMap.get(entry.bidId)!;
      const carrierHistory = (bidsByCarrier.get(entry.carrierKey) ?? []).sort(
        (a, b) => a.submitted_at - b.submitted_at
      );
      const initialCarrierPrice =
        carrierHistory[0]?.total_price ?? row.total_price;
      const gapToL1 =
        l1Price !== null ? roundCurrency(row.total_price - l1Price) : 0;
      const gapToL1Percent =
        l1Price && l1Price > 0
          ? roundCurrency((gapToL1 / l1Price) * 100)
          : 0;

      return {
        ...mapBidRow(row),
        rank: entry.rank,
        rankLabel: `L${entry.rank}`,
        gapToL1,
        gapToL1Percent,
        bidUpdatesCount: carrierHistory.length,
        initialCarrierPrice,
        carrierSavings: roundCurrency(
          Math.max(0, initialCarrierPrice - row.total_price)
        ),
      };
    });

    const chronological = [...allBids].sort(
      (a, b) => a.submitted_at - b.submitted_at
    );
    const priceSeries: PriceSeriesPoint[] = [];
    const runningCarrierPrices = new Map<string, number>();
    let runningBestL1 = Infinity;
    let l1AtOriginalClose: number | null = null;

    for (const bid of chronological) {
      runningCarrierPrices.set(bid.carrier_key, bid.total_price);
      runningBestL1 = Math.min(...runningCarrierPrices.values());
      if (bid.submitted_at <= rfq.original_bid_close_time) {
        l1AtOriginalClose = runningBestL1;
      }
      priceSeries.push({
        timestamp: bid.submitted_at,
        carrierName: bid.carrier_name,
        bidPrice: bid.total_price,
        bestL1Price: runningBestL1,
        wasInTriggerWindow: bid.was_in_trigger_window === 1,
        triggeredExtension: bid.triggered_extension === 1,
      });
    }

    const openingL1Price =
      chronological.length > 0 ? chronological[0].total_price : null;
    const currentL1Price = l1Price;
    const totalReductionAmount =
      openingL1Price !== null && currentL1Price !== null
        ? roundCurrency(Math.max(0, openingL1Price - currentL1Price))
        : 0;
    const totalReductionPercent =
      openingL1Price && openingL1Price > 0
        ? roundCurrency((totalReductionAmount / openingL1Price) * 100)
        : 0;

    const bidsInTriggerWindow = allBids.filter(
      (b) => b.was_in_trigger_window === 1
    ).length;
    const bidsDuringExtensions = allBids.filter(
      (b) => b.submitted_at > rfq.original_bid_close_time
    ).length;
    const savingsDuringExtensions =
      l1AtOriginalClose !== null && currentL1Price !== null
        ? roundCurrency(Math.max(0, l1AtOriginalClose - currentL1Price))
        : 0;

    return {
      leaderboard,
      analytics: {
        openingL1Price,
        currentL1Price,
        totalReductionAmount,
        totalReductionPercent,
        bidsInTriggerWindow,
        bidsDuringExtensions,
        savingsDuringExtensions,
        priceSeries,
      },
    };
  }

  listRfqs(
    filters: {
      type?: "british" | "standard" | "all";
      status?: string;
      q?: string;
    } = {},
    nowMs: number = Date.now()
  ): RfqListResponse {
    this.reconcileExpiredAuctions(nowMs);

    const rfqRows = this.db
      .prepare("SELECT * FROM rfqs ORDER BY created_at DESC")
      .all() as unknown as RfqRow[];

    const bidRows = this.db
      .prepare("SELECT * FROM bids ORDER BY submitted_at ASC")
      .all() as unknown as BidRow[];

    const bidsByRfq = new Map<string, BidRow[]>();
    for (const bid of bidRows) {
      const list = bidsByRfq.get(bid.rfq_id) ?? [];
      list.push(bid);
      bidsByRfq.set(bid.rfq_id, list);
    }

    const allDtos = rfqRows.map((row) =>
      this.buildRfqDto(row, bidsByRfq.get(row.id) ?? [], nowMs)
    );

    const metrics = this.computeMetrics(allDtos, bidRows);

    const typeFilter = filters.type ?? "all";
    const statusFilter = (filters.status ?? "ALL").toUpperCase();
    const query = (filters.q ?? "").trim().toLowerCase();

    const filtered = allDtos.filter((item) => {
      if (typeFilter === "british" && !item.britishAuctionEnabled) return false;
      if (typeFilter === "standard" && item.britishAuctionEnabled) return false;
      if (statusFilter !== "ALL" && item.status !== statusFilter) return false;
      if (query) {
        const hay = `${item.referenceId} ${item.name} ${item.originLocation} ${item.destinationLocation} ${item.currentLowestCarrier ?? ""}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });

    return {
      rfqs: filtered,
      metrics,
      serverTime: nowMs,
    };
  }

  private computeMetrics(
    allRfqs: RfqDto[],
    allBids: BidRow[]
  ): SuccessMetricsSummary {
    const british = allRfqs.filter((r) => r.britishAuctionEnabled);
    const standard = allRfqs.filter((r) => !r.britishAuctionEnabled);

    const avgBidsPerBritishAuction =
      british.length > 0
        ? roundCurrency(
            british.reduce((sum, r) => sum + r.bidCount, 0) / british.length
          )
        : 0;
    const avgBidsPerStandardRfq =
      standard.length > 0
        ? roundCurrency(
            standard.reduce((sum, r) => sum + r.bidCount, 0) / standard.length
          )
        : 0;

    const britishWithBids = british.filter((r) => r.bidCount > 0);
    const standardWithBids = standard.filter((r) => r.bidCount > 0);

    const avgPriceReductionBritishPercent =
      britishWithBids.length > 0
        ? roundCurrency(
            britishWithBids.reduce((sum, r) => sum + r.savingsPercent, 0) /
              britishWithBids.length
          )
        : 0;

    const avgPriceReductionStandardPercent =
      standardWithBids.length > 0
        ? roundCurrency(
            standardWithBids.reduce((sum, r) => sum + r.savingsPercent, 0) /
              standardWithBids.length
          )
        : 0;

    return {
      totalRfqs: allRfqs.length,
      britishAuctionCount: british.length,
      activeCount: allRfqs.filter((r) => r.status === "ACTIVE").length,
      closedCount: allRfqs.filter((r) => r.status === "CLOSED").length,
      forceClosedCount: allRfqs.filter((r) => r.status === "FORCE_CLOSED")
        .length,
      upcomingCount: allRfqs.filter((r) => r.status === "UPCOMING").length,
      totalBids: allBids.length,
      avgBidsPerBritishAuction,
      avgBidsPerStandardRfq,
      avgPriceReductionBritishPercent,
      avgPriceReductionStandardPercent,
      totalSavingsUsdEquivalent: roundCurrency(
        allRfqs.reduce((sum, r) => sum + r.savingsAmount, 0)
      ),
      totalExtensionsTriggered: allRfqs.reduce(
        (sum, r) => sum + r.extensionCount,
        0
      ),
      snipingBidsCaught: allBids.filter((b) => b.was_in_trigger_window === 1)
        .length,
    };
  }

  getRfqDetail(id: string, nowMs: number = Date.now()): RfqDetailResponse {
    this.reconcileExpiredAuctions(nowMs);

    const rfq = this.db
      .prepare("SELECT * FROM rfqs WHERE id = ?")
      .get(id) as unknown as RfqRow | undefined;
    if (!rfq) {
      throw new AppError(404, "RFQ_NOT_FOUND", `RFQ "${id}" was not found.`);
    }

    const bidsRows = this.db
      .prepare(
        `SELECT * FROM bids
         WHERE rfq_id = ?
         ORDER BY total_price ASC, submitted_at ASC`
      )
      .all(id) as unknown as BidRow[];

    const logRows = this.db
      .prepare(
        `SELECT * FROM auction_activity_logs
         WHERE rfq_id = ?
         ORDER BY created_at DESC, rowid DESC`
      )
      .all(id) as unknown as ActivityLogRow[];

    const rfqDto = this.buildRfqDto(rfq, bidsRows, nowMs);
    const { leaderboard, analytics } = this.buildLeaderboardAndAnalytics(
      rfq,
      bidsRows
    );

    return {
      rfq: rfqDto,
      leaderboard,
      bids: bidsRows.map(mapBidRow),
      activityLogs: logRows.map(mapActivityRow),
      analytics,
      serverTime: nowMs,
    };
  }

  createRfq(input: CreateRfqInput, nowMs: number = Date.now()): RfqDto {
    const validation = validateCreateRfqInput(input);
    if (!validation.valid) {
      throw new AppError(
        400,
        "VALIDATION_ERROR",
        validation.message,
        validation.errors
      );
    }

    const data = validation.data;
    const rfqId = makeId("rfq");

    try {
      runInTransaction(this.db, () => {
        this.db
          .prepare(
            `INSERT INTO rfqs (
              id, reference_id, name, origin_location, destination_location, cargo_details,
              currency, british_auction_enabled, bid_start_time, original_bid_close_time,
              current_bid_close_time, forced_bid_close_time, pickup_service_date,
              trigger_window_minutes, extension_duration_minutes, extension_trigger_type,
              extension_count, manual_force_closed, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?)`
          )
          .run(
            rfqId,
            data.referenceId,
            data.name,
            data.originLocation,
            data.destinationLocation,
            data.cargoDetails,
            data.currency,
            data.britishAuctionEnabled ? 1 : 0,
            data.bidStartTime,
            data.originalBidCloseTime,
            data.originalBidCloseTime,
            data.forcedBidCloseTime,
            data.pickupServiceDate,
            data.triggerWindowMinutes,
            data.extensionDurationMinutes,
            data.extensionTriggerType,
            nowMs,
            nowMs
          );

        this.db
          .prepare(
            `INSERT INTO auction_activity_logs (
              id, rfq_id, event_type, actor_name, bid_id, summary, reason,
              previous_close_time, new_close_time, extension_minutes, metadata_json, created_at
            ) VALUES (?, ?, 'AUCTION_CREATED', 'Buyer', NULL, ?, ?, NULL, ?, NULL, ?, ?)`
          )
          .run(
            makeId("log"),
            rfqId,
            data.britishAuctionEnabled
              ? `British Auction RFQ created (${data.referenceId})`
              : `Standard RFQ created (${data.referenceId})`,
            data.britishAuctionEnabled
              ? `Configured with ${data.triggerWindowMinutes}m trigger window, +${data.extensionDurationMinutes}m extension, rule: ${data.extensionTriggerType}.`
              : "Fixed close deadline without automatic extensions.",
            data.originalBidCloseTime,
            JSON.stringify({
              referenceId: data.referenceId,
              britishAuctionEnabled: data.britishAuctionEnabled,
              triggerWindowMinutes: data.triggerWindowMinutes,
              extensionDurationMinutes: data.extensionDurationMinutes,
              extensionTriggerType: data.extensionTriggerType,
            }),
            nowMs
          );
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes("UNIQUE constraint failed: rfqs.reference_id")) {
        throw new AppError(
          409,
          "DUPLICATE_REFERENCE_ID",
          `An RFQ with Reference ID "${data.referenceId}" already exists.`,
          { referenceId: "Reference ID must be unique." }
        );
      }
      throw err;
    }

    const detail = this.getRfqDetail(rfqId, nowMs);
    this.eventBus?.emit({
      type: "rfq_created",
      rfqId,
      timestamp: nowMs,
      data: { referenceId: data.referenceId },
    });
    return detail.rfq;
  }

  submitBid(
    rfqId: string,
    input: SubmitBidInput,
    nowMs: number = Date.now()
  ): SubmitBidResult {
    const validation = validateSubmitBidInput(input, nowMs);
    if (!validation.valid) {
      throw new AppError(
        400,
        "VALIDATION_ERROR",
        validation.message,
        validation.errors
      );
    }

    const data = validation.data;

    let evaluation!: ExtensionEvaluation;
    let insertedBidId!: string;

    runInTransaction(this.db, () => {
      const rfq = this.db
        .prepare("SELECT * FROM rfqs WHERE id = ?")
        .get(rfqId) as unknown as RfqRow | undefined;

      if (!rfq) {
        throw new AppError(404, "RFQ_NOT_FOUND", `RFQ "${rfqId}" not found.`);
      }

      const status = computeAuctionStatus(rfq, nowMs);
      if (status === "UPCOMING") {
        throw new AppError(
          400,
          "AUCTION_NOT_STARTED",
          "Bidding has not opened yet for this RFQ."
        );
      }
      if (status === "CLOSED" || status === "FORCE_CLOSED") {
        throw new AppError(
          400,
          "AUCTION_CLOSED",
          status === "FORCE_CLOSED"
            ? "This auction is Force Closed. No further bids are accepted."
            : "This auction has Closed. No further bids are accepted."
        );
      }

      const beforeActiveBids = this.db
        .prepare(
          `SELECT * FROM bids
           WHERE rfq_id = ? AND is_latest_for_carrier = 1`
        )
        .all(rfqId) as unknown as BidRow[];

      const existingCarrierBid = beforeActiveBids.find(
        (b) => b.carrier_key === data.carrierKey
      );
      if (existingCarrierBid && data.totalPrice >= existingCarrierBid.total_price) {
        throw new AppError(
          400,
          "PRICE_NOT_LOWERED",
          `Suppliers must lower their price when updating a quote. ${data.carrierName}'s current quote is ${rfq.currency} ${existingCarrierBid.total_price}; submit strictly less than that.`,
          {
            freightCharges: `Total price (${rfq.currency} ${data.totalPrice}) must be strictly lower than your current quote (${rfq.currency} ${existingCarrierBid.total_price}).`,
          }
        );
      }

      insertedBidId = makeId("bid");
      const newBidRow: BidRow = {
        id: insertedBidId,
        rfq_id: rfqId,
        carrier_name: data.carrierName,
        carrier_key: data.carrierKey,
        freight_charges: data.freightCharges,
        origin_charges: data.originCharges,
        destination_charges: data.destinationCharges,
        total_price: data.totalPrice,
        transit_time_days: data.transitTimeDays,
        quote_validity_date: data.quoteValidityDate,
        notes: data.notes,
        is_latest_for_carrier: 1,
        rank_at_submission: null,
        was_in_trigger_window: 0,
        triggered_extension: 0,
        submitted_at: nowMs,
      };

      evaluation = evaluateBidExtension({
        rfq,
        beforeActiveBids,
        newBid: newBidRow,
        submittedAtMs: nowMs,
      });

      if (existingCarrierBid) {
        this.db
          .prepare(
            `UPDATE bids
             SET is_latest_for_carrier = 0
             WHERE rfq_id = ? AND carrier_key = ? AND is_latest_for_carrier = 1`
          )
          .run(rfqId, data.carrierKey);
      }

      this.db
        .prepare(
          `INSERT INTO bids (
            id, rfq_id, carrier_name, carrier_key,
            freight_charges, origin_charges, destination_charges, total_price,
            transit_time_days, quote_validity_date, notes,
            is_latest_for_carrier, rank_at_submission,
            was_in_trigger_window, triggered_extension, submitted_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)`
        )
        .run(
          insertedBidId,
          rfqId,
          data.carrierName,
          data.carrierKey,
          data.freightCharges,
          data.originCharges,
          data.destinationCharges,
          data.totalPrice,
          data.transitTimeDays,
          data.quoteValidityDate,
          data.notes,
          evaluation.bidRankAfter,
          evaluation.inTriggerWindow ? 1 : 0,
          evaluation.shouldExtend ? 1 : 0,
          nowMs
        );

      if (evaluation.shouldExtend) {
        this.db
          .prepare(
            `UPDATE rfqs
             SET current_bid_close_time = ?,
                 extension_count = extension_count + 1,
                 updated_at = ?
             WHERE id = ?`
          )
          .run(evaluation.newCloseTime, nowMs, rfqId);
      } else {
        this.db
          .prepare("UPDATE rfqs SET updated_at = ? WHERE id = ?")
          .run(nowMs, rfqId);
      }

      const rankChangeText =
        evaluation.previousCarrierRank === null
          ? `Ranked L${evaluation.bidRankAfter}`
          : evaluation.previousCarrierRank !== evaluation.bidRankAfter
          ? `Improved L${evaluation.previousCarrierRank} → L${evaluation.bidRankAfter}`
          : `Maintained L${evaluation.bidRankAfter}`;

      const bidSummary = `${data.carrierName} quoted ${rfq.currency} ${data.totalPrice.toLocaleString("en-US")} (${rankChangeText})`;
      const bidReason = existingCarrierBid
        ? `Lowered own quote from ${rfq.currency} ${existingCarrierBid.total_price.toLocaleString("en-US")} (Freight ${data.freightCharges}, Origin ${data.originCharges}, Dest ${data.destinationCharges}; Transit ${data.transitTimeDays}d).`
        : `Initial carrier quote (Freight ${data.freightCharges}, Origin ${data.originCharges}, Dest ${data.destinationCharges}; Transit ${data.transitTimeDays}d).`;

      this.db
        .prepare(
          `INSERT INTO auction_activity_logs (
            id, rfq_id, event_type, actor_name, bid_id, summary, reason,
            previous_close_time, new_close_time, extension_minutes, metadata_json, created_at
          ) VALUES (?, ?, 'BID_SUBMITTED', ?, ?, ?, ?, NULL, NULL, NULL, ?, ?)`
        )
        .run(
          makeId("log"),
          rfqId,
          data.carrierName,
          insertedBidId,
          bidSummary,
          bidReason,
          JSON.stringify({
            totalPrice: data.totalPrice,
            freightCharges: data.freightCharges,
            originCharges: data.originCharges,
            destinationCharges: data.destinationCharges,
            transitTimeDays: data.transitTimeDays,
            rankAfter: evaluation.bidRankAfter,
            previousRank: evaluation.previousCarrierRank,
            inTriggerWindow: evaluation.inTriggerWindow,
          }),
          nowMs
        );

      if (evaluation.extensionEventType !== null) {
        const extSummary =
          evaluation.extensionEventType === "TIME_EXTENDED"
            ? `Bid Close Time extended by ${evaluation.addedMinutes} min`
            : evaluation.extensionEventType === "EXTENSION_CAPPED" &&
              evaluation.shouldExtend
            ? `Bid Close Time extended by ${evaluation.addedMinutes} min (capped at Forced Close)`
            : evaluation.extensionEventType === "EXTENSION_CAPPED"
            ? "Extension blocked at Forced Bid Close ceiling"
            : "Bid in trigger window — no extension applied";

        this.db
          .prepare(
            `INSERT INTO auction_activity_logs (
              id, rfq_id, event_type, actor_name, bid_id, summary, reason,
              previous_close_time, new_close_time, extension_minutes, metadata_json, created_at
            ) VALUES (?, ?, ?, 'Auction Engine', ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            makeId("log"),
            rfqId,
            evaluation.extensionEventType,
            insertedBidId,
            extSummary,
            evaluation.reason,
            evaluation.previousCloseTime,
            evaluation.newCloseTime,
            evaluation.addedMinutes,
            JSON.stringify({
              triggerType: rfq.extension_trigger_type,
              l1Changed: evaluation.l1Changed,
              anyRankChanged: evaluation.anyRankChanged,
              cappedByForcedClose: evaluation.cappedByForcedClose,
              blockedByForcedClose: evaluation.blockedByForcedClose,
            }),
            nowMs + 1
          );
      }
    });

    const detail = this.getRfqDetail(rfqId, nowMs);
    const submittedBid = detail.bids.find((b) => b.id === insertedBidId)!;

    this.eventBus?.emit({
      type: "bid_placed",
      rfqId,
      timestamp: nowMs,
      data: {
        carrierName: data.carrierName,
        totalPrice: data.totalPrice,
        bidRankAfter: evaluation.bidRankAfter,
      },
    });

    if (evaluation.shouldExtend) {
      this.eventBus?.emit({
        type: "auction_extended",
        rfqId,
        timestamp: nowMs,
        data: {
          newCloseTime: evaluation.newCloseTime,
          addedMinutes: evaluation.addedMinutes,
          reason: evaluation.reason,
        },
      });
    }

    return {
      detail,
      submittedBid,
      extensionEvaluation: evaluation,
    };
  }

  forceCloseRfq(
    rfqId: string,
    actorName: string = "Buyer",
    reason: string = "Manually force-closed by Buyer prior to scheduled close.",
    nowMs: number = Date.now()
  ): RfqDetailResponse {
    runInTransaction(this.db, () => {
      const rfq = this.db
        .prepare("SELECT * FROM rfqs WHERE id = ?")
        .get(rfqId) as unknown as RfqRow | undefined;

      if (!rfq) {
        throw new AppError(404, "RFQ_NOT_FOUND", `RFQ "${rfqId}" not found.`);
      }

      const status = computeAuctionStatus(rfq, nowMs);
      if (status === "CLOSED" || status === "FORCE_CLOSED") {
        throw new AppError(
          400,
          "ALREADY_CLOSED",
          `RFQ is already ${status === "FORCE_CLOSED" ? "Force Closed" : "Closed"}.`
        );
      }

      this.db
        .prepare(
          `UPDATE rfqs
           SET manual_force_closed = 1, updated_at = ?
           WHERE id = ?`
        )
        .run(nowMs, rfqId);

      this.db
        .prepare(
          `INSERT INTO auction_activity_logs (
            id, rfq_id, event_type, actor_name, bid_id, summary, reason,
            previous_close_time, new_close_time, extension_minutes, metadata_json, created_at
          ) VALUES (?, ?, 'AUCTION_FORCE_CLOSED', ?, NULL, ?, ?, ?, ?, NULL, ?, ?)`
        )
        .run(
          makeId("log"),
          rfqId,
          actorName,
          "Auction manually Force Closed",
          reason,
          rfq.current_bid_close_time,
          nowMs,
          JSON.stringify({ manual: true }),
          nowMs
        );
    });

    this.eventBus?.emit({
      type: "auction_closed",
      rfqId,
      timestamp: nowMs,
      data: { status: "FORCE_CLOSED", manual: true },
    });

    return this.getRfqDetail(rfqId, nowMs);
  }
}
