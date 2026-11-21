# Progress

## Owner Home dashboard with charts

- [x] D1 (18 Nov 2026): chart components (`BarLineChart`, `DonutChart`, `HBarList`) with pure helpers in `web/lib/charts.ts` and Vitest coverage.
- [x] D2 (19 Nov 2026): Owner Home data layer in `web/lib/home.ts` (Addis ranges and previous periods, KPI changes, daily series, top 5 products, coverage, insight rules) plus `web/lib/server/home.ts` owner-only `Promise.allSettled` loader. API margin/coverage values are fractions; collections by method come from `summary.collectionsByMethod`.
- [x] D3 (21 Nov 2026): Owner Home page with the link-based 7 days / 30 days / This month switch, KPI tiles, insight line, sales-and-profit chart, collections donut, top products with margin warnings, existing debtors/low-stock/activity panels, per-widget load errors and phone ordering. Accountant, Sales and Warehouse homes are unchanged.
