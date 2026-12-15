import { useMemo, useState } from "react";
import { ApiError, submitBid } from "../api/client";
import type {
  LeaderboardEntry,
  RfqDto,
  SubmitBidResponse,
} from "../types/auction";
import { formatMoney, localDateToday } from "../utils/format";

interface QuoteSubmissionFormProps {
  rfq: RfqDto;
  leaderboard: LeaderboardEntry[];
  onBidSuccess: (response: SubmitBidResponse) => void;
}

export function QuoteSubmissionForm({
  rfq,
  leaderboard,
  onBidSuccess,
}: QuoteSubmissionFormProps) {
  const [carrierName, setCarrierName] = useState("");
  const [freightCharges, setFreightCharges] = useState("");
  const [originCharges, setOriginCharges] = useState("");
  const [destinationCharges, setDestinationCharges] = useState("");
  const [transitTimeDays, setTransitTimeDays] = useState("");
  const [quoteValidityDate, setQuoteValidityDate] = useState(
    localDateToday(14)
  );
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const totalQuote = useMemo(() => {
    const f = Number(freightCharges) || 0;
    const o = Number(originCharges) || 0;
    const d = Number(destinationCharges) || 0;
    return Math.round((f + o + d) * 100) / 100;
  }, [freightCharges, originCharges, destinationCharges]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setSubmitting(true);

    try {
      const res = await submitBid(rfq.id, {
        carrierName,
        freightCharges: Number(freightCharges),
        originCharges: Number(originCharges || 0),
        destinationCharges: Number(destinationCharges || 0),
        transitTimeDays: Number(transitTimeDays),
        quoteValidityDate,
      });

      onBidSuccess(res);
      const ext = res.extensionEvaluation;
      setSuccessMsg(
        ext.shouldExtend
          ? `Bid accepted (L${ext.bidRankAfter}). Auction extended by ${ext.addedMinutes} min.`
          : `Bid accepted (L${ext.bidRankAfter}).`
      );
      setFreightCharges("");
      setOriginCharges("");
      setDestinationCharges("");
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError
          ? err.message
          : "Failed to submit quote. Please try again."
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (rfq.status !== "ACTIVE") {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
        <h2 className="text-sm font-semibold text-slate-900">Submit a Quote</h2>
        <p className="mt-1.5 text-sm text-slate-500">
          {rfq.status === "UPCOMING"
            ? "Bidding opens at the scheduled Bid Start Time."
            : rfq.status === "FORCE_CLOSED"
            ? "This auction is Force Closed and no longer accepts bids."
            : "This auction is Closed and no longer accepts bids."}
        </p>
      </div>
    );
  }

  const normalizedKey = carrierName.trim().toLowerCase().replace(/\s+/g, " ");
  const currentCarrierBid = normalizedKey
    ? leaderboard.find((entry) => entry.carrierKey === normalizedKey)
    : undefined;

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
      <h2 className="text-sm font-semibold text-slate-900">Submit a Quote</h2>

      <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
        <div>
          <label className="block text-xs font-medium text-slate-700">
            Carrier Name
          </label>
          <input
            type="text"
            required
            value={carrierName}
            onChange={(e) => setCarrierName(e.target.value)}
            placeholder="e.g. Maersk Line"
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
          />
          {currentCarrierBid && (
            <p className="mt-1 text-xs text-slate-500">
              Current bid: {formatMoney(currentCarrierBid.totalPrice)} (
              {currentCarrierBid.rankLabel}) — submit lower to update.
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-2.5">
          <div>
            <label className="block text-xs font-medium text-slate-700">
              Freight ($)
            </label>
            <input
              type="number"
              min="0"
              step="0.01"
              required
              placeholder="0"
              value={freightCharges}
              onChange={(e) => setFreightCharges(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm text-slate-900 tabular-nums focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700">
              Origin ($)
            </label>
            <input
              type="number"
              min="0"
              step="0.01"
              required
              placeholder="0"
              value={originCharges}
              onChange={(e) => setOriginCharges(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm text-slate-900 tabular-nums focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700">
              Destination ($)
            </label>
            <input
              type="number"
              min="0"
              step="0.01"
              required
              placeholder="0"
              value={destinationCharges}
              onChange={(e) => setDestinationCharges(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm text-slate-900 tabular-nums focus:border-indigo-500 focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-2.5">
          <div>
            <label className="block text-xs font-medium text-slate-700">
              Transit Time (days)
            </label>
            <input
              type="number"
              min="1"
              max="365"
              required
              placeholder="15"
              value={transitTimeDays}
              onChange={(e) => setTransitTimeDays(e.target.value)}
              className="mt-1 w-full min-w-0 max-w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 tabular-nums focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700">
              Quote Validity
            </label>
            <input
              type="date"
              required
              min={localDateToday(0)}
              value={quoteValidityDate}
              onChange={(e) => setQuoteValidityDate(e.target.value)}
              className="mt-1 w-full min-w-0 max-w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 tabular-nums focus:border-indigo-500 focus:outline-none"
            />
          </div>
        </div>

        <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3.5 py-2.5 text-sm">
          <span className="text-slate-600">Total Quote</span>
          <span className="font-bold text-slate-900 tabular-nums">
            {formatMoney(totalQuote)}
          </span>
        </div>

        {errorMsg && (
          <div className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">
            {errorMsg}
          </div>
        )}

        {successMsg && (
          <div className="rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-700">
            {successMsg}
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-indigo-700 disabled:opacity-50"
        >
          {submitting ? "Submitting..." : "Submit Quote"}
        </button>
      </form>
    </div>
  );
}
