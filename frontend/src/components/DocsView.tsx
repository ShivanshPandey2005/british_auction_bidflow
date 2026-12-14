import { ArrowRight, Database, Layers, Server, ShieldCheck } from "lucide-react";

export function DocsView() {
  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-xl font-bold text-slate-900">
          Architecture &amp; Database Schema
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          System overview and table definitions (also documented in{" "}
          <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-slate-800">
            docs/HLD.md
          </code>{" "}
          and{" "}
          <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-slate-800">
            docs/SCHEMA.md
          </code>
          ).
        </p>
      </div>

      {/* High-Level Architecture Diagram */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-2xs space-y-5">
        <div className="flex items-center gap-2">
          <Layers className="h-5 w-5 text-indigo-600" />
          <h2 className="text-lg font-semibold text-slate-900">
            1. High-Level Architecture (HLD)
          </h2>
        </div>

        <div className="grid grid-cols-1 items-center gap-4 lg:grid-cols-7">
          <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-4 lg:col-span-2">
            <div className="text-xs font-bold uppercase tracking-wide text-sky-800">
              Frontend (React + Vite)
            </div>
            <ul className="mt-2 space-y-1 text-xs text-slate-700">
              <li>• Auction Listing</li>
              <li>• Live Countdown</li>
              <li>• Create RFQ + Validation</li>
              <li>• Quote Form + Leaderboard</li>
              <li>• SSE Event Listener</li>
            </ul>
          </div>

          <div className="flex flex-col items-center justify-center text-xs font-semibold text-slate-500">
            <span>REST JSON</span>
            <ArrowRight className="my-1 h-5 w-5 text-indigo-500" />
            <span>SSE Stream</span>
          </div>

          <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-4 lg:col-span-2">
            <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-indigo-800">
              <Server className="h-4 w-4" />
              Backend (Express API)
            </div>
            <ul className="mt-2 space-y-1 text-xs text-slate-700">
              <li>• Server Clock Checks</li>
              <li>• Input &amp; Lower-Price Validation</li>
              <li>• Auction Engine (Ranking, X, Y)</li>
              <li>• Trigger Rules (Bid / Rank / L1)</li>
              <li>• Forced Close Limit</li>
              <li>• Background Close Check + SSE</li>
            </ul>
          </div>

          <div className="flex flex-col items-center justify-center text-xs font-semibold text-slate-500">
            <span>ACID SQL</span>
            <ArrowRight className="my-1 h-5 w-5 text-emerald-600" />
            <span>BEGIN IMMEDIATE</span>
          </div>

          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 lg:col-span-1">
            <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-emerald-800">
              <Database className="h-4 w-4" />
              SQLite WAL
            </div>
            <ul className="mt-2 space-y-1 text-xs text-slate-700">
              <li>• rfqs</li>
              <li>• bids</li>
              <li>• auction_activity_logs</li>
            </ul>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 pt-2 sm:grid-cols-3">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              Transaction Safety
            </div>
            <p className="mt-1 text-xs text-slate-600">
              Bid submissions run inside SQLite{" "}
              <code>BEGIN IMMEDIATE</code> transactions so ranking, close
              extension, and activity logs update together.
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
            <div className="text-xs font-semibold text-slate-900">
              Forced Close Cap
            </div>
            <p className="mt-1 text-xs text-slate-600">
              <code>newClose = min(currentClose + Y, forcedClose)</code> is
              checked in both application code and SQL{" "}
              <code>CHECK (current_bid_close_time &lt;= forced_bid_close_time)</code>.
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
            <div className="text-xs font-semibold text-slate-900">
              Live Updates (SSE)
            </div>
            <p className="mt-1 text-xs text-slate-600">
              Server-Sent Events notify open tabs on <code>bid_placed</code>,{" "}
              <code>auction_extended</code>, and <code>auction_closed</code>.
            </p>
          </div>
        </div>
      </section>

      {/* Database Schema Tables */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-2xs space-y-5">
        <div className="flex items-center gap-2">
          <Database className="h-5 w-5 text-emerald-600" />
          <h2 className="text-lg font-semibold text-slate-900">
            2. Database Schema Design
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          {/* Table 1: rfqs */}
          <div className="rounded-xl border border-slate-200 overflow-hidden">
            <div className="border-b border-slate-200 bg-slate-900 px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-white">
              rfqs (Auction Configuration)
            </div>
            <div className="divide-y divide-slate-100 text-xs">
              {[
                ["id", "TEXT PK", "Unique RFQ identifier"],
                ["reference_id", "TEXT UNIQUE", "Display ID (RFQ-2026-...)"],
                ["name", "TEXT NOT NULL", "RFQ title / route name"],
                ["british_auction_enabled", "INTEGER (0/1)", "Toggle British Auction"],
                ["bid_start_time", "INTEGER", "Epoch ms start time"],
                ["original_bid_close_time", "INTEGER", "Initial close (> start)"],
                ["current_bid_close_time", "INTEGER", "Mutable extended close"],
                ["forced_bid_close_time", "INTEGER", "Hard stop (> original close)"],
                ["pickup_service_date", "TEXT", "ISO YYYY-MM-DD"],
                ["trigger_window_minutes", "INTEGER", "X minutes (> 0)"],
                ["extension_duration_minutes", "INTEGER", "Y minutes (> 0)"],
                ["extension_trigger_type", "TEXT ENUM", "BID_RECEIVED | ANY_RANK_CHANGE | L1_RANK_CHANGE"],
                ["extension_count", "INTEGER", "Total extensions triggered"],
              ].map(([col, type, desc]) => (
                <div key={col} className="px-3.5 py-2 flex justify-between gap-2">
                  <div>
                    <div className="font-mono font-semibold text-slate-900">
                      {col}
                    </div>
                    <div className="text-[11px] text-slate-500">{desc}</div>
                  </div>
                  <span className="shrink-0 font-mono text-[10px] font-semibold text-indigo-700">
                    {type}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Table 2: bids */}
          <div className="rounded-xl border border-slate-200 overflow-hidden">
            <div className="border-b border-slate-200 bg-indigo-700 px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-white">
              bids (Immutable Supplier Quotes)
            </div>
            <div className="divide-y divide-slate-100 text-xs">
              {[
                ["id", "TEXT PK", "Unique bid ID"],
                ["rfq_id", "TEXT FK → rfqs.id", "Parent RFQ"],
                ["carrier_name", "TEXT NOT NULL", "Supplier / Carrier display name"],
                ["carrier_key", "TEXT NOT NULL", "Normalized key for ranking"],
                ["freight_charges", "REAL >= 0", "Base freight rate"],
                ["origin_charges", "REAL >= 0", "Origin terminal/handling"],
                ["destination_charges", "REAL >= 0", "Dest. customs/delivery"],
                ["total_price", "REAL > 0", "Computed F + O + D"],
                ["transit_time_days", "INTEGER > 0", "Estimated transit duration"],
                ["quote_validity_date", "TEXT", "Quote expiration date"],
                ["is_latest_for_carrier", "INTEGER (0/1)", "1 = active quote for L1..Ln"],
                ["rank_at_submission", "INTEGER", "Rank achieved on submit"],
                ["was_in_trigger_window", "INTEGER (0/1)", "Submitted inside last Xm"],
                ["triggered_extension", "INTEGER (0/1)", "Whether bid extended close"],
              ].map(([col, type, desc]) => (
                <div key={col} className="px-3.5 py-2 flex justify-between gap-2">
                  <div>
                    <div className="font-mono font-semibold text-slate-900">
                      {col}
                    </div>
                    <div className="text-[11px] text-slate-500">{desc}</div>
                  </div>
                  <span className="shrink-0 font-mono text-[10px] font-semibold text-indigo-700">
                    {type}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Table 3: auction_activity_logs */}
          <div className="rounded-xl border border-slate-200 overflow-hidden">
            <div className="border-b border-slate-200 bg-emerald-700 px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-white">
              auction_activity_logs (Audit Trail)
            </div>
            <div className="divide-y divide-slate-100 text-xs">
              {[
                ["id", "TEXT PK", "Unique event ID"],
                ["rfq_id", "TEXT FK → rfqs.id", "Parent RFQ"],
                ["event_type", "TEXT ENUM", "AUCTION_CREATED | BID_SUBMITTED | TIME_EXTENDED | EXTENSION_CAPPED | EXTENSION_SKIPPED | AUCTION_CLOSED | AUCTION_FORCE_CLOSED"],
                ["actor_name", "TEXT", "Carrier, Buyer, or Engine"],
                ["bid_id", "TEXT FK → bids.id", "Related bid (nullable)"],
                ["summary", "TEXT", "Headline event description"],
                ["reason", "TEXT", "Human-readable trigger/cap reason"],
                ["previous_close_time", "INTEGER", "Close time before event"],
                ["new_close_time", "INTEGER", "Close time after event"],
                ["extension_minutes", "REAL", "Actual minutes added"],
                ["metadata_json", "TEXT JSON", "Rank shifts & breakdown"],
                ["created_at", "INTEGER", "Event epoch ms"],
              ].map(([col, type, desc]) => (
                <div key={col} className="px-3.5 py-2 flex justify-between gap-2">
                  <div>
                    <div className="font-mono font-semibold text-slate-900">
                      {col}
                    </div>
                    <div className="text-[11px] text-slate-500">{desc}</div>
                  </div>
                  <span className="shrink-0 font-mono text-[10px] font-semibold text-emerald-700">
                    {type}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
