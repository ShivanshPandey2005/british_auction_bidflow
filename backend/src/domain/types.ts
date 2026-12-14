export type ExtensionTriggerType =
  | "BID_RECEIVED"
  | "ANY_RANK_CHANGE"
  | "L1_RANK_CHANGE";

export type AuctionStatus = "UPCOMING" | "ACTIVE" | "CLOSED" | "FORCE_CLOSED";

export type ActivityEventType =
  | "AUCTION_CREATED"
  | "BID_SUBMITTED"
  | "TIME_EXTENDED"
  | "EXTENSION_CAPPED"
  | "EXTENSION_SKIPPED"
  | "AUCTION_CLOSED"
  | "AUCTION_FORCE_CLOSED";

export type SupportedCurrency = "USD" | "EUR" | "GBP" | "INR" | "SGD" | "AED";

export interface RfqRow {
  id: string;
  reference_id: string;
  name: string;
  origin_location: string;
  destination_location: string;
  cargo_details: string;
  currency: SupportedCurrency;
  british_auction_enabled: number;
  bid_start_time: number;
  original_bid_close_time: number;
  current_bid_close_time: number;
  forced_bid_close_time: number | null;
  pickup_service_date: string;
  trigger_window_minutes: number;
  extension_duration_minutes: number;
  extension_trigger_type: ExtensionTriggerType;
  extension_count: number;
  manual_force_closed: number;
  created_at: number;
  updated_at: number;
}

export interface BidRow {
  id: string;
  rfq_id: string;
  carrier_name: string;
  carrier_key: string;
  freight_charges: number;
  origin_charges: number;
  destination_charges: number;
  total_price: number;
  transit_time_days: number;
  quote_validity_date: string;
  notes: string;
  is_latest_for_carrier: number;
  rank_at_submission: number | null;
  was_in_trigger_window: number;
  triggered_extension: number;
  submitted_at: number;
}

export interface ActivityLogRow {
  id: string;
  rfq_id: string;
  event_type: ActivityEventType;
  actor_name: string;
  bid_id: string | null;
  summary: string;
  reason: string;
  previous_close_time: number | null;
  new_close_time: number | null;
  extension_minutes: number | null;
  metadata_json: string;
  created_at: number;
}

export interface RfqDto {
  id: string;
  referenceId: string;
  name: string;
  originLocation: string;
  destinationLocation: string;
  cargoDetails: string;
  currency: SupportedCurrency;
  britishAuctionEnabled: boolean;
  bidStartTime: number;
  originalBidCloseTime: number;
  currentBidCloseTime: number;
  forcedBidCloseTime: number | null;
  pickupServiceDate: string;
  triggerWindowMinutes: number;
  extensionDurationMinutes: number;
  extensionTriggerType: ExtensionTriggerType;
  extensionCount: number;
  manualForceClosed: boolean;
  status: AuctionStatus;
  isInTriggerWindow: boolean;
  triggerWindowStart: number | null;
  canExtendFurther: boolean;
  wasExtended: boolean;
  totalExtendedMinutes: number;
  currentLowestBid: number | null;
  currentLowestCarrier: string | null;
  initialLowestBid: number | null;
  savingsAmount: number;
  savingsPercent: number;
  bidCount: number;
  supplierCount: number;
  createdAt: number;
  updatedAt: number;
}

export interface BidDto {
  id: string;
  rfqId: string;
  carrierName: string;
  carrierKey: string;
  freightCharges: number;
  originCharges: number;
  destinationCharges: number;
  totalPrice: number;
  transitTimeDays: number;
  quoteValidityDate: string;
  notes: string;
  isLatestForCarrier: boolean;
  rankAtSubmission: number | null;
  wasInTriggerWindow: boolean;
  triggeredExtension: boolean;
  submittedAt: number;
}

export interface LeaderboardEntry extends BidDto {
  rank: number;
  rankLabel: string;
  gapToL1: number;
  gapToL1Percent: number;
  bidUpdatesCount: number;
  initialCarrierPrice: number;
  carrierSavings: number;
}

export interface ActivityLogDto {
  id: string;
  rfqId: string;
  eventType: ActivityEventType;
  actorName: string;
  bidId: string | null;
  summary: string;
  reason: string;
  previousCloseTime: number | null;
  newCloseTime: number | null;
  extensionMinutes: number | null;
  metadata: Record<string, unknown>;
  createdAt: number;
}

export interface PriceSeriesPoint {
  timestamp: number;
  carrierName: string;
  bidPrice: number;
  bestL1Price: number;
  wasInTriggerWindow: boolean;
  triggeredExtension: boolean;
}

export interface RfqAnalytics {
  openingL1Price: number | null;
  currentL1Price: number | null;
  totalReductionAmount: number;
  totalReductionPercent: number;
  bidsInTriggerWindow: number;
  bidsDuringExtensions: number;
  savingsDuringExtensions: number;
  priceSeries: PriceSeriesPoint[];
}

export interface RfqDetailResponse {
  rfq: RfqDto;
  leaderboard: LeaderboardEntry[];
  bids: BidDto[];
  activityLogs: ActivityLogDto[];
  analytics: RfqAnalytics;
  serverTime: number;
}

export interface SuccessMetricsSummary {
  totalRfqs: number;
  britishAuctionCount: number;
  activeCount: number;
  closedCount: number;
  forceClosedCount: number;
  upcomingCount: number;
  totalBids: number;
  avgBidsPerBritishAuction: number;
  avgBidsPerStandardRfq: number;
  avgPriceReductionBritishPercent: number;
  avgPriceReductionStandardPercent: number;
  totalSavingsUsdEquivalent: number;
  totalExtensionsTriggered: number;
  snipingBidsCaught: number;
}

export interface RfqListResponse {
  rfqs: RfqDto[];
  metrics: SuccessMetricsSummary;
  serverTime: number;
}

export interface CreateRfqInput {
  referenceId: string;
  name: string;
  originLocation?: string;
  destinationLocation?: string;
  cargoDetails?: string;
  currency?: SupportedCurrency;
  britishAuctionEnabled: boolean;
  bidStartTime: number;
  originalBidCloseTime: number;
  forcedBidCloseTime?: number | null;
  pickupServiceDate: string;
  triggerWindowMinutes?: number;
  extensionDurationMinutes?: number;
  extensionTriggerType?: ExtensionTriggerType;
}

export interface SubmitBidInput {
  carrierName: string;
  freightCharges: number;
  originCharges: number;
  destinationCharges: number;
  transitTimeDays: number;
  quoteValidityDate: string;
  notes?: string;
}

export interface ExtensionEvaluation {
  inTriggerWindow: boolean;
  triggerMatched: boolean;
  l1Changed: boolean;
  anyRankChanged: boolean;
  shouldExtend: boolean;
  previousCloseTime: number;
  newCloseTime: number;
  addedMs: number;
  addedMinutes: number;
  cappedByForcedClose: boolean;
  blockedByForcedClose: boolean;
  extensionEventType:
    | "TIME_EXTENDED"
    | "EXTENSION_CAPPED"
    | "EXTENSION_SKIPPED"
    | null;
  reason: string;
  previousL1Carrier: string | null;
  newL1Carrier: string | null;
  previousL1Price: number | null;
  newL1Price: number | null;
  bidRankAfter: number;
  previousCarrierRank: number | null;
}
