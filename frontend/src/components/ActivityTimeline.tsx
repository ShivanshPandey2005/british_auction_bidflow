import type { ActivityLogDto } from "../types/auction";
import { formatDateTime } from "../utils/format";

interface ActivityTimelineProps {
  logs: ActivityLogDto[];
}

export function ActivityTimeline({ logs }: ActivityTimelineProps) {
  const getTag = (eventType: ActivityLogDto["eventType"]) => {
    switch (eventType) {
      case "TIME_EXTENDED":
        return {
          label: "Extended",
          cls: "bg-indigo-50 text-indigo-700",
        };
      case "EXTENSION_CAPPED":
        return {
          label: "Forced Cap",
          cls: "bg-amber-50 text-amber-800",
        };
      case "EXTENSION_SKIPPED":
        return {
          label: "No Extension",
          cls: "bg-slate-100 text-slate-600",
        };
      case "BID_SUBMITTED":
        return {
          label: "Bid",
          cls: "bg-emerald-50 text-emerald-700",
        };
      case "AUCTION_FORCE_CLOSED":
        return {
          label: "Force Closed",
          cls: "bg-rose-50 text-rose-700",
        };
      case "AUCTION_CLOSED":
        return {
          label: "Closed",
          cls: "bg-slate-100 text-slate-700",
        };
      case "AUCTION_CREATED":
        return {
          label: "Created",
          cls: "bg-sky-50 text-sky-700",
        };
    }
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white">
      <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
        <h2 className="text-sm font-semibold text-slate-900">Activity Log</h2>
        <span className="text-xs text-slate-500">{logs.length} events</span>
      </div>

      <div className="max-h-[460px] divide-y divide-slate-100 overflow-y-auto">
        {logs.map((log) => {
          const tag = getTag(log.eventType);
          return (
            <div key={log.id} className="px-5 py-3.5">
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${tag.cls}`}
                >
                  {tag.label}
                </span>
                <span className="text-[11px] text-slate-400 tabular-nums">
                  {formatDateTime(log.createdAt)}
                </span>
              </div>

              <div className="mt-1.5 text-sm font-medium text-slate-900">
                {log.summary}
              </div>

              {log.reason && (
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  {log.reason}
                </p>
              )}

              {log.previousCloseTime &&
                log.newCloseTime &&
                log.newCloseTime !== log.previousCloseTime && (
                  <p className="mt-1 text-xs font-medium text-indigo-700 tabular-nums">
                    Close time: {formatDateTime(log.previousCloseTime)} →{" "}
                    {formatDateTime(log.newCloseTime)}
                  </p>
                )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
