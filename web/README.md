# Stockbook web

The Stockbook web app is a Next.js App Router frontend for the existing Stockbook API.
Task 12 builds the shell, login, Today screen and role placeholders; it does not change the
backend.

## What is built

- Login with the backend email and password.
- A server-side session proxy. The JWT lives only in an `httpOnly`, `SameSite=Lax` cookie.
  It is not stored in `localStorage`, not returned by the login route, and not readable from
  browser JavaScript.
- A responsive app shell: bottom navigation on phones, left sidebar on desktop.
- The Today screen for Owner and Accountant, with sales, collections, receivables, overdue,
  voids, top three debtors, low stock and customer credit.
- Simple role homes for Sales and Warehouse.
- Placeholder routes for Sale, Customers and Stock. They check the session and do not call
  sale, customer, item or stock APIs yet.
- Vitest tests for money formatting and the Addis Ababa "today" boundary.

## Run it

From the repository root, reset the local demo database and start the API:

```powershell
.\scripts\reset-dev.ps1
```

In a second terminal:

```powershell
cd web
npm install
Copy-Item .env.example .env.local
npm run dev
```

Open <http://localhost:3000> and log in with:

- Email: `owner@dev.local`
- Password: `Dev-Password-123!`

The default API address is `http://localhost:5199`. `API_BASE_URL` is a server-side
environment variable only. `BUSINESS_NAME` is optional and defaults to `Dev Distributor`;
the backend does not expose the business name yet.

## Checks

```powershell
npm run lint
npm run typecheck
npm test
npm run build
```

On Windows, run these from the real `Desktop` path. A lowercase `desktop` alias can make
Next load two copies of React and fail the build with `useContext`. Always run web commands
from the capital-`D` path, `C:\Users\FALCON COMPUTERS\Desktop\stockbook\web`.

## Confirm the token is not readable from browser JavaScript

1. Log in and open DevTools.
2. In the Console, run `document.cookie`. The session cookie is absent.
3. Open Application > Cookies > `http://localhost:3000`. The `stockbook_session` cookie is
   present and `HttpOnly` is checked.
4. The response from `POST /api/session/login` contains the user name, role and expiry, but
   not the token.

The cookie is `Secure` only in production. Local development runs over plain HTTP.

## Not built yet

- The sale form, payments, customer list and ledger screens.
- The stock, item and adjustment screens.
- PDF statements, Amharic UI, PWA install, charts, dark mode and offline mode.
- TanStack Query and optimistic updates.
- A business-name endpoint. The header uses `BUSINESS_NAME` until one exists.

## Known deviation

The written Today spec asks for the low-stock quantity to use the danger color. That is
intentional here even though the general design skill says red should be reserved for late
money and errors.
