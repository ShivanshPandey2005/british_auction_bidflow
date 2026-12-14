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

const SUGGESTED_CARRIERS = [
  "Maersk Line",
  "CMA CGM",
  "Hapag-Lloyd",
  "MSC Logistics",
  "DHL Global Forwarding",
];

export function QuoteSubmissionForm({
  rfq,
  leaderboard,
  onBidSuccess,
}: QuoteSubmissionFormProps) {
  const initialTotal = rfq.currentLowestBid
    ? Math.max(100, Math.round(rfq.currentLowestBid * 0.96))
    : 4500;

  const [carrierName, setCarrierName] = useState("MSC Logistics");
  const [freightCharges, setFreightCharges] = useState(
    String(Math.round(initialTotal * 0.84))
  );
  const [originCharges, setOriginCharges] = useState(
    String(Math.round(initialTotal * 0.08))
  );
  const [destinationCharges, setDestinationCharges] = useState(
    String(Math.round(initialTotal * 0.08))
  );
  const [transitTimeDays, setTransitTimeDays] = useState("15");
  const [quoteValidityDate, setQuoteValidityDate] = useState(
    localDateToday(21)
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

  const fillBeatL1 = () => {
    if (rfq.currentLowestBid === null) return;
    const target = Math.max(10, Math.round(rfq.currentLowestBid * 0.96));
    const f = Math.round(target * 0.84);
    const o = Math.round(target * 0.08);
    const d = target - f - o;
    setFreightCharges(String(f));
    setOriginCharges(String(o));
    setDestinationCharges(String(d));
    setErrorMsg(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setSubmitting(true);

    try {
      const res = await submitBid(rfq.id, {
        carrierName,
        freightCharges: Number(freightCharges),
        originCharges: Number(originCharges),
        destinationCharges: Number(destinationCharges),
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
      <div className="rounded-xl border border-slate-200 bg-white p-5">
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
  const currentCarrierBid = leaderboard.find(
    (entry) => entry.carrierKey === normalizedKey
  );

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-slate-900">Submit a Quote</h2>
        {rfq.currentLowestBid !== null && (
          <button
            type="button"
            onClick={fillBeatL1}
            className="text-xs font-medium text-indigo-600 hover:text-indigo-700"
          >
            Auto-fill beat L1
          </button>
        )}
      </div>

      <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
        <div>
          <label className="block text-xs font-medium text-slate-700">
            Carrier Name
          </label>
          <input
            type="text"
            required
            list="carrier-options"
            value={carrierName}
            onChange={(e) => setCarrierName(e.target.value)}
            placeholder="Enter carrier name"
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
          />
          <datalist id="carrier-options">
            {Array.from(
              new Set([
                ...leaderboard.map((l) => l.carrierName),
                ...SUGGESTED_CARRIERS,
              ])
            ).map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
          {currentCarrierBid && (
            <p className="mt-1 text-xs text-slate-500">
              Current bid: {formatMoney(currentCarrierBid.totalPrice, rfq.currency)}{" "}
              ({currentCarrierBid.rankLabel}) — submit lower to update.
            </p>
          )}
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          <div>
            <label className="block text-xs font-medium text-slate-700">
              Freight ({rfq.currency})
            </label>
            <input
              type="number"
              min="0"
              step="0.01"
              required
              value={freightCharges}
              onChange={(e) => setFreightCharges(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm text-slate-900 tabular-nums focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700">
              Origin
            </label>
            <input
              type="number"
              min="0"
              step="0.01"
              required
              value={originCharges}
              onChange={(e) => setOriginCharges(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm text-slate-900 tabular-nums focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700">
              Destination
            </label>
            <input
              type="number"
              min="0"
              step="0.01"
              required
              value={destinationCharges}
              onChange={(e) => setDestinationCharges(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm text-slate-900 tabular-nums focus:border-indigo-500 focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="block text-xs font-medium text-slate-700">
              Transit Time (days)
            </label>
            <input
              type="number"
              min="1"
              max="365"
              required
              value={transitTimeDays}
              onChange={(e) => setTransitTimeDays(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 tabular-nums focus:border-indigo-500 focus:outline-none"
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
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 tabular-nums focus:border-indigo-500 focus:outline-none"
            />
          </div>
        </div>

        <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3.5 py-2.5 text-sm">
          <span className="text-slate-600">Total Quote</span>
          <span className="font-bold text-slate-900 tabular-nums">
            {formatMoney(totalQuote, rfq.currency)}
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
