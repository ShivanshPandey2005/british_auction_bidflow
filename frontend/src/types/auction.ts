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

export interface RfqDto {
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

export interface RfqDetailResponse {
  rfq: RfqDto;
  leaderboard: LeaderboardEntry[];
  bids: BidDto[];
  activityLogs: ActivityLogDto[];
  serverTime: number;
}

export interface RfqListResponse {
  rfqs: RfqDto[];
  serverTime: number;
}

export interface CreateRfqPayload {
  referenceId: string;
  name: string;
  originLocation: string;
  destinationLocation: string;
  cargoDetails: string;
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
