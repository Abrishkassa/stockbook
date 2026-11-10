# Sale screen: product list with Add buttons, pagination, and a screen that fits (FRONTEND ONLY)

Branch: sale-picker (create from up-to-date main; NOT from the i18n branches).
Objective reminder: Stockbook exists to make money. Read SKILL.md at the repo root in full first; its rules win except where this file changes the type scale.
Visual reference: https://claude.ai/artifact/5Utdht622ycqqMcf8hmkGK, board "New sale: product list with Add, cart, no page scroll (1366x600)". You cannot open it, so this text is the source of truth.

## Working rules
- Always run from C:\Users\FALCON COMPUTERS\Desktop\stockbook (capital D). Delete web/.next before the final build.
- Frontend only: no backend changes, no migrations, NO new packages, no i18n work.
- No browser automation. Do not read anything outside this repository folder.
- Plan of at most 10 lines, then build. Commit after each part. Never push, never merge, no stored credentials.
- Final report at most 15 lines.

## PROBLEMS
1. Adding a sale line means pressing "Add item" and searching inside each line. It is slow when a sale has several products.
2. The screens are too big. Text, controls and padding are oversized, so the sale page needs scrolling even on a normal laptop. The users' real browser window is about 1366 x 600 pixels (a 1366x768 laptop minus browser chrome). The whole sale screen must be usable in that size WITHOUT page scrolling.

## PART 1: DESKTOP DENSITY (global, applies at the xl breakpoint and up; change theme tokens in globals.css only, no scattered values)
- Body text 14px (was 16px); table text 13px; small text 12px; page title 22px; key numbers 28px (Today's "Owed to you" hero 34px).
- Controls (inputs, selects, buttons) min-height 40px in forms, 34px inside compact tables and cart lines; table rows 36-38px; card padding 16px (was 24px); gaps 12px.
- Sidebar: group rows 40px, labels 14px, children 32px and 13px. The New sale button 40px high.
- PHONE (below xl) keeps 16px for inputs (prevents mobile zoom) and 44px touch targets, but reduce vertical paddings and gaps where it avoids needless scrolling.
- After the change check Today, Stock, Collections, Invoices, Customers and the reports: no heading, pill, tab or button may wrap or break because of the new sizes. Do NOT change colors or the Signal design.

## PART 2: SALE SCREEN LAYOUT (/sale, Owner and Sales only; keep the existing role guard)
Desktop (xl and up): the sale page fills the viewport below the app chrome (use dvh units) and has NO page-level scroll at 1366x600, 1280x720 and 1920x1080. Only inside the cart list may content scroll, if there are many lines.

Page header row (40px): title "New sale" (22px) with a muted 12px hint "Pick products from the list.", then on the right a search box (260px) and an "In stock only" checkbox.

Two panels below, side by side, gap 14px:

LEFT, product list (flexible width): a table inside a white card with a 1px border and radius 12.
- Columns: Product (name bold with the code muted after it, one line, truncated with a title attribute), Stock (balance and base unit, right-aligned; a small amber "Low" pill when low, a red-tint "Out" pill at zero), Last price (muted, for example "700.00 / bag", or "—"; when a customer is chosen use that customer's last price; use the existing last-prices data), and the LAST COLUMN: the Add button.
- Add button: 28px high, outlined in the primary green, text "Add". Pressing it adds a cart line with quantity 1, the item's default unit (the largest selling unit if the item has any, otherwise the base unit), and the last price prefilled but editable. If the product is already in the cart, the button turns into a tinted "In cart: N +" and each press adds 1 to the quantity. Out-of-stock products show a red-tint "Out of stock" pill and a disabled Add button labelled "Out of stock". Low-stock products stay addable. "In cart +" disables with the title "No more in stock" when another unit would exceed the balance.
- The user can add many products without leaving the list.
- Search filters instantly by name, code or selling unit; typing resets to page 1. "In stock only" hides zero-balance products.
- PAGINATION footer inside the card (46px): left "Showing 1-10 of 31"; right: "‹ Prev", numbered page buttons, "Next ›". Page buttons are 30px; the current page is filled green with aria-current="page". With more than 7 pages use ellipsis ("1 … 4 5 6 … 12"). Keyboard accessible. The page stays the same when adding items; it resets only on search or filter changes.
- PAGE SIZE is computed from the available height: floor(table body height / row height), minimum 5, maximum 15, default 8 before measuring; recompute on resize using ResizeObserver (no package). The table must never need an internal scrollbar.

RIGHT, the sale (380px wide, fixed): a white card, 12px padding, 8px gaps, containing from top to bottom:
1. Cash / Credit segmented control (34px).
2. Payment method select and Reference input on one row; the receiving account select appears only for bank or mobile money (existing rules).
3. Customer select: "Walk-in" by default for cash, required for credit; show the muted "Currently owes X" line when a registered customer is chosen.
4. "Cart (n)" heading and the cart lines (this is the only region that may scroll, with a hidden scrollbar and a sticky heading). Each line is compact: product name (bold, with a remove ✕ with an aria-label), then one row with quantity input (56px), unit select, unit price input, and the line total right-aligned. Keep the stock-left preview as a muted 12px line. When the cart asks for more than the balance, the quantity field gets a red 2px outline and the line shows a red one-line "Only X available" message.
5. The summary sentence (12px muted), the Total (28px) and the "Save sale" button (42px), always visible at the bottom of the card.

PHONE (below xl): the product list is the main screen (compact rows with the Add button at the right end, "Page 1 of 4" with Prev and Next, about 6 rows). A bottom bar shows "Cart (n) · total · Review". Review opens a full-height sheet with the sale type, payment method, customer, the cart lines and a sticky Save button; only the sheet content scrolls.

## KEEP ALL EXISTING BEHAVIOUR
Idempotency key created when the form opens, reused on retry, renewed after success; Save disabled while pending; a failed save keeps everything filled; no date fields; quantity greater than 0, price at least 0, at least one line; integer-cent previews (the server response is the truth); stock-left previews and blocking only-X-available checks; last-price prefill (customer-specific, then "to anyone"); the summary sentence above Save; payment method, receiving account and reference rules; registered customer allowed on cash sales; the invoice detail page.

## TESTS (vitest, no server)
- Pagination helpers: page count, range text ("Showing 1-10 of 31"), page list with ellipsis, page size from height (min 5, max 15, default 8), reset to page 1 on search.
- Add-to-cart logic: default unit (largest selling unit, else base unit), quantity increment for an item already in the cart, last-price prefill, out-of-stock add allowed.
- Filtering: name, code, selling unit, "In stock only".
- All existing sale, invoice and role-guard tests keep passing.

## NOT IN THIS TASK
Backend changes, price lists, barcode scanning, discounts, i18n, new packages, the Today and report redesigns beyond the density tokens.

## FINAL REPORT
At most 15 lines: what changed, real lint, typecheck, test and build output, what is NOT done, and a click-test list: the sale screen with no page scroll at 1366x600 (browser window), 1280x720, 1920x1080; add three products, check pagination, search, "In stock only", save a cash sale and a credit sale; the phone layout; and the other pages after the density change.
