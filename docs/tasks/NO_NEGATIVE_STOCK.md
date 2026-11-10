# Rule change: stock can never go below zero

Branch: no-negative-stock (create from up-to-date main).
Objective reminder: Stockbook exists to make money. Read SKILL.md at the repo root in full, and docs/tasks/DENSITY_ALL_PAGES.md for the layout standard.

## Decision (owner)
The system must NOT sell a product that is out of stock, and must not sell more than is in stock. Negative stock is not allowed anywhere. This REPLACES the earlier rule "insufficient stock is a warning, not a block".

## Working rules
- Backend AND frontend changes are allowed for this task, only as listed below. No new packages. NO database migration is expected: if you think one is needed, STOP and tell me.
- Always run from C:\Users\FALCON COMPUTERS\Desktop\stockbook (capital D). Delete web/.next before the final web build.
- No browser automation. Do not read anything outside this repository folder.
- Plan of at most 10 lines, then build. Commit after each part (backend first, then web). Never push, never merge, no stored credentials.
- Final report at most 12 lines.

## PART 1: BACKEND
1. POST /api/invoices: add up the requested base-unit quantity PER ITEM across all lines (the same product may appear on several lines), inside the same database transaction that saves the invoice. Lock the affected item rows first, in a consistent order (by item id) with SELECT ... FOR UPDATE (or a per-item transaction-level advisory lock), then compute each item's current balance from the stock ledger and compare. If ANY item's requested quantity is greater than its balance, save nothing and return 409 with the standard error shape plus a details array: { "code": "insufficient_stock", "message": "...", "details": [ { "itemId", "name", "requested", "available", "baseUnit" } ] } (all quantities in the base unit, one entry per short item). A request that is rejected must not consume its idempotency key.
2. POST /api/stock/adjust: a negative adjustment larger than the current balance returns the same 409 insufficient_stock (same locking rule). Positive adjustments and receipts are unchanged.
3. Remove the invoice "warnings" behaviour (the insufficient_stock warning). Keep the field out of new responses; update DTOs, types and docs. Void invoice still restores stock (unchanged).
4. Make sure no code path can leave a negative balance (invoices, adjustments, voids, receipts). Do not add any "allow oversell" setting.
5. Update every existing backend test that relied on selling below zero. Add tests with clear names: selling exactly the available quantity succeeds; selling one unit more is rejected and saves nothing (no invoice, no movement, no invoice number consumed); the same product on two lines is summed; a negative adjustment beyond the balance is rejected; a rejected request does not consume its idempotency key; TWO SIMULTANEOUS sales of the last units: exactly one succeeds and the balance never goes below zero; unit conversion (bags to kg) is respected; tenant isolation still holds.
6. Make sure the dev seed and demo data never create negative balances.

## PART 2: WEB
1. Sale product list: a product with balance 0 or less shows a red-tint "Out of stock" pill and a DISABLED Add button (label "Out of stock"). Low-stock products stay addable.
2. Cart validation: for each product, sum the requested quantity of all its cart lines converted to the base unit; it must not exceed the available balance. If it does: red 2px outline on the quantity field, a one-line red message on the line such as "Only 138 kg available (2.76 bag)", and Save disabled with the message above the Total "Fix N lines to save." The "In cart +" button stops at the maximum (disabled with a title "No more in stock").
3. Replace the amber "Stock would go below zero. The sale will still be saved." message and its copy everywhere with the blocking behaviour above.
4. If the server still returns 409 insufficient_stock (someone else sold it meanwhile): keep the form filled, show the per-product details from the response, mark those lines, and refresh the product balances in the list (router.refresh).
5. Adjust stock form: removing more than the available balance shows an inline error "Only X available" and disables Save; the preview "stock now X, after Y" never shows a negative number.
6. For Owner and Warehouse only, add a small "Receive stock" link next to an out-of-stock message. Sales never sees it.
7. Update types and strings (docs of the API client), and tests (vitest, no server): per-product summed validation across lines, unit conversion to base, max-quantity behaviour of the "In cart +" button, the 409 handling, the adjust validation. All existing tests keep passing.

## NOT IN THIS TASK
Cost, price list and profit features; an oversell setting; Excel import; i18n.

## FINAL REPORT
At most 12 lines: what changed (backend, web), real dotnet test and npm lint, typecheck, test and build output, what is NOT done, and a click-test list: sell exactly the available quantity (works); one more (blocked, nothing saved); the same product on two lines; out-of-stock row has a disabled Add; adjust below zero is blocked; two browser tabs selling the last unit (one succeeds).
