# REST API Specification (`/api/v1`) — Splitwise Clone

## 1. Overview & Conventions

- **Base URL**: `http://localhost:4000/api/v1`
- **Interactive Swagger / OpenAPI UI**: `http://localhost:4000/api/docs`
- **Content-Type**: `application/json; charset=utf-8`
- **Monetary Values**: Represented on the wire as decimal strings with two fractional digits (e.g., `"900.00"`, `"-300.00"`). Floating-point numbers are never used for currency amounts.
- **Timestamps**: ISO-8601 UTC strings (`"2026-12-17T10:00:00.000Z"`).
- **Identifiers**: UUID v4 strings (`"550e8400-e29b-41d4-a716-446655440000"`).

### Authentication Transport
Protected endpoints accept credentials in either order of precedence:
1. **HttpOnly Cookie (Primary for Browser / Next.js)**:
   - Cookie name: `access_token` (`HttpOnly; SameSite=Lax; Path=/`, plus `Secure` over HTTPS).
   - Automatically attached when Next.js `fetch` uses `credentials: 'include'`.
2. **Bearer Authorization Header (Fallback for Swagger / CLI / Integrations)**:
   - `Authorization: Bearer <accessToken>`

---

## 2. Endpoint Summary Matrix

| Domain | Method | Path | Auth | Success Status | Description |
|---|---|---|---|---|---|
| **Auth** | `POST` | `/api/v1/auth/register` | Public | `201 Created` | Register user & set session cookie |
| **Auth** | `POST` | `/api/v1/auth/login` | Public (Rate-Limited) | `200 OK` | Authenticate user & set session cookie |
| **Auth** | `POST` | `/api/v1/auth/logout` | Public / Auth | `200 OK` | Clear `access_token` cookie |
| **Auth** | `GET` | `/api/v1/auth/me` | Protected | `200 OK` | Current authenticated user profile |
| **Users** | `GET` | `/api/v1/users/search?q=` | Protected | `200 OK` | Search users by name or email (max 10) |
| **Users** | `GET` | `/api/v1/users/me/balances` | Protected | `200 OK` | Cross-group balances segmented by currency |
| **Users** | `GET` | `/api/v1/users/me/settlements` | Protected | `200 OK` | Cross-group settlement history |
| **Groups** | `POST` | `/api/v1/groups` | Protected | `201 Created` | Create group & auto-add creator |
| **Groups** | `GET` | `/api/v1/groups` | Protected | `200 OK` | List current user's groups + net balance |
| **Groups** | `GET` | `/api/v1/groups/:id` | Protected (Member) | `200 OK` | Group details with member roster |
| **Groups** | `POST` | `/api/v1/groups/:id/members` | Protected (Member) | `201 Created` | Add member by `email` or `userId` |
| **Groups** | `GET` | `/api/v1/groups/:id/members` | Protected (Member) | `200 OK` | List group members |
| **Expenses** | `POST` | `/api/v1/groups/:id/expenses` | Protected (Member) | `201 Created` | Record `EQUAL`, `EXACT`, or `PERCENTAGE` expense |
| **Expenses** | `GET` | `/api/v1/groups/:id/expenses` | Protected (Member) | `200 OK` | List group expenses (`?includeDeleted=false`) |
| **Expenses** | `GET` | `/api/v1/expenses/:id` | Protected (Member) | `200 OK` | Expense details + splits + `auditLogs` |
| **Expenses** | `PATCH` | `/api/v1/expenses/:id` | Protected (Owner*) | `200 OK` | Edit expense, recalculate splits & log audit |
| **Expenses** | `DELETE` | `/api/v1/expenses/:id` | Protected (Owner*) | `200 OK` | Soft-delete expense & log audit |
| **Balances** | `GET` | `/api/v1/groups/:id/balances` | Protected (Member) | `200 OK` | Group member balances + `simplifiedTransfers` |
| **Settlements** | `POST` | `/api/v1/groups/:id/settlements` | Protected (Party*) | `201 Created` | Record idempotent settlement repayment |
| **Settlements** | `GET` | `/api/v1/groups/:id/settlements` | Protected (Member) | `200 OK` | Group settlement history |
| **Notifications** | `GET` | `/api/v1/notifications` | Protected | `200 OK` | Unread count & notification feed |
| **Notifications** | `PATCH` | `/api/v1/notifications/:id/read` | Protected | `200 OK` | Mark single notification as read |
| **Notifications** | `POST` | `/api/v1/notifications/read-all` | Protected | `200 OK` | Mark all user notifications as read |

*\*Owner = `expense.createdBy`, `expense.paidBy`, or `group.createdBy`. Party = `paidBy`, `paidTo`, or `group.createdBy`.*

---

## 3. Authentication Endpoints

### 3.1 Register User — `POST /api/v1/auth/register`
Creates a new user account, hashes the password with `bcryptjs`, issues a signed JWT, and sets the `HttpOnly` `access_token` cookie.

**Request Body**
```json
{
  "name": "Indradeo Kumar",
  "email": "indra@example.com",
  "password": "StrongPassword123"
}
```
- `name`: non-empty string (`1..100` chars)
- `email`: valid email address (case-normalized, unique)
- `password`: minimum `8` characters

**Response `201 Created`** *(Sets `Set-Cookie: access_token=<jwt>; HttpOnly; Path=/; SameSite=Lax`)*
```json
{
  "accessToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "user": {
    "id": "11111111-1111-4111-8111-111111111111",
    "name": "Indradeo Kumar",
    "email": "indra@example.com",
    "createdAt": "2026-12-17T10:00:00.000Z",
    "updatedAt": "2026-12-17T10:00:00.000Z"
  }
}
```
**Errors**: `400 Bad Request` (validation failure), `409 Conflict` (email already registered).

---

### 3.2 Login — `POST /api/v1/auth/login`
Authenticates email & password. Protected by `@nestjs/throttler` rate limiting.

**Request Body**
```json
{
  "email": "indra@example.com",
  "password": "StrongPassword123"
}
```

**Response `200 OK`** *(Sets `HttpOnly` `access_token` cookie)*
```json
{
  "accessToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "user": {
    "id": "11111111-1111-4111-8111-111111111111",
    "name": "Indradeo Kumar",
    "email": "indra@example.com",
    "createdAt": "2026-12-17T10:00:00.000Z",
    "updatedAt": "2026-12-17T10:00:00.000Z"
  }
}
```
**Errors**: `401 Unauthorized` (invalid credentials), `429 Too Many Requests` (rate limit exceeded).

---

### 3.3 Logout — `POST /api/v1/auth/logout`
Clears the `access_token` cookie (`Max-Age=0`).

**Response `200 OK`**
```json
{
  "message": "Logged out"
}
```

---

### 3.4 Get Current User — `GET /api/v1/auth/me`
Returns the profile of the authenticated user (`passwordHash` is strictly omitted).

**Response `200 OK`**
```json
{
  "id": "11111111-1111-4111-8111-111111111111",
  "name": "Indradeo Kumar",
  "email": "indra@example.com",
  "createdAt": "2026-12-17T10:00:00.000Z",
  "updatedAt": "2026-12-17T10:00:00.000Z"
}
```
**Errors**: `401 Unauthorized`.

---

## 4. Users Endpoints (Protected)

### 4.1 Search Users — `GET /api/v1/users/search?q=<query>`
Case-insensitive search by user name or email (limit `10` results) for adding members to groups.

**Response `200 OK`**
```json
[
  {
    "id": "22222222-2222-4222-8222-222222222222",
    "name": "Ayush Sharma",
    "email": "ayush@example.com",
    "createdAt": "2026-12-17T10:01:00.000Z",
    "updatedAt": "2026-12-17T10:01:00.000Z"
  }
]
```

---

### 4.2 My Overall Balances — `GET /api/v1/users/me/balances`
Aggregates the current user's net positions across every group they belong to, partitioned by group currency so distinct currencies are never improperly summed together.

**Response `200 OK`**
```json
{
  "totalsByCurrency": {
    "INR": {
      "totalPaid": "900.00",
      "totalShare": "300.00",
      "totalOwed": "0.00",
      "totalReceivable": "600.00",
      "netBalance": "600.00"
    }
  },
  "groups": [
    {
      "groupId": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      "groupName": "Goa Trip",
      "currency": "INR",
      "netBalance": "600.00",
      "simplifiedTransfers": [
        {
          "fromUserId": "22222222-2222-4222-8222-222222222222",
          "fromUserName": "Ayush Sharma",
          "toUserId": "11111111-1111-4111-8111-111111111111",
          "toUserName": "Indradeo Kumar",
          "amount": "300.00"
        },
        {
          "fromUserId": "33333333-3333-4333-8333-333333333333",
          "fromUserName": "Rahul Verma",
          "toUserId": "11111111-1111-4111-8111-111111111111",
          "toUserName": "Indradeo Kumar",
          "amount": "300.00"
        }
      ]
    }
  ]
}
```

---

### 4.3 My Settlements — `GET /api/v1/users/me/settlements`
Returns settlements across the user's groups, ordered newest first (`createdAt DESC`).

**Response `200 OK`**
```json
[
  {
    "id": "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
    "groupId": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    "groupName": "Goa Trip",
    "currency": "INR",
    "paidBy": "22222222-2222-4222-8222-222222222222",
    "paidByUser": {
      "id": "22222222-2222-4222-8222-222222222222",
      "name": "Ayush Sharma",
      "email": "ayush@example.com"
    },
    "paidTo": "11111111-1111-4111-8111-111111111111",
    "paidToUser": {
      "id": "11111111-1111-4111-8111-111111111111",
      "name": "Indradeo Kumar",
      "email": "indra@example.com"
    },
    "amount": "300.00",
    "note": "UPI transfer",
    "createdAt": "2026-12-17T10:30:00.000Z"
  }
]
```

---

## 5. Groups Endpoints (Protected)

### 5.1 Create Group — `POST /api/v1/groups`
Creates a group and adds the authenticated creator to `group_members` in the same database transaction.

**Request Body**
```json
{
  "name": "Goa Trip",
  "currency": "INR"
}
```
- `name`: required string (`1..150` chars)
- `currency`: optional 3-letter uppercase ISO-4217 code (defaults to `"INR"`)

**Response `201 Created`**
```json
{
  "id": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  "name": "Goa Trip",
  "currency": "INR",
  "createdBy": "11111111-1111-4111-8111-111111111111",
  "createdAt": "2026-12-17T10:05:00.000Z",
  "members": [
    {
      "id": "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      "userId": "11111111-1111-4111-8111-111111111111",
      "joinedAt": "2026-12-17T10:05:00.000Z",
      "user": {
        "id": "11111111-1111-4111-8111-111111111111",
        "name": "Indradeo Kumar",
        "email": "indra@example.com",
        "createdAt": "2026-12-17T10:00:00.000Z",
        "updatedAt": "2026-12-17T10:00:00.000Z"
      }
    }
  ]
}
```

---

### 5.2 List My Groups — `GET /api/v1/groups`
Lists all groups where the current user is a member, enriched with `memberCount` and `myNetBalance`.

**Response `200 OK`**
```json
[
  {
    "id": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    "name": "Goa Trip",
    "currency": "INR",
    "createdBy": "11111111-1111-4111-8111-111111111111",
    "createdAt": "2026-12-17T10:05:00.000Z",
    "memberCount": 3,
    "myNetBalance": "600.00"
  }
]
```

---

### 5.3 Get Group Details — `GET /api/v1/groups/:id`
Returns group metadata and full member roster. Requires requester to be a member (`403 Forbidden` otherwise).

**Response `200 OK`**: Same shape as `GroupDetailDto` in `5.1`.

---

### 5.4 Add Group Member — `POST /api/v1/groups/:id/members`
Adds an existing user by `email` or `userId` (at least one required). Emits a `GROUP_ADDED` notification for the added user.

**Request Body**
```json
{
  "email": "ayush@example.com"
}
```
*(or `{ "userId": "22222222-2222-4222-8222-222222222222" }`)*

**Response `201 Created`**
```json
{
  "id": "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  "groupId": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  "userId": "22222222-2222-4222-8222-222222222222",
  "joinedAt": "2026-12-17T10:06:00.000Z",
  "user": {
    "id": "22222222-2222-4222-8222-222222222222",
    "name": "Ayush Sharma",
    "email": "ayush@example.com",
    "createdAt": "2026-12-17T10:01:00.000Z",
    "updatedAt": "2026-12-17T10:01:00.000Z"
  }
}
```
**Errors**: `400 Bad Request` (missing identifier), `403 Forbidden` (requester not in group), `404 Not Found` (target user or group not found), `409 Conflict` (user already a member).

---

### 5.5 List Group Members — `GET /api/v1/groups/:id/members`
**Response `200 OK`**: Array of member objects matching the `5.4` response shape.

---

## 6. Expenses Endpoints (Protected)

### 6.1 Create Expense — `POST /api/v1/groups/:id/expenses`
Validates group membership for requester, `paidBy`, and every participant; calculates deterministic integer-paise shares; and persists `Expense`, `ExpenseSplit[]`, `ExpenseAuditLog` (`CREATE`), and `EXPENSE_CREATED` notifications atomically.

#### Example A — `EQUAL` Split
```json
{
  "description": "Dinner",
  "amount": "900.00",
  "paidBy": "11111111-1111-4111-8111-111111111111",
  "splitType": "EQUAL",
  "participants": [
    { "userId": "11111111-1111-4111-8111-111111111111" },
    { "userId": "22222222-2222-4222-8222-222222222222" },
    { "userId": "33333333-3333-4333-8333-333333333333" }
  ]
}
```

#### Example B — `EXACT` Split
```json
{
  "description": "Cab & Toll",
  "amount": "900.00",
  "paidBy": "11111111-1111-4111-8111-111111111111",
  "splitType": "EXACT",
  "participants": [
    { "userId": "11111111-1111-4111-8111-111111111111", "amount": "200.00" },
    { "userId": "22222222-2222-4222-8222-222222222222", "amount": "300.00" },
    { "userId": "33333333-3333-4333-8333-333333333333", "amount": "400.00" }
  ]
}
```

#### Example C — `PERCENTAGE` Split
```json
{
  "description": "Villa Booking",
  "amount": "900.00",
  "paidBy": "11111111-1111-4111-8111-111111111111",
  "splitType": "PERCENTAGE",
  "participants": [
    { "userId": "11111111-1111-4111-8111-111111111111", "percentage": 20 },
    { "userId": "22222222-2222-4222-8222-222222222222", "percentage": 30 },
    { "userId": "33333333-3333-4333-8333-333333333333", "percentage": 50 }
  ]
}
```

**Response `201 Created` (`ExpenseResponseDto`)**
```json
{
  "id": "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
  "groupId": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  "description": "Dinner",
  "amount": "900.00",
  "paidBy": "11111111-1111-4111-8111-111111111111",
  "paidByUser": {
    "id": "11111111-1111-4111-8111-111111111111",
    "name": "Indradeo Kumar",
    "email": "indra@example.com"
  },
  "splitType": "EQUAL",
  "createdBy": "11111111-1111-4111-8111-111111111111",
  "createdAt": "2026-12-17T10:15:00.000Z",
  "updatedAt": "2026-12-17T10:15:00.000Z",
  "deletedAt": null,
  "splits": [
    {
      "id": "dddd1111-dddd-4ddd-8ddd-dddddddddddd",
      "userId": "11111111-1111-4111-8111-111111111111",
      "user": {
        "id": "11111111-1111-4111-8111-111111111111",
        "name": "Indradeo Kumar",
        "email": "indra@example.com"
      },
      "amountOwed": "300.00",
      "percentage": null
    },
    {
      "id": "dddd2222-dddd-4ddd-8ddd-dddddddddddd",
      "userId": "22222222-2222-4222-8222-222222222222",
      "user": {
        "id": "22222222-2222-4222-8222-222222222222",
        "name": "Ayush Sharma",
        "email": "ayush@example.com"
      },
      "amountOwed": "300.00",
      "percentage": null
    },
    {
      "id": "dddd3333-dddd-4ddd-8ddd-dddddddddddd",
      "userId": "33333333-3333-4333-8333-333333333333",
      "user": {
        "id": "33333333-3333-4333-8333-333333333333",
        "name": "Rahul Verma",
        "email": "rahul@example.com"
      },
      "amountOwed": "300.00",
      "percentage": null
    }
  ]
}
```
**Errors**:
- `400 Bad Request`: non-positive amount, `> 2` decimal places, duplicate `userId` in `participants`, non-member `paidBy` or participant, exact splits not summing to `amount`, or percentages not summing to `100.00%`.
- `403 Forbidden`: requester is not a member of the group.

---

### 6.2 List Group Expenses — `GET /api/v1/groups/:id/expenses`
- **Query Params**: `includeDeleted` (`"true"` | `"false"`, default `"false"`).
- **Response `200 OK`**: `ExpenseResponseDto[]` ordered by `createdAt DESC`.

---

### 6.3 Get Expense Details & Audit Trail — `GET /api/v1/expenses/:id`
Verifies requester belongs to the expense's group. Returns `ExpenseResponseDto` extended with `auditLogs`.

**Response `200 OK`**
```json
{
  "id": "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
  "groupId": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  "description": "Dinner",
  "amount": "900.00",
  "paidBy": "11111111-1111-4111-8111-111111111111",
  "paidByUser": {
    "id": "11111111-1111-4111-8111-111111111111",
    "name": "Indradeo Kumar",
    "email": "indra@example.com"
  },
  "splitType": "EQUAL",
  "createdBy": "11111111-1111-4111-8111-111111111111",
  "createdAt": "2026-12-17T10:15:00.000Z",
  "updatedAt": "2026-12-17T10:15:00.000Z",
  "deletedAt": null,
  "splits": [
    {
      "id": "dddd1111-dddd-4ddd-8ddd-dddddddddddd",
      "userId": "11111111-1111-4111-8111-111111111111",
      "user": { "id": "11111111-1111-4111-8111-111111111111", "name": "Indradeo Kumar", "email": "indra@example.com" },
      "amountOwed": "300.00",
      "percentage": null
    }
  ],
  "auditLogs": [
    {
      "id": "ffffffff-ffff-4fff-8fff-ffffffffffff",
      "expenseId": "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
      "performedBy": "11111111-1111-4111-8111-111111111111",
      "action": "CREATE",
      "previousState": null,
      "newState": {
        "description": "Dinner",
        "amount": "900.00",
        "paidBy": "11111111-1111-4111-8111-111111111111",
        "splitType": "EQUAL"
      },
      "createdAt": "2026-12-17T10:15:00.000Z"
    }
  ]
}
```

---

### 6.4 Edit Expense — `PATCH /api/v1/expenses/:id`
Allowed only when requester is a group member **AND** (`requester === expense.createdBy || requester === expense.paidBy || requester === group.createdBy`). Re-runs full validation and split calculation, replaces `expense_splits`, writes an `UPDATE` audit log (`previousState` + `newState`), and emits `EXPENSE_UPDATED` notifications.

**Request Body** *(all fields optional; omitted fields inherit existing expense state)*
```json
{
  "description": "Beachfront Dinner",
  "amount": "1200.00",
  "paidBy": "11111111-1111-4111-8111-111111111111",
  "splitType": "EQUAL",
  "participants": [
    { "userId": "11111111-1111-4111-8111-111111111111" },
    { "userId": "22222222-2222-4222-8222-222222222222" },
    { "userId": "33333333-3333-4333-8333-333333333333" }
  ]
}
```
**Response `200 OK`**: Updated `ExpenseResponseDto`.

---

### 6.5 Soft-Delete Expense — `DELETE /api/v1/expenses/:id`
Same permission check as `PATCH`. Sets `deleted_at = NOW()`, writes a `DELETE` audit log, and emits `EXPENSE_DELETED` notifications. Soft-deleted expenses are immediately excluded from all balance calculations.

**Response `200 OK`**
```json
{
  "message": "Expense deleted",
  "id": "dddddddd-dddd-4ddd-8ddd-dddddddddddd"
}
```

---

## 7. Balances Endpoint (Protected)

### 7.1 Get Group Balances — `GET /api/v1/groups/:id/balances`
Computes derived net balances (`net = totalPaid - totalShare + settlementsPaid - settlementsReceived`) across active expenses and settlements, plus min-cash-flow `simplifiedTransfers`.

**Response `200 OK`**
```json
{
  "groupId": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  "currency": "INR",
  "memberBalances": [
    {
      "userId": "11111111-1111-4111-8111-111111111111",
      "name": "Indradeo Kumar",
      "email": "indra@example.com",
      "totalPaid": "900.00",
      "totalOwed": "300.00",
      "settlementsPaid": "0.00",
      "settlementsReceived": "0.00",
      "netBalance": "600.00"
    },
    {
      "userId": "22222222-2222-4222-8222-222222222222",
      "name": "Ayush Sharma",
      "email": "ayush@example.com",
      "totalPaid": "0.00",
      "totalOwed": "300.00",
      "settlementsPaid": "0.00",
      "settlementsReceived": "0.00",
      "netBalance": "-300.00"
    },
    {
      "userId": "33333333-3333-4333-8333-333333333333",
      "name": "Rahul Verma",
      "email": "rahul@example.com",
      "totalPaid": "0.00",
      "totalOwed": "300.00",
      "settlementsPaid": "0.00",
      "settlementsReceived": "0.00",
      "netBalance": "-300.00"
    }
  ],
  "simplifiedTransfers": [
    {
      "fromUserId": "22222222-2222-4222-8222-222222222222",
      "fromUserName": "Ayush Sharma",
      "toUserId": "11111111-1111-4111-8111-111111111111",
      "toUserName": "Indradeo Kumar",
      "amount": "300.00"
    },
    {
      "fromUserId": "33333333-3333-4333-8333-333333333333",
      "fromUserName": "Rahul Verma",
      "toUserId": "11111111-1111-4111-8111-111111111111",
      "toUserName": "Indradeo Kumar",
      "amount": "300.00"
    }
  ]
}
```

---

## 8. Settlements Endpoints (Protected)

### 8.1 Record Settlement — `POST /api/v1/groups/:id/settlements`
Records an off-platform debt repayment. Supports idempotency via either the `Idempotency-Key` HTTP header or `idempotencyKey` JSON field.

**Optional Header**: `Idempotency-Key: 9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d`

**Request Body**
```json
{
  "paidBy": "22222222-2222-4222-8222-222222222222",
  "paidTo": "11111111-1111-4111-8111-111111111111",
  "amount": "300.00",
  "idempotencyKey": "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d",
  "note": "UPI transfer"
}
```

**Validation Rules**:
- Requester, `paidBy`, and `paidTo` must all be members of group `:id`.
- Requester must be `paidBy`, `paidTo`, or `group.createdBy`.
- `paidBy !== paidTo` and `amount > 0`.
- Outstanding debt check: `net(paidBy) < 0`, `net(paidTo) > 0`, and `amount <= min(-net(paidBy), net(paidTo))`.
- Idempotency: duplicate `(groupId, idempotencyKey)` with matching payload returns the existing settlement without double-counting; differing payload returns `409 Conflict`.

**Response `201 Created` (`SettlementResponseDto`)**
```json
{
  "id": "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
  "groupId": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  "paidBy": "22222222-2222-4222-8222-222222222222",
  "paidByUser": {
    "id": "22222222-2222-4222-8222-222222222222",
    "name": "Ayush Sharma",
    "email": "ayush@example.com"
  },
  "paidTo": "11111111-1111-4111-8111-111111111111",
  "paidToUser": {
    "id": "11111111-1111-4111-8111-111111111111",
    "name": "Indradeo Kumar",
    "email": "indra@example.com"
  },
  "amount": "300.00",
  "note": "UPI transfer",
  "createdAt": "2026-12-17T10:30:00.000Z"
}
```

---

### 8.2 List Group Settlements — `GET /api/v1/groups/:id/settlements`
**Response `200 OK`**: `SettlementResponseDto[]` ordered by `createdAt DESC`.

---

## 9. Notifications Endpoints (Protected — P2)

### 9.1 List Notifications — `GET /api/v1/notifications`
Returns the current user's unread count and recent notifications.

**Response `200 OK`**
```json
{
  "unreadCount": 1,
  "items": [
    {
      "id": "77777777-7777-4777-8777-777777777777",
      "userId": "22222222-2222-4222-8222-222222222222",
      "type": "EXPENSE_CREATED",
      "title": "New expense in Goa Trip",
      "message": "Indradeo Kumar added \"Dinner\" (INR 900.00)",
      "metadata": {
        "groupId": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        "expenseId": "dddddddd-dddd-4ddd-8ddd-dddddddddddd"
      },
      "isRead": false,
      "createdAt": "2026-12-17T10:15:00.000Z"
    }
  ]
}
```

### 9.2 Mark Notification Read — `PATCH /api/v1/notifications/:id/read`
**Response `200 OK`**: Updated `NotificationDto` with `"isRead": true`.

### 9.3 Mark All Notifications Read — `POST /api/v1/notifications/read-all`
**Response `200 OK`**
```json
{
  "updated": 3
}
```

---

## 10. Standardized Error Response Envelope

All exceptions handled by `HttpExceptionFilter` return a consistent JSON structure:

```json
{
  "statusCode": 400,
  "message": "Splits total (800.00) does not match expense amount (900.00)",
  "errors": [
    "Splits total (800.00) does not match expense amount (900.00)"
  ],
  "timestamp": "2026-12-17T10:16:00.000Z",
  "path": "/api/v1/groups/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/expenses"
}
```

### Common HTTP Status Codes
- `200 OK` — Successful read, update, soft delete, or login/logout.
- `201 Created` — Resource created (`register`, `groups`, `members`, `expenses`, `settlements`).
- `400 Bad Request` — DTO validation error, malformed UUID, split mismatch, or settlement exceeding debt.
- `401 Unauthorized` — Missing, expired, or invalid JWT cookie / Bearer token.
- `403 Forbidden` — Authenticated user is not a member of the group or lacks edit/delete/settlement permission.
- `404 Not Found` — Target group, user, expense, or notification does not exist.
- `409 Conflict` — Duplicate email registration, duplicate group membership, or conflicting settlement idempotency payload.
- `429 Too Many Requests` — Rate limit exceeded on authentication endpoint.
