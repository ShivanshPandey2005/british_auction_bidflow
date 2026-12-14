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

export interface CreateRfqPayload {
  referenceId: string;
  name: string;
  originLocation: string;
  destinationLocation: string;
  cargoDetails: string;
  currency: SupportedCurrency;
  britishAuctionEnabled: boolean;
  bidStartTime: number;
  originalBidCloseTime: number;
  forcedBidCloseTime: number | null;
  pickupServiceDate: string;
  triggerWindowMinutes: number;
  extensionDurationMinutes: number;
  extensionTriggerType: ExtensionTriggerType;
}

export interface SubmitBidPayload {
  carrierName: string;
  freightCharges: number;
  originCharges: number;
  destinationCharges: number;
  transitTimeDays: number;
  quoteValidityDate: string;
  notes?: string;
}

export interface SubmitBidResponse {
  detail: RfqDetailResponse;
  submittedBid: BidDto;
  extensionEvaluation: {
    inTriggerWindow: boolean;
    triggerMatched: boolean;
    l1Changed: boolean;
    anyRankChanged: boolean;
    shouldExtend: boolean;
    previousCloseTime: number;
    newCloseTime: number;
    addedMinutes: number;
    cappedByForcedClose: boolean;
    blockedByForcedClose: boolean;
    extensionEventType:
      | "TIME_EXTENDED"
      | "EXTENSION_CAPPED"
      | "EXTENSION_SKIPPED"
      | null;
    reason: string;
    bidRankAfter: number;
  };
}
