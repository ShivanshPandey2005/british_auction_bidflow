import { useMemo, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { ApiError, createRfq } from "../api/client";
import type { ExtensionTriggerType, RfqDto } from "../types/auction";
import { localDateToday, toLocalDateTimeInput } from "../utils/format";

interface CreateRfqPageProps {
  onBack: () => void;
  onCreated: (rfq: RfqDto) => void;
}

function makeRefId() {
  const num = Math.floor(1000 + Math.random() * 8999);
  return `RFQ-2026-${num}`;
}

export function CreateRfqPage({ onBack, onCreated }: CreateRfqPageProps) {
  const now = Date.now();
  const min = 60_000;

  const [name, setName] = useState(
    "Ocean Freight: Ningbo (NGB) → Long Beach (LGB)"
  );
  const [referenceId, setReferenceId] = useState(makeRefId);
  const [originLocation, setOriginLocation] = useState("Ningbo, CN");
  const [destinationLocation, setDestinationLocation] =
    useState("Long Beach, US");
  const [pickupServiceDate, setPickupServiceDate] = useState(localDateToday(7));

  const [britishAuctionEnabled, setBritishAuctionEnabled] = useState(true);
  const [bidStartInput, setBidStartInput] = useState(() =>
    toLocalDateTimeInput(now - 2 * min)
  );
  const [bidCloseInput, setBidCloseInput] = useState(() =>
    toLocalDateTimeInput(now + 15 * min)
  );
  const [forcedCloseInput, setForcedCloseInput] = useState(() =>
    toLocalDateTimeInput(now + 35 * min)
  );

  const [triggerWindowMinutes, setTriggerWindowMinutes] = useState("10");
  const [extensionDurationMinutes, setExtensionDurationMinutes] = useState("5");
  const [extensionTriggerType, setExtensionTriggerType] =
    useState<ExtensionTriggerType>("L1_RANK_CHANGE");

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fillQuickTest = () => {
    const t = Date.now();
    setReferenceId(makeRefId());
    setName("Live Test Auction: Antwerp → Houston");
    setOriginLocation("Antwerp, BE");
    setDestinationLocation("Houston, US");
    setBritishAuctionEnabled(true);
    setBidStartInput(toLocalDateTimeInput(t - 2 * min));
    setBidCloseInput(toLocalDateTimeInput(t + 3 * min));
    setForcedCloseInput(toLocalDateTimeInput(t + 10 * min));
    setTriggerWindowMinutes("5");
    setExtensionDurationMinutes("2");
    setExtensionTriggerType("BID_RECEIVED");
    setErrorMsg(null);
  };

  const validationError = useMemo(() => {
    const startMs = new Date(bidStartInput).getTime();
    const closeMs = new Date(bidCloseInput).getTime();
    const forcedMs = new Date(forcedCloseInput).getTime();

    if (!Number.isFinite(startMs) || !Number.isFinite(closeMs)) {
      return "Please enter valid Bid Start and Bid Close times.";
    }
    if (closeMs <= startMs) {
      return "Bid Close Time must be later than Bid Start Time.";
    }
    if (britishAuctionEnabled) {
      if (!Number.isFinite(forcedMs) || forcedMs <= closeMs) {
        return "Forced Bid Close Time must be later than Bid Close Time.";
      }
      if (Number(triggerWindowMinutes) <= 0) {
        return "Trigger Window (X) must be greater than 0 minutes.";
      }
      if (Number(extensionDurationMinutes) <= 0) {
        return "Extension Duration (Y) must be greater than 0 minutes.";
      }
    }
    return null;
  }, [
    bidStartInput,
    bidCloseInput,
    forcedCloseInput,
    britishAuctionEnabled,
    triggerWindowMinutes,
    extensionDurationMinutes,
  ]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (validationError) return;
    setErrorMsg(null);
    setSubmitting(true);

    try {
      const res = await createRfq({
        referenceId,
        name,
        originLocation,
        destinationLocation,
        cargoDetails: "",
        currency: "USD",
        britishAuctionEnabled,
        bidStartTime: new Date(bidStartInput).getTime(),
        originalBidCloseTime: new Date(bidCloseInput).getTime(),
        forcedBidCloseTime: britishAuctionEnabled
          ? new Date(forcedCloseInput).getTime()
          : null,
        pickupServiceDate,
        triggerWindowMinutes: Number(triggerWindowMinutes),
        extensionDurationMinutes: Number(extensionDurationMinutes),
        extensionTriggerType,
      });
      onCreated(res.rfq);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError
          ? err.message
          : "Unable to create RFQ. Please verify your inputs."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Auctions
          </button>
          <h1 className="mt-2 text-xl font-bold text-slate-900">Create RFQ</h1>
        </div>

        <button
          type="button"
          onClick={fillQuickTest}
          className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-medium text-indigo-700 transition hover:bg-indigo-100"
        >
          Fill Quick 3-Min Live Test
        </button>
      </div>

      <form
        onSubmit={handleSubmit}
        className="space-y-6 rounded-xl border border-slate-200 bg-white p-6"
      >
        {/* Basic Info */}
        <div className="space-y-4">
          <h2 className="text-sm font-semibold text-slate-900">RFQ Details</h2>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700">
                RFQ Name
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">
                Reference ID
              </label>
              <input
                type="text"
                required
                value={referenceId}
                onChange={(e) => setReferenceId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Origin
              </label>
              <input
                type="text"
                value={originLocation}
                onChange={(e) => setOriginLocation(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Destination
              </label>
              <input
                type="text"
                value={destinationLocation}
                onChange={(e) => setDestinationLocation(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Pickup / Service Date
              </label>
              <input
                type="date"
                required
                value={pickupServiceDate}
                onChange={(e) => setPickupServiceDate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 tabular-nums focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Schedule & British Auction */}
        <div className="space-y-4 border-t border-slate-100 pt-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">
              Auction Schedule &amp; Rules
            </h2>
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={britishAuctionEnabled}
                onChange={(e) => setBritishAuctionEnabled(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-indigo-600"
              />
              Enable British Auction
            </label>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Bid Start Time
              </label>
              <input
                type="datetime-local"
                required
                value={bidStartInput}
                onChange={(e) => setBidStartInput(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs sm:text-sm text-slate-900 tabular-nums focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">
                Bid Close Time
              </label>
              <input
                type="datetime-local"
                required
                value={bidCloseInput}
                onChange={(e) => setBidCloseInput(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs sm:text-sm text-slate-900 tabular-nums focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">
                Forced Bid Close Time
              </label>
              <input
                type="datetime-local"
                required={britishAuctionEnabled}
                disabled={!britishAuctionEnabled}
                value={forcedCloseInput}
                onChange={(e) => setForcedCloseInput(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs sm:text-sm text-slate-900 tabular-nums focus:border-indigo-500 focus:outline-none disabled:bg-slate-100 disabled:text-slate-400"
              />
            </div>
          </div>

          {britishAuctionEnabled && (
            <div className="space-y-4 pt-1">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Trigger Window (X Minutes)
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="1440"
                    required
                    value={triggerWindowMinutes}
                    onChange={(e) => setTriggerWindowMinutes(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 tabular-nums focus:border-indigo-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Extension Duration (Y Minutes)
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="720"
                    required
                    value={extensionDurationMinutes}
                    onChange={(e) =>
                      setExtensionDurationMinutes(e.target.value)
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 tabular-nums focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  When Should the Auction Extend?
                </label>
                <div className="mt-2 space-y-2">
                  {(
                    [
                      {
                        value: "BID_RECEIVED",
                        label: "Bid Received in Last X Minutes",
                        desc: "Extends whenever any supplier submits a new bid.",
                      },
                      {
                        value: "ANY_RANK_CHANGE",
                        label: "Any Supplier Rank Change in Last X Minutes",
                        desc: "Extends when any supplier's ranking changes.",
                      },
                      {
                        value: "L1_RANK_CHANGE",
                        label: "Lowest Bidder (L1) Rank Change in Last X Minutes",
                        desc: "Extends only when the lowest-priced supplier changes.",
                      },
                    ] as const
                  ).map((opt) => (
                    <label
                      key={opt.value}
                      className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition ${
                        extensionTriggerType === opt.value
                          ? "border-indigo-600 bg-indigo-50/50"
                          : "border-slate-200 hover:bg-slate-50"
                      }`}
                    >
                      <input
                        type="radio"
                        name="extensionTriggerType"
                        value={opt.value}
                        checked={extensionTriggerType === opt.value}
                        onChange={() => setExtensionTriggerType(opt.value)}
                        className="mt-0.5 h-4 w-4 text-indigo-600"
                      />
                      <div>
                        <div className="text-sm font-medium text-slate-900">
                          {opt.label}
                        </div>
                        <div className="text-xs text-slate-500">{opt.desc}</div>
                      </div>
                    </label>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {(validationError || errorMsg) && (
          <div className="rounded-lg bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
            {validationError ?? errorMsg}
          </div>
        )}

        <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4">
          <button
            type="button"
            onClick={onBack}
            className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting || Boolean(validationError)}
            className="rounded-lg bg-indigo-600 px-5 py-2 text-sm font-medium text-white transition hover:bg-indigo-700 disabled:opacity-50"
          >
            {submitting ? "Creating..." : "Create RFQ"}
          </button>
        </div>
      </form>
    </div>
  );
}
