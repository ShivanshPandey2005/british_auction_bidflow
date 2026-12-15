import { Gavel, RotateCcw } from "lucide-react";

export type AppView = "list" | "detail" | "create";

interface NavbarProps {
  currentView: AppView;
  onNavigate: (view: AppView) => void;
  onResetDemo: () => void;
  resetting: boolean;
}

export function Navbar({
  currentView,
  onNavigate,
  onResetDemo,
  resetting,
}: NavbarProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-2.5 sm:flex-nowrap sm:gap-4 sm:px-6 sm:py-3">
        <button
          type="button"
          onClick={() => onNavigate("list")}
          className="flex items-center gap-2 text-left transition hover:opacity-80"
        >
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-600 text-white">
            <Gavel className="h-4 w-4" />
          </div>
          <span className="whitespace-nowrap text-sm font-bold tracking-tight text-slate-900 sm:text-base">
            British Auction RFQ
          </span>
        </button>

        <button
          type="button"
          onClick={onResetDemo}
          disabled={resetting}
          className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50 hover:text-slate-900 disabled:opacity-50 sm:order-3 sm:px-3"
          title="Restore sample auctions"
        >
          <RotateCcw
            className={`h-3.5 w-3.5 ${resetting ? "animate-spin" : ""}`}
          />
          Reset Demo
        </button>

        <nav className="flex w-full items-center gap-1 border-t border-slate-100 pt-2 sm:order-2 sm:ml-4 sm:w-auto sm:flex-1 sm:border-t-0 sm:pt-0">
          <button
            type="button"
            onClick={() => onNavigate("list")}
            className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium transition ${
              currentView === "list" || currentView === "detail"
                ? "bg-slate-100 text-slate-900"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Auctions
          </button>
          <button
            type="button"
            onClick={() => onNavigate("create")}
            className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium transition ${
              currentView === "create"
                ? "bg-slate-100 text-slate-900"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Create RFQ
          </button>
        </nav>
      </div>
    </header>
  );
}
