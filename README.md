# Totalio

Personal expense management & analytics dashboard with a visual, drag-and-drop formula builder for calculated categories.

**Stack:** Next.js 15 (App Router) · TypeScript · Tailwind CSS · shadcn/ui-style components on Radix · Lucide · Recharts · React Hook Form + Zod · TanStack Query + Zustand · dnd-kit · Prisma (SQLite, PostgreSQL-ready)

## Getting started

```bash
npm install          # also runs `prisma generate`
npm run setup        # creates the SQLite DB and a demo account with sample data
npm run dev          # http://localhost:3000
```

Sign in with **demo@totalio.local / demo12345** (local demo account), or create your own account at `/signup`.

Other scripts: `npm run build`, `npm start`, `npm test` (unit tests), `npm run typecheck`, `npm run db:reset` (wipe + reseed), `npm run schema:sync` (regenerate the production Prisma schema after editing `prisma/schema.prisma`).

## Cash in hand

- **Add money** (Cash page, or the dashboard card) records income for a period, e.g. Salary ₹25,000 from 1 to 31 Jan. A period can be a single day.
- The dashboard takes the additions whose period covers today, plus any already-started additions overlapping that period, and deducts every expense dated inside it. A ₹5,000 bonus for the same month makes the pool ₹30,000.
- Nothing carries over after the period ends. When spending is more than the cash, the card shows ₹0 and an **Overspent** card shows the difference. With no additions it says "Nothing added".
- The logic is in `src/lib/cash.ts` (unit-tested in `cash.test.ts`). Cash entries are part of CSV, Excel and JSON export and import.

## History (13 months) & activity log

- Totalio keeps **this month and the 12 before it**. Expenses dated earlier, "Add money" periods that ended earlier, and activity-log entries written earlier are deleted automatically (checked every few hours by the server; no scheduler needed). New entries can't be dated before that point.
- Every account has an **activity log**: expenses and money added/edited/deleted (with before → after values), categories, settings, sign-ins (including failed attempts), password changes, imports/exports, and every admin action. Each entry records when, who (user / admin / system), the device and IP. Passwords are never logged.
- The admin sees it at `/admin` → a user → **Activity log** (search, filters, CSV download).

## Plans & payments (Razorpay)

- **Free plan** (currently switched to *ends immediately* for testing, see `TRIAL_TEST_MODE` in `src/lib/billing.ts`): ends once the account is at least **20 days old and has 20 expense entries** (both). Deleting entries doesn't restart it.
- After that every page shows a payment screen; only paying, account settings, signing out and downloading your own data still work (the API answers 402).
- **Paid plan:** one Razorpay payment unlocks **1 year from the payment date** (renewing in the last 3 days adds the year after the current one). No auto-renewal.
- A reminder appears each time the app is opened during the **last 3 days** of either plan.
- `/admin` → a user → **Plan & payments**: see payments, **Give 1 year** (e.g. paid another way) or **End plan**.
- Billing is **off** (no limits) until `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` are set. Demo accounts and the admin view are never blocked.

Setup: Razorpay Dashboard → *Account & Settings → API Keys* (use **Test mode** keys first, then **Live**). Add a webhook at `https://<your-domain>/api/billing/webhook` with events `payment.captured`, `order.paid`, `payment.failed` and put its secret in `RAZORPAY_WEBHOOK_SECRET`.

## Demo mode

"Try the demo" (Settings → Data) signs you into a separate temporary account filled with sample data. Your own session is kept aside and restored by **Exit demo**, and the demo account is deleted on exit (or after 24 hours). Sample data can otherwise be loaded only into an empty account, so real data is never replaced.

## Sign in with Google / Apple

The buttons appear on the sign-in and sign-up pages once a provider's variables are set (see the Deployment table). The logic is in `src/lib/server/oauth.ts`: the OpenID Connect authorization-code flow with state, nonce and PKCE, and ID tokens checked against the provider's published keys.

- **Google:**
  1. In Google Cloud Console, go to APIs & Services → *OAuth consent screen*: choose External and fill in the app name and support email.
  2. Go to *Credentials → Create credentials → OAuth client ID → Web application*.
  3. Add the authorised redirect URI `https://your-domain/api/auth/oauth/google/callback`. For local testing, also add `http://localhost:3000/api/auth/oauth/google/callback`.
  4. Copy the client ID and secret into `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.
- **Apple** (needs a paid Apple Developer account):
  1. Under Certificates, IDs & Profiles → *Identifiers*, create an App ID with Sign in with Apple enabled.
  2. Create a *Services ID*; this is `APPLE_CLIENT_ID`. Configure Sign in with Apple on it for your domain, with the return URL `https://your-domain/api/auth/oauth/apple/callback`.
  3. Under *Keys*, create a key with Sign in with Apple and download the `.p8` file; its contents go in `APPLE_PRIVATE_KEY`. Note the Key ID (`APPLE_KEY_ID`) and your Team ID (`APPLE_TEAM_ID`).
  4. Apple doesn't accept `localhost`, so test on the deployed site.
- **Account rules:**
  - A known Google/Apple identity signs into its account.
  - A new identity creates an account, unless its email already belongs to an account with a password. In that case the person signs in with the password and connects Google/Apple under Settings → Account. This stops someone pre-registering another person's email.
  - People can connect and disconnect providers (never their last sign-in method) and set a password from Settings.

## Accounts & data isolation

- Email + password accounts. Passwords are hashed with scrypt; sessions are HttpOnly cookies backed by a `Session` table, storing only a SHA-256 hash of each token. Five failed logins lock the account for 15 minutes.
- Every category, expense and setting has a `userId`. Every API route goes through `authedRoute()` and every query is filtered by the signed-in user. Another user's IDs behave exactly like nonexistent ones (404), formulas can only reference your own categories, and imports remap IDs so two accounts can import the same file.
- App pages live in the `src/app/(app)` route group, whose server layout redirects to `/login` without a valid session. Sign-in pages are in `src/app/(auth)`.
- Data stored before accounts existed has `userId = null` and is claimed by the first account created.
- Set `ALLOW_SIGNUPS=false` to close registration (the first account can always be created).
- **Admin area** at `/admin` (unlinked; `src/app/admin`, `src/lib/server/admin*.ts`, `/api/admin/*` via `adminRoute()`). It has its own sign-in, configured with `ADMIN_USERNAME` / `ADMIN_PASSWORD` and stored in an `AdminSession` table, with a per-IP lockout. The admin can view, edit, reset passwords for, unlock, suspend and delete users, download a user's data, and "Open their account" (a 2-hour session marked `viaAdmin`, shown with a banner in the app).

Sample data is optional. Settings → *Delete all data* gives you an empty app; *Load sample data* restores the demo set.

## Architecture

```
prisma/schema.prisma        User, Session, Category, Expense, CategoryDependency (formula graph edges), Setting
src/lib/formula/            Safe formula engine: tokens, recursive-descent parser, evaluator, dependency graph
src/lib/analytics.ts        Pure functions: totals, summaries, time series, calculated history, breakdowns
src/lib/server/             Prisma services (categories, expenses, settings, backup, sample data)
src/app/api/                REST route handlers
src/hooks/, src/stores/     React Query data hooks (mutations invalidate all derived views), Zustand UI state
src/components/             ui/ primitives, layout/, shared/, charts/, dashboard/, reports/, formula/, expenses/, categories/
```

### Data & calculation rules

- **Totals are never stored.** Every total is derived from expense rows. Sums are done in integer minor units, so 0.1 + 0.2 stays exact.
- **Formulas** are stored as structured JSON tokens that reference categories by ID, so renaming a category never breaks a formula. They are parsed with a recursive-descent parser that handles operator precedence and parentheses. **No `eval`.**
- **Validation** runs on both client and server. It catches structural errors (with the offending token highlighted), missing references, self- and circular references (with the cycle path), and division by zero (literal 0, or a divisor that currently totals 0).
- **Date ranges**: a calculated category is evaluated from the selected period's own category totals. History charts evaluate the formula separately for each bucket.
- Calculated categories can reference other calculated categories. Deleting a category that a formula references is blocked.
- `CategoryDependency` mirrors formula references so the database enforces referential integrity (`onDelete: Restrict`).

### Export & import

**Settings → Export & import** (also **Import** on Expense history):

- **Export data** writes *everything* (categories with codes, colours, icons and formulas, every expense with its ID, and settings) as:
  - **CSV**: one table, each row tagged `record_type` (`META`/`SETTING`/`CATEGORY`/`EXPENSE`).
  - **Excel**: sheets *Expenses*, *Categories*, *Settings*.
  - **JSON**: an exact backup.
  - **PDF**: a report for reading only; it can't be imported.
- **Import** accepts `.csv`, `.xlsx` or `.json`. It shows a preview (counts, total, date range, problems listed by row) before anything changes, then lets you choose:
  - **Replace everything** restores the data exactly as exported.
  - **Merge** keeps your current data and adds only what's new. Categories are matched by ID, then by name. Expenses already present are skipped, by ID, or by category + date + amount + particular. Importing the same file twice is safe.
- Expense lists from other tools also import, as do the report exports from Expense history. Any sheet with *Particular* and *Amount* columns works, with *Date* and *Category* optional. Dates may be in common formats or Excel serials, and amounts may include currency symbols or thousands separators.
- Formulas are stored in files as readable codes, e.g. `(C1 + C2) * 2`. Hand-edited files are validated on import.

### Deployment (Vercel + PostgreSQL)

Local development uses SQLite (`prisma/schema.prisma`). Production uses PostgreSQL (`prisma/schema.postgres.prisma`, generated with `npm run schema:sync`). Vercel runs `npm run vercel-build`, which updates the database schema and then builds.

1. Import the GitHub repo in Vercel and add a Postgres database (e.g. Neon from the Vercel Marketplace).
2. Set the environment variables (Project → Settings → Environment Variables), then redeploy:

| Variable | Required | Value |
|---|---|---|
| `DATABASE_URL` | yes | pooled Postgres URL (Neon/Vercel Postgres variables are picked up automatically) |
| `DIRECT_URL` | yes | direct (non-pooled) Postgres URL (also auto-detected) |
| `ADMIN_USERNAME`, `ADMIN_PASSWORD` | for `/admin` | admin sign-in (no quotes; use a long password) |
| `NEXT_PUBLIC_SITE_URL` | recommended | `https://your-domain`, for link previews |
| `ALLOW_SIGNUPS` | optional | `false` closes registration |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | optional | enables “Continue with Google” |
| `APPLE_CLIENT_ID`, `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY` | optional | enables “Continue with Apple” |
| `RESEND_API_KEY`, `EMAIL_FROM` | optional | enables “Forgot password?” emails ([Resend](https://resend.com); sender domain must be verified there) |

New or changed environment variables only take effect after a redeploy.
