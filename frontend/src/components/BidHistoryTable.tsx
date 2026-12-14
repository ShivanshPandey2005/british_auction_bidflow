import { useState } from "react";
import type { BidDto, SupportedCurrency } from "../types/auction";
import { formatDateTime, formatMoney } from "../utils/format";

interface BidHistoryTableProps {
  bids: BidDto[];
  currency: SupportedCurrency;
}

export function BidHistoryTable({ bids, currency }: BidHistoryTableProps) {
  const [sortBy, setSortBy] = useState<"price" | "time">("price");

  const sortedBids = [...bids].sort((a, b) =>
    sortBy === "price"
      ? a.totalPrice - b.totalPrice || a.submittedAt - b.submittedAt
      : b.submittedAt - a.submittedAt
  );

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
        <h2 className="text-sm font-semibold text-slate-900">
          All Supplier Bids ({bids.length})
        </h2>

        <button
          type="button"
          onClick={() =>
            setSortBy((prev) => (prev === "price" ? "time" : "price"))
          }
          className="text-xs font-medium text-indigo-600 hover:text-indigo-700"
        >
          Sort by: {sortBy === "price" ? "Lowest Price" : "Latest First"}
        </button>
      </div>

      {sortedBids.length === 0 ? (
        <div className="px-5 py-8 text-center text-sm text-slate-500">
          No bids submitted yet.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
              <tr>
                <th className="px-4 py-2.5">Carrier</th>
                <th className="px-4 py-2.5 text-right">Total Bid</th>
                <th className="px-4 py-2.5 text-center">Transit</th>
                <th className="px-4 py-2.5">Validity</th>
                <th className="px-4 py-2.5 text-right">Submitted</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {sortedBids.map((bid) => (
                <tr
                  key={bid.id}
                  className={
                    bid.isLatestForCarrier
                      ? "bg-white hover:bg-slate-50"
                      : "text-slate-400 hover:bg-slate-50"
                  }
                >
                  <td className="px-4 py-2.5 font-medium text-slate-900">
                    <span>{bid.carrierName}</span>
                    {!bid.isLatestForCarrier && (
                      <span className="ml-2 text-[11px] font-normal text-slate-400">
                        (older bid)
                      </span>
                    )}
                    {bid.triggeredExtension && (
                      <span className="ml-2 rounded bg-indigo-50 px-1.5 py-0.5 text-[11px] font-medium text-indigo-700">
                        Extended
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums whitespace-nowrap">
                    <div className="font-semibold text-slate-900">
                      {formatMoney(bid.totalPrice, currency)}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {formatMoney(bid.freightCharges, currency)} /{" "}
                      {formatMoney(bid.originCharges, currency)} /{" "}
                      {formatMoney(bid.destinationCharges, currency)}
                    </div>
                  </td>
                  <td className="px-4 py-2.5 text-center text-xs tabular-nums whitespace-nowrap">
                    {bid.transitTimeDays}d
                  </td>
                  <td className="px-4 py-2.5 text-xs tabular-nums whitespace-nowrap">
                    {bid.quoteValidityDate}
                  </td>
                  <td className="px-4 py-2.5 text-right text-xs text-slate-500 tabular-nums whitespace-nowrap">
                    {formatDateTime(bid.submittedAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
