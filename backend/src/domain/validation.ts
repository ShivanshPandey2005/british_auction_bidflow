import type {
  CreateRfqInput,
  ExtensionTriggerType,
  SubmitBidInput,
  SupportedCurrency,
} from "./types.js";

const VALID_TRIGGERS = new Set<ExtensionTriggerType>([
  "BID_RECEIVED",
  "ANY_RANK_CHANGE",
  "L1_RANK_CHANGE",
]);

const VALID_CURRENCIES = new Set<SupportedCurrency>([
  "USD",
  "EUR",
  "GBP",
  "INR",
  "SGD",
  "AED",
]);

export function roundCurrency(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function normalizeCarrierKey(carrierName: string): string {
  return carrierName.trim().toLowerCase().replace(/\s+/g, " ");
}

function isValidIsoDate(dateStr: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export interface ValidationFailure {
  valid: false;
  message: string;
  errors: Record<string, string>;
}

export interface ValidationSuccess<T> {
  valid: true;
  data: T;
}

export type ValidationResult<T> = ValidationSuccess<T> | ValidationFailure;

export interface NormalizedCreateRfq {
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

export function validateCreateRfqInput(
  raw: CreateRfqInput
): ValidationResult<NormalizedCreateRfq> {
  const errors: Record<string, string> = {};

  const name = typeof raw.name === "string" ? raw.name.trim() : "";
  if (name.length < 3 || name.length > 160) {
    errors.name = "RFQ Name must be between 3 and 160 characters.";
  }

  const referenceId =
    typeof raw.referenceId === "string" ? raw.referenceId.trim() : "";
  if (referenceId.length < 3 || referenceId.length > 64) {
    errors.referenceId =
      "Reference ID must be between 3 and 64 characters.";
  }

  const currency: SupportedCurrency = VALID_CURRENCIES.has(
    raw.currency as SupportedCurrency
  )
    ? (raw.currency as SupportedCurrency)
    : "USD";

  const britishAuctionEnabled = Boolean(raw.britishAuctionEnabled);
  const bidStartTime = Number(raw.bidStartTime);
  const originalBidCloseTime = Number(raw.originalBidCloseTime);

  if (!Number.isFinite(bidStartTime) || bidStartTime <= 0) {
    errors.bidStartTime = "Valid Bid Start Date & Time is required.";
  }

  if (!Number.isFinite(originalBidCloseTime) || originalBidCloseTime <= 0) {
    errors.originalBidCloseTime = "Valid Bid Close Date & Time is required.";
  } else if (
    Number.isFinite(bidStartTime) &&
    originalBidCloseTime <= bidStartTime
  ) {
    errors.originalBidCloseTime =
      "Bid Close Date & Time must be strictly later than Bid Start Date & Time.";
  }

  let forcedBidCloseTime: number | null = null;
  let triggerWindowMinutes = 10;
  let extensionDurationMinutes = 5;
  let extensionTriggerType: ExtensionTriggerType = "BID_RECEIVED";

  if (britishAuctionEnabled) {
    const rawForced = Number(raw.forcedBidCloseTime);
    if (!Number.isFinite(rawForced) || rawForced <= 0) {
      errors.forcedBidCloseTime =
        "Forced Bid Close Date & Time is required when British Auction is enabled.";
    } else if (
      Number.isFinite(originalBidCloseTime) &&
      rawForced <= originalBidCloseTime
    ) {
      errors.forcedBidCloseTime =
        "Forced Bid Close Date & Time must always be strictly greater than Bid Close Date & Time.";
    } else {
      forcedBidCloseTime = rawForced;
    }

    const x = Number(raw.triggerWindowMinutes ?? 10);
    if (!Number.isFinite(x) || x <= 0 || x > 1440) {
      errors.triggerWindowMinutes =
        "Trigger Window (X) must be between 1 and 1440 minutes.";
    } else {
      triggerWindowMinutes = x;
    }

    const y = Number(raw.extensionDurationMinutes ?? 5);
    if (!Number.isFinite(y) || y <= 0 || y > 720) {
      errors.extensionDurationMinutes =
        "Extension Duration (Y) must be between 1 and 720 minutes.";
    } else {
      extensionDurationMinutes = y;
    }

    const trigger = raw.extensionTriggerType ?? "BID_RECEIVED";
    if (!VALID_TRIGGERS.has(trigger)) {
      errors.extensionTriggerType =
        "Invalid extension trigger type. Choose BID_RECEIVED, ANY_RANK_CHANGE, or L1_RANK_CHANGE.";
    } else {
      extensionTriggerType = trigger;
    }
  }

  const pickupServiceDate =
    typeof raw.pickupServiceDate === "string"
      ? raw.pickupServiceDate.trim()
      : "";
  if (!isValidIsoDate(pickupServiceDate)) {
    errors.pickupServiceDate =
      "Pickup / Service Date must be a valid YYYY-MM-DD date.";
  }

  if (Object.keys(errors).length > 0) {
    const firstMessage = Object.values(errors)[0];
    return { valid: false, message: firstMessage, errors };
  }

  return {
    valid: true,
    data: {
      referenceId,
      name,
      originLocation: (raw.originLocation ?? "").trim().slice(0, 120),
      destinationLocation: (raw.destinationLocation ?? "").trim().slice(0, 120),
      cargoDetails: (raw.cargoDetails ?? "").trim().slice(0, 240),
      currency,
      britishAuctionEnabled,
      bidStartTime,
      originalBidCloseTime,
      forcedBidCloseTime,
      pickupServiceDate,
      triggerWindowMinutes,
      extensionDurationMinutes,
      extensionTriggerType,
    },
  };
}

export interface NormalizedSubmitBid {
  carrierName: string;
  carrierKey: string;
  freightCharges: number;
  originCharges: number;
  destinationCharges: number;
  totalPrice: number;
  transitTimeDays: number;
  quoteValidityDate: string;
  notes: string;
}

export function validateSubmitBidInput(
  raw: SubmitBidInput,
  nowMs: number = Date.now()
): ValidationResult<NormalizedSubmitBid> {
  const errors: Record<string, string> = {};

  const carrierName =
    typeof raw.carrierName === "string" ? raw.carrierName.trim() : "";
  if (carrierName.length < 2 || carrierName.length > 100) {
    errors.carrierName = "Carrier Name must be between 2 and 100 characters.";
  }

  const freightCharges = Number(raw.freightCharges);
  const originCharges = Number(raw.originCharges ?? 0);
  const destinationCharges = Number(raw.destinationCharges ?? 0);

  if (!Number.isFinite(freightCharges) || freightCharges < 0) {
    errors.freightCharges = "Freight charges must be a non-negative number.";
  }
  if (!Number.isFinite(originCharges) || originCharges < 0) {
    errors.originCharges = "Origin charges must be a non-negative number.";
  }
  if (!Number.isFinite(destinationCharges) || destinationCharges < 0) {
    errors.destinationCharges =
      "Destination charges must be a non-negative number.";
  }

  const totalPrice = roundCurrency(
    (Number.isFinite(freightCharges) ? freightCharges : 0) +
      (Number.isFinite(originCharges) ? originCharges : 0) +
      (Number.isFinite(destinationCharges) ? destinationCharges : 0)
  );
  if (
    !errors.freightCharges &&
    !errors.originCharges &&
    !errors.destinationCharges &&
    totalPrice <= 0
  ) {
    errors.freightCharges =
      "Total quote price (Freight + Origin + Destination) must be greater than 0.";
  }

  const transitTimeDays = Number(raw.transitTimeDays);
  if (
    !Number.isFinite(transitTimeDays) ||
    transitTimeDays <= 0 ||
    transitTimeDays > 365
  ) {
    errors.transitTimeDays =
      "Transit Time must be between 1 and 365 days.";
  }

  const quoteValidityDate =
    typeof raw.quoteValidityDate === "string"
      ? raw.quoteValidityDate.trim()
      : "";
  if (!isValidIsoDate(quoteValidityDate)) {
    errors.quoteValidityDate =
      "Validity of Quote must be a valid YYYY-MM-DD date.";
  } else {
    // Allow 1-day UTC buffer so users in western/eastern timezones can pick today's local date cleanly
    const minValidEpoch = nowMs - 36 * 60 * 60 * 1000;
    const [y, m, d] = quoteValidityDate.split("-").map(Number);
    const validityEndOfDayUtc = Date.UTC(y, m - 1, d, 23, 59, 59, 999);
    if (validityEndOfDayUtc < minValidEpoch) {
      errors.quoteValidityDate =
        "Validity of Quote date cannot be in the past.";
    }
  }

  if (Object.keys(errors).length > 0) {
    const firstMessage = Object.values(errors)[0];
    return { valid: false, message: firstMessage, errors };
  }

  return {
    valid: true,
    data: {
      carrierName,
      carrierKey: normalizeCarrierKey(carrierName),
      freightCharges: roundCurrency(freightCharges),
      originCharges: roundCurrency(originCharges),
      destinationCharges: roundCurrency(destinationCharges),
      totalPrice,
      transitTimeDays: Math.round(transitTimeDays),
      quoteValidityDate,
      notes: (raw.notes ?? "").trim().slice(0, 300),
    },
  };
}
