# Low-Level Design (LLD) — Splitwise Clone

## 1. Backend Module Breakdown & Directory Structure

The NestJS backend (`C:\SplitWise\backend`) is organized around domain modules, shared cross-cutting utilities, and exact money/ledger helpers:

```text
backend/
  src/
    main.ts                              # Bootstrap, CookieParser, CORS, ValidationPipe, Swagger (/api/docs)
    app.module.ts                        # Root module wiring Config, TypeORM, Throttler, Domain Modules
    config/
      database.config.ts                 # TypeORM PostgreSQL connection & migration config
      jwt.config.ts                      # JWT secret & expiration settings
    common/
      decorators/
        current-user.decorator.ts        # Extracts authenticated user / field from request
      filters/
        http-exception.filter.ts         # Standardized JSON error envelope
      guards/
        jwt-auth.guard.ts                # Cookie-first (access_token) + Bearer fallback JWT guard
      utils/
        money.util.ts                    # Deterministic string <-> integer paise conversions
    modules/
      auth/                              # POST /auth/register, /login, /logout, GET /auth/me
      users/                             # GET /users/search, /users/me/balances, /users/me/settlements
      groups/                            # Group CRUD & group_members management / authorization helper
      expenses/
        expenses.controller.ts           # Group-scoped & expense-id endpoints
        expenses.service.ts              # Transactional create/update/soft-delete + audit + notifications
        split-calculator.service.ts      # EQUAL, EXACT, PERCENTAGE integer-paise calculator
        dto/
        entities/                        # Expense, ExpenseSplit, ExpenseAuditLog
      balances/
        balances.controller.ts           # GET /groups/:id/balances
        balances.service.ts              # Ledger aggregation + min-cash-flow debt simplifier
      settlements/
        settlements.controller.ts        # POST & GET /groups/:id/settlements
        settlements.service.ts           # Idempotency check + debt-bound validation + persistence
        dto/
        entities/                        # Settlement
      notifications/
        notifications.controller.ts      # GET /notifications, PATCH /:id/read, POST /read-all
        notifications.service.ts         # Transactional notification creation & read-state updates
        entities/                        # Notification
    database/
      migrations/                        # Versioned TypeORM SQL schema migrations
```

### Module Responsibilities & Collaborations

| Module | Exported Services | Key Collaborators |
|---|---|---|
| `AuthModule` | `AuthService`, `JwtAuthGuard` | `UsersModule`, `@nestjs/jwt`, `@nestjs/throttler` |
| `UsersModule` | `UsersService` | `BalancesModule`, `SettlementsModule` |
| `GroupsModule` | `GroupsService` | `UsersModule`, `NotificationsModule`, `BalancesModule` |
| `ExpensesModule` | `ExpensesService`, `SplitCalculatorService` | `GroupsModule`, `NotificationsModule` |
| `BalancesModule` | `BalancesService` | `GroupsModule`, Reads `Expense`, `ExpenseSplit`, `Settlement` |
| `SettlementsModule` | `SettlementsService` | `GroupsModule`, `BalancesModule`, `NotificationsModule` |
| `NotificationsModule` | `NotificationsService` | Consumed by `GroupsModule`, `ExpensesModule`, `SettlementsModule` |

---

## 2. Deterministic Integer-Paise Money Arithmetic

### Why Floating-Point Money Is Prohibited
IEEE-754 binary floating-point numbers cannot represent base-10 fractions like `0.10` or `19.99` exactly (`0.1 + 0.2 === 0.30000000000000004`, and `19.99 * 100 === 1998.9999999999998`). Even `Math.round(parseFloat(str) * 100)` is prohibited in our implementation because large monetary values can lose ULP precision prior to rounding.

### String-to-Paise Conversion Algorithm
All monetary inputs and outputs on the wire are decimal strings with up to 2 fractional digits (e.g., `"900.00"`). Parsing splits the string strictly on `.` without ever invoking `parseFloat`:

```typescript
const MONEY_REGEX = /^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/;

export function parseAmountToPaise(amount: string): number {
  const trimmed = amount.trim();
  if (!MONEY_REGEX.test(trimmed)) {
    throw new BadRequestException(`Invalid monetary amount format: "${amount}"`);
  }
  const [wholePart, fracPart = ''] = trimmed.split('.');
  const paddedFrac = fracPart.padEnd(2, '0');
  const paise = Number(wholePart) * 100 + Number(paddedFrac);

  if (!Number.isSafeInteger(paise)) {
    throw new BadRequestException('Amount exceeds safe integer range');
  }
  return paise;
}

export function formatPaiseToAmount(paise: number): string {
  const isNegative = paise < 0;
  const abs = Math.abs(paise);
  const whole = Math.floor(abs / 100);
  const frac = String(abs % 100).padStart(2, '0');
  return `${isNegative ? '-' : ''}${whole}.${frac}`;
}
```

---

## 3. Deterministic Expense Splitting Algorithms

Given `totalPaise > 0`, `splitType`, and `participants` (validated to have at least 1 participant and zero duplicate `userId` values):

### 3.1 `EQUAL` Split
Divides `totalPaise` evenly across $n$ participants and distributes the remainder $r = \text{totalPaise} \bmod n$ (`0 <= r < n`) one paisa at a time to the first $r$ participants **sorted deterministically by `userId` ascending** (standard ASCII / lexicographical order).

- **Formula**:
  $$\text{base} = \lfloor \text{totalPaise} / n \rfloor, \quad r = \text{totalPaise} \bmod n$$
  $$\text{share}_k = \begin{cases} \text{base} + 1 & \text{if } k < r \\ \text{base} & \text{if } k \ge r \end{cases}$$
- **Example**: `₹100.00` (`10000` paise) split equally among 3 users (`u-1`, `u-2`, `u-3`):
  - `base = 3333`, `rem = 1`
  - `u-1` → `3334` paise (`"33.34"`), `u-2` → `3333` paise (`"33.33"`), `u-3` → `3333` paise (`"33.33"`).
  - Sum = `3334 + 3333 + 3333 = 10000` paise (`"100.00"`). Repeatable regardless of input array order.

### 3.2 `EXACT` Split
Every participant supplies an explicit `amount` string (`>= 0.00`, up to 2 decimal places).
1. Convert each `participant.amount` to `sharePaise` via `parseAmountToPaise`.
2. Assert $\sum \text{sharePaise} === \text{totalPaise}$.
3. If the sum differs by even `1` paisa, throw `400 Bad Request` (`"Splits total (X) does not match expense amount (Y)"`).

### 3.3 `PERCENTAGE` Split (Largest-Remainder Method in Basis Points)
Every participant supplies `percentage` (`0 <= percentage <= 100`, up to 2 decimal places).
1. Convert each percentage deterministically to **integer basis points** (`1% = 100 bps`, `100.00% = 10000 bps`) via string/decimal parsing so no float error occurs (e.g., `33.34` → `3334` bps).
2. Assert $\sum \text{bps}_i === 10000$. Otherwise throw `400 Bad Request`.
3. Compute each participant's exact numerator `exactNumerator = totalPaise * bps_i`:
   - `floorShare_i = Math.floor(exactNumerator / 10000)`
   - `remainder_i = exactNumerator % 10000`
4. Let `leftoverPaise = totalPaise - sum(floorShare_i)`. Note that $0 \le \text{leftoverPaise} < n$.
5. Sort participants by:
   - Primary key: `remainder_i` **descending** (largest fractional remainder first)
   - Tie-breaker: `userId` **ascending** (`a.userId < b.userId ? -1 : 1`)
6. Add `+1` paisa to the first `leftoverPaise` participants in this sorted order.

```typescript
export interface CalculatedSplit {
  userId: string;
  amountOwedPaise: number;
  percentage: string | null;
}
```

---

## 4. Derived Balance Calculation Formula

Balances are computed on demand from non-deleted expenses (`deleted_at IS NULL`) and recorded settlements within a group:

$$\text{net}(u) = \text{totalPaid}(u) - \text{totalShare}(u) + \text{settlementsPaid}(u) - \text{settlementsReceived}(u)$$

### Interpretation & Walkthrough
Suppose in **Goa Trip (`INR`)**:
1. **Indradeo** pays `₹900.00` (`90000` paise) split equally among Indradeo, Ayush, and Rahul (`30000` paise each):
   - Indradeo: `90000 - 30000 + 0 - 0 = +60000` (`+₹600.00`, owed ₹600)
   - Ayush: `0 - 30000 + 0 - 0 = -30000` (`-₹300.00`, owes ₹300)
   - Rahul: `0 - 30000 + 0 - 0 = -30000` (`-₹300.00`, owes ₹300)
2. **Ayush** settles `₹300.00` (`30000` paise) to **Indradeo**:
   - Ayush (`paidBy`): `0 - 30000 + 30000 - 0 = 0` (`₹0.00`)
   - Indradeo (`paidTo`): `90000 - 30000 + 0 - 30000 = +30000` (`+₹300.00`)
   - Rahul: `-30000` (`-₹300.00`)

Notice why the signs `+ settlementsPaid - settlementsReceived` are critical:
- Before settling, Ayush's balance was `-30000`. Paying a settlement of `30000` moves Ayush's net position by `+30000` back to `0`.
- Before settling, Indradeo's receivable balance was `+60000`. Receiving `30000` reduces Indradeo's remaining receivable by `-30000` to `+30000`.

### Cross-Group User Aggregation (`GET /api/v1/users/me/balances`)
Because groups enforce a single currency per group (e.g., `INR`, `USD`, `EUR`), `GET /users/me/balances` never adds `INR` to `USD`. Instead, it groups totals under `totalsByCurrency[currency]`:
- `totalPaid`: Sum of active expenses paid by user in groups of that currency.
- `totalShare`: Sum of user's active expense splits in groups of that currency.
- `totalOwed`: Sum of `Math.abs(groupNet)` across groups of that currency where `groupNet < 0`.
- `totalReceivable`: Sum of `groupNet` across groups of that currency where `groupNet > 0`.
- `netBalance`: `totalReceivable - totalOwed` (equals sum of `groupNet` across all groups of that currency).

---

## 5. Min-Cash-Flow Debt Simplification Algorithm (P2)

Given member net balances `Map<userId, netPaise>` where $\sum \text{netPaise} = 0$:

### Algorithm Steps
1. Partition members with non-zero balances into two lists:
   - `debtors`: `{ userId, name, amount: -netPaise }` for all members with `netPaise < 0`
   - `creditors`: `{ userId, name, amount: netPaise }` for all members with `netPaise > 0`
2. At each iteration (or via sorted pointers / max-selection):
   - Sort `debtors` by `amount DESC`, tie-breaking by `userId ASC`.
   - Sort `creditors` by `amount DESC`, tie-breaking by `userId ASC`.
   - Pick top debtor $D$ and top creditor $C$.
   - Set transfer amount $T = \min(D.\text{amount}, C.\text{amount})$.
   - Emit transfer `{ fromUserId: D.userId, toUserId: C.userId, amount: formatPaiseToAmount(T) }`.
   - Decrement $D.\text{amount} \leftarrow D.\text{amount} - T$ and $C.\text{amount} \leftarrow C.\text{amount} - T$.
   - Remove whichever party reaches `0` (if both had identical amounts, both are removed in one step!).
3. Repeat until both lists are empty.

### Properties
- **Termination & Upper Bound**: Every emitted transfer zeroes out at least one non-zero participant. With $M$ non-zero participants, the loop executes at most $M - 1$ times.
- **Time Complexity**: $O(M^2 \log M)$ with re-sorting (or $O(M \log M)$ with a binary heap). Since group sizes $M$ are typically $2 \le M \le 100$, execution takes microseconds.
- **Determinism**: Tie-breaking by `userId ASC` ensures identical `simplifiedTransfers` output across API calls and test runs.

---

## 6. Settlement Idempotency & Validation Rules

Recording a settlement (`POST /api/v1/groups/:id/settlements`) executes inside a database transaction (`SERIALIZABLE` or `READ COMMITTED` with row locking on the group record `SELECT id FROM groups WHERE id = $1 FOR UPDATE` to serialize concurrent settlements in the same group):

1. **Key Extraction**: Resolve `idempotencyKey` from `dto.idempotencyKey ?? headers['idempotency-key']`.
2. **Idempotency Lookup**:
   - If `idempotencyKey` is present, query `settlements` by `(group_id, idempotency_key)`.
   - If found:
     - Compare `existing.paidBy === dto.paidBy`, `existing.paidTo === dto.paidTo`, and `existing.amountPaise === amountPaise`.
     - If identical, return the existing `SettlementResponseDto` (safe retry).
     - If any parameter differs, throw `409 Conflict` (`"Idempotency key already used with different settlement parameters"`).
3. **Membership & Permission Checks**:
   - Verify `requesterId`, `dto.paidBy`, and `dto.paidTo` are all members of `groupId` (`403` / `400`).
   - Verify `requesterId` is one of `[dto.paidBy, dto.paidTo, group.createdBy]` (`403 Forbidden`).
   - Verify `dto.paidBy !== dto.paidTo` (`400 Bad Request`).
4. **Outstanding Debt Guard**:
   - Compute current derived group balances inside the transaction.
   - Require `netPaise(paidBy) < 0` (`"Payer does not owe money in this group"`).
   - Require `netPaise(paidTo) > 0` (`"Recipient is not owed money in this group"`).
   - Require `amountPaise <= Math.min(-netPaise(paidBy), netPaise(paidTo))` (`"Settlement amount exceeds outstanding debt"`).
5. **Persist & Notify**:
   - Insert `Settlement` row and `SETTLEMENT_RECORDED` notification for the counterparty.

---

## 7. Expense Audit Trail & Soft Deletion (P1)

To preserve historical accountability without corrupting active balances:

1. **Soft Deletion**:
   - `DELETE /api/v1/expenses/:id` sets `deleted_at = NOW()` on `expenses` rather than executing a hard `DELETE`.
   - `BalancesService` filters `WHERE expenses.deleted_at IS NULL`, immediately removing the deleted expense's impact from all balances while keeping its row inspectable when `?includeDeleted=true` or viewing audit history.
2. **Structured Audit Snapshots (`expense_audit_logs`)**:
   - Every `CREATE`, `UPDATE`, and `DELETE` operation writes an immutable row to `expense_audit_logs` inside the same database transaction:
     - `CREATE`: `previous_state = null`, `new_state = { description, amount, paidBy, splitType, splits }`
     - `UPDATE`: `previous_state = <snapshot before edit>`, `new_state = <snapshot after edit>`
     - `DELETE`: `previous_state = <snapshot before delete>`, `new_state = { deletedAt }`
   - `GET /api/v1/expenses/:id` returns the expense along with `auditLogs` ordered chronologically so group members can see who changed an amount or split and when.

---

## 8. Next.js App Router Component & State Architecture

### 8.1 Directory Layout
```text
frontend/
  src/
    app/
      layout.tsx                         # Root Providers (QueryClientProvider, AuthProvider, Toaster)
      page.tsx                           # Landing / redirect to /dashboard or /login
      (auth)/
        login/page.tsx                   # Login form (React Hook Form + Zod)
        register/page.tsx                # Registration form
      (dashboard)/
        layout.tsx                       # Protected shell: Sidebar, Topbar, NotificationBell
        dashboard/page.tsx               # Overall summary cards, simplified owe/owed list, quick actions
        groups/
          page.tsx                       # My Groups grid + Create Group dialog
          [groupId]/page.tsx             # Tabbed Group workspace: Expenses | Balances | Settlements | Members
        settlements/page.tsx             # Cross-group settlement ledger (/users/me/settlements)
    components/
      ui/                                # shadcn/ui primitives (Dialog, Tabs, Select, Badge, Card, Table)
      groups/                            # CreateGroupDialog, AddMemberDialog, MemberList
      expenses/                          # ExpenseFormDialog (EQUAL/EXACT/PERCENTAGE live preview), ExpenseCard, ExpenseDetailSheet
      balances/                          # GroupBalancesPanel, SimplifiedTransferCard
      settlements/                       # SettleUpDialog (pre-filled from simplified transfer + UUID idempotency key)
      notifications/                     # NotificationBellPopover
    lib/
      api-client.ts                      # Typed fetch wrapper with credentials: 'include' + error parsing
      money.ts                           # Client-side paise preview helpers matching backend split rules
    hooks/                               # Custom TanStack Query hooks (useAuth, useGroups, useExpenses, useBalances)
    types/                               # Shared TypeScript DTO interfaces matching API_CONTRACT.md
```

### 8.2 TanStack Query Cache Key & Invalidation Matrix

| Mutation | Invalidated Query Keys |
|---|---|
| `POST /groups` | `['groups']`, `['users', 'me', 'balances']` |
| `POST /groups/:id/members` | `['groups', id]`, `['groups', id, 'members']`, `['groups']` |
| `POST /groups/:id/expenses` | `['groups', id, 'expenses']`, `['groups', id, 'balances']`, `['groups']`, `['users', 'me', 'balances']` |
| `PATCH /expenses/:expId` | `['expenses', expId]`, `['groups', id, 'expenses']`, `['groups', id, 'balances']`, `['groups']`, `['users', 'me', 'balances']` |
| `DELETE /expenses/:expId` | `['expenses', expId]`, `['groups', id, 'expenses']`, `['groups', id, 'balances']`, `['groups']`, `['users', 'me', 'balances']` |
| `POST /groups/:id/settlements` | `['groups', id, 'settlements']`, `['groups', id, 'balances']`, `['groups']`, `['users', 'me', 'balances']`, `['users', 'me', 'settlements']` |
| `PATCH /notifications/:id/read` | `['notifications']` |

### 8.3 Interactive Split Calculator UX
In `ExpenseFormDialog`:
- Watching `amount`, `splitType`, and `participants` via `useWatch` runs the exact same integer-paise helper on the client to show a **real-time per-person breakdown** and live remaining difference (`"₹0.00 remaining"` in green, or `"₹12.50 over/short"` in red) before submission is enabled.
- Clicking **"Settle"** next to any row in `SimplifiedTransferCard` opens `SettleUpDialog` pre-populated with `paidBy`, `paidTo`, and `amount`, and generates a fresh `crypto.randomUUID()` `idempotencyKey` held in component state for the lifetime of that modal submission so double-clicks or network retries never duplicate a repayment.
