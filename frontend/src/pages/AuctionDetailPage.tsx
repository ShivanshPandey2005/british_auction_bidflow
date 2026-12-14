import { useState } from "react";
import { ArrowLeft } from "lucide-react";
import { forceCloseRfq } from "../api/client";
import { ActivityTimeline } from "../components/ActivityTimeline";
import { BidHistoryTable } from "../components/BidHistoryTable";
import { LeaderboardTable } from "../components/LeaderboardTable";
import { LiveCountdown } from "../components/LiveCountdown";
import { QuoteSubmissionForm } from "../components/QuoteSubmissionForm";
import { StatusBadge } from "../components/StatusBadge";
import type { RfqDetailResponse, SubmitBidResponse } from "../types/auction";
import {
  formatDateTime,
  formatMoney,
  formatTriggerDescription,
} from "../utils/format";

interface AuctionDetailPageProps {
  detail: RfqDetailResponse;
  nowMs: number;
  onBack: () => void;
  onDetailUpdated: (updated: RfqDetailResponse) => void;
}

export function AuctionDetailPage({
  detail,
  nowMs,
  onBack,
  onDetailUpdated,
}: AuctionDetailPageProps) {
  const { rfq, leaderboard, bids, activityLogs } = detail;
  const [forceClosing, setForceClosing] = useState(false);

  const handleBidSuccess = (res: SubmitBidResponse) => {
    onDetailUpdated(res.detail);
  };

  const handleForceClose = async () => {
    if (!window.confirm(`Force close ${rfq.referenceId} now?`)) return;
    setForceClosing(true);
    try {
      const updated = await forceCloseRfq(
        rfq.id,
        "Manually force-closed by Buyer."
      );
      onDetailUpdated(updated);
    } finally {
      setForceClosing(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Auctions
        </button>

        {(rfq.status === "ACTIVE" || rfq.status === "UPCOMING") && (
          <button
            type="button"
            onClick={handleForceClose}
            disabled={forceClosing}
            className="rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs font-medium text-rose-700 transition hover:bg-rose-50 disabled:opacity-50"
          >
            {forceClosing ? "Closing..." : "Force Close Auction"}
          </button>
        )}
      </div>

      {/* Summary Card */}
      <div className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="font-mono text-xs font-semibold text-slate-500">
            {rfq.referenceId}
          </span>
          <StatusBadge
            status={rfq.status}
            isInTriggerWindow={rfq.isInTriggerWindow}
          />
        </div>

        <h1 className="mt-2 text-xl font-bold text-slate-900">{rfq.name}</h1>

        <p className="mt-1 text-sm text-slate-500">
          {rfq.originLocation && rfq.destinationLocation
            ? `${rfq.originLocation} → ${rfq.destinationLocation} · `
            : ""}
          Pickup / Service Date: {rfq.pickupServiceDate}
        </p>

        {/* Key Numbers Row */}
        <div className="mt-5 grid grid-cols-1 gap-4 border-t border-slate-100 pt-5 sm:grid-cols-4">
          <div>
            <div className="text-xs text-slate-500">Current Lowest Bid</div>
            <div className="mt-1 text-lg font-bold text-slate-900 tabular-nums">
              {formatMoney(rfq.currentLowestBid, rfq.currency)}
            </div>
            <div className="text-xs text-slate-500">
              {rfq.currentLowestCarrier ?? "No bids yet"}
            </div>
          </div>

          <div>
            <div className="text-xs text-slate-500">Current Bid Close Time</div>
            <div className="mt-1">
              <LiveCountdown rfq={rfq} nowMs={nowMs} />
            </div>
          </div>

          <div>
            <div className="text-xs text-slate-500">Forced Bid Close Time</div>
            <div className="mt-1 text-sm font-semibold text-slate-900 tabular-nums">
              {rfq.forcedBidCloseTime
                ? formatDateTime(rfq.forcedBidCloseTime)
                : "N/A"}
            </div>
            <div className="text-xs text-slate-500">Hard stop ceiling</div>
          </div>

          <div>
            <div className="text-xs text-slate-500">Auction Configuration</div>
            {rfq.britishAuctionEnabled ? (
              <>
                <div className="mt-1 text-sm font-semibold text-slate-900">
                  Trigger Window (X): {rfq.triggerWindowMinutes}m · Extension
                  (Y): +{rfq.extensionDurationMinutes}m
                </div>
                <div className="text-xs text-slate-500">
                  {formatTriggerDescription(
                    rfq.extensionTriggerType,
                    rfq.triggerWindowMinutes,
                    rfq.extensionDurationMinutes
                  )}
                </div>
              </>
            ) : (
              <div className="mt-1 text-sm text-slate-600">
                Standard Fixed Close
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-7">
          <LeaderboardTable leaderboard={leaderboard} currency={rfq.currency} />
          <BidHistoryTable bids={bids} currency={rfq.currency} />
        </div>

        <div className="space-y-6 lg:col-span-5">
          <QuoteSubmissionForm
            rfq={rfq}
            leaderboard={leaderboard}
            onBidSuccess={handleBidSuccess}
          />
          <ActivityTimeline logs={activityLogs} />
        </div>
      </div>
    </div>
  );
}
