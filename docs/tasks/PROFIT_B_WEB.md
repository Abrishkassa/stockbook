# Profit, Phase B (WEB ONLY): receive stock with cost and price, price list, pending costs, profit report

Branch: profit-web (create from up-to-date main AFTER profit-backend is merged).
Objective reminder: Stockbook exists to make money. Read SKILL.md at the repo root and docs/tasks/DENSITY_ALL_PAGES.md (the density and layout standard; use the shared PageHeader, FilterStrip, Field, DataTable and Pagination components).

## Working rules
- Web only: do not change anything under backend/. If you need a backend change, STOP and tell me what and why. No new packages. No i18n work.
- Always run from C:\Users\FALCON COMPUTERS\Desktop\stockbook (capital D); delete web/.next before the final build. No browser automation. Do not read anything outside this repository folder.
- Read the REAL contracts from the backend controllers and DTOs (POST /api/stock/receipts, GET /api/stock/pending-costs, PATCH /api/stock/movements/{id}/cost, GET /api/prices, PUT /api/prices/{itemId}, POST /api/prices/bulk, GET /api/items fields, GET /api/reports/profit). Do not guess field names.
- Plan of at most 10 lines, then build. Commit after each part. Never push, never merge, no stored credentials. Final report at most 15 lines.

## Role rules (from the backend; enforce in pages, route handlers and navigation)
- Owner: everything below. Accountant: Pending costs and Price list (read-only). Sales: prices only, read-only; never cost or profit. Warehouse: the receive screen WITHOUT cost and price columns; no price list, no profit.
- Cost numbers, margins and profit are NEVER rendered for roles that do not receive them; do not hide them with CSS, do not fetch them.

## PART 1: RECEIVE STOCK AS A DELIVERY (/stock/receive)
Replace the single-product form with a delivery screen that works for one product or many, using the same pattern as the sale screen and fitting 1366x600 without page scroll:
- Top strip (58px): Supplier, Delivery note reference.
- Left: paginated product list with an "Add" button in the last column (like the sale list); the right panel is the delivery: compact one-row lines with product name, quantity, unit select, unit cost (Owner only), line total (Owner only), a new selling price per the chosen unit (Owner only) with a live margin % ("margin 24%", amber below 5%, red below 0%), and a remove button. A checkbox "Update the price list" per line (Owner only, on by default when a new price is typed).
- Quantity starts empty; Save is disabled until every line has a valid quantity (and, for the Owner, a cost is OPTIONAL: a line without a cost is allowed and becomes "cost pending", shown with an amber tag).
- Footer: total purchase value (Owner only), "Save delivery". Idempotency key created when the screen opens, reused on retry, renewed after success; a failed save keeps everything filled; the server's response is the truth.
- For Warehouse the same screen shows only product, quantity, unit, supplier and reference.
- After saving, show a confirmation with the number of lines and, for the Owner, a link to Pending costs if any line had no cost.

## PART 2: PRICE LIST (/prices)
- Roles: Owner edits; Sales and Accountant read only.
- DataTable (paginated, filter by name): Product, Unit, Selling price (editable cell for the Owner; "No price" amber pill when missing), Average cost and Margin % (Owner only), Last delivery cost (Owner only), Updated.
- Multi-select rows, then "Change prices" with two modes: set a price, or raise/lower by a percentage, with a live preview of the new prices before applying (calls the bulk endpoint, atomic).
- Product detail page: show prices, average cost and margin for the Owner.

## PART 3: PENDING COSTS (/stock/pending-costs; Owner, Accountant)
A DataTable of received lines without a cost (product, quantity, supplier, reference, date) with an inline cost cell. The user can fill SEVERAL rows and press "Save costs" once (one request per row is fine; report partial failures per row without losing the other values). A banner on the page explains: "Sales made before a cost is known have no profit figure."

## PART 4: SALE SCREEN
- Prefill the unit price from the price list for the chosen unit (editable). Keep the "last price for this customer" as a muted hint when it differs from the price list price. If there is no price list price fall back to the last price as today. Sales sees no cost anywhere.

## PART 5: PROFIT REPORT (/reports/profit; Owner only)
- FilterStrip (one row): period presets (Today, This week, This month, Custom with From and To), Group by (Day, Week, Month), Products (a multi-select with search and checkboxes; "All products" by default; show the count selected), Preview. Dates are Addis days; the report only loads after Preview; the filter values live in the URL query.
- Result: summary tiles (Sales, Cost of goods, Gross profit, Margin %, Cash collected) at 28px key numbers; a line "Cost coverage: 94% of sales" with a link to Pending costs when below 100%; a small voids line ("Voids in this period: X") when non-zero.
- Two tabs under the tiles: "By period" and "By product" (DataTable, paginated on screen). Copy, CSV and Print contain ALL rows. Letterhead and numbering as in the other reports.
- Never present a margin when the cost is unknown: show "—" and the amber "no cost" note.

## PART 6: SMALL ADDITIONS
- Stock balance report: add a "Value at cost" column and a total row for the Owner.
- Navigation (role-aware, existing sidebar and phone sheet): Stock group gets "Price list" and "Pending costs"; Reports gets "Profit" (Owner). Use the existing vocabulary ("Product", "Stock balance", "Movements").

## PART 7: TESTS (vitest, no server)
Margin and warning thresholds; line and total math in integer cents; unit conversion for entered cost and price; delivery validation (cost optional, quantity required); bulk percent preview rounding; the pending-costs partial-failure handling; the profit filter-to-query round trip with Addis dates; role-to-menu mapping for every role (no cost or profit for Sales, Warehouse); that cost fields are not rendered for roles without them; export helpers produce all rows. All existing tests keep passing.

## NOT IN THIS TASK
Backend changes, expenses and net profit, VAT, per-customer prices, Excel import, i18n.

## FINAL REPORT
At most 15 lines: what changed, real lint, typecheck, test and build output, what is NOT done, and a click-test list: receive a delivery with three products and costs as Owner; the same screen as Warehouse (no cost fields); a line without a cost then fixing it in Pending costs; changing prices in bulk; a sale prefilled from the price list; the profit report for today, this week and this month with one and with several products; the numbers reconcile with a hand calculation.
