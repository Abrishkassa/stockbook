# Roadmap

Realistic pace alongside a full-time job. Each phase ends with something you can show.

## Done in this scaffold
- Domain model: items with unit conversion, stock movements, customers, invoices, payments
- Pure logic with tests: stock balance, bin card, credit aging (FIFO), daily summary
- EF Core context with tenant isolation, Items and Stock endpoints, Telegram notifier
- Docker Compose, CI

## Done since the scaffold
- Three migrations applied to a real PostgreSQL 18 (initial, foreign keys, invoice pricing)
- Invoices: selling unit + snapshotted conversion, stored line totals, atomic movements,
  sequential numbering that survives 8 simultaneous requests, rollback proven
- Customers endpoint (enough for credit invoices)
- One-command local run: `scripts/dev-up.ps1` with a password-less `.pgdata` cluster
- JWT auth: login issues a token carrying `businessId`; the dev tenant header is gone
- Payments and the customer ledger: `POST /api/payments`, `GET /api/customers/{id}/ledger`
  with a running balance, aging buckets, and overpayments shown as customer credit
- Daily summary report: `GET /api/reports/daily-summary` for an Ethiopian
  (`Africa/Addis_Ababa`) business day, with cash/credit sales, collections, receivables,
  low stock and stock adjustments with reasons
- Frontend-ready backend: Owner/Sales/Warehouse/Accountant roles, Owner-only user
  management, role/password changes that invalidate open tokens, production bootstrap,
  item/customer/invoice list fields for the UI, idempotent invoice/payment creation,
  reason-required voids that reverse stock and reopen FIFO balances without rewriting
  past daily reports, one error shape, and real-PostgreSQL integration tests

## Weeks 1-2: foundations
- [x] First EF migration, run against Postgres
- [x] Auth: ASP.NET Core Identity + JWT, `BusinessId` claim, remove header tenant provider
- [x] Integration tests for Items/Stock endpoints (Testcontainers or a test database)
- [ ] Input validation (FluentValidation)

## Weeks 3-4: money
- [x] Customers CRUD
- [x] Invoices (cash/credit): creating an invoice also writes the stock movements, in one transaction
- [x] Payments and the customer credit ledger endpoint (uses `CreditAging`)

## Week 5: the feature owners react to
- [ ] Daily summary job (hosted service) sending `DailySummaryBuilder.ToMessage` by Telegram
- [ ] Simple web dashboard: low stock, overdue credit

## Known follow-ups
- If Today takes longer than ~1s to load, add a daily-summary range endpoint.
- Backend: include voided ledger entries with a `voided` flag (excluded from totals);
  add a payments list endpoint.
- Backend bug: `POST /api/customers` must reject `creditLimit` from non-Owner roles (403).
  Do before any real user.

## Week 6: pilot
- [ ] Excel/CSV import for existing stock lists and customer balances
- [ ] Deploy to a VPS with HTTPS, daily `pg_dump` backups copied off the server (and restore tested once)
- [ ] Put it in front of one owner **on their own data**; ask for a paid pilot

## Later, only if customers ask
- Purchase requests/orders with approval
- Tax-related invoice and report requirements (confirm with an accountant first)
- SMS notifications (decide who pays per message)
- More report types
