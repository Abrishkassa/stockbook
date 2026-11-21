# Progress

## Demo data seed

- [x] S1 (21 Nov 2026): `scripts/seed-demo.ps1` creates the 50 Amharic construction products from `docs/demo/construction-products-am.csv` through the local API, receives `DEMO-OPEN-1` at the CSV cost and selling price, adds `DEMO-OPEN-2` for 20 popular products at a cost 6% higher, keeps CEM-01 and STL-10 Low and DOR-04 Out, and is safe to re-run (existing codes and saved delivery references are skipped). Run after `.\scripts\reset-dev.ps1 -NoSeed`.
- [x] S2 (21 Nov 2026): `scripts/seed-demo.ps1` adds 8 Amharic-name customers, 3 receiving accounts (Bank A, Bank B, Mobile wallet) and Sales/Warehouse/Accountant demo staff, then generates a deterministic 45-day sales history through the API (275 invoices / ETB 3.33M) with simulated stock, cash/bank/mobile/credit mixes, repayments, and two deliberately overdue customers (ETB 80,262). Re-runs skip the history after 30 invoices unless `-Force`; last-30-day invoices reconcile exactly to `GET /api/reports/profit`.

## Owner Home dashboard with charts

- [x] D1 (18 Nov 2026): chart components (`BarLineChart`, `DonutChart`, `HBarList`) with pure helpers in `web/lib/charts.ts` and Vitest coverage.
- [x] D2 (19 Nov 2026): Owner Home data layer in `web/lib/home.ts` (Addis ranges and previous periods, KPI changes, daily series, top 5 products, coverage, insight rules) plus `web/lib/server/home.ts` owner-only `Promise.allSettled` loader. API margin/coverage values are fractions; collections by method come from `summary.collectionsByMethod`.
- [x] D3 (21 Nov 2026): Owner Home page with the link-based 7 days / 30 days / This month switch, KPI tiles, insight line, sales-and-profit chart, collections donut, top products with margin warnings, existing debtors/low-stock/activity panels, per-widget load errors and phone ordering. Accountant, Sales and Warehouse homes are unchanged.
