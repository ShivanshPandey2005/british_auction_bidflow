import type {
  AuctionStatus,
  BidRow,
  ExtensionEvaluation,
  ExtensionTriggerType,
  RfqRow,
} from "./types.js";
import { roundCurrency } from "./validation.js";

/**
 * Computes current auction status from start, close, forced close, and manual flags.
 */
export function computeAuctionStatus(
  rfq: Pick<
    RfqRow,
    | "british_auction_enabled"
    | "bid_start_time"
    | "current_bid_close_time"
    | "forced_bid_close_time"
    | "manual_force_closed"
  >,
  nowMs: number = Date.now()
): AuctionStatus {
  if (rfq.manual_force_closed === 1) {
    return "FORCE_CLOSED";
  }

  if (nowMs < rfq.bid_start_time) {
    return "UPCOMING";
  }

  if (rfq.british_auction_enabled === 1 && rfq.forced_bid_close_time !== null) {
    const effectiveHardStop = Math.min(
      rfq.current_bid_close_time,
      rfq.forced_bid_close_time
    );

    if (nowMs < effectiveHardStop) {
      return "ACTIVE";
    }

    if (
      rfq.current_bid_close_time >= rfq.forced_bid_close_time &&
      nowMs >= rfq.forced_bid_close_time
    ) {
      return "FORCE_CLOSED";
    }

    return "CLOSED";
  }

  return nowMs < rfq.current_bid_close_time ? "ACTIVE" : "CLOSED";
}

export function getTriggerWindowStart(
  rfq: Pick<
    RfqRow,
    | "british_auction_enabled"
    | "current_bid_close_time"
    | "trigger_window_minutes"
  >
): number | null {
  if (rfq.british_auction_enabled !== 1) return null;
  return rfq.current_bid_close_time - rfq.trigger_window_minutes * 60_000;
}

export function isInsideTriggerWindow(
  rfq: Pick<
    RfqRow,
    | "british_auction_enabled"
    | "bid_start_time"
    | "current_bid_close_time"
    | "forced_bid_close_time"
    | "trigger_window_minutes"
    | "manual_force_closed"
  >,
  nowMs: number = Date.now()
): boolean {
  if (rfq.british_auction_enabled !== 1) return false;
  if (computeAuctionStatus(rfq, nowMs) !== "ACTIVE") return false;
  const start = getTriggerWindowStart(rfq);
  if (start === null) return false;
  return nowMs >= start && nowMs < rfq.current_bid_close_time;
}

export interface RankedQuote {
  bidId: string;
  carrierKey: string;
  carrierName: string;
  totalPrice: number;
  submittedAt: number;
  rank: number;
}

/**
 * Sorts each supplier's active quote deterministically:
 * lowest price wins; exact ties break by earliest submission timestamp.
 */
export function rankActiveQuotes(activeBids: readonly BidRow[]): RankedQuote[] {
  const sorted = [...activeBids].sort(
    (a, b) =>
      a.total_price - b.total_price ||
      a.submitted_at - b.submitted_at ||
      a.id.localeCompare(b.id)
  );

  return sorted.map((bid, idx) => ({
    bidId: bid.id,
    carrierKey: bid.carrier_key,
    carrierName: bid.carrier_name,
    totalPrice: bid.total_price,
    submittedAt: bid.submitted_at,
    rank: idx + 1,
  }));
}

function formatMoney(amount: number, currency: string): string {
  return `${currency} ${amount.toLocaleString("en-US", {
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatTriggerLabel(triggerType: ExtensionTriggerType): string {
  switch (triggerType) {
    case "BID_RECEIVED":
      return "Bid Received in Trigger Window";
    case "ANY_RANK_CHANGE":
      return "Any Supplier Rank Change in Trigger Window";
    case "L1_RANK_CHANGE":
      return "Lowest Bidder (L1) Rank Change in Trigger Window";
  }
}

function formatDurationMinutes(ms: number): string {
  const mins = ms / 60_000;
  if (Math.abs(mins - Math.round(mins)) < 0.01) {
    return `${Math.round(mins)}m`;
  }
  const rounded = Math.round(mins * 10) / 10;
  return `${rounded}m`;
}

export interface EvaluateExtensionParams {
  rfq: RfqRow;
  beforeActiveBids: readonly BidRow[];
  newBid: BidRow;
  submittedAtMs: number;
}

/**
 * Evaluates whether a bid triggers an extension and caps the new close time
 * at the Forced Bid Close Time.
 */
export function evaluateBidExtension({
  rfq,
  beforeActiveBids,
  newBid,
  submittedAtMs,
}: EvaluateExtensionParams): ExtensionEvaluation {
  const beforeLeaderboard = rankActiveQuotes(beforeActiveBids);
  const beforeRankMap = new Map(
    beforeLeaderboard.map((entry) => [entry.carrierKey, entry.rank])
  );
  const previousCarrierRank = beforeRankMap.get(newBid.carrier_key) ?? null;

  const afterActiveBids = [
    ...beforeActiveBids.filter((b) => b.carrier_key !== newBid.carrier_key),
    newBid,
  ];
  const afterLeaderboard = rankActiveQuotes(afterActiveBids);
  const afterRankMap = new Map(
    afterLeaderboard.map((entry) => [entry.carrierKey, entry.rank])
  );
  const bidRankAfter = afterRankMap.get(newBid.carrier_key) ?? afterLeaderboard.length;

  const previousL1 = beforeLeaderboard[0] ?? null;
  const newL1 = afterLeaderboard[0] ?? null;

  const l1Changed =
    (previousL1?.carrierKey ?? null) !== (newL1?.carrierKey ?? null);

  const anyRankChanged =
    beforeLeaderboard.length !== afterLeaderboard.length ||
    afterLeaderboard.some(
      (entry) => beforeRankMap.get(entry.carrierKey) !== entry.rank
    );

  const previousCloseTime = rfq.current_bid_close_time;

  if (rfq.british_auction_enabled !== 1 || rfq.forced_bid_close_time === null) {
    return {
      inTriggerWindow: false,
      triggerMatched: false,
      l1Changed,
      anyRankChanged,
      shouldExtend: false,
      previousCloseTime,
      newCloseTime: previousCloseTime,
      addedMs: 0,
      addedMinutes: 0,
      cappedByForcedClose: false,
      blockedByForcedClose: false,
      extensionEventType: null,
      reason: "Standard fixed-deadline RFQ (British Auction extensions disabled).",
      previousL1Carrier: previousL1?.carrierName ?? null,
      newL1Carrier: newL1?.carrierName ?? null,
      previousL1Price: previousL1?.totalPrice ?? null,
      newL1Price: newL1?.totalPrice ?? null,
      bidRankAfter,
      previousCarrierRank,
    };
  }

  const windowStart =
    rfq.current_bid_close_time - rfq.trigger_window_minutes * 60_000;
  const inTriggerWindow =
    submittedAtMs >= windowStart && submittedAtMs < rfq.current_bid_close_time;

  if (!inTriggerWindow) {
    return {
      inTriggerWindow: false,
      triggerMatched: false,
      l1Changed,
      anyRankChanged,
      shouldExtend: false,
      previousCloseTime,
      newCloseTime: previousCloseTime,
      addedMs: 0,
      addedMinutes: 0,
      cappedByForcedClose: false,
      blockedByForcedClose: false,
      extensionEventType: null,
      reason: `Bid placed outside the ${rfq.trigger_window_minutes}m trigger window.`,
      previousL1Carrier: previousL1?.carrierName ?? null,
      newL1Carrier: newL1?.carrierName ?? null,
      previousL1Price: previousL1?.totalPrice ?? null,
      newL1Price: newL1?.totalPrice ?? null,
      bidRankAfter,
      previousCarrierRank,
    };
  }

  let triggerMatched = false;
  let triggerExplanation = "";

  switch (rfq.extension_trigger_type) {
    case "BID_RECEIVED": {
      triggerMatched = true;
      triggerExplanation = `${newBid.carrier_name} submitted a quote (${formatMoney(
        newBid.total_price,
        rfq.currency
      )}, L${bidRankAfter}) within the ${rfq.trigger_window_minutes}m trigger window.`;
      break;
    }
    case "ANY_RANK_CHANGE": {
      triggerMatched = anyRankChanged;
      if (anyRankChanged) {
        if (previousCarrierRank === null) {
          triggerExplanation = `${newBid.carrier_name} entered rankings at L${bidRankAfter} (${formatMoney(
            newBid.total_price,
            rfq.currency
          )}) within the ${rfq.trigger_window_minutes}m trigger window.`;
        } else {
          triggerExplanation = `${newBid.carrier_name} improved rank from L${previousCarrierRank} to L${bidRankAfter} (${formatMoney(
            newBid.total_price,
            rfq.currency
          )}) within the ${rfq.trigger_window_minutes}m trigger window.`;
        }
      } else {
        triggerExplanation = `${newBid.carrier_name} submitted ${formatMoney(
          newBid.total_price,
          rfq.currency
        )} inside the ${rfq.trigger_window_minutes}m trigger window, but supplier rankings remained unchanged (stayed at L${bidRankAfter}).`;
      }
      break;
    }
    case "L1_RANK_CHANGE": {
      triggerMatched = l1Changed;
      if (l1Changed) {
        if (previousL1 === null) {
          triggerExplanation = `${newBid.carrier_name} established the initial L1 quote (${formatMoney(
            newBid.total_price,
            rfq.currency
          )}) within the ${rfq.trigger_window_minutes}m trigger window.`;
        } else {
          triggerExplanation = `Lowest bidder (L1) changed from ${previousL1.carrierName} (${formatMoney(
            previousL1.totalPrice,
            rfq.currency
          )}) to ${newBid.carrier_name} (${formatMoney(
            newBid.total_price,
            rfq.currency
          )}) within the ${rfq.trigger_window_minutes}m trigger window.`;
        }
      } else {
        triggerExplanation = `${newBid.carrier_name} submitted ${formatMoney(
          newBid.total_price,
          rfq.currency
        )} (L${bidRankAfter}) inside the ${rfq.trigger_window_minutes}m trigger window, but L1 remained ${
          newL1?.carrierName ?? "unchanged"
        }.`;
      }
      break;
    }
  }

  if (!triggerMatched) {
    return {
      inTriggerWindow: true,
      triggerMatched: false,
      l1Changed,
      anyRankChanged,
      shouldExtend: false,
      previousCloseTime,
      newCloseTime: previousCloseTime,
      addedMs: 0,
      addedMinutes: 0,
      cappedByForcedClose: false,
      blockedByForcedClose: false,
      extensionEventType: "EXTENSION_SKIPPED",
      reason: `${triggerExplanation} No extension applied under "${formatTriggerLabel(
        rfq.extension_trigger_type
      )}".`,
      previousL1Carrier: previousL1?.carrierName ?? null,
      newL1Carrier: newL1?.carrierName ?? null,
      previousL1Price: previousL1?.totalPrice ?? null,
      newL1Price: newL1?.totalPrice ?? null,
      bidRankAfter,
      previousCarrierRank,
    };
  }

  const forcedCloseTime = rfq.forced_bid_close_time;
  const proposedCloseTime =
    previousCloseTime + rfq.extension_duration_minutes * 60_000;
  const clampedCloseTime = Math.min(proposedCloseTime, forcedCloseTime);
  const addedMs = Math.max(0, clampedCloseTime - previousCloseTime);
  const addedMinutes = roundCurrency(addedMs / 60_000);

  if (addedMs <= 0) {
    return {
      inTriggerWindow: true,
      triggerMatched: true,
      l1Changed,
      anyRankChanged,
      shouldExtend: false,
      previousCloseTime,
      newCloseTime: previousCloseTime,
      addedMs: 0,
      addedMinutes: 0,
      cappedByForcedClose: true,
      blockedByForcedClose: true,
      extensionEventType: "EXTENSION_CAPPED",
      reason: `${triggerExplanation} Extension blocked: Bid Close Time has reached the Forced Bid Close Time hard limit.`,
      previousL1Carrier: previousL1?.carrierName ?? null,
      newL1Carrier: newL1?.carrierName ?? null,
      previousL1Price: previousL1?.totalPrice ?? null,
      newL1Price: newL1?.totalPrice ?? null,
      bidRankAfter,
      previousCarrierRank,
    };
  }

  const cappedByForcedClose = proposedCloseTime > forcedCloseTime;
  const extensionEventType = cappedByForcedClose
    ? "EXTENSION_CAPPED"
    : "TIME_EXTENDED";

  const reason = cappedByForcedClose
    ? `${triggerExplanation} Extended by ${formatDurationMinutes(
        addedMs
      )} (capped at Forced Bid Close Time instead of full ${rfq.extension_duration_minutes}m).`
    : `${triggerExplanation} Extended Bid Close Time by ${rfq.extension_duration_minutes}m.`;

  return {
    inTriggerWindow: true,
    triggerMatched: true,
    l1Changed,
    anyRankChanged,
    shouldExtend: true,
    previousCloseTime,
    newCloseTime: clampedCloseTime,
    addedMs,
    addedMinutes,
    cappedByForcedClose,
    blockedByForcedClose: false,
    extensionEventType,
    reason,
    previousL1Carrier: previousL1?.carrierName ?? null,
    newL1Carrier: newL1?.carrierName ?? null,
    previousL1Price: previousL1?.totalPrice ?? null,
    newL1Price: newL1?.totalPrice ?? null,
    bidRankAfter,
    previousCarrierRank,
  };
}
