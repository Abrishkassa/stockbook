# Batch 4: navigation rail and stock reports (FRONTEND ONLY)

Branch: batch-4-nav-reports (create from up-to-date main after Batch 3 is merged).
Objective reminder: Stockbook exists to make money. Read SKILL.md at the repo root in full; its rules win.
Visual reference: https://claude.ai/artifact/5Utdht622ycqqMcf8hmkGK, board "Icon rail with Stock group open, and Stock balance report". You cannot open that link, so the written spec below is the source of truth.

## Working agreement
- Plan of at most 10 lines, then build. Do not stop for approval on ordinary UI.
- STOP and ask only for: a new package, or any change under backend/ (none is expected).
- NO backend changes, NO migrations. Use only endpoints that exist today.
- No new packages: draw icons as small inline SVG components in one file (web/components/icons.tsx). No lucide, no icon library.
- Verify with npm run lint, typecheck, test, build. No browser automation, no Edge/CDP.
- Commit after each part. Never merge, never push, no stored credentials.
- Do not read anything outside this repository folder.
- Final report at most 15 lines: what changed, real check output, what is NOT done, a click-test list.

## PART 1: NAVIGATION

### Desktop (xl and up): icon rail
- Narrow rail, 64px wide, Signal green. Icons only, 40px hit targets, about 4px gaps (the old sidebar spacing was far too loose).
- Hover or keyboard focus on the rail shows a label: a dark tooltip pill beside the icon. Every icon has aria-label with the same text. A pin button expands the rail to icons plus labels and remembers the choice (localStorage is fine for a UI preference only).
- Groups open BELOW their button, inside a slightly lighter green container, with smaller child icons (36px). A click or Enter/Space toggles it; it also opens when a child route is active. Esc closes tooltips. Never hover-only: everything works by click, tap and keyboard.
- Transitions at most 150ms and disabled for prefers-reduced-motion.

### Items (role rules stay exactly as today)
- Home, Sale, Collections, Invoices, Payments, Customers: single icons.
- Group "Stock": Add product (/stock/new), Product list (/stock), Receive stock (/stock/receive), Adjust stock (/stock/adjust). Write items only for Owner and Warehouse; Sales and Accountant see only Product list.
- Group "Stock reports": Stock balance, Movements (existing /stock/movements), Bin card. Roles: Owner, Warehouse, Accountant for Movements; Stock balance and Bin card for all roles that can read stock.
- Group "Settings" (Owner only): Users, Receiving accounts.
- Warehouse must still never see prices, costs, customers or invoices.

### Phone (below xl)
- Keep a bottom bar with text labels: Home, Sale, Customers, Stock, and "More". "More" opens a sheet listing every other item the role may use, grouped as above. No icon-only navigation on phones.

## PART 2: STOCK REPORT PAGES (filter form first, then Preview)

Use only data the backend already returns. Do NOT add warehouse or category filters (the backend has neither yet); leave a muted line under the filters: "Warehouse and category filters appear here when your business uses them."

Shared layout, as in the board:
- Breadcrumb "Stock reports › <name>", page title, three tab pills (Stock balance, Movements, Bin card) that switch between the report forms.
- A Filters card. Preview button runs the report; nothing loads until Preview is pressed. Put the filter values in the URL query string so the back button and shared links work. Dates are Addis calendar days, validated (From must not be after To), default range last 30 days.
- The result is a report page: letterhead with the business name (use what GET /api/auth/me or another existing endpoint really returns; if no business name is available, show the app name and do not invent fields), a report title, "Generated <Addis date and time>", then Copy, CSV and Print buttons and a search-in-report box. Sortable column headers (client-side). Table text 13px, row height about 32px, tabular numerals, right-aligned numbers, sticky header on scroll.
- Copy copies tab-separated rows. CSV is generated client-side with a UTF-8 BOM so Excel opens Ethiopic text correctly; no package. Print uses the existing print stylesheet and hides the rail and filters. Do NOT build .xlsx export.
- Loading, empty and error states in Signal style.

1. Stock balance (/stock/balance): filters As-of date (default today; only today works unless the backend supports history, so if it does not, show the field disabled with the note "Current balance"), item search, "Low stock only", "Show zero balances". Source: GET /api/items. Columns: #, Code, Item, Unit, Balance, "In selling unit" (the largest selling unit with factor > 1 that divides sensibly, for example "1,750 kg = 35 bag"; show "—" when none), Status pill with words (OK, Low: reorder N, Out of stock).
2. Movements (/stock/movements, reuse the existing page and endpoint): filters Item, Type, From, To; show daily totals as the backend returns them. Move it into the same layout.
3. Bin card (/stock/bin-card): Item is REQUIRED; From, To. Source: GET /api/stock/bincard/{itemId}. Compute the OPENING balance as the running balance of the last row before From (0 if none) and show an "Opening balance" row first and a "Closing balance" row last, filtering rows to the range client-side. Columns: Date, Type (plain words), Change, Balance, Reason, plus supplier and reference where the response has them.

## PART 3: TESTS (vitest, no server)
Pure helpers: selling-unit conversion text, status pill logic, opening and closing balance from a bin card, date-range validation and default, CSV generation (BOM, quoting commas and quotes), Copy text, sorting, query-string round trip, role-to-menu mapping for each role (including that Warehouse sees no prices, customers or invoices items), More-sheet grouping.

## NOT in this batch
Anything under backend/, warehouses, categories, transfers, stock counts, valuation, .xlsx export, Amharic, dark mode.

## FINAL REPORT
At most 15 lines: changes, real lint/typecheck/test/build output, not done, click-test list (one line per role for the navigation, one per report).

## VISUAL SPEC (exact values from the approved board; add the new ones as theme tokens in globals.css @theme, no hex outside the theme)
- Page background #F3F6F4. Rail 64px wide, background primary #0B6B3A, 10px vertical padding, 4px gap between buttons, a small "SB" mark at the top (15px, bold, white).
- Rail buttons 40x40, radius 10, icon 22px with 2px stroke, white. ACTIVE item: white background, icon in primary green.
- Open group container: NEW token "rail-group" #0F7F47, radius 12, 6px side margin, 4px vertical padding, 2px gap; child buttons 36x36, same icon size.
- Tooltip: background #111827, white text 13px weight 600, radius 8, padding 6px 10px, placed 54px to the right of the rail, vertically aligned with its button, no arrow needed.
- Breadcrumb 12px muted; page title 26px bold; "Sample data" pill only while data is sample.
- Report tabs: pills, 34px high, radius 20, 13px. Active: primary background, white bold text. Inactive: white, 1px #D1D5DB border, ink text.
- Filters card: white, 1px #D1D5DB border, radius 14, padding 14px 16px; title "Filters" 14px bold; fields 38px high, radius 10, 1px #9CA3AF border, label 12px bold muted above; Preview button 40px high, radius 10, primary background, white bold text, aligned to the bottom right of the filter row. Muted 12px note under the fields.
- Report card: white, 1px border, radius 14. Letterhead: business name 17px bold with muted 12px address line on the left, report dates 12px muted right-aligned, a 3px primary line under it. Title "STOCK BALANCE REPORT" centered, 14px bold with 0.5px letter spacing.
- Buttons Copy / CSV / Print: 30px high, radius 8, 1px primary border, primary text 12px bold, white background. Search-in-report box: 30px high, radius 8, 180px wide, right side.
- Table: header row solid primary background, white 12px bold text; body 13px, tabular numerals, row padding 6px 10px, 1px #E5E7EB row borders, item name bold, balance bold and right-aligned.
- Status pills: radius 20, 12px bold, padding 2px 10px, always with words. OK = #E7F4EC bg with primary text. Low = #FEF3C7 bg with #7A4B00 text. Out of stock = #FEF3F2 bg with #B42318 text.
