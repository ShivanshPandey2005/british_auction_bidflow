import type {
  CreateRfqPayload,
  RfqDetailResponse,
  RfqDto,
  RfqListResponse,
  SubmitBidPayload,
  SubmitBidResponse,
} from "../types/auction";

export class ApiError extends Error {
  status: number;
  code: string;
  fieldErrors: Record<string, string>;

  constructor(
    status: number,
    code: string,
    message: string,
    fieldErrors: Record<string, string> = {}
  ) {
    super(message);
    this.status = status;
    this.code = code;
    this.fieldErrors = fieldErrors;
  }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const errObj = data?.error;
    throw new ApiError(
      res.status,
      errObj?.code ?? "REQUEST_FAILED",
      errObj?.message ?? `Request failed (${res.status})`,
      errObj?.fieldErrors ?? {}
    );
  }
  return data as T;
}

export function fetchRfqs(params?: {
  type?: "british" | "standard" | "all";
  status?: string;
  q?: string;
}): Promise<RfqListResponse> {
  const search = new URLSearchParams();
  if (params?.type) search.set("type", params.type);
  if (params?.status) search.set("status", params.status);
  if (params?.q) search.set("q", params.q);
  const qs = search.toString();
  return request<RfqListResponse>(`/api/rfqs${qs ? `?${qs}` : ""}`);
}

export function fetchRfqDetail(id: string): Promise<RfqDetailResponse> {
  return request<RfqDetailResponse>(`/api/rfqs/${encodeURIComponent(id)}`);
}

export function createRfq(
  payload: CreateRfqPayload
): Promise<{ rfq: RfqDto; serverTime: number }> {
  return request<{ rfq: RfqDto; serverTime: number }>("/api/rfqs", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function submitBid(
  rfqId: string,
  payload: SubmitBidPayload
): Promise<SubmitBidResponse> {
  return request<SubmitBidResponse>(
    `/api/rfqs/${encodeURIComponent(rfqId)}/bids`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}

export function forceCloseRfq(
  rfqId: string,
  reason?: string
): Promise<RfqDetailResponse> {
  return request<RfqDetailResponse>(
    `/api/rfqs/${encodeURIComponent(rfqId)}/force-close`,
    {
      method: "POST",
      body: JSON.stringify({ actorName: "Buyer", reason }),
    }
  );
}

export function resetDemoData(): Promise<{ ok: boolean; count: number }> {
  return request<{ ok: boolean; count: number }>("/api/demo/reset", {
    method: "POST",
  });
}
