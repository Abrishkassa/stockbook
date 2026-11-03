---
name: stockbook-frontend
description: Design and build rules for the Stockbook web app in web/ (Next.js). Phone and desktop screens for a Hawassa construction-materials distributor, its owner and staff. Use for any UI, component, form, styling or copy work.
---

# Stockbook frontend

## Product and users
Stockbook tracks stock, credit sales and customer debts for small construction-materials distributors in Hawassa, Ethiopia. The owner and every staff member use it: Owner, Sales, Warehouse, Accountant.
- The owner reads, on a phone or a desktop: "what came in, who owes me, what is running out?" The screen must answer by color and size before the owner reads a word.
- Staff type, many entries a day, on phones or old laptops. Speed, clear totals and never losing typed data matter most.
- Success: a sale recorded in under 30 seconds, and an owner who trusts the numbers.

## Design direction: "Signal"
Reference: https://claude.ai/artifact/5Utdht622ycqqMcf8hmkGK (boards "B: Signal" for phone and "Signal: desktop Today"). Match it. If you want to deviate, say why first.

Colors (define once as Tailwind theme tokens, never scatter hex values):
- primary green #0B6B3A (buttons, links, active nav, sidebar, header band); green tint #E7F4EC
- ink #111827; muted #4B5563; page #F3F6F4; card #FFFFFF; line #D1D5DB (rows #E5E7EB)
- danger red #B42318; red tint #FEF3F2
- warning amber text #7A4B00 on #FEF3C7

Meaning of color (strict):
- Green = money in, healthy, primary action.
- Red = money owed late, or an error. Nothing else is red.
- Amber = low stock or a warning.
- NEVER use color alone. Every status is a pill with a word: "Overdue 62 days", "On time", "Low: 120 kg". Some users cannot tell red from green.

Hierarchy (the screen must not look like a newspaper):
- One thing leads each screen. On Today it is "Owed to you": the largest tile (44px desktop, 34px phone) with a 10px red left edge, next to a solid red "Overdue" tile.
- Money in tables uses tabular numerals (`font-variant-numeric: tabular-nums`), right-aligned, two decimals. Money figures are bold; labels are regular and muted.
- Use at most two weights per screen region. Type: Segoe UI, system-ui, Nirmala UI (Ethiopic fallback). Page title 26-28px bold; key numbers 28-44px bold; body 16px on phone, 14-15px in desktop tables; nothing under 12px. Line height 1.4 so Amharic does not clip.
- Cards: white or tinted, 1px border, 14px radius, no shadows, no gradients. Inputs and buttons 10-12px radius.
- Layout: phone first at 390px, touch targets at least 48px. Phone: green header band with a 28px curved bottom, bottom bar with Home, Sale, Customers, Stock (active = green and bold). Desktop: left sidebar in green with white text (active item white with green text); content uses the full width in a grid (tiles in a row, panels side by side), not one narrow column.
- Empty days must not look dead. Today always shows a "Last 7 days" strip (sales, collected) and "Last sale: <date>". Hide lines that are only zeros (for example voids when 0).
- Motion only to confirm an action. Icons are allowed when they carry meaning; no decorative illustrations.

## Money and data rules (non-negotiable)
- The server is the source of truth for every total, balance and stock number. Client totals are previews only; replace them with the server's response.
- Never use floating-point math for money. Preview with integer cents or a decimal library. Display as `12,000.00 ETB`.
- Dates and "today" use Africa/Addis_Ababa. Never `toISOString().slice(0, 10)`. Backend timestamps are UTC; convert for display.
- Do not add date fields to sale or payment forms. Always use today until the backend backdating rule exists.
- Create an `Idempotency-Key` (UUID) when a create form OPENS, send it as a header, reuse it on retry, make a new one after success. Disable submit while pending.
- A failed save never clears the form.
- API errors are `{ code, message, field? }`. Show `message`, attach to `field` when given. 401 goes to login. 403 shows "You don't have access to this."
- The JWT lives in an httpOnly cookie set by Next.js route handlers. Never in localStorage or client code.
- Call `requireSession(roles)` at the top of EVERY page and route handler, before any data fetch. Hiding menu items is not security; the backend enforces roles.
- Customer balance is never negative; show `customerCredit` as its own line. A ledger entry's running balance can be negative: label it as credit.
- Voided invoices and payments stay visible with a "Voided" pill and are excluded from totals.

## Screens and states
Every screen has loading, empty and error states. Empty states say the next action. Build order: login, Today, customers and ledger, record payment, new sale, stock and items, invoice history. Before each screen write one sentence: its one job, and the API calls it uses.

## Density and layout (permanent rule)
Desktop xl (1280px and up): page title 22px; card heading and body 14px; table cells 13px; labels and hints 12px; pills 11-12px; nothing under 11px. Key numbers 28px; Today's Owed hero 34px. All money and quantities are tabular and right-aligned in tables.
Controls use `min-height`: inputs and selects 34px, primary actions 40-42px, row actions 28px, segmented controls and pagination 30px. Table headers are 34px and rows 38px; cart lines 42px. Page padding is 16px, card padding 12px with a 12px radius and 1px border. Gaps are 8-12px. A page header is one 38-40px row: title, 12px muted hint, actions on the right. Filters, sale type and customer sit in one about-58px horizontal strip.
Phone keeps 16px inputs and 44px touch targets, with the same compact padding. Every work screen must fit a 1366x600 window without page scroll; dashboards and ledgers keep their primary content above the fold. Long lists use the shared paginated DataTable (5-15 rows, computed from available height with ResizeObserver, about 6 on phones); a table never gets its own scrollbar. Reports paginate on screen, but Copy, CSV and Print always include every row and print has no pagination.

## Copy
Sentence case, plain verbs, owner words: "Who owes most", "Running low". Buttons name the action ("Save sale"); confirmations repeat it ("Sale saved"). Errors say what happened and how to fix it. All strings live in one file so Amharic can be added later. English first.

## Avoid (marks of generated UI)
Cream-and-terracotta palettes, near-black with neon accent, identical rounded cards with soft shadows, all-caps labels above headings, arrows on buttons, numbered markers on things that are not a sequence, one accented word in a headline, gradient washes, a single narrow text column on a wide screen.

## Stack limits
Next.js App Router, TypeScript, Tailwind. React Hook Form with Zod for forms. Ask before adding any package. No Redux, chart library, extra UI kit, PWA or offline mode.

## Working rules
One branch per task. Never merge. Never push to main. Do not use stored Git credentials or tokens. Run lint, typecheck, test and build before reporting; report real output. Explain non-obvious code; the owner of this project is learning.

## Done means
Works at 390px and at 1280px. Keyboard focus visible. Text contrast at least 4.5:1. Loading, empty and error states exist. No console errors. No secrets in the repo. API types come from one typed client.
