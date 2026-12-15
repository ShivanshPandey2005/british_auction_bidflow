import type { LeaderboardEntry } from "../types/auction";
import { formatMoney } from "../utils/format";

interface LeaderboardTableProps {
  leaderboard: LeaderboardEntry[];
}

export function LeaderboardTable({ leaderboard }: LeaderboardTableProps) {
  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3.5 sm:px-5">
        <h2 className="text-sm font-semibold text-slate-900">
          Supplier Ranking (L1, L2, L3…)
        </h2>
        <span className="text-xs text-slate-500">
          {leaderboard.length}{" "}
          {leaderboard.length === 1 ? "supplier" : "suppliers"}
        </span>
      </div>

      {leaderboard.length === 0 ? (
        <div className="px-5 py-8 text-center text-sm text-slate-500">
          No quotes submitted yet.
        </div>
      ) : (
        <>
          {/* Mobile List */}
          <div className="divide-y divide-slate-100 md:hidden">
            {leaderboard.map((entry) => {
              const isL1 = entry.rank === 1;
              return (
                <div
                  key={entry.id}
                  className={`p-4 ${isL1 ? "bg-emerald-50/40" : ""}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={`inline-flex rounded-md px-2 py-0.5 text-xs font-semibold tabular-nums ${
                          isL1
                            ? "bg-emerald-600 text-white"
                            : "bg-slate-100 text-slate-700"
                        }`}
                      >
                        {entry.rankLabel}
                      </span>
                      <span className="text-sm font-semibold text-slate-900">
                        {entry.carrierName}
                      </span>
                    </div>
                    <span className="text-sm font-bold text-slate-900 tabular-nums">
                      {formatMoney(entry.totalPrice)}
                    </span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 tabular-nums">
                    <span>
                      F/O/D: {formatMoney(entry.freightCharges)} /{" "}
                      {formatMoney(entry.originCharges)} /{" "}
                      {formatMoney(entry.destinationCharges)}
                    </span>
                    <span>
                      {entry.transitTimeDays}d · Valid {entry.quoteValidityDate}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop Table */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <tr>
                  <th className="px-4 py-2.5">Rank</th>
                  <th className="px-4 py-2.5">Carrier</th>
                  <th className="px-4 py-2.5 text-right">Charges (F / O / D)</th>
                  <th className="px-4 py-2.5 text-right">Total Bid</th>
                  <th className="px-4 py-2.5 text-center">Transit</th>
                  <th className="px-4 py-2.5">Validity</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {leaderboard.map((entry) => {
                  const isL1 = entry.rank === 1;
                  return (
                    <tr
                      key={entry.id}
                      className={isL1 ? "bg-emerald-50/40" : "hover:bg-slate-50"}
                    >
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={`inline-flex rounded-md px-2 py-0.5 text-xs font-semibold tabular-nums ${
                            isL1
                              ? "bg-emerald-600 text-white"
                              : "bg-slate-100 text-slate-700"
                          }`}
                        >
                          {entry.rankLabel}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-900">
                        {entry.carrierName}
                      </td>
                      <td className="px-4 py-3 text-right text-xs text-slate-500 tabular-nums whitespace-nowrap">
                        {formatMoney(entry.freightCharges)} /{" "}
                        {formatMoney(entry.originCharges)} /{" "}
                        {formatMoney(entry.destinationCharges)}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                        {formatMoney(entry.totalPrice)}
                      </td>
                      <td className="px-4 py-3 text-center text-xs text-slate-600 tabular-nums whitespace-nowrap">
                        {entry.transitTimeDays} days
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 tabular-nums whitespace-nowrap">
                        {entry.quoteValidityDate}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
