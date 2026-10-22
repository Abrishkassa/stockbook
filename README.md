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

```bash
cp .env.example .env            # set POSTGRES_PASSWORD
docker compose up --build       # API on http://localhost:8080 (Swagger at /swagger in Development)
```

Without Docker: start Postgres, then

```bash
cd backend
dotnet test
dotnet run --project src/Stockbook.Api
```

Create the first migration (once, on your machine):

```bash
dotnet tool install --global dotnet-ef
cd backend
dotnet ef migrations add Initial -p src/Stockbook.Infrastructure -s src/Stockbook.Api -o Persistence/Migrations
dotnet ef database update -p src/Stockbook.Infrastructure -s src/Stockbook.Api
```

## Web app

```bash
npx create-next-app@latest web --ts --tailwind --app
```

## DEV-ONLY tenant header

Until auth exists, requests identify the business with an `X-Business-Id: <guid>` header
(`HeaderTenantProvider`). Week 1 task: replace it with JWT claims. Do not deploy to a
customer before that is done.

`BusinessId` is a real foreign key, so the header must name a business that exists. In
Development the API seeds one on startup:

```
X-Business-Id: 00000000-0000-0000-0000-000000000001   # "Dev Distributor"
```

## Rules for this repo

- Money is `decimal`, in ETB. Never floating point.
- Every tenant table carries `BusinessId`; the EF global query filter enforces isolation.
- Stock is only changed by adding movements. Never edit a past movement.
- Keep the repo **private**.
