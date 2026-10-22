# Stockbook (working name)

Inventory, credit-sales tracking and daily owner reports for small construction-materials
distributors in Hawassa, Ethiopia.

**Status:** pre-MVP. Goal: one distributor using it on real data and paying for it.

## What v1 does (and only this)

1. **Stock ledger**: every change is a movement (received / sold / adjusted with a mandatory reason).
   Stock balance and the bin card are derived from the ledger, never edited by hand.
2. **Sales invoices**: cash or credit, with unit conversion (bag, ton, box, m2).
3. **Customer payments and credit ledger**: who owes what, aged 0-30 / 31-60 / 61-90 / 90+ days.
4. **Daily summary to the owner** by Telegram (SMS later).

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
  tests/Stockbook.Tests/         xUnit tests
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

## Rules for this repo

- Money is `decimal`, in ETB. Never floating point.
- Every tenant table carries `BusinessId`; the EF global query filter enforces isolation.
- Stock is only changed by adding movements. Never edit a past movement.
- Keep the repo **private**.
