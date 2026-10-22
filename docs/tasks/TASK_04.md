# Task 4: invoices (agent builds this)

I am NOT writing the invoice endpoint. You build it. This replaces my earlier
"review only" instruction, and I am explicitly approving that change.

Remember the project objective: Stockbook exists to make money. Every task must
move us toward a paying pilot customer. If something doesn't, say so.

Work on branch `task/04-invoices`. Do not merge to main until I approve.
Explain non-obvious C#/EF code in comments or in your report, because I am learning.

## Part A: foreign keys

Add the missing foreign keys in `OnModelCreating` with `DeleteBehavior.Restrict`
everywhere:
- StockMovements -> Items and Invoices
- Invoices -> Customers
- Payments -> Customers
- tenant rows -> Businesses

Generate a second migration, apply it to a real Postgres, and prove with SQL that
deleting an item that has movements is rejected. Report the real output.

## Part B: design note, then STOP for my approval

Before writing any invoice code, send me a short design note covering:

1. **Price and units.** InvoiceLine currently stores Quantity and UnitPrice in the
   BASE unit at 2 decimals. If a distributor sells cement per bag at 700 ETB and
   the base unit is kg, the per-kg price is 14.00, but other items (for example
   1000 ETB per 3 units) lose precision and totals come out wrong. Propose how to
   store the selling unit, selling quantity and selling price so totals are exact,
   and what changes in the model and migration.
2. **Invoice numbering** that stays unique per business under two simultaneous
   requests (the unique index exists), and what happens on a collision.
3. **Insufficient stock:** allow the sale and return a warning in the response.
   Do not block it.
4. **Failure behaviour:** a failed request must leave nothing behind.

Wait for my approval before implementing.

## Part C: implement after approval

Endpoints:
- `POST /api/invoices` and `GET /api/invoices/{id}`
- `POST /api/customers` and `GET /api/customers` (minimum needed for credit invoices)

Rules:
- Credit invoices require a customer. Cash invoices do not.
- The invoice and one `StockMovement.Sell` per line are saved in ONE database
  transaction, linked by InvoiceId. Any failure saves nothing.
- Every item id and customer id must belong to the current business.
- Money is `decimal` in ETB. Stock changes only by adding movements.

Tests:
- Unit tests for the pure logic.
- A real-Postgres smoke test with pasted output covering: successful cash sale,
  credit sale, credit without customer (rejected), unknown item (rejected, nothing
  saved), another tenant's item (rejected), insufficient stock (allowed with a
  warning), and a forced mid-request failure that proves rollback.

Report real output only. Do not claim anything works unless you ran it.
