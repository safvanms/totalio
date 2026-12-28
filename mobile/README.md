# Totalio mobile (iOS + Android)

Expo (SDK 58, React Native, New Architecture) app for Totalio. It talks to the **same Next.js API and the same database** as the website: no separate backend, no copy of the data.

```
totalio/
├─ src/            ← website (Next.js): pages, API routes, Prisma, shared logic
│  └─ lib/         ← pure TypeScript shared with the app (formula, analytics, budget,
│                     money, dates, validation, bill/statement/voice parsing, plans…)
└─ mobile/         ← this app
   ├─ src/app/       expo-router routes: (auth) sign-in pages, (app) tabs + pages
   ├─ src/features/  screens and dialogs, one folder per area (ported from the website)
   ├─ src/components ui kit (website look in NativeWind), layout, charts, shared bits
   ├─ src/hooks      data hooks (same query keys and endpoints as the website)
   ├─ src/lib        api client, storage, offline outbox, sync, push, theme
   └─ src/stores     auth, app lock, dialogs, ui state
```

`@/…` imports in the app resolve to the website's `src/…` (Metro and TypeScript), so calculations, validation and parsing are literally the same code. `~/…` is the app's own `mobile/src`.

## How it fits with the website

| | Website | App |
|---|---|---|
| Session | `totalio_session` cookie | same session row; token sent as `Authorization: Bearer`, kept in Keychain/Keystore |
| Email + password, verify email, forgot/reset | `/api/auth/*` | same endpoints (`X-Totalio-Client: mobile/…` makes them return the token) |
| Google / Apple | browser redirect flow | native sheet → `GET/POST /api/auth/oauth/:provider/native` (ID token verified on the server) |
| Payments | Razorpay Checkout | `react-native-razorpay` with the same `/api/billing/order` + `/verify` |
| Bank statements | read in the browser | CSV on the phone; PDF/Excel/HTML sent to `POST /api/statements/read` (read in memory, not stored), then the same parser |
| Bill scan | — | on-device OCR (`expo-text-extractor`) → the website's `parseBillText` |
| Emails (Resend) | server | unchanged, the server sends them |

### Server changes made for the app
- `src/lib/server/auth.ts`: bearer tokens for app requests (`isMobileClient`, `requestToken`, `withToken`).
- Sign-in endpoints (login, signup verify, reset, demo, OAuth native) return `token` to the app only.
- `PushDevice` table + `/api/devices` (register/unregister), push sending via Expo (`src/lib/server/push.ts`); budget alerts after adding expenses, payment confirmations, plan-ending reminders (`/api/cron/reminders`, scheduled in `vercel.json`).
- `/api/mobile/config` (sign-in options, notices, minimum app version), `/api/statements/read`.
- `/.well-known/apple-app-site-association` and `/.well-known/assetlinks.json` so reset-password links open the app.

Run the migration for the new table on production before releasing: `npm run schema:sync` then your usual `prisma migrate`/`db push` for Postgres.

## Setup

```bash
cd mobile
npm install
cp .env.example .env   # then fill in (see below)
npm run typecheck && npm test
npx expo run:ios       # or: npx expo run:android   (needs Xcode / Android Studio)
```

Native modules (Razorpay, Google Sign-In, speech, OCR) mean **Expo Go can't run this app**: use a development build (`npx expo run:*` locally, or `npm run build:dev:android` or `build:dev:ios` on EAS, then `npm run start:dev-client`).

### App environment (`mobile/.env`, all public, baked into the build)
| Variable | What |
|---|---|
| `EXPO_PUBLIC_API_URL` | Website origin, default `https://www.totalio.in`. For local dev use your machine's LAN address, e.g. `http://192.168.1.20:3000` |
| `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` | Google OAuth **web** client ID (same as server `GOOGLE_CLIENT_ID`) |
| `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` | Google OAuth **iOS** client ID |
| `GOOGLE_IOS_URL_SCHEME` | Reversed iOS client ID (`com.googleusercontent.apps.…`), enables the Google Sign-In plugin |
| `EAS_PROJECT_ID` | From `eas init`; needed for push tokens and updates |
| `EXPO_PUBLIC_PAYMENTS` | `off` (default) or `on`. Off: no prices, pay buttons or pricing links in the app; people pay on the website and their plan unlocks in the app |
| `EXPO_PUBLIC_IOS_PAYMENTS` | With payments on: `razorpay` (default) or `web`: see "Store review" |
| `EXPO_PUBLIC_APP_STORE_URL`, `EXPO_PUBLIC_PLAY_STORE_URL` | Store pages for the "update required" screen |

### New server environment (website `.env` / Vercel)
| Variable | What |
|---|---|
| `GOOGLE_IOS_CLIENT_ID`, `GOOGLE_ANDROID_CLIENT_ID` | Accepted audiences for native Google ID tokens |
| `APPLE_BUNDLE_ID` | `in.totalio.app` (audience of native Apple tokens) |
| `APPLE_TEAM_ID` | For `apple-app-site-association` |
| `ANDROID_CERT_SHA256` | Play app signing certificate fingerprint(s), comma separated, for `assetlinks.json` |
| `EXPO_ACCESS_TOKEN` | Optional, if "enhanced push security" is on in Expo |
| `CRON_SECRET` | Protects `/api/cron/reminders` (Vercel sends it automatically) |
| `MOBILE_MIN_VERSION` | Optional: older apps show "Update Totalio" |

## Features
- Email/password sign-up with emailed code, sign-in, forgot/reset password (link opens the app), Google and Apple sign-in, connect Google/Apple in Settings.
- Every website page except Admin and the landing pages: Dashboard, Account (cash/banks, borrow & lend), Expenses (+ history), Categories (+ detail, formula builder), Reports (PDF/Excel/CSV share), Budgets, Settings, Plans & payment.
- **Offline:** data is cached on the phone (7 days) and shown without a connection; adding/editing/deleting expenses, money, loans and budgets offline is queued and sent in order when back online. Writes are only queued when the phone is known to be offline, so nothing is sent twice.
- **Background sync:** a background task (about every 15 minutes, as the OS allows) sends queued changes and refreshes data.
- **Push notifications:** budget alerts, payment confirmations, plan ending; optional daily reminder (local). Per-type switches in Settings.
- **Biometrics:** optional Face ID / fingerprint lock with grace period and app-switcher privacy cover.
- Light/dark/system theme with the website's colours and Geist font.

## Testing
- `npm run typecheck` · `npm test` (Jest: API client, offline outbox, storage, forms) · `npx expo-doctor`
- `npm run e2e`: Maestro flows in `e2e/flows` (sign-in, wrong password, forgot password, offline add + sync). Use a throwaway test account.
- Performance: lists use FlashList; queries are cached and persisted; charts render only visible data. Profile release builds with the React Native DevTools / Perf Monitor before submitting.
- Security: see [SECURITY.md](SECURITY.md).

## Building and releasing
```bash
npm i -g eas-cli && eas login && eas init      # once; put the project ID in EAS_PROJECT_ID
npm run build:preview                          # installable test builds
npm run build:prod && npm run submit           # store builds
```
Push notifications need an APNs key (iOS) and an FCM v1 service account (Android) uploaded with `eas credentials`.

## Things to decide before store submission
1. **Store payment rules.** Totalio plans are digital subscriptions. Apple (and Google Play, outside India's alternative-billing programme) generally require their own in-app purchase for these; paying through Razorpay inside the app risks rejection. Options: keep Razorpay (`EXPO_PUBLIC_IOS_PAYMENTS=razorpay`) and argue the reader/business exemptions, switch iOS to `web` (the app sends people to the website to pay, which also has rules about links), or add StoreKit / Play Billing. Check the current guidelines with whoever owns the store accounts. **Current choice:** builds ship with `EXPO_PUBLIC_PAYMENTS=off` (sign-in only: the plan is bought on the website; the app shows no prices, pay buttons or pricing links), until StoreKit / Play Billing is added.
2. **Statement uploads.** The website reads statements entirely in the browser. In the app, PDF/Excel/HTML statements are sent to the server to be read (in memory, not saved). The privacy policy and store data-safety answers should say so.
3. **End-to-end encrypted (Business vault) accounts** open in the app with the same passphrase (or recovery key) as the website; the key is kept in secure storage until sign-out and decrypted data stays in memory. Turning encryption on/off and a full vault reset are done on the website.
4. **Google native sign-in** may not include a nonce in its ID token; the server then accepts only tokens issued in the last 10 minutes.
