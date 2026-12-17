# Database Schema Specification — Splitwise Clone

## 1. Overview

The Splitwise Clone uses **PostgreSQL 15** managed through **TypeORM Migrations** (schema synchronization `synchronize: false` in production). All primary keys use UUID v4 (`uuid` column type via `gen_random_uuid()`), timestamps use timezone-aware `TIMESTAMPTZ`, and monetary values use fixed-precision `NUMERIC(14, 2)` backed by integer-paise validation in the application layer.

---

## 2. Entity-Relationship Diagram

```mermaid
erDiagram
    USERS ||--o{ GROUPS : creates
    USERS ||--o{ GROUP_MEMBERS : joins
    GROUPS ||--o{ GROUP_MEMBERS : contains
    GROUPS ||--o{ EXPENSES : has
    USERS ||--o{ EXPENSES : pays
    USERS ||--o{ EXPENSES : records
    EXPENSES ||--|{ EXPENSE_SPLITS : allocates
    USERS ||--o{ EXPENSE_SPLITS : owes
    EXPENSES ||--o{ EXPENSE_AUDIT_LOGS : tracks
    USERS ||--o{ EXPENSE_AUDIT_LOGS : performs
    GROUPS ||--o{ SETTLEMENTS : records
    USERS ||--o{ SETTLEMENTS : pays_or_receives
    USERS ||--o{ NOTIFICATIONS : receives

    USERS {
        uuid id PK
        varchar name
        varchar email UK
        varchar password_hash
        timestamptz created_at
        timestamptz updated_at
    }

    GROUPS {
        uuid id PK
        varchar name
        varchar currency
        uuid created_by FK
        timestamptz created_at
    }

    GROUP_MEMBERS {
        uuid id PK
        uuid group_id FK
        uuid user_id FK
        timestamptz joined_at
    }

    EXPENSES {
        uuid id PK
        uuid group_id FK
        uuid paid_by FK
        varchar description
        numeric amount
        enum split_type
        uuid created_by FK
        timestamptz created_at
        timestamptz updated_at
        timestamptz deleted_at
    }

    EXPENSE_SPLITS {
        uuid id PK
        uuid expense_id FK
        uuid user_id FK
        numeric amount_owed
        numeric percentage
    }

    EXPENSE_AUDIT_LOGS {
        uuid id PK
        uuid expense_id FK
        uuid performed_by FK
        enum action
        jsonb previous_state
        jsonb new_state
        timestamptz created_at
    }

    SETTLEMENTS {
        uuid id PK
        uuid group_id FK
        uuid paid_by FK
        uuid paid_to FK
        numeric amount
        varchar note
        varchar idempotency_key
        timestamptz created_at
    }

    NOTIFICATIONS {
        uuid id PK
        uuid user_id FK
        enum type
        varchar title
        text message
        jsonb metadata
        boolean is_read
        timestamptz created_at
    }
```

---

## 3. PostgreSQL DDL Specification

```sql
-- Enable pgcrypto for gen_random_uuid() on PostgreSQL < 13 compatibility (built-in on PG 15)
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================================
-- ENUM TYPES
-- ============================================================================
CREATE TYPE split_type_enum AS ENUM (
    'EQUAL',
    'EXACT',
    'PERCENTAGE'
);

CREATE TYPE expense_audit_action_enum AS ENUM (
    'CREATE',
    'UPDATE',
    'DELETE'
);

CREATE TYPE notification_type_enum AS ENUM (
    'GROUP_ADDED',
    'EXPENSE_CREATED',
    'EXPENSE_UPDATED',
    'EXPENSE_DELETED',
    'SETTLEMENT_RECORDED'
);

-- ============================================================================
-- 1. USERS
-- ============================================================================
CREATE TABLE users (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name            VARCHAR(100) NOT NULL,
    email           VARCHAR(255) NOT NULL,
    password_hash   VARCHAR(255) NOT NULL,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_users_email UNIQUE (email)
);

-- ============================================================================
-- 2. GROUPS
-- ============================================================================
CREATE TABLE groups (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name            VARCHAR(150) NOT NULL,
    currency        VARCHAR(3)   NOT NULL DEFAULT 'INR',
    created_by      UUID         NOT NULL,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_groups_created_by
        FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE RESTRICT,
    CONSTRAINT chk_groups_currency_iso
        CHECK (currency ~ '^[A-Z]{3}$')
);

-- ============================================================================
-- 3. GROUP_MEMBERS
-- ============================================================================
CREATE TABLE group_members (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id        UUID         NOT NULL,
    user_id         UUID         NOT NULL,
    joined_at       TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_group_members_group
        FOREIGN KEY (group_id) REFERENCES groups(id) ON DELETE CASCADE,
    CONSTRAINT fk_group_members_user
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT,
    CONSTRAINT uq_group_members_group_user
        UNIQUE (group_id, user_id)
);

-- ============================================================================
-- 4. EXPENSES
-- ============================================================================
CREATE TABLE expenses (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id        UUID            NOT NULL,
    paid_by         UUID            NOT NULL,
    description     VARCHAR(255)    NOT NULL,
    amount          NUMERIC(14, 2)  NOT NULL,
    split_type      split_type_enum NOT NULL,
    created_by      UUID            NOT NULL,
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    deleted_at      TIMESTAMPTZ     NULL,
    CONSTRAINT fk_expenses_group
        FOREIGN KEY (group_id) REFERENCES groups(id) ON DELETE CASCADE,
    CONSTRAINT fk_expenses_paid_by
        FOREIGN KEY (paid_by) REFERENCES users(id) ON DELETE RESTRICT,
    CONSTRAINT fk_expenses_created_by
        FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE RESTRICT,
    CONSTRAINT chk_expenses_positive_amount
        CHECK (amount > 0)
);

-- ============================================================================
-- 5. EXPENSE_SPLITS
-- ============================================================================
CREATE TABLE expense_splits (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    expense_id      UUID           NOT NULL,
    user_id         UUID           NOT NULL,
    amount_owed     NUMERIC(14, 2) NOT NULL,
    percentage      NUMERIC(5, 2)  NULL,
    CONSTRAINT fk_expense_splits_expense
        FOREIGN KEY (expense_id) REFERENCES expenses(id) ON DELETE CASCADE,
    CONSTRAINT fk_expense_splits_user
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT,
    CONSTRAINT uq_expense_splits_expense_user
        UNIQUE (expense_id, user_id),
    CONSTRAINT chk_expense_splits_non_negative
        CHECK (amount_owed >= 0),
    CONSTRAINT chk_expense_splits_percentage_range
        CHECK (percentage IS NULL OR (percentage >= 0 AND percentage <= 100))
);

-- ============================================================================
-- 6. EXPENSE_AUDIT_LOGS
-- ============================================================================
CREATE TABLE expense_audit_logs (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    expense_id      UUID                      NOT NULL,
    performed_by    UUID                      NOT NULL,
    action          expense_audit_action_enum NOT NULL,
    previous_state  JSONB                     NULL,
    new_state       JSONB                     NULL,
    created_at      TIMESTAMPTZ               NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_expense_audit_logs_expense
        FOREIGN KEY (expense_id) REFERENCES expenses(id) ON DELETE CASCADE,
    CONSTRAINT fk_expense_audit_logs_user
        FOREIGN KEY (performed_by) REFERENCES users(id) ON DELETE RESTRICT
);

-- ============================================================================
-- 7. SETTLEMENTS
-- ============================================================================
CREATE TABLE settlements (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id        UUID           NOT NULL,
    paid_by         UUID           NOT NULL,
    paid_to         UUID           NOT NULL,
    amount          NUMERIC(14, 2) NOT NULL,
    note            VARCHAR(255)   NULL,
    idempotency_key VARCHAR(128)   NULL,
    created_at      TIMESTAMPTZ    NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_settlements_group
        FOREIGN KEY (group_id) REFERENCES groups(id) ON DELETE CASCADE,
    CONSTRAINT fk_settlements_paid_by
        FOREIGN KEY (paid_by) REFERENCES users(id) ON DELETE RESTRICT,
    CONSTRAINT fk_settlements_paid_to
        FOREIGN KEY (paid_to) REFERENCES users(id) ON DELETE RESTRICT,
    CONSTRAINT chk_settlements_positive_amount
        CHECK (amount > 0),
    CONSTRAINT chk_settlements_distinct_parties
        CHECK (paid_by <> paid_to)
);

-- ============================================================================
-- 8. NOTIFICATIONS
-- ============================================================================
CREATE TABLE notifications (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID                   NOT NULL,
    type            notification_type_enum NOT NULL,
    title           VARCHAR(200)           NOT NULL,
    message         TEXT                   NOT NULL,
    metadata        JSONB                  NULL,
    is_read         BOOLEAN                NOT NULL DEFAULT FALSE,
    created_at      TIMESTAMPTZ            NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_notifications_user
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
```

---

## 4. Index Strategy & Query Access Patterns

```sql
-- User lookup & search
CREATE INDEX idx_users_name_lower ON users (LOWER(name));

-- Fast "My Groups" & membership verification
CREATE INDEX idx_group_members_user_group ON group_members (user_id, group_id);

-- Chronological group expense history & active-ledger balance aggregation
CREATE INDEX idx_expenses_group_created_at
    ON expenses (group_id, created_at DESC)
    WHERE deleted_at IS NULL;

CREATE INDEX idx_expenses_group_all_created_at
    ON expenses (group_id, created_at DESC);

-- Expense split joins by expense and per-user share aggregation
CREATE INDEX idx_expense_splits_expense_id ON expense_splits (expense_id);
CREATE INDEX idx_expense_splits_user_id ON expense_splits (user_id);

-- Expense audit history timeline
CREATE INDEX idx_expense_audit_logs_expense_created
    ON expense_audit_logs (expense_id, created_at ASC);

-- Group settlement history & cross-group user settlement feed
CREATE INDEX idx_settlements_group_created_at
    ON settlements (group_id, created_at DESC);
CREATE INDEX idx_settlements_paid_by ON settlements (paid_by, created_at DESC);
CREATE INDEX idx_settlements_paid_to ON settlements (paid_to, created_at DESC);

-- Partial unique index enforcing per-group settlement idempotency when key is supplied
CREATE UNIQUE INDEX uq_settlements_group_idempotency_key
    ON settlements (group_id, idempotency_key)
    WHERE idempotency_key IS NOT NULL;

-- Unread badge count & notification dropdown feed
CREATE INDEX idx_notifications_user_unread_created
    ON notifications (user_id, is_read, created_at DESC);
```

### Access Pattern Justification

| Query / Endpoint | Supporting Index | Benefit |
|---|---|---|
| `JwtAuthGuard` + Membership Check | `uq_group_members_group_user`, `idx_group_members_user_group` | $O(\log N)$ index-only scan on `(group_id, user_id)` or `(user_id, group_id)` |
| `GET /groups/:id/expenses` | `idx_expenses_group_created_at` | Partial index skips soft-deleted rows and returns rows pre-sorted `created_at DESC` |
| `GET /groups/:id/balances` | `idx_expenses_group_created_at` + `idx_expense_splits_expense_id` + `idx_settlements_group_created_at` | Eliminates sequential table scans during ledger derivation |
| `POST /groups/:id/settlements` | `uq_settlements_group_idempotency_key` | Atomic database-enforced guard against concurrent duplicate settlement retries |
| `GET /notifications` | `idx_notifications_user_unread_created` | Serves both `COUNT(*) WHERE is_read = false` and recent feed from a single B-Tree |

---

## 5. Ledger Integrity Invariants

1. **Referential Integrity (`ON DELETE RESTRICT` on Users)**:
   - Financial actors (`users`) referenced by `expenses.paid_by`, `expense_splits.user_id`, or `settlements.paid_by`/`paid_to` cannot be hard-deleted if ledger history references them, preventing orphaned financial imbalances.
2. **Split Conservation Law**:
   - For every row in `expenses`, $\sum \text{expense\_splits.amount\_owed} === \text{expenses.amount}$ down to `0.01` (`1` paisa), enforced inside `ExpensesService` transactions before `COMMIT`.
3. **Closed-Group Membership Law**:
   - `expenses.paid_by`, `expense_splits.user_id`, `settlements.paid_by`, and `settlements.paid_to` are verified against `group_members` for that `group_id` inside the write transaction.
4. **Zero-Sum Net Balance Law**:
   - Across all members of any group $G$, $\sum_{u \in G} \text{net}(u) = 0$ holds unconditionally after every committed expense edit, soft delete, or settlement.
