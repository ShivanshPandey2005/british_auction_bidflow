# Database Schema Design

The backend uses SQLite (`WAL` mode with foreign keys enabled) defined in [`backend/src/db/schema.ts`](../backend/src/db/schema.ts).

## ER Diagram

```mermaid
erDiagram
    RFQS ||--o{ BIDS : "has"
    RFQS ||--o{ AUCTION_ACTIVITY_LOGS : "logs"
    BIDS ||--o{ AUCTION_ACTIVITY_LOGS : "references"

    RFQS {
        TEXT id PK
        TEXT reference_id UK
        TEXT name
        TEXT origin_location
        TEXT destination_location
        TEXT cargo_details
        TEXT currency
        INTEGER british_auction_enabled
        INTEGER bid_start_time
        INTEGER original_bid_close_time
        INTEGER current_bid_close_time
        INTEGER forced_bid_close_time
        TEXT pickup_service_date
        INTEGER trigger_window_minutes
        INTEGER extension_duration_minutes
        TEXT extension_trigger_type
        INTEGER extension_count
        INTEGER manual_force_closed
        INTEGER created_at
        INTEGER updated_at
    }

    BIDS {
        TEXT id PK
        TEXT rfq_id FK
        TEXT carrier_name
        TEXT carrier_key
        REAL freight_charges
        REAL origin_charges
        REAL destination_charges
        REAL total_price
        INTEGER transit_time_days
        TEXT quote_validity_date
        TEXT notes
        INTEGER is_latest_for_carrier
        INTEGER rank_at_submission
        INTEGER was_in_trigger_window
        INTEGER triggered_extension
        INTEGER submitted_at
    }

    AUCTION_ACTIVITY_LOGS {
        TEXT id PK
        TEXT rfq_id FK
        TEXT event_type
        TEXT actor_name
        TEXT bid_id FK
        TEXT summary
        TEXT reason
        INTEGER previous_close_time
        INTEGER new_close_time
        REAL extension_minutes
        TEXT metadata_json
        INTEGER created_at
    }
```

## Tables

### 1. `rfqs`

Stores RFQ details, bidding windows, and British Auction configuration (`X`, `Y`, and extension trigger rule).

```sql
CREATE TABLE IF NOT EXISTS rfqs (
  id TEXT PRIMARY KEY,
  reference_id TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  origin_location TEXT NOT NULL DEFAULT '',
  destination_location TEXT NOT NULL DEFAULT '',
  cargo_details TEXT NOT NULL DEFAULT '',
  currency TEXT NOT NULL DEFAULT 'USD',
  british_auction_enabled INTEGER NOT NULL DEFAULT 1 CHECK (british_auction_enabled IN (0, 1)),
  bid_start_time INTEGER NOT NULL,
  original_bid_close_time INTEGER NOT NULL,
  current_bid_close_time INTEGER NOT NULL,
  forced_bid_close_time INTEGER,
  pickup_service_date TEXT NOT NULL,
  trigger_window_minutes INTEGER NOT NULL DEFAULT 10 CHECK (trigger_window_minutes > 0),
  extension_duration_minutes INTEGER NOT NULL DEFAULT 5 CHECK (extension_duration_minutes > 0),
  extension_trigger_type TEXT NOT NULL DEFAULT 'BID_RECEIVED'
    CHECK (extension_trigger_type IN ('BID_RECEIVED', 'ANY_RANK_CHANGE', 'L1_RANK_CHANGE')),
  extension_count INTEGER NOT NULL DEFAULT 0 CHECK (extension_count >= 0),
  manual_force_closed INTEGER NOT NULL DEFAULT 0 CHECK (manual_force_closed IN (0, 1)),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  CHECK (original_bid_close_time > bid_start_time),
  CHECK (
    (british_auction_enabled = 0 AND forced_bid_close_time IS NULL)
    OR (
      british_auction_enabled = 1
      AND forced_bid_close_time IS NOT NULL
      AND forced_bid_close_time > original_bid_close_time
      AND current_bid_close_time <= forced_bid_close_time
    )
  )
);
```

### 2. `bids`

Stores all submitted carrier quotes. `is_latest_for_carrier` marks the active quote used for supplier ranking (`L1, L2, L3...`), while older quotes remain stored for full bid history.

```sql
CREATE TABLE IF NOT EXISTS bids (
  id TEXT PRIMARY KEY,
  rfq_id TEXT NOT NULL REFERENCES rfqs(id) ON DELETE CASCADE,
  carrier_name TEXT NOT NULL,
  carrier_key TEXT NOT NULL,
  freight_charges REAL NOT NULL CHECK (freight_charges >= 0),
  origin_charges REAL NOT NULL CHECK (origin_charges >= 0),
  destination_charges REAL NOT NULL CHECK (destination_charges >= 0),
  total_price REAL NOT NULL CHECK (total_price > 0),
  transit_time_days INTEGER NOT NULL CHECK (transit_time_days > 0),
  quote_validity_date TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  is_latest_for_carrier INTEGER NOT NULL DEFAULT 1 CHECK (is_latest_for_carrier IN (0, 1)),
  rank_at_submission INTEGER,
  was_in_trigger_window INTEGER NOT NULL DEFAULT 0 CHECK (was_in_trigger_window IN (0, 1)),
  triggered_extension INTEGER NOT NULL DEFAULT 0 CHECK (triggered_extension IN (0, 1)),
  submitted_at INTEGER NOT NULL
);
```

### 3. `auction_activity_logs`

Audit log of RFQ creation, bid submissions, time extensions (with previous/new close times and reasons), skipped/capped extensions, and close events.

```sql
CREATE TABLE IF NOT EXISTS auction_activity_logs (
  id TEXT PRIMARY KEY,
  rfq_id TEXT NOT NULL REFERENCES rfqs(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL CHECK (
    event_type IN (
      'AUCTION_CREATED',
      'BID_SUBMITTED',
      'TIME_EXTENDED',
      'EXTENSION_CAPPED',
      'EXTENSION_SKIPPED',
      'AUCTION_CLOSED',
      'AUCTION_FORCE_CLOSED'
    )
  ),
  actor_name TEXT NOT NULL,
  bid_id TEXT REFERENCES bids(id) ON DELETE SET NULL,
  summary TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  previous_close_time INTEGER,
  new_close_time INTEGER,
  extension_minutes REAL,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL
);
```

## Indexes

```sql
CREATE INDEX IF NOT EXISTS idx_rfqs_created_at
  ON rfqs(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_bids_rfq_price
  ON bids(rfq_id, total_price ASC, submitted_at ASC);

CREATE INDEX IF NOT EXISTS idx_bids_rfq_carrier_active
  ON bids(rfq_id, carrier_key, is_latest_for_carrier);

CREATE INDEX IF NOT EXISTS idx_activity_rfq_created
  ON auction_activity_logs(rfq_id, created_at DESC);
```

## Notes

- Storing `original_bid_close_time` alongside `current_bid_close_time` tracks total extension time and separates natural closes (`current_bid_close_time < forced_bid_close_time`) from forced closes.
- The table-level `CHECK` constraint guarantees `current_bid_close_time <= forced_bid_close_time` at the database layer as well.
