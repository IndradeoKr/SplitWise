# High-Level Design (HLD) — Splitwise Clone

## 1. Executive Summary

The **Splitwise Clone** is a full-stack group expense management and debt-settlement platform built with **Next.js (App Router)** on the frontend, **NestJS** on the backend, and **PostgreSQL 15** as the system of record.

At its core, the system follows an **immutable/append-oriented financial ledger philosophy**:
- **Authoritative Ledger**: `expenses`, `expense_splits`, and `settlements` form the single source of truth.
- **Derived Balances**: Group and user balances are never stored as mutable counters that can drift out of sync; instead, they are deterministically derived from active ledger records using exact **integer minor-unit (paise/cents)** arithmetic.
- **Auditability**: Expense mutations and soft deletions record structured before/after snapshots in `expense_audit_logs` within the same ACID database transaction.

---

## 2. Requirements Scope & Prioritization

| Priority | Feature | Architectural Capability |
|---|---|---|
| **P0** | Registration & Authentication | `bcryptjs` password hashing, JWT issued via `HttpOnly` cookie (`access_token`) + `Bearer` token support |
| **P0** | Group Management | Single-currency groups (ISO-4217, default `INR`), atomic creator membership, member search & invite |
| **P0** | Expense Recording (`EQUAL`, `EXACT`) | Transactional persistence of expense + participant splits using deterministic integer minor-unit math |
| **P0** | Derived Balances | Per-group member balances and cross-group currency-segmented user summaries |
| **P0** | Settle Up | Off-platform repayment recording with outstanding-debt validation and idempotency keys |
| **P0** | Transaction History | Chronological group expense feed and settlement ledger |
| **P1** | `PERCENTAGE` Split | Basis-point (`10000` bps = `100.00%`) validation with largest-remainder paise allocation |
| **P1** | Controlled Edit / Soft Delete | Creator/payer/group-owner permissions, soft delete (`deleted_at`), and `expense_audit_logs` trail |
| **P2** | Debt Simplification | Min-cash-flow graph reduction minimizing total transfers (`<= N - 1` transactions per group) |
| **P2** | In-App Notifications | Transactional event notifications (`GROUP_ADDED`, `EXPENSE_CREATED`, `EXPENSE_UPDATED`, `EXPENSE_DELETED`, `SETTLEMENT_RECORDED`) |

---

## 3. Architectural Style: Why a Modular Monolith?

The backend adopts a **Modular Monolith** architecture inside NestJS rather than premature microservices:

1. **ACID Transactional Integrity**: Creating or editing an expense requires writing to `expenses`, `expense_splits`, `expense_audit_logs`, and `notifications` atomically. A single PostgreSQL database transaction guarantees all-or-nothing consistency without distributed two-phase commits or saga compensation complexity.
2. **Zero Network Hop Overhead**: Balance calculation, debt simplification, and settlement debt-bound checks read directly from strongly consistent relational tables in sub-millisecond local queries.
3. **Operational Simplicity**: Two stateless deployable containers (`frontend` and `backend`) plus `postgres` (and optional `redis`) simplify Docker Compose local development and OpenShift container orchestration.
4. **Clean Extraction Boundaries**: Every domain (`auth`, `users`, `groups`, `expenses`, `balances`, `settlements`, `notifications`) is isolated in its own NestJS module with explicit service interfaces and DTO contracts, allowing future extraction (e.g., an asynchronous notification delivery worker) when traffic justifies it.

---

## 4. System Architecture Diagram

```mermaid
flowchart TB
    subgraph Client["Client Tier"]
        Browser["Web Browser"]
    end

    subgraph Edge["OpenShift Ingress / Edge"]
        FE_Route["TLS Edge Route (Frontend)"]
        BE_Route["TLS Edge Route (Backend API)"]
    end

    subgraph WebTier["Presentation Tier"]
        FE["Next.js App Router (Port 3000)<br/>React + TanStack Query + shadcn/ui"]
    end

    subgraph AppTier["Application Tier — NestJS Modular Monolith (Port 4000)"]
        API["Global Pipeline<br/>CORS + CookieParser + ValidationPipe + Throttler + HttpExceptionFilter"]
        AUTH["Auth Module"]
        USERS["Users Module"]
        GROUPS["Groups Module"]
        EXP["Expenses Module<br/>+ SplitCalculatorService"]
        BAL["Balances Module<br/>+ DebtSimplifier"]
        SET["Settlements Module"]
        NOTIF["Notifications Module"]
    end

    subgraph DataTier["Persistence & Cache Tier"]
        PG[("PostgreSQL 15<br/>ACID Relational Ledger")]
        REDIS[("Redis 7 (Optional)<br/>Derived Balance Cache & Rate Limits")]
    end

    Browser -->|HTTPS| FE_Route --> FE
    Browser -->|HTTPS JSON + HttpOnly Cookie| BE_Route --> API
    FE -->|SSR / API Calls| API

    API --> AUTH
    API --> USERS
    API --> GROUPS
    API --> EXP
    API --> BAL
    API --> SET
    API --> NOTIF

    AUTH --> PG
    USERS --> PG
    GROUPS --> PG
    EXP --> PG
    BAL --> PG
    SET --> PG
    NOTIF --> PG

    BAL -. "Read-through / Invalidation (Optional)" .-> REDIS
    AUTH -. "Distributed Throttling (Optional)" .-> REDIS
```

---

## 5. Core End-to-End Sequence Flows

### 5.1 Expense Creation & Balance Refresh Flow

```mermaid
sequenceDiagram
    actor User as Group Member
    participant FE as Next.js Frontend
    participant API as NestJS API (/api/v1)
    participant Calc as SplitCalculatorService
    participant DB as PostgreSQL 15

    User->>FE: Fill Expense Form (Amount, Payer, SplitType, Participants)
    FE->>FE: Client-side Zod validation (2 decimals, split totals)
    FE->>API: POST /groups/:id/expenses (HttpOnly cookie / Bearer JWT)
    API->>API: JwtAuthGuard & DTO ValidationPipe
    API->>DB: Verify requester, paidBy & all participants belong to group
    API->>Calc: computeSplits(amountPaise, splitType, participants)
    Calc-->>API: Deterministic integer-paise shares summing to amountPaise
    rect rgb(235, 248, 255)
        Note over API,DB: Single PostgreSQL ACID Transaction
        API->>DB: INSERT INTO expenses
        API->>DB: INSERT INTO expense_splits (bulk)
        API->>DB: INSERT INTO expense_audit_logs (action = 'CREATE')
        API->>DB: INSERT INTO notifications (EXPENSE_CREATED for participants)
        DB-->>API: COMMIT
    end
    API-->>FE: 201 Created (ExpenseResponseDto)
    FE->>FE: Invalidate TanStack Query ['groups', id, 'expenses' | 'balances']
    FE->>API: GET /groups/:id/balances
    API->>DB: Aggregate active expenses, splits & settlements
    API->>API: Run Min-Cash-Flow Debt Simplification
    API-->>FE: 200 OK (memberBalances + simplifiedTransfers)
    FE-->>User: Render updated ledger & "Who Owes Whom" cards
```

### 5.2 Idempotent Settlement Recording Flow

```mermaid
sequenceDiagram
    actor Payer as Debtor (paidBy)
    participant FE as Next.js Frontend
    participant API as NestJS SettlementsService
    participant Bal as BalancesService
    participant DB as PostgreSQL 15

    Payer->>FE: Click "Settle Up" (₹300.00 to Creditor)
    FE->>API: POST /groups/:id/settlements (Idempotency-Key: uuid-v4)
    rect rgb(240, 253, 244)
        Note over API,DB: Transactional Debt Verification & Idempotency Check
        API->>DB: SELECT settlement WHERE group_id = :id AND idempotency_key = :key
        alt Key already exists with matching payload
            DB-->>API: Existing Settlement Row
            API-->>FE: 201/200 Existing SettlementResponseDto (No double-count)
        else Key exists with mismatched payload
            API-->>FE: 409 Conflict
        else New Settlement
            API->>Bal: Compute current group net balances in integer paise
            API->>API: Verify net(paidBy) < 0, net(paidTo) > 0, amount <= min(-net(paidBy), net(paidTo))
            API->>DB: INSERT INTO settlements
            API->>DB: INSERT INTO notifications (SETTLEMENT_RECORDED)
            DB-->>API: COMMIT
            API-->>FE: 201 Created (SettlementResponseDto)
        end
    end
    FE-->>Payer: Balance updated toward 0.00
```

---

## 6. Technology Stack & Production Decisions

| Layer / Concern | Choice | Rationale |
|---|---|---|
| **Frontend Framework** | Next.js (App Router) + TypeScript | Server/client component ergonomics, route groups `(auth)` & `(dashboard)`, strong typing |
| **UI & Forms** | Tailwind CSS + shadcn/ui + React Hook Form + Zod | Accessible primitives and shared client-side schema validation before network round-trips |
| **Server-State Cache** | TanStack Query v5 | Declarative query invalidation across expenses, group balances, dashboard totals, and notifications |
| **Backend Framework** | NestJS + TypeScript | Dependency injection, modular encapsulation, guards, pipes, exception filters, OpenAPI generation |
| **Database & ORM** | PostgreSQL 15 + TypeORM | Strong relational FKs, check/unique constraints, `QueryRunner` / `EntityManager` ACID transactions, migrations |
| **Password Hashing** | `bcryptjs` | Pure JavaScript bcrypt implementation avoiding `node-gyp` native C++ build fragility across Windows/Alpine/OpenShift |
| **Monetary Representation** | Integer Minor Units (Paise) + `NUMERIC(14,2)` / `BIGINT` | Eliminates IEEE-754 floating-point drift (`0.1 + 0.2 !== 0.3`); guarantees split sums equal expense total |
| **Authentication** | JWT in `HttpOnly` `SameSite=Lax` Cookie + `Bearer` fallback | Mitigates XSS token theft in browsers while preserving ergonomic Swagger / CLI testing |
| **API Documentation** | `@nestjs/swagger` (`/api/docs`) | Live interactive OpenAPI 3.0 contract shared between frontend and QA |
| **Container Platform** | Docker Compose + OpenShift (`restricted-v2` SCC) | Reproducible local stack and enterprise Kubernetes deployment with non-root arbitrary UID security |

---

## 7. Security Architecture

1. **Authentication & Session Transport**:
   - Passwords require a minimum of 8 characters and are hashed with `bcryptjs` (cost factor `>= 10`).
   - `password_hash` is excluded from entity serialization and never returned in any DTO (`UserDto` exposes only `id`, `name`, `email`, `createdAt`, `updatedAt`).
   - Upon login/registration, the backend sets an `HttpOnly`, `SameSite=Lax`, `Path=/` cookie named `access_token` (`Secure` in production HTTPS) and also returns `accessToken` in the JSON body for non-browser API clients.
   - `JwtAuthGuard` extracts the token from `req.cookies?.access_token` first, falling back to `Authorization: Bearer <token>`.
2. **Brute-Force Protection**:
   - `POST /api/v1/auth/login` is protected by `@nestjs/throttler` rate limiting to block credential stuffing.
3. **Fine-Grained Authorization (RBAC & Resource Ownership)**:
   - **Group Isolation**: Every group-scoped endpoint verifies that the authenticated user exists in `group_members` for that `groupId` (`403 Forbidden` otherwise).
   - **Participant Integrity**: When recording or updating an expense or settlement, `paidBy`, `paidTo`, and every `participants[].userId` must be active members of the target group.
   - **Mutation Ownership**: Editing (`PATCH /expenses/:id`) or deleting (`DELETE /expenses/:id`) an expense is restricted to `expense.createdBy`, `expense.paidBy`, or `group.createdBy`.
   - **Settlement Authorization**: Recording a settlement (`POST /groups/:id/settlements`) requires the requester to be `paidBy`, `paidTo`, or `group.createdBy`.
4. **Input Validation & Error Hygiene**:
   - Global `ValidationPipe` (`whitelist: true`, `forbidNonWhitelisted: true`, `transform: true`) strips unexpected properties and validates UUIDs, string lengths, enums, and decimal formats.
   - Global `HttpExceptionFilter` normalizes all errors into a predictable JSON envelope without leaking stack traces or SQL internals.
5. **Container Hardening**:
   - OpenShift pods drop all Linux capabilities (`drop: ["ALL"]`), block privilege escalation (`allowPrivilegeEscalation: false`), enforce `runAsNonRoot: true`, and tolerate arbitrary namespace UIDs under `restricted-v2` SCC.

---

## 8. P2 Architecture: Debt Simplification & Notifications

### 8.1 Debt Simplification Architecture
Within any single-currency group, pairwise debts can form redundant cycles or chains (e.g., Ayush owes Rahul ₹300, and Rahul owes Indradeo ₹300).
- Rather than mutating underlying ledger rows, debt simplification runs as a **pure projection** inside `BalancesService` whenever `GET /groups/:id/balances` or `GET /users/me/balances` is requested.
- First, each member's exact net position `net_i` (in integer paise) is derived from the ledger. Because every expense's splits equal the expense amount and every settlement credits one member while debiting another by the same amount, the closed-system invariant $\sum_{i=1}^{N} \text{net}_i = 0$ always holds.
- Second, a deterministic greedy **Min-Cash-Flow** matcher pairs the largest debtor (`net < 0`) with the largest creditor (`net > 0`), emitting at most $N - 1$ `simplifiedTransfers` to settle the entire group.

### 8.2 Notification Architecture
Notifications (`GROUP_ADDED`, `EXPENSE_CREATED`, `EXPENSE_UPDATED`, `EXPENSE_DELETED`, `SETTLEMENT_RECORDED`) are persisted directly to the `notifications` PostgreSQL table inside the originating domain transaction:
- **Zero Lost Notifications**: If an expense transaction commits, its notifications are guaranteed to exist; if the transaction rolls back, phantom notifications are never emitted.
- **Consumption**: The Next.js navbar queries `GET /api/v1/notifications` via TanStack Query (with background refetch on window focus / mutation invalidation) to display an unread counter badge and dropdown feed, supporting single-item (`PATCH /notifications/:id/read`) and bulk (`POST /notifications/read-all`) read states.
- **Future Evolution**: Because notifications are structured domain records (`type`, `title`, `message`, `metadata` JSONB), an outbox relay or BullMQ Redis worker can later subscribe to new rows to dispatch emails or WebPush notifications without changing domain services.

---

## 9. Scalability & Redis Caching Path

1. **MVP Baseline (PostgreSQL-First)**:
   - With composite indexes on `expenses(group_id, created_at)`, `expense_splits(expense_id)`, `expense_splits(user_id)`, `settlements(group_id, created_at)`, and `group_members(user_id, group_id)`, PostgreSQL computes derived balances for typical groups (2–50 members, hundreds of expenses) in `< 5 ms`.
2. **Horizontal Stateless Scaling**:
   - Both `splitwise-backend` and `splitwise-frontend` are completely stateless (JWT verification requires no local session memory) and run with multiple replicas (`replicas: 2+`) behind OpenShift `Service` load balancers.
3. **Redis Acceleration Path (Optional Cache)**:
   - `docker-compose.yml` provisions `redis:7-alpine` ready for opt-in caching and distributed rate limiting:
     - **Balance Cache**: Key `group:{groupId}:balances` stores the serialized `memberBalances` + `simplifiedTransfers` payload with a 5-minute TTL.
     - **Write-Through Invalidation**: Any `POST`/`PATCH`/`DELETE` on `/groups/:id/expenses`, `/groups/:id/settlements`, or `/groups/:id/members` deletes `group:{groupId}:balances` immediately after transaction commit.
     - **Distributed Throttler**: `@nestjs/throttler` storage can switch from in-memory to Redis so login rate limits are enforced uniformly across all backend pod replicas.
