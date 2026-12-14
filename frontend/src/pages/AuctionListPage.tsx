import { useMemo, useState } from "react";
import { ArrowDownUp, ChevronRight, Plus, Search } from "lucide-react";
import { LiveCountdown } from "../components/LiveCountdown";
import { MetricsStrip } from "../components/MetricsStrip";
import { StatusBadge } from "../components/StatusBadge";
import type { RfqDto, SuccessMetricsSummary } from "../types/auction";
import {
  formatDateTime,
  formatMoney,
  formatTriggerShort,
} from "../utils/format";

type SortMode = "newest" | "lowest_bid" | "closing_soon";

interface AuctionListPageProps {
  rfqs: RfqDto[];
  metrics: SuccessMetricsSummary | null;
  nowMs: number;
  loading: boolean;
  typeFilter: "british" | "standard" | "all";
  onChangeTypeFilter: (t: "british" | "standard" | "all") => void;
  statusFilter: string;
  onChangeStatusFilter: (s: string) => void;
  searchQuery: string;
  onChangeSearchQuery: (q: string) => void;
  onSelectRfq: (id: string) => void;
  onCreateClick: () => void;
}

export function AuctionListPage({
  rfqs,
  metrics,
  nowMs,
  loading,
  typeFilter,
  onChangeTypeFilter,
  statusFilter,
  onChangeStatusFilter,
  searchQuery,
  onChangeSearchQuery,
  onSelectRfq,
  onCreateClick,
}: AuctionListPageProps) {
  const [sortBy, setSortBy] = useState<SortMode>("newest");

  const sortedRfqs = useMemo(() => {
    const copy = [...rfqs];
    if (sortBy === "lowest_bid") {
      return copy.sort((a, b) => {
        const pa = a.currentLowestBid ?? Infinity;
        const pb = b.currentLowestBid ?? Infinity;
        return pa - pb || b.createdAt - a.createdAt;
      });
    }
    if (sortBy === "closing_soon") {
      return copy.sort((a, b) => {
        const activeA = a.status === "ACTIVE" ? 0 : 1;
        const activeB = b.status === "ACTIVE" ? 0 : 1;
        if (activeA !== activeB) return activeA - activeB;
        return a.currentBidCloseTime - b.currentBidCloseTime;
      });
    }
    return copy;
  }, [rfqs, sortBy]);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">British Auctions</h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Click any RFQ below to view L1/L2/L3 rankings, all bids sorted by
            price, activity log, or submit a quote.
          </p>
        </div>

        <button
          type="button"
          onClick={onCreateClick}
          className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-indigo-700"
        >
          <Plus className="h-4 w-4" />
          Create RFQ
        </button>
      </div>

      {/* Top Metrics Summary (includes Lowest Active Bid right at the top) */}
      {metrics && (
        <MetricsStrip metrics={metrics} rfqs={rfqs} onSelectRfq={onSelectRfq} />
      )}

      {/* Simple Filters + Sort + Search */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-xs">
            {(
              [
                { id: "ALL", label: "All" },
                { id: "ACTIVE", label: "Active" },
                { id: "CLOSED", label: "Closed" },
                { id: "FORCE_CLOSED", label: "Force Closed" },
              ] as const
            ).map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => onChangeStatusFilter(s.id)}
                className={`rounded-md px-3 py-1.5 font-medium transition ${
                  statusFilter === s.id
                    ? "bg-slate-900 text-white"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>

          <label className="inline-flex cursor-pointer items-center gap-1.5 px-2 text-xs text-slate-600">
            <input
              type="checkbox"
              checked={typeFilter === "all"}
              onChange={(e) =>
                onChangeTypeFilter(e.target.checked ? "all" : "british")
              }
              className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600"
            />
            Include Standard RFQs
          </label>
        </div>

        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortMode)}
            aria-label="Sort auctions"
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-indigo-500 focus:outline-none"
          >
            <option value="newest">Sort: Newest</option>
            <option value="lowest_bid">Sort: Lowest Bid First</option>
            <option value="closing_soon">Sort: Closing Soon</option>
          </select>

          <div className="relative flex-1 sm:w-60 sm:flex-none">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => onChangeSearchQuery(e.target.value)}
              placeholder="Search RFQ name or ID..."
              className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Auction Listing Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {loading ? (
          <div className="p-10 text-center text-sm text-slate-500">
            Loading auctions...
          </div>
        ) : sortedRfqs.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            No auctions match your filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <tr>
                  <th className="px-5 py-3">RFQ Name / ID</th>
                  <th className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() =>
                        setSortBy((prev) =>
                          prev === "lowest_bid" ? "newest" : "lowest_bid"
                        )
                      }
                      className="inline-flex items-center gap-1 font-medium text-slate-600 hover:text-slate-900"
                      title="Click to sort by lowest bid"
                    >
                      Current Lowest Bid
                      <ArrowDownUp className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-4 py-3">Current Bid Close Time</th>
                  <th className="px-4 py-3">Forced Close Time</th>
                  <th className="px-4 py-3">Auction Status</th>
                  <th className="px-4 py-3 text-right" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sortedRfqs.map((rfq) => (
                  <tr
                    key={rfq.id}
                    onClick={() => onSelectRfq(rfq.id)}
                    className="cursor-pointer transition hover:bg-slate-50"
                  >
                    <td className="px-5 py-4">
                      <div className="font-medium text-slate-900">
                        {rfq.name}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500">
                        <span className="font-mono text-slate-700">
                          {rfq.referenceId}
                        </span>
                        {rfq.britishAuctionEnabled ? (
                          <span>
                            {" "}
                            · Last {rfq.triggerWindowMinutes}m → +
                            {rfq.extensionDurationMinutes}m (
                            {formatTriggerShort(rfq.extensionTriggerType)})
                          </span>
                        ) : (
                          <span> · Standard Fixed Close</span>
                        )}
                      </div>
                    </td>

                    <td className="px-4 py-4 text-right whitespace-nowrap">
                      {rfq.currentLowestBid !== null ? (
                        <div>
                          <div className="font-semibold text-slate-900 tabular-nums">
                            {formatMoney(rfq.currentLowestBid, rfq.currency)}
                          </div>
                          <div className="text-xs text-slate-500">
                            {rfq.currentLowestCarrier}
                          </div>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">
                          No bids yet
                        </span>
                      )}
                    </td>

                    <td className="px-4 py-4 whitespace-nowrap">
                      <LiveCountdown rfq={rfq} nowMs={nowMs} />
                    </td>

                    <td className="px-4 py-4 text-sm text-slate-700 tabular-nums whitespace-nowrap">
                      {rfq.forcedBidCloseTime
                        ? formatDateTime(rfq.forcedBidCloseTime)
                        : "—"}
                    </td>

                    <td className="px-4 py-4 whitespace-nowrap">
                      <StatusBadge
                        status={rfq.status}
                        isInTriggerWindow={rfq.isInTriggerWindow}
                      />
                    </td>

                    <td className="px-4 py-4 text-right whitespace-nowrap">
                      <span className="inline-flex items-center gap-0.5 text-xs font-medium text-indigo-600">
                        Open
                        <ChevronRight className="h-3.5 w-3.5" />
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
