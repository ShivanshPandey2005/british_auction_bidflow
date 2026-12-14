import type { AuctionStatus } from "../types/auction";

interface StatusBadgeProps {
  status: AuctionStatus;
  isInTriggerWindow?: boolean;
}

export function StatusBadge({
  status,
  isInTriggerWindow = false,
}: StatusBadgeProps) {
  const pill = (() => {
    switch (status) {
      case "ACTIVE":
        return (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            Active
          </span>
        );
      case "UPCOMING":
        return (
          <span className="inline-flex items-center rounded-full bg-sky-50 px-2.5 py-1 text-xs font-medium text-sky-700">
            Upcoming
          </span>
        );
      case "CLOSED":
        return (
          <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">
            Closed
          </span>
        );
      case "FORCE_CLOSED":
        return (
          <span className="inline-flex items-center rounded-full bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-700">
            Force Closed
          </span>
        );
    }
  })();

  return (
    <div className="inline-flex items-center gap-1.5">
      {pill}
      {status === "ACTIVE" && isInTriggerWindow && (
        <span className="rounded-full bg-amber-50 px-2 py-1 text-[11px] font-medium text-amber-800">
          Extending Window
        </span>
      )}
    </div>
  );
}
