import type { ExtensionTriggerType, SupportedCurrency } from "../types/auction";

const CURRENCY_SYMBOLS: Record<SupportedCurrency, string> = {
  USD: "$",
  EUR: "€",
  GBP: "£",
  INR: "₹",
  SGD: "S$",
  AED: "AED ",
};

export function formatMoney(
  amount: number | null | undefined,
  currency: SupportedCurrency = "USD"
): string {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) {
    return "—";
  }
  const symbol = CURRENCY_SYMBOLS[currency] ?? `${currency} `;
  const formatted = amount.toLocaleString("en-US", {
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return `${symbol}${formatted}`;
}

export function formatDateTime(ts: number | null | undefined): string {
  if (!ts) return "—";
  return new Date(ts).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function formatShortTime(ts: number | null | undefined): string {
  if (!ts) return "—";
  return new Date(ts).toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function formatCountdown(remainingMs: number): string {
  if (remainingMs <= 0) return "00:00";
  const totalSeconds = Math.ceil(remainingMs / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const pad = (n: number) => String(n).padStart(2, "0");
  if (days > 0) return `${days}d ${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  if (hours > 0) return `${hours}:${pad(minutes)}:${pad(seconds)}`;
  return `${pad(minutes)}:${pad(seconds)}`;
}

export function formatTriggerShort(type: ExtensionTriggerType): string {
  switch (type) {
    case "BID_RECEIVED":
      return "Any Bid Received";
    case "ANY_RANK_CHANGE":
      return "Any Rank Change";
    case "L1_RANK_CHANGE":
      return "L1 Rank Change";
  }
}

export function formatTriggerDescription(
  type: ExtensionTriggerType,
  xMinutes: number,
  yMinutes: number
): string {
  switch (type) {
    case "BID_RECEIVED":
      return `Extends by +${yMinutes}m whenever any supplier submits a quote within the last ${xMinutes}m.`;
    case "ANY_RANK_CHANGE":
      return `Extends by +${yMinutes}m only if a bid inside the last ${xMinutes}m alters supplier rankings (L1, L2, L3...).`;
    case "L1_RANK_CHANGE":
      return `Extends by +${yMinutes}m only when the lowest bidder (L1) changes inside the last ${xMinutes}m.`;
  }
}

export function toLocalDateTimeInput(epochMs: number): string {
  const d = new Date(epochMs);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

export function localDateToday(daysOffset: number = 0): string {
  const d = new Date(Date.now() + daysOffset * 86_400_000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
