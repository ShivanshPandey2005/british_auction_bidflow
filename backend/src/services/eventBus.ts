import type { Response } from "express";

export interface SseEventPayload {
  type:
    | "connected"
    | "rfq_created"
    | "bid_placed"
    | "auction_extended"
    | "auction_closed"
    | "demo_reset";
  rfqId?: string;
  timestamp: number;
  data?: Record<string, unknown>;
}

export class AuctionEventBus {
  private clients = new Set<Response>();

  addClient(res: Response): void {
    this.clients.add(res);
    res.on("close", () => {
      this.clients.delete(res);
    });
  }

  emit(payload: SseEventPayload): void {
    const serialized = `event: ${payload.type}\ndata: ${JSON.stringify(
      payload
    )}\n\n`;
    for (const client of this.clients) {
      try {
        client.write(serialized);
      } catch {
        this.clients.delete(client);
      }
    }
  }

  clientCount(): number {
    return this.clients.size;
  }
}
