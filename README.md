# Splitwise Clone — Group Expense & Debt Settlement Platform

A production-grade **Splitwise Clone** built with **Next.js (App Router)**, **NestJS**, **TypeORM**, and **PostgreSQL 15**. Engineered around an authoritative double-checked ledger where balances are deterministically derived using exact **integer minor-unit (paise/cents)** arithmetic—eliminating floating-point drift and stale mutable totals.

---

## Key Capabilities

- **Secure Authentication**: `bcryptjs` password hashing, `HttpOnly` JWT session cookies (`access_token`) with `Bearer` token fallback, and `@nestjs/throttler` login rate limiting.
- **Single-Currency Groups**: Create trip or household groups (`INR`, `USD`, `EUR`, etc.) and invite registered users by email or user search.
- **Deterministic Expense Splitting**:
  - `EQUAL`: Even division with remainder paise allocated deterministically by sorted `userId`.
  - `EXACT`: Per-participant exact share validation summing strictly to the expense total.
  - `PERCENTAGE`: Basis-point (`100.00% = 10000 bps`) validation with largest-remainder paise distribution.
- **Derived Ledger & Min-Cash-Flow Debt Simplification**: Real-time member net balances (`totalPaid - totalShare + settlementsPaid - settlementsReceived`) and graph-reduced `simplifiedTransfers` (`<= N - 1` repayments).
- **Idempotent Settlements**: Record repayments with `(group_id, idempotency_key)` deduplication and transactional outstanding-debt bounds validation.
- **Audit Trail & Notifications**: Soft-deleted expenses (`deleted_at`), full JSONB before/after `expense_audit_logs`, and transactional in-app notifications.

---

## Architecture & Repository Layout

```text
SplitWise/
├── backend/                     # NestJS REST API (Port 4000, /api/v1, Swagger at /api/docs)
├── frontend/                    # Next.js App Router UI (Port 3000, Tailwind + shadcn/ui + TanStack Query)
├── infrastructure/
│   ├── docker-compose.yml       # Local multi-container stack (PostgreSQL 15, Redis 7, Backend, Frontend)
│   └── openshift/               # OpenShift restricted-v2 SCC Kustomize manifests & Route definitions
├── docs/
│   ├── HLD.md                   # High-Level Design, architecture & sequence diagrams, security & scaling
│   ├── LLD.md                   # Low-Level Design, paise algorithms, min-cash-flow & frontend state
│   ├── API_SPEC.md              # Complete REST API reference for /api/v1
│   └── DATABASE_SCHEMA.md       # Mermaid ER diagram, PostgreSQL 15 DDL, constraints & index strategy
├── .gitignore
└── README.md
```

---

## Quickstart 1: Docker Compose (Recommended Full Stack)

Starts **PostgreSQL 15**, **Redis 7**, **NestJS Backend**, and **Next.js Frontend** with healthchecks and persistent volumes:

```bash
docker compose -f infrastructure/docker-compose.yml up --build -d
```

| Service | URL | Notes |
|---|---|---|
| **Frontend Web App** | `http://localhost:3000` | Next.js App Router UI |
| **Backend REST API** | `http://localhost:4000/api/v1` | NestJS API base URL |
| **Swagger / OpenAPI UI** | `http://localhost:4000/api/docs` | Interactive API explorer |
| **PostgreSQL 15** | `localhost:5432` | Default DB: `splitwise` (configured via environment variables) |
| **Redis 7** | `localhost:6379` | Optional cache / rate-limit store |

To view logs or tear down:

```bash
docker compose -f infrastructure/docker-compose.yml logs -f
docker compose -f infrastructure/docker-compose.yml down
```

---

## Quickstart 2: Local Development (Node.js + PostgreSQL)

### Prerequisites
- **Node.js** `>= 20.x` (tested on Windows Node v26)
- **PostgreSQL 15+** running locally on port `5432` (or start just Postgres via Docker: `docker compose -f infrastructure/docker-compose.yml up -d postgres`)

### 1. Start PostgreSQL Database
Ensure a database named `splitwise` exists:

```bash
docker compose -f infrastructure/docker-compose.yml up -d postgres
```

### 2. Configure & Run Backend (`Port 4000`)

Create `backend/.env`:

```env
NODE_ENV=development
PORT=4000
FRONTEND_URL=http://localhost:3000

DB_HOST=localhost
DB_PORT=5432
DB_USERNAME=postgres
DB_PASSWORD=your_local_db_password
DB_NAME=splitwise
DB_SYNCHRONIZE=false
DB_SSL=false

JWT_SECRET=your_local_jwt_secret_min_32_characters
JWT_EXPIRES_IN=7d
```

Install dependencies, run migrations, and launch NestJS in watch mode:

```bash
cd backend
npm install
npm run migration:run
npm run start:dev
```

- API Base: `http://localhost:4000/api/v1`
- Swagger UI: `http://localhost:4000/api/docs`

### 3. Configure & Run Frontend (`Port 3000`)

Create `frontend/.env.local`:

```env
NEXT_PUBLIC_API_URL=http://localhost:4000/api/v1
```

Install dependencies and launch Next.js:

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:3000` in your browser.

---

## Running Tests

### Backend Unit & E2E Tests
Covers deterministic `₹100 / 3` paise rounding, `EXACT` & `PERCENTAGE` split invariants, duplicate participants, group authorization guards, balance recalculation on edit/delete, and idempotent settlements:

```bash
cd backend
npm test
npm run test:cov
```

### Frontend Lint & Type Checks

```bash
cd frontend
npm run lint
npm run build
```

---

## OpenShift Deployment

Production Kustomize manifests tailored for OpenShift's `restricted-v2` Security Context Constraints (non-root arbitrary UID, TLS edge `Route` termination, readiness/liveness probes, and persistent storage) reside in [`infrastructure/openshift/`](./infrastructure/openshift/README.md):

```bash
oc new-project splitwise --display-name="Splitwise Clone"
# Update secrets & cluster domain in infrastructure/openshift/01-secrets-configmaps.yaml
oc apply -k infrastructure/openshift/
oc get pods,routes
```

See [`infrastructure/openshift/README.md`](./infrastructure/openshift/README.md) for binary build (`oc new-build` / `oc start-build`) and rollout verification instructions.

---

## Technical Documentation

- **[High-Level Design (`docs/HLD.md`)](./docs/HLD.md)** — Modular monolith rationale, Mermaid system & sequence diagrams, security model, Redis caching path, and P2 architecture.
- **[Low-Level Design (`docs/LLD.md`)](./docs/LLD.md)** — Module breakdown, string-to-paise arithmetic, `EQUAL`/`EXACT`/`PERCENTAGE` algorithms, derived balance math, min-cash-flow simplification, and Next.js state management.
- **[REST API Specification (`docs/API_SPEC.md`)](./docs/API_SPEC.md)** — Complete `/api/v1` endpoint reference, payloads, cookies/headers, and error format.
- **[Database Schema (`docs/DATABASE_SCHEMA.md`)](./docs/DATABASE_SCHEMA.md)** — Mermaid ER diagram, PostgreSQL 15 DDL for all 8 tables, constraints, and index strategy.
