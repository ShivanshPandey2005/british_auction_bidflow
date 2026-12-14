# High-Level Design (HLD)

## Overview

This application implements an RFQ bidding workflow with British Auction auto-extensions:
- Buyers create RFQs with a Bid Start Time, Bid Close Time, Forced Bid Close Time, Trigger Window (`X` min), Extension Duration (`Y` min), and an extension trigger rule.
- Suppliers submit itemized quotes (`Freight`, `Origin`, `Destination` charges, `Transit Time`, and `Quote Validity`).
- Bidding activity inside the last `X` minutes before close can extend the close time by `Y` minutes, capped strictly at the Forced Bid Close Time.

## System Architecture

```mermaid
flowchart LR
    subgraph Frontend["Frontend (React + Vite)"]
        List["Auction Listing Page"]
        Create["Create RFQ Form"]
        Detail["Auction Details & Activity Log"]
        BidForm["Quote Submission Form"]
        SSE["EventSource Live Updates"]
    end

    subgraph Backend["Backend (Node.js + Express)"]
        API["REST Endpoints (/api/rfqs, /api/rfqs/:id/bids)"]
        Validator["Input Validation"]
        Service["RfqService"]
        Engine["Auction Engine (Ranking, Trigger X, Extension Y)"]
        Timer["Background Close Check (2s)"]
        Bus["SSE EventBus"]
    end

    subgraph Database["SQLite (WAL Mode)"]
        RFQs[("rfqs")]
        Bids[("bids")]
        Logs[("auction_activity_logs")]
    end

    List & Create & Detail & BidForm -->|"JSON over HTTP"| API
    Bus -->|"SSE stream"| SSE
    API --> Validator --> Service
    Service --> Engine
    Service -->|"BEGIN IMMEDIATE ... COMMIT"| Database
    Service --> Bus
    Timer --> Service
```

## Bid Submission & Extension Flow

```mermaid
sequenceDiagram
    autonumber
    actor Supplier
    participant UI as React UI
    participant API as Express API
    participant DB as SQLite
    participant Engine as Auction Engine
    participant Bus as SSE EventBus

    Supplier->>UI: Submit quote
    UI->>API: POST /api/rfqs/:id/bids
    API->>API: Validate quote fields
    API->>DB: BEGIN IMMEDIATE
    DB-->>API: Load RFQ & active carrier bids
    API->>Engine: computeAuctionStatus(rfq, now)
    alt Auction not ACTIVE
        API-->>UI: 400 Auction Closed / Not Started
    else Carrier quote >= previous quote
        API-->>UI: 400 Price must be lower than previous bid
    else Valid bid
        API->>Engine: evaluateBidExtension(rfq, activeBids, newBid, now)
        Engine-->>API: Rank L1..Ln, inWindow, shouldExtend, clampedCloseTime
        API->>DB: Mark previous bid for carrier as superseded
        API->>DB: Insert new bid row
        opt shouldExtend is true
            API->>DB: Update current_bid_close_time = min(close + Y, forcedClose)
        end
        API->>DB: Insert activity log entries (bid + extension/reason)
        API->>DB: COMMIT
        API->>Bus: Broadcast bid_placed / auction_extended
        Bus-->>UI: Refresh connected clients
        API-->>UI: 201 Created
    end
```

## Auction Lifecycle & Rules

```mermaid
stateDiagram-v2
    [*] --> UPCOMING: now < bid_start_time
    UPCOMING --> ACTIVE: now >= bid_start_time
    ACTIVE --> ACTIVE: Trigger matched in last X min\nnewClose = min(close + Y, forcedClose)
    ACTIVE --> CLOSED: now >= current_bid_close_time\nand current_bid_close_time < forced_bid_close_time
    ACTIVE --> FORCE_CLOSED: now >= forced_bid_close_time\nor manual force close
```

### Extension Triggers

When a valid bid arrives inside `[current_bid_close_time - X minutes, current_bid_close_time)`:

| Rule | Condition | Behavior |
|---|---|---|
| `BID_RECEIVED` | Any bid received | Always extends by `Y` minutes (up to Forced Close) |
| `ANY_RANK_CHANGE` | Before rank map differs from after rank map | Extends if any supplier changes rank (`L1`, `L2`, `L3`...) |
| `L1_RANK_CHANGE` | `beforeL1 !== afterL1` | Extends only when the lowest-priced supplier (`L1`) changes |

### Ranking & Concurrency
- Only each carrier's latest active bid (`is_latest_for_carrier = 1`) counts toward `L1, L2, L3...` rankings; all earlier bids remain in `bids` for bid history.
- Ties on total price break by earliest `submitted_at` timestamp.
- Bid writes run inside SQLite `BEGIN IMMEDIATE` transactions using server time (`Date.now()`) so concurrent bids near closing time cannot race or push `current_bid_close_time` past `forced_bid_close_time`.

## API Endpoints

| Method & Path | Description |
|---|---|
| `GET /api/health` | Health check and server timestamp |
| `GET /api/events` | SSE stream for live bid, extension, and close events |
| `GET /api/rfqs` | List RFQs with optional `type`, `status`, and search `q` filters |
| `POST /api/rfqs` | Create a new RFQ |
| `GET /api/rfqs/:id` | Get RFQ details, L1..Ln leaderboard, all bids, and activity log |
| `POST /api/rfqs/:id/bids` | Submit a supplier quote and evaluate auto-extension |
| `POST /api/rfqs/:id/force-close` | Manually force-close an active RFQ |
| `POST /api/demo/reset` | Re-seed sample RFQs relative to current time |
