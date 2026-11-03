# Density standard for ALL pages and modules (FRONTEND ONLY)

Branch: density-rollout (create from up-to-date main AFTER the sale-picker branch is merged; do not start from any i18n branch).
Objective reminder: Stockbook exists to make money. Read SKILL.md at the repo root in full first.
Visual reference: https://claude.ai/artifact/5Utdht622ycqqMcf8hmkGK, board "New sale v2: customer strip on top, one-row cart lines, 5+ lines visible". You cannot open it, so this text is the source of truth. The owner has approved this look: EVERY page and module must feel like that board.

## Working rules
- Always run from C:\Users\FALCON COMPUTERS\Desktop\stockbook (capital D). Delete web/.next before the final build.
- Frontend only: no backend changes, no migrations, NO new packages, no i18n work.
- No browser automation. Do not read anything outside this repository folder.
- Plan of at most 10 lines, then build. Commit after each module so every commit builds (lint, typecheck, test, build). Never push, never merge, no stored credentials.
- Final report at most 15 lines.

## THE PROBLEMS
1. Text and controls are oversized, so ordinary tasks need scrolling on a normal laptop (browser window about 1366 x 600).
2. Long lists scroll instead of paginating.
3. Pages look inconsistent from module to module.

## PART 1: THE STANDARD (desktop, xl and up). Put it in globals.css @theme tokens and add a "Density and layout" section to SKILL.md as a permanent rule.

Type scale
- Page title 22px bold. Card or section heading 14px bold. Body 14px. Table cell 13px. Labels and hints 12px (labels bold, muted). Pills 11-12px bold. Nothing under 11px.
- Key numbers 28px bold (Today's Owed hero 34px). Money and quantities use tabular numerals, right-aligned in tables.

Sizes
- Inputs and selects 34px high (use min-height, never a fixed height, so longer Amharic text can grow later). Primary action button 40-42px. Row action buttons 28px. Segmented controls 30px. Pagination buttons 30px.
- Table header row 34px; table rows 38px; compact cart lines 42px; sidebar group rows 40px, children 32px.
- Page padding 16px. Card padding 12px, radius 12px, 1px border #D1D5DB, no shadows. Gaps 8-12px. Page header row 38-40px (title plus a 12px muted hint on the same line, actions on the right).
- Top control strips (filters, sale type, customer) are ONE horizontal row of about 58px, not stacked blocks.

Phone (below xl): keep 16px inputs (prevents mobile zoom) and 44px touch targets, but use the same compact paddings and one-line patterns wherever possible.

Colors and the Signal design do not change.

## PART 2: SHARED COMPONENTS (build once in components/ui/, then reuse everywhere; no new packages)
- PageHeader: title, hint, right-aligned actions (max two buttons).
- FilterStrip: one-row container for filters with a primary Preview/Apply button.
- Field: 12px bold label above a 34px control, with an error line.
- DataTable: sticky 34px header, 38px rows, right-aligned numbers, status pills, last-column action buttons, loading/empty/error states, and built-in PAGINATION.
- Pagination: "Showing 1-10 of 31", "‹ Prev", numbered buttons with ellipsis when more than 7 pages ("1 … 4 5 6 … 12"), "Next ›"; the current page is filled green with aria-current="page"; keyboard accessible. Refactor the sale product list to use these shared pieces.
- Page size is computed from the available height with ResizeObserver (floor of body height / row height; minimum 5, maximum 15, default 8 before measuring). A table never gets its own scrollbar. On phones use "Page 1 of 4" with Prev and Next and about 6 rows.
- Reports: the screen is paginated, but Copy, CSV and Print must contain ALL rows (not just the current page); the print stylesheet shows every row without pagination.

## PART 3: ROLL OUT MODULE BY MODULE (commit after each; keep every behaviour, role rule and test)
Fit rule: every WORK screen (any form, the sale screen, receive stock, adjust stock, add or edit product, new customer, record payment, collections submit, add user, add receiving account) must fit in a 1366x600 window WITHOUT page scroll, using two columns or a compact strip where needed. Long lists use DataTable pagination. Dashboards and ledgers must show all their primary content above the fold; secondary tables may sit below.

1. Sale screen: apply the v2 layout from SALE_PICKER.md follow-up if not yet done; confirm it matches this standard.
2. Today (Owner/Accountant, Sales and Warehouse homes): tiles row, last-7-days strip and debtors/low-stock panels above the fold; recent activity limited to 5 rows.
3. Stock: Products list (DataTable), product detail with bin card (DataTable), Add/Edit product (two-column form), Receive stock and Adjust stock (form on the left, live preview card on the right).
4. Reports: Stock balance, Movements, Bin card (FilterStrip + DataTable, letterhead kept compact, Copy/CSV/Print all rows).
5. Customers: list (DataTable with "Record payment" action), New customer, ledger (summary strip + aging as one row + activity DataTable), Record payment (form left, summary card right).
6. Invoices and Payments: lists (FilterStrip + DataTable), invoice detail (compact two-column), void panels.
7. Collections: "ready to hand over" and "submit handover" side by side; history as a DataTable.
8. Settings: Users and Receiving accounts (list left, add form right).
9. Login and error/forbidden/not-found pages: same scale.
10. Sidebar and phone nav: already compact; verify against the standard.

## PART 4: DO NOT BREAK
No heading, tab, pill, button or table header may wrap or overflow at 1280x720, 1366x600 or 1920x1080. Use truncation with a title attribute for long names. Keep focus rings, aria labels and keyboard behaviour.

## PART 5: TESTS (vitest, no server)
Pagination helpers (page count, range text, ellipsis list, page size from height with min 5 and max 15 and default 8, reset rules), the report "all rows" export helpers, plus all existing tests passing.

## NOT IN THIS TASK
Backend, i18n, new features, new colors, charts.

## FINAL REPORT
At most 15 lines: what changed per module, real lint, typecheck, test and build output, which screens could not meet the fit rule and why, what is NOT done, and a click-test list (each module at 1366x600 in a normal browser window, plus the phone width).
