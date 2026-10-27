# Stockbook (working name)

Inventory, credit-sales tracking and daily owner reports for small construction-materials
distributors in Hawassa, Ethiopia.

**Status:** pre-MVP. Goal: one distributor using it on real data and paying for it.

## What v1 does (and only this)

1. **Stock ledger**: every change is a movement (received / sold / adjusted with a mandatory reason).
   Stock balance and the bin card are derived from the ledger, never edited by hand.
2. **Sales invoices**: cash or credit, with unit conversion (bag, ton, box, m2). A sale can be
   voided with a reason; the original invoice stays visible and the stock is reversed.
3. **Customer payments and credit ledger**: who owes what, aged 0-30 / 31-60 / 61-90 / 90+ days.
   Payments can be voided with a reason; the FIFO balance reopens.
4. **Daily summary to the owner** by Telegram (SMS later), with separate void lines so a past
   day's report never changes retroactively.
5. **Staff roles**: Owner, Sales, Warehouse and Accountant, enforced on the server. Only an
   Owner manages users; there is no public signup.

Out of scope until a pilot customer asks: purchase requests/orders, approvals, tax reports,
multi-branch, accounting. See `docs/ROADMAP.md`.

## Stack

- Backend: ASP.NET Core 8 (C#), EF Core + PostgreSQL, xUnit
- Web: Next.js + TypeScript + Tailwind (`web/`, see below)
- Deploy: Docker Compose on a VPS, GitHub Actions CI

## Repo layout

```
backend/
  src/Stockbook.Domain/          entities and pure rules (no dependencies)
  src/Stockbook.Application/     reports, interfaces
  src/Stockbook.Infrastructure/  EF Core, Postgres, Telegram
  src/Stockbook.Api/             HTTP API
  tests/Stockbook.Tests/         unit tests
  tests/Stockbook.IntegrationTests/ API tests against a real PostgreSQL database
docs/                            roadmap, owner-interview notes
```

## Run it

### Windows: quickest way to see it working (no Docker)

```powershell
.\scripts\dev-up.ps1
```

It creates a local PostgreSQL cluster in `.pgdata/` (gitignored, 127.0.0.1:5435, trust auth
so there is no password), then:

1. starts it if it is not running,
2. applies the EF migrations,
3. starts the API on http://localhost:5199 in its own window,
4. seeds demo data: 3 items, opening stock, a customer, one cash and one credit invoice,
5. prints stock on hand and the invoices, then opens Swagger.

In Swagger call `POST /api/auth/login` with `owner@dev.local` / `Dev-Password-123!`, copy the
`token`, click **Authorize** and paste it, then try `POST /api/invoices`. Running the script
again reuses the data and the running API.

To look at the raw rows, copy the `psql:` line the script prints, paste it in PowerShell,
then type `\dt` and `select * from "Invoices";`.

### Reset local development data

```powershell
.\scripts\reset-dev.ps1
```

This is destructive and only touches the local `.pgdata` cluster. It stops the local API,
drops and recreates the `stockbook` database, applies migrations, then runs `dev-up.ps1`
to create the Development owner and clean demo data. Use `-NoStart` to stop with an empty
migrated database, or `-NoSeed` to start without demo rows. It removes old smoke records
by replacing the database, not by editing individual rows.

Requirements: .NET 8 SDK, PostgreSQL installed (the script finds it automatically), and

```bash
dotnet tool install --global dotnet-ef --version 8.0.11
```

### Docker

```bash
cp .env.example .env            # set POSTGRES_PASSWORD
docker compose up --build       # API on http://localhost:8080
```

On Windows, Docker Desktop needs WSL2 first: run `wsl --install` as administrator, then reboot.

### Manual

```bash
cd backend
dotnet ef database update -p src/Stockbook.Infrastructure -s src/Stockbook.Api
dotnet run --project src/Stockbook.Api --no-launch-profile --urls http://localhost:5199
```

## Tests

```bash
dotnet test backend/Stockbook.sln
```

Unit tests need nothing. Integration tests use a real PostgreSQL server and create a
throwaway database per run. By default they connect to the local dev cluster
(`127.0.0.1:5435`, user `postgres`); override the admin connection with
`STOCKBOOK_TEST_DB`, for example:

```bash
STOCKBOOK_TEST_DB="Host=localhost;Port=5432;Database=postgres;Username=postgres;Password=postgres" \
  dotnet test backend/Stockbook.sln
```

CI starts a PostgreSQL service and sets the same variable. Do not point
`STOCKBOOK_TEST_DB` at production: the fixture creates and drops databases.

## Web app

```bash
npx create-next-app@latest web --ts --tailwind --app
```

## Authentication

Every endpoint except `/health` and `/api/auth/login` requires a JWT. In Development the
API seeds a login and its business on startup:

```
POST /api/auth/login
{ "email": "owner@dev.local", "password": "Dev-Password-123!" }
```

Copy `token` from the response, click **Authorize** in Swagger and paste it (Swagger adds
the word `Bearer`). The token carries `businessId`, so the business now comes from the
signed token and a client cannot pick a tenant with a header.

In Development the signing key is random on every start, so tokens stop working when the
API restarts. Outside Development, set `Jwt__Key` (32+ bytes) or the API refuses to start.
The dev login is seeded only in Development.

There is no public signup. In Production, the first business and Owner are created only when
the database has no users at all, from `Bootstrap__Email`, `Bootstrap__Password` and
`Bootstrap__BusinessName`. The password is never logged. After that, the Owner creates staff
accounts through `POST /api/users`.

One user has exactly one role:

| Role | Can do |
| --- | --- |
| Owner | Everything, including user management, credit limits and voids |
| Sales | Create invoices and customers, read customers/items/invoices/stock; correct customer name/phone |
| Warehouse | Create/update items, receive and adjust stock, read items and bin cards |
| Accountant | Read customers/invoices/reports/stock, record and void payments |

Role and password changes rotate a security stamp, so an already-issued token stops working
on its next request. A deactivated user cannot log in and their open token stops working too.

## API for the frontend

All business endpoints are under `/api` and require `Authorization: Bearer <token>`.

| Method and path | Purpose |
| --- | --- |
| `POST /api/auth/login` | Email + password to JWT |
| `GET /api/auth/me` | Current user, role and business |
| `GET/POST /api/users`, `GET /api/users/{id}` | List/create/read staff (Owner) |
| `PATCH /api/users/{id}/role`, `PATCH /api/users/{id}/deactivate` | Change role/deactivate (Owner) |
| `POST /api/users/{id}/reset-password` | Set a new password (Owner) |
| `GET /api/items`, `GET/PATCH /api/items/{id}` | Items with balance, `isLow` and `sellingUnits` |
| `POST /api/items` | Create an item (Owner/Warehouse) |
| `POST /api/stock/receive`, `POST /api/stock/adjust` | Stock movements |
| `GET /api/stock/bincard/{itemId}` | Movement history |
| `GET/POST /api/customers`, `GET/PATCH /api/customers/{id}` | Customer list with balance/overdue/last payment; `balanceOwed` is never negative and credit is separate |
| `GET /api/customers/{id}/ledger` | Statement and aging (Owner/Accountant); voided rows stay visible with `voided`/`voidReason` but never move balance or aging |
| `GET/POST /api/invoices`, `GET /api/invoices/{id}` | Invoice list/detail, including item names and `createdByName` |
| `POST /api/invoices/{id}/void` | Void with a mandatory reason (Owner) |
| `GET/POST /api/payments`, `GET /api/payments/{id}` | List (newest first, customer/day range, limit) or record a payment, including `createdByName` and `voided` |
| `POST /api/payments/{id}/void` | Void with a mandatory reason (Owner/Accountant) |
| `GET /api/reports/daily-summary` | Sales, voids, collections, receivables, low stock, adjustments |

`POST /api/invoices`, `POST /api/payments`, `POST /api/stock/receive` and
`POST /api/stock/adjust` accept an optional `Idempotency-Key` header. The same key and body
within 24 hours replay the original response; a different body returns
`409 idempotency_conflict`. Invoice, payment and stock movement rows are never deleted or
edited. Only an Owner may supply a transaction date on an invoice or payment; other roles
always use server time so past daily reports stay fixed.

Invoice and payment responses include `createdByName` (display name only, never email or
role) so Sales and Accountant screens can show who recorded a row.

Every handled error has one shape; `field` is omitted when it does not apply:

```json
{ "code": "validation_error", "message": "Name is required.", "field": "name" }
```

## Rules for this repo

- Money is `decimal`, in ETB. Never floating point.
- Every tenant table carries `BusinessId`; the EF global query filter enforces isolation.
- Stock is only changed by adding movements. Never edit a past movement.
- Keep the repo **private**.
