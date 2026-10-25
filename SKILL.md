---
name: stockbook-frontend
description: Design and build rules for the Stockbook web app in web/ (Next.js). Phone-first screens for a Hawassa construction-materials distributor, its owner and staff. Use for any UI, component, form, styling or copy work.
---

# Stockbook frontend

## Product and users
Stockbook tracks stock, credit sales and customer debts for small construction-materials distributors in Hawassa, Ethiopia. The owner and every staff member use it: Owner, Sales, Warehouse, Accountant.
- The owner reads. Phone, a few times a day: "what happened today?", "who owes me?". Calm screens, big numbers.
- Staff type. Phone or old laptop, many entries a day. Speed and not losing typed data matter more than looks.
- Success is a sale recorded in under 30 seconds and an owner who trusts the numbers.

## Design direction (approved mockups)
Reference: https://claude.ai/artifact/5Utdht622ycqqMcf8hmkGK (sample data). Follow it. If you want to deviate, say why first.
- Colors: ink #111827, muted #4B5563, ground #FFFFFF, card #F3F4F6, line #D1D5DB, accent #0B57D0, danger #B42318, warning background #FEF3C7 with text #7A4B00.
- Red means only "money owed late" or "error". One accent color. No other colors.
- Type: Segoe UI, system-ui, then Nirmala UI (Ethiopic fallback). Page title 26-28px bold; key numbers 24-34px extra bold; body 16px; small text 13px; nothing under 12px.
- Layout: phone first at 390px wide. Touch targets at least 48px. Phone has a bottom bar (Home, Sale, Customers, Stock). Desktop has a left sidebar whose items depend on role.
- The number is the hero. Plain, high contrast, readable in sunlight.
- No gradients, shadows, dark mode, animations, illustrations or decoration. Motion only to confirm an action.

## Money and data rules (non-negotiable)
- The server is the source of truth for every total, balance and stock number. Client totals are previews only; replace them with the server's response.
- Never use floating-point math for money. Preview with integer cents or a decimal library. Display as `12,000.00 ETB`.
- Dates and "today" use the Africa/Addis_Ababa time zone. Never `toISOString().slice(0, 10)`. Backend timestamps are UTC; convert for display.
- Do not add date fields to sale or payment forms. Always use today until the backend backdating rule exists.
- Create an `Idempotency-Key` (UUID) when a create form OPENS, send it as a header, reuse it on retry, make a new one after success. Disable the submit button while pending.
- A failed save never clears the form. Show what failed and let the user retry.
- Errors from the API are `{ code, message, field? }`. Show `message`, attach it to `field` when given. 401 sends the user to login. 403 shows "You don't have access to this."
- The JWT lives in an httpOnly, Secure, SameSite=Lax cookie, set and read by Next.js route handlers that proxy to the API. Never put it in localStorage or in client code.
- Read the role from `GET /api/auth/me`. Hide menu items by role, but remember the server is what enforces it.
- Customer balance is never negative. Show `customerCredit` as a separate line ("Credit: 8,000 ETB"). A ledger entry's running balance can be negative: label it as credit, not as an error.
- Voided invoices and payments stay visible with a "Voided" badge and are excluded from totals.

## Screens and states
- Every screen has loading, empty and error states. An empty state tells the user the next action.
- Build order: login, Today (owner), customers and ledger, record payment, new sale, stock and items, invoice history.
- Before each screen, write one sentence: the screen's one job. List the API calls it uses. Then build.

## Copy
- Sentence case, plain verbs, the owner's words: "Who owes you", "Running low", not "Accounts receivable".
- A button names its action ("Save sale"). The confirmation repeats it ("Sale saved").
- Errors say what happened and how to fix it. No apologies, no vague text.
- Put all user-facing strings in one place so Amharic can be added later. English first.

## Avoid (marks of generated UI)
Cream-and-terracotta palettes, near-black with neon accent, identical rounded cards with soft shadows, all-caps labels above headings, arrows on buttons, numbered markers on things that aren't a sequence, one accented word in a headline, gradient washes.

## Stack limits
Next.js App Router, TypeScript, Tailwind. shadcn/ui only for components you actually need. React Hook Form with Zod for forms, TanStack Query for client-side API data. No Redux, chart library, extra UI kit, PWA or offline mode. Ask before adding any package.

## Working rules
- One branch per task. Never merge. Never push to main. Do not use stored Git credentials or tokens.
- Run lint, typecheck and build before reporting. Report real output.
- Explain non-obvious code, because the owner of this project is learning.

## Done means
Works at 390px and at desktop width. Keyboard focus visible. Text contrast at least 4.5:1. Loading, empty and error states exist. No console errors. No secrets in the repo. API types come from one typed client, not hand-written per screen.
