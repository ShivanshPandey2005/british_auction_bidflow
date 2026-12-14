# British Auction in RFQ System

A full-stack Request for Quotation (RFQ) web application supporting British Auction bidding with configurable bid-time extensions, forced close limits, live supplier rankings, itemized quotes, and an auction activity log.

## Project Structure

- `backend/` - Express + TypeScript REST API, auction engine, SSE stream, and SQLite database (`node:sqlite`)
- `frontend/` - React + TypeScript + Vite UI
- `docs/HLD.md` - High-level architecture and bid extension flow
- `docs/SCHEMA.md` - Database ER diagram, table definitions, and indexes

## Prerequisites

- Node.js >= 22.5 (uses Node's built-in `node:sqlite`; see `.nvmrc`)
- npm

## Setup and Running

```bash
nvm use
npm install
npm run dev
```

This starts:
- Frontend: `http://localhost:5173`
- Backend API: `http://localhost:4000`

### Other Scripts

```bash
# Run unit and API integration tests
npm test

# Typecheck backend and frontend
npm run typecheck

# Build backend and frontend for production
npm run build

# Serve built app from Express on port 4000
npm start
```

## Features

- **RFQ Creation**: Create RFQs with Bid Start, Bid Close, Forced Bid Close, Pickup/Service Date, Trigger Window (`X` minutes), Extension Duration (`Y` minutes), and extension trigger mode (`BID_RECEIVED`, `ANY_RANK_CHANGE`, or `L1_RANK_CHANGE`).
- **Validation**: Enforces `Bid Close Time > Bid Start Time`, `Forced Bid Close Time > Bid Close Time`, and ensures extensions never go past `Forced Bid Close Time`.
- **Quote Submission**: Suppliers submit Carrier Name, Freight/Origin/Destination charges, Transit Time, and Quote Validity. Existing carriers must submit a strictly lower total price to update their bid.
- **Auction Listing & Details**:
  - Auction list showing RFQ Name/ID, Current Lowest Bid, Current Bid Close Time, Forced Close Time, and Status (`Active`, `Closed`, `Force Closed`), with sorting and filtering.
  - Auction detail page showing Supplier Ranking (`L1, L2, L3...`), All Supplier Bids sorted by price, quote breakdown, auction configuration (`X` and `Y`), and Activity Log (bids, extensions, and extension reasons).

## Design Decisions and Trade-offs

- **SQLite (`node:sqlite`) with `BEGIN IMMEDIATE` instead of Postgres**: Chose embedded SQLite in WAL mode so the app runs locally with zero external database setup. Because `BEGIN IMMEDIATE` serializes write transactions in a single file, concurrent late bids cannot race on rank checks or push `current_bid_close_time` past `forced_bid_close_time`. The trade-off is single-writer throughput and local disk coupling; moving to Postgres would replace `BEGIN IMMEDIATE` with `SELECT ... FOR UPDATE` on the `rfqs` row.
- **In-process timers + lazy read reconciliation instead of a job queue**: A 2-second `setInterval` in `backend/src/index.ts` checks for expired auctions and writes `AUCTION_CLOSED` / `AUCTION_FORCE_CLOSED` log entries, backed up by `reconcileExpiredAuctions()` running inside `GET /api/rfqs` and `GET /api/rfqs/:id` and status checks inside `submitBid()`. This avoids running Redis/BullMQ or cron workers, with the trade-off that close log timestamps can lag real close by up to ~2 seconds if no request hits the server first.
- **Single Node process**: State transitions, SSE connections (`AuctionEventBus`), and SQLite file access all assume one Node instance. Running multiple backend processes behind a load balancer would split connected SSE clients across processes unless events are routed through an external broker like Redis Pub/Sub.
- **Server-Sent Events (SSE) instead of WebSockets or polling**: Auction updates are server-to-client notifications (`rfq_created`, `bid_placed`, `auction_extended`, `auction_closed`), while bids and RFQ creation go over standard REST POSTs. SSE works over plain HTTP with automatic browser reconnection (`EventSource`) and less protocol overhead than WebSockets, though it is unidirectional and bounded by browser HTTP/1.1 connection limits per origin if many tabs are opened.
- **What the tests do not cover**:
  - Multi-process or simultaneous real-network concurrency against SQLite.
  - Real wall-clock `setInterval` timer firing (`api.test.ts` uses an injected `fakeNow` clock and calls Express in-memory over `PassThrough` streams rather than binding a TCP port).
  - Live SSE event delivery, stream disconnection/reconnection, and the startup Node version check in `backend/src/index.ts`.
  - Automated frontend component or end-to-end browser DOM tests (UI flows were checked manually during development, while automated `npm test` covers only backend domain logic and API handlers).
