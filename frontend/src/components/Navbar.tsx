import { Gavel, RotateCcw } from "lucide-react";

export type AppView = "list" | "detail" | "create" | "docs";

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
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-8">
          <button
            type="button"
            onClick={() => onNavigate("list")}
            className="flex items-center gap-2.5 text-left transition hover:opacity-80"
          >
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white">
              <Gavel className="h-4 w-4" />
            </div>
            <span className="text-base font-bold tracking-tight text-slate-900">
              British Auction RFQ
            </span>
          </button>

          <nav className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onNavigate("list")}
              className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${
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
              className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                currentView === "create"
                  ? "bg-slate-100 text-slate-900"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Create RFQ
            </button>
            <button
              type="button"
              onClick={() => onNavigate("docs")}
              className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                currentView === "docs"
                  ? "bg-slate-100 text-slate-900"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Architecture &amp; Schema
            </button>
          </nav>
        </div>

        <button
          type="button"
          onClick={onResetDemo}
          disabled={resetting}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50 hover:text-slate-900 disabled:opacity-50"
          title="Restore sample auctions"
        >
          <RotateCcw
            className={`h-3.5 w-3.5 ${resetting ? "animate-spin" : ""}`}
          />
          Reset Demo
        </button>
      </div>
    </header>
  );
}
