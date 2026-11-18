# Owner Home dashboard with charts (WEB ONLY), as three SMALL tasks

Branch: owner-home (create from up-to-date main, after profit-web is merged).
Read AGENTS.md, SKILL.md and docs/tasks/DENSITY_ALL_PAGES.md first. Visual reference: https://claude.ai/artifact/5Utdht622ycqqMcf8hmkGK, board "Owner Home with charts and insight (dashed line = what shows at 1366x600)". You cannot open it, so this text is the source of truth.

## Rules for all three tasks
- Web only. No backend changes. NO new packages: draw the charts as small inline-SVG React components (no chart library, no template). If you believe a package is needed, STOP and ask.
- Do the three tasks ONE AT A TIME. After each: lint, typecheck, test, build; commit; update docs/PROGRESS.md; report in at most 6 lines; stop.
- Owner role only. Never fetch or render profit or cost data for other roles (Accountant, Sales and Warehouse homes stay as they are).

## What the screen shows (desktop, 1366x600 browser window)
Above the fold (no page scroll needed to see it): header row with the title "Home" and a period switch (7 days, 30 days, This month); one "Insight" line; four KPI tiles; and the main row with the "Sales and gross profit per day" chart (bars for sales, a line for gross profit) next to the "Where the money came in" donut (cash, bank transfer, mobile money). Below it (may sit under the fold): "Top products by gross profit" (horizontal bars with margin %), "Who owes most" and "Running low", then the existing "Recent activity" table.
- KPI tiles: Gross profit, Sales, Collected (each with an arrow and the % change against the previous period of the SAME length, in words: "▲ 12% vs previous 30 days"), and "Owed to you" (red-tint tile with a 8px red edge, plus the overdue amount and customer count).
- The "Last 7 days" strip and its "Last sale" line are replaced by the new chart. Keep the "Start a sale" button and the empty-state text for a day without sales.
- Colors from the Signal tokens. Chart series: sales bars light green #BFE3CC, gross profit line primary #0B6B3A; donut: primary, #5FAF84, #BFE3CC. Never rely on color alone: every series has a legend, labels and values. Red only means owed late or a drop/error.
- Text sizes follow the density standard (key numbers 28px, labels 12px, chart text 11-12px).

## TASK D1: chart components and their pure helpers (no page change)
Create web/components/charts/: BarLineChart (daily bars plus a line, y-axis ticks with "k" labels, x labels every 5th day, horizontal grid lines), DonutChart (3 segments, a centre label, a legend with value and percent), HBarList (labelled horizontal bars with a value and a secondary label such as margin %). Each has role="img" with a descriptive aria-label and a visually hidden data table for screen readers; they scale to their container width and render a clear empty state ("No data for this period"). Put the pure math in web/lib/charts.ts: nice axis maximum and ticks, scale functions, bar geometry, donut arc lengths, number formatting for k/M, with vitest tests (including zero data, one point, very large numbers). Commit.

## TASK D2: the data layer (no page change)
Create pure helpers in web/lib/home.ts with vitest tests:
- Period selection for 7 days, 30 days and This month in Addis calendar days (never toISOString().slice), and the PREVIOUS period of the same length (for This month: the same number of days before the month start).
- A function that takes two profit reports (current and previous, from GET /api/reports/profit with groupBy=day) and returns the KPI values and percent changes (handle a zero or missing previous value by showing "new" or a dash, never NaN or Infinity), the daily series for the chart, the top 5 products by gross profit with margin %, and coverage.
- Insight rules, rule-based and computed on the client, at most ONE line shown: (1) gross profit up or down by 10% or more against the previous period; (2) a top product whose margin fell by 5 points or more; (3) cost coverage below 90% ("N% of sales have no cost yet; see Pending costs"). Return null when nothing qualifies (then the Insight line is hidden). Tests for each rule and for the null case.
- Collections by method: READ the real response of GET /api/reports/profit and the existing collection data first. If the by-method amounts are available without a backend change, map them; if not, return null and the donut is hidden. State which in your report. Do not guess field names.
Add a server helper (web/lib/server/home.ts) that fetches both reports with Promise.allSettled so a failure of one never breaks the page. Commit.

## TASK D3: the page
Rebuild the Owner branch of web/app/(app)/page.tsx (and its components) per the layout above, using the D1 components and the D2 helpers. The period switch is a link-based control that sets ?range=7d|30d|month (default 30d) and keeps the page server-rendered. Loading skeletons; if a report fails, only that widget shows "Could not load" and the rest renders; the KPI "Owed to you", "Who owes most" and "Running low" keep using the existing data sources. Remove the old Last-7-days strip. Keep "Recent activity" below the fold. Verify by reading the layout code that the KPI row and the main chart row fit within a 1366x600 window (about 450px of content below the header), and say so honestly in the report (you cannot run a browser). Update the existing Home tests and add tests for the range parameter. Commit.

## FINAL CHECK (after D3, in one report)
Real lint, typecheck, test and build output; what is NOT done; and a click-test list: Owner Home at 7 days, 30 days and This month; the numbers match Reports > Profit for the same period (gross profit and sales tiles); an empty database shows empty states without errors; the Accountant, Sales and Warehouse homes are unchanged.
