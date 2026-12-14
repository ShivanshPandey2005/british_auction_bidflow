import type { RfqDto, SuccessMetricsSummary } from "../types/auction";
import { formatMoney } from "../utils/format";

interface MetricsStripProps {
  metrics: SuccessMetricsSummary;
  rfqs: RfqDto[];
  onSelectRfq: (id: string) => void;
}

export function MetricsStrip({
  metrics,
  rfqs,
  onSelectRfq,
}: MetricsStripProps) {
  const lowestActiveRfq = rfqs
    .filter((r) => r.status === "ACTIVE" && r.currentLowestBid !== null)
    .sort((a, b) => (a.currentLowestBid ?? Infinity) - (b.currentLowestBid ?? Infinity))[0];

  return (
    <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-white px-5 py-3.5 sm:grid-cols-4">
      <div>
        <div className="text-xs text-slate-500">Lowest Active Bid</div>
        {lowestActiveRfq ? (
          <button
            type="button"
            onClick={() => onSelectRfq(lowestActiveRfq.id)}
            className="mt-0.5 text-left transition hover:opacity-80"
          >
            <div className="text-lg font-bold text-emerald-700 tabular-nums">
              {formatMoney(
                lowestActiveRfq.currentLowestBid,
                lowestActiveRfq.currency
              )}
            </div>
            <div className="truncate text-xs text-slate-500">
              {lowestActiveRfq.referenceId} ·{" "}
              {lowestActiveRfq.currentLowestCarrier}
            </div>
          </button>
        ) : (
          <div className="mt-0.5 text-lg font-semibold text-slate-400">—</div>
        )}
      </div>

      <div>
        <div className="text-xs text-slate-500">Avg Bids / British RFQ</div>
        <div className="mt-0.5 text-lg font-semibold text-slate-900 tabular-nums">
          {metrics.avgBidsPerBritishAuction.toFixed(1)}{" "}
          <span className="text-xs font-normal text-slate-500">
            (vs {metrics.avgBidsPerStandardRfq.toFixed(1)} std)
          </span>
        </div>
      </div>

      <div>
        <div className="text-xs text-slate-500">Avg Price Reduction</div>
        <div className="mt-0.5 text-lg font-semibold text-emerald-700 tabular-nums">
          {metrics.avgPriceReductionBritishPercent.toFixed(1)}%{" "}
          <span className="text-xs font-normal text-slate-500">
            (vs {metrics.avgPriceReductionStandardPercent.toFixed(1)}% std)
          </span>
        </div>
      </div>

      <div>
        <div className="text-xs text-slate-500">Total Buyer Savings</div>
        <div className="mt-0.5 text-lg font-semibold text-slate-900 tabular-nums">
          {formatMoney(metrics.totalSavingsUsdEquivalent, "USD")}
          <span className="ml-1.5 text-xs font-normal text-slate-500">
            ({metrics.totalExtensionsTriggered} ext)
          </span>
        </div>
      </div>
    </div>
  );
}
