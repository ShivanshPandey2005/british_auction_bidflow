import type { RfqDto } from "../types/auction";
import { formatCountdown, formatDateTime } from "../utils/format";

interface LiveCountdownProps {
  rfq: RfqDto;
  nowMs: number;
}

export function LiveCountdown({ rfq, nowMs }: LiveCountdownProps) {
  const effectiveClose =
    rfq.britishAuctionEnabled && rfq.forcedBidCloseTime !== null
      ? Math.min(rfq.currentBidCloseTime, rfq.forcedBidCloseTime)
      : rfq.currentBidCloseTime;

  if (rfq.status === "UPCOMING") {
    const untilStart = Math.max(0, rfq.bidStartTime - nowMs);
    return (
      <div>
        <div className="text-sm font-medium text-sky-700 tabular-nums">
          Opens in {formatCountdown(untilStart)}
        </div>
        <div className="text-xs text-slate-500 tabular-nums">
          Closes {formatDateTime(rfq.currentBidCloseTime)}
        </div>
      </div>
    );
  }

  if (rfq.status === "ACTIVE") {
    const remainingMs = Math.max(0, effectiveClose - nowMs);
    return (
      <div>
        <div className="text-sm font-semibold text-slate-900 tabular-nums">
          {formatDateTime(rfq.currentBidCloseTime)}
        </div>
        <div
          className={`text-xs font-medium tabular-nums ${
            rfq.isInTriggerWindow ? "text-amber-700" : "text-emerald-700"
          }`}
        >
          {formatCountdown(remainingMs)} remaining
          {rfq.wasExtended ? ` · Extended +${rfq.totalExtendedMinutes}m` : ""}
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="text-sm font-medium text-slate-700 tabular-nums">
        {formatDateTime(rfq.currentBidCloseTime)}
      </div>
      {rfq.wasExtended && (
        <div className="text-xs text-slate-500">
          Extended +{rfq.totalExtendedMinutes}m
        </div>
      )}
    </div>
  );
}
