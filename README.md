# British Auction in RFQ System

A full-stack Request for Quotation (RFQ) web application supporting British Auction bidding with configurable bid-time extensions, forced close limits, live supplier rankings, itemized quotes, and an auction activity log.

## Project Structure

- `backend/` - Express + TypeScript REST API, auction engine, SSE stream, and SQLite database (`node:sqlite`)
- `frontend/` - React + TypeScript + Vite UI
- `docs/HLD.md` - High-level architecture and bid extension flow
- `docs/SCHEMA.md` - Database ER diagram, table definitions, and indexes

## Prerequisites

- Node.js >= 22.5 (uses Node's built-in `node:sqlite`)
- npm

## Setup and Running

```bash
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

## Sample Data

On first run (or when clicking **Reset Demo**), the database seeds 6 sample RFQs with timestamps relative to the current time so you can test active trigger windows, extensions, closed auctions, and force-closed auctions immediately.
