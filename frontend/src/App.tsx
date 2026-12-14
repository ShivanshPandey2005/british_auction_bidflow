import { useCallback, useEffect, useRef, useState } from "react";
import { fetchRfqDetail, fetchRfqs, resetDemoData } from "./api/client";
import { DocsView } from "./components/DocsView";
import { Navbar, type AppView } from "./components/Navbar";
import { AuctionDetailPage } from "./pages/AuctionDetailPage";
import { AuctionListPage } from "./pages/AuctionListPage";
import { CreateRfqPage } from "./pages/CreateRfqPage";
import type {
  RfqDetailResponse,
  RfqDto,
  SuccessMetricsSummary,
} from "./types/auction";

export function App() {
  const [view, setView] = useState<AppView>("list");
  const [selectedRfqId, setSelectedRfqId] = useState<string | null>(null);

  const [rfqs, setRfqs] = useState<RfqDto[]>([]);
  const [metrics, setMetrics] = useState<SuccessMetricsSummary | null>(null);
  const [listLoading, setListLoading] = useState(true);
  const [detail, setDetail] = useState<RfqDetailResponse | null>(null);

  const [typeFilter, setTypeFilter] = useState<"british" | "standard" | "all">(
    "british"
  );
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [searchQuery, setSearchQuery] = useState("");

  const [resetting, setResetting] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const selectedRfqIdRef = useRef<string | null>(null);
  selectedRfqIdRef.current = selectedRfqId;
  const viewRef = useRef<AppView>("list");
  viewRef.current = view;

  const loadList = useCallback(async () => {
    try {
      const data = await fetchRfqs({
        type: typeFilter,
        status: statusFilter,
        q: searchQuery,
      });
      setRfqs(data.rfqs);
      setMetrics(data.metrics);
      setClockOffsetMs(data.serverTime - Date.now());
      setErrorBanner(null);
    } catch {
      setErrorBanner("Unable to reach RFQ backend API.");
    } finally {
      setListLoading(false);
    }
  }, [typeFilter, statusFilter, searchQuery]);

  const loadDetail = useCallback(async (id: string) => {
    try {
      const data = await fetchRfqDetail(id);
      setDetail(data);
      setClockOffsetMs(data.serverTime - Date.now());
      setErrorBanner(null);
    } catch {
      setErrorBanner("Could not load auction details.");
    }
  }, []);

  useEffect(() => {
    loadList();
  }, [loadList]);

  useEffect(() => {
    if (view === "detail" && selectedRfqId) {
      loadDetail(selectedRfqId);
    }
  }, [view, selectedRfqId, loadDetail]);

  const lastZeroRefreshRef = useRef<number>(0);
  useEffect(() => {
    const timer = setInterval(() => {
      const current = Date.now() + clockOffsetMs;
      setNowMs(current);

      const anyJustExpired = rfqs.some(
        (r) =>
          r.status === "ACTIVE" &&
          current >=
            (r.forcedBidCloseTime
              ? Math.min(r.currentBidCloseTime, r.forcedBidCloseTime)
              : r.currentBidCloseTime)
      );
      if (anyJustExpired && Date.now() - lastZeroRefreshRef.current > 2500) {
        lastZeroRefreshRef.current = Date.now();
        loadList();
        if (viewRef.current === "detail" && selectedRfqIdRef.current) {
          loadDetail(selectedRfqIdRef.current);
        }
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [clockOffsetMs, rfqs, loadList, loadDetail]);

  useEffect(() => {
    const source = new EventSource("/api/events");

    const refreshActiveViews = (eventRfqId?: string) => {
      loadList();
      if (
        viewRef.current === "detail" &&
        selectedRfqIdRef.current &&
        (!eventRfqId || eventRfqId === selectedRfqIdRef.current)
      ) {
        loadDetail(selectedRfqIdRef.current);
      }
    };

    source.addEventListener("rfq_created", () => refreshActiveViews());
    source.addEventListener("demo_reset", () => refreshActiveViews());
    source.addEventListener("bid_placed", (e) => {
      const parsed = JSON.parse((e as MessageEvent).data || "{}");
      refreshActiveViews(parsed.rfqId);
    });
    source.addEventListener("auction_extended", (e) => {
      const parsed = JSON.parse((e as MessageEvent).data || "{}");
      refreshActiveViews(parsed.rfqId);
    });
    source.addEventListener("auction_closed", (e) => {
      const parsed = JSON.parse((e as MessageEvent).data || "{}");
      refreshActiveViews(parsed.rfqId);
    });

    return () => {
      source.close();
    };
  }, [loadList, loadDetail]);

  const handleSelectRfq = (id: string) => {
    setSelectedRfqId(id);
    setView("detail");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleCreated = (created: RfqDto) => {
    loadList();
    setSelectedRfqId(created.id);
    setView("detail");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleResetDemo = async () => {
    setResetting(true);
    try {
      await resetDemoData();
      await loadList();
      if (view === "detail" && selectedRfqId) {
        await loadDetail(selectedRfqId).catch(() => {
          setView("list");
          setSelectedRfqId(null);
        });
      }
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <Navbar
        currentView={view}
        onNavigate={(next) => {
          setView(next);
          if (next === "list") loadList();
        }}
        onResetDemo={handleResetDemo}
        resetting={resetting}
      />

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        {errorBanner && (
          <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
            {errorBanner}
          </div>
        )}

        {view === "list" && (
          <AuctionListPage
            rfqs={rfqs}
            metrics={metrics}
            nowMs={nowMs}
            loading={listLoading}
            typeFilter={typeFilter}
            onChangeTypeFilter={setTypeFilter}
            statusFilter={statusFilter}
            onChangeStatusFilter={setStatusFilter}
            searchQuery={searchQuery}
            onChangeSearchQuery={setSearchQuery}
            onSelectRfq={handleSelectRfq}
            onCreateClick={() => setView("create")}
          />
        )}

        {view === "detail" && detail && (
          <AuctionDetailPage
            detail={detail}
            nowMs={nowMs}
            onBack={() => {
              setView("list");
              loadList();
            }}
            onDetailUpdated={(updated) => {
              setDetail(updated);
              setClockOffsetMs(updated.serverTime - Date.now());
              loadList();
            }}
          />
        )}

        {view === "create" && (
          <CreateRfqPage
            onBack={() => setView("list")}
            onCreated={handleCreated}
          />
        )}

        {view === "docs" && <DocsView />}
      </main>
    </div>
  );
}

export default App;
