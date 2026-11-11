# Profit, Phase A (BACKEND ONLY): unit cost, price list, multi-line receipts, profit report

Branch: profit-backend (create from up-to-date main AFTER no-negative-stock is merged).
Objective reminder: Stockbook exists to make money. Read SKILL.md at the repo root. This is the most sensitive money logic so far: correctness and tests matter more than speed.

## Working rules
- Backend only: do not change anything under web/. No new packages. Database migrations ARE pre-approved, but ONLY the ones listed below, one migration per concern. If you need any other migration, STOP and tell me.
- Always run from C:\Users\FALCON COMPUTERS\Desktop\stockbook (capital D). No browser automation. Do not read anything outside this repository folder.
- Plan of at most 12 lines, then build. Commit after each part. Never push, never merge, no stored credentials.
- Final report at most 15 lines.

## DECISIONS (owner defaults; keep each in ONE constant or helper so it is easy to change)
- Costing method: WEIGHTED AVERAGE cost per base unit.
- Costs and cost-derived numbers (average cost, stock value, profit) are visible to OWNER only. Selling prices are visible to Owner, Sales and Accountant. Warehouse sees neither. Roles are defined in single constants: COST_READ_ROLES, PRICE_READ_ROLES, PRICE_WRITE_ROLES, COST_WRITE_ROLES (Owner, Accountant for completing missing costs), PROFIT_ROLES.
- Stock can never be negative (already enforced), so there is no negative-stock case in the average.
- Profit here is GROSS profit (sales minus cost of goods). No expenses, no VAT handling: amounts are taken as entered.
- Week starts Monday. Days are Addis calendar days (existing helpers).

## PART 1: DATA MODEL (migrations, one per concern)
1. Items: AverageCostPerBase decimal(18,6) null, LastCostPerBase decimal(18,6) null.
2. ItemPrices: BusinessId, ItemId, UnitName (a selling unit or the base unit), Price decimal(18,4), UpdatedAt, UpdatedByUserId; unique (BusinessId, ItemId, UnitName). ItemPriceHistory: BusinessId, ItemId, UnitName, OldPrice null, NewPrice, ChangedAt, ChangedByUserId.
3. InvoiceLines: CostPerBaseUnit decimal(18,6) null and LineCost decimal(18,2) null (snapshots, see Part 3). Existing lines stay null = "cost unknown".
4. StockMovements.UnitCost already exists: first CHECK what it means today (per base unit or per entered unit) and document it. Normalise the meaning to COST PER BASE UNIT, decimal(18,6) if the column type needs it (this may be part of migration 1).
5. Foreign keys Restrict, tenant filters on every new table, BusinessId on every row.

## PART 2: PURE COST LOGIC (domain layer, no database)
- AverageCost.Apply(onHandBase, currentAverage, receivedBase, receivedCostPerBase): if onHandBase <= 0 or currentAverage is null the new average is receivedCostPerBase; otherwise (onHandBase*currentAverage + receivedBase*receivedCostPerBase) / (onHandBase + receivedBase). Round the stored average to 6 decimals, half away from zero. Example: 100 on hand at 10, receive 50 at 16 gives 12.
- AverageCost.Replay(orderedMovements): recompute an item's average by replaying its movements in order (OccurredAt, then Id): received movements WITH a cost apply the formula; received WITHOUT a cost only add to on-hand; sold, adjusted and void-reversal movements only change on-hand and never change the average.
- Line cost = round(baseQuantity * costPerBase, 2), half away from zero.
- Money and quantities are decimal; never floating point.

## PART 3: ENDPOINTS
1. POST /api/stock/receipts (Owner and Warehouse): one transaction, Idempotency-Key supported (same behaviour as invoices). Body: { supplierName?, documentRef?, lines: [ { itemId, quantity, unit, unitCost?, sellingPrice?, updatePrice? } ] } where unitCost and sellingPrice are per the ENTERED unit. Lock all affected items in id order (FOR UPDATE), convert each line to the base unit, create one Received movement per line with the shared supplier and documentRef, and store the cost per BASE unit. If a unitCost is given: update the item's AverageCostPerBase with AverageCost.Apply using the on-hand balance read under the lock, and set LastCostPerBase. If a line has no unitCost the average is unchanged and the movement is "cost pending". unitCost and sellingPrice are accepted from the OWNER only; any other role sending them gets 403 with the standard error shape. If updatePrice is true (Owner) write the price to ItemPrices for that unit and add an ItemPriceHistory row. If any line is invalid nothing is saved. The existing POST /api/stock/receive keeps working (delegate to the same code).
2. GET /api/stock/pending-costs (Owner, Accountant): received movements with a null cost (item name, quantity in the entered unit if known and in base, supplier, documentRef, date), newest first, limit parameter.
3. PATCH /api/stock/movements/{id}/cost (Owner, Accountant; body { unitCost, unit }): only for a Received movement with a null cost. Store the cost per base unit, then recompute the item's AverageCostPerBase with AverageCost.Replay under the item lock. Do NOT change any existing invoice line snapshot. Reject if the movement already has a cost (409) or is not a receipt.
4. Prices: GET /api/prices (PRICE_READ_ROLES: every item with its unit prices); PUT /api/prices/{itemId} (Owner: set prices for one or more units; writes history); POST /api/prices/bulk (Owner: either a list of { itemId, unitName, price } or { itemIds, percent } to raise or lower the current prices by a percentage, rounded to 2 decimals; atomic, with history rows).
5. GET /api/items: for COST_READ_ROLES also include averageCostPerBase, lastCostPerBase and stockValue (balance * average, rounded to 2 decimals, null when cost is unknown); for PRICE_READ_ROLES include prices per unit. Other roles never receive these fields (add a test that proves it).
6. POST /api/invoices: when saving each line, inside the existing locked transaction, read the item's AverageCostPerBase and store CostPerBaseUnit and LineCost on the line (null when the item has no cost). The snapshot must NEVER change afterwards, not when costs are completed, receipts arrive later, or prices change. Existing behaviour (stock block, idempotency, last price) is unchanged. The sale form will later prefill from the price list; the last-prices endpoint stays as it is.
7. GET /api/reports/profit (PROFIT_ROLES): query from, to (Addis dates), groupBy = day | week | month, itemIds (optional comma list; empty means all products). Definitions:
   - Sales on a day = invoices ISSUED that day (including ones voided later, exactly like the daily summary). Voids appear separately on the day they were VOIDED, as negative amounts. Past days never change because of later voids.
   - revenue = sum of invoice line totals; revenueWithCost = the part of revenue on lines with a known cost; costOfGoods = sum of LineCost; grossProfit = revenueWithCost - costOfGoods; marginPercent = grossProfit / revenueWithCost (null when zero); costCoveragePercent = revenueWithCost / revenue; linesWithoutCost = count.
   - Response: summary (revenue, revenueWithCost, costOfGoods, grossProfit, marginPercent, costCoveragePercent, linesWithoutCost, voidedRevenue, voidedCost, netGrossProfit, and cash collections by method for the same period using the existing collection data), rows by period ({ periodStart, periodLabel, revenue, costOfGoods, grossProfit, marginPercent }), and rows by product ({ itemId, name, baseUnit, quantityBase, revenue, costOfGoods, grossProfit, marginPercent }).
   - Rounding: sum already-rounded line values; the per-period rows, the per-product rows and the summary must reconcile exactly (add a test).
   - limit the period range to 366 days; validate inputs with the standard error shape.

## PART 4: TESTS (clear names; real PostgreSQL integration tests plus pure unit tests)
- Average cost: the 100@10 + 50@16 example; first receipt sets the average; receipt when on-hand is zero resets it; receipt without a cost leaves it unchanged; sales, adjustments and void reversals never change it; Replay equals the incremental result; completing a missing cost recomputes the average.
- Units: 40 bags at 650 (bag = 50 kg) is stored as 13 per kg; line cost for 2 bags sold equals 1300 at that cost.
- Snapshot: a sale stores the average at that moment; a later receipt or cost completion does not change it.
- Multi-line receipt: all lines or nothing; shared documentRef and supplier; idempotent replay; Warehouse sending unitCost or sellingPrice gets 403; Owner can update the price list and history is written; two simultaneous receipts on the same item keep the average consistent.
- Prices: bulk percent change rounding; history rows; tenant isolation; Sales can read prices but not write; Warehouse cannot read prices.
- Items endpoint: cost and stockValue appear only for the Owner; prices appear for Owner, Sales and Accountant.
- Profit report: day, week (Monday start) and month grouping; Addis day boundaries (a sale at 21:30 UTC belongs to the NEXT Addis day); multi-product filter; lines without cost lower the coverage and are excluded from gross profit; a void on a later day appears as a negative on that day and leaves the original day unchanged; reconciliation of rows and summary; role check (only the Owner; every other role gets 403); tenant isolation.
- All existing tests keep passing.

## NOT IN THIS TASK
Anything under web/, expenses and net profit, VAT, landed cost, per-customer prices, Excel import, FIFO.

## FINAL REPORT
At most 15 lines: migrations added (names), what changed, real dotnet build and test output, the exact meaning of StockMovements.UnitCost before and after, what is NOT done, and the list of the new endpoints with their roles.
