# Mobile security checklist

What the app does, and what to check before each store release.

## Session and storage
- The session token lives only in the Keychain / Android Keystore (`expo-secure-store`, `WHEN_UNLOCKED_THIS_DEVICE_ONLY`): not in backups, not readable while the phone is locked, never moved to a new phone.
- The server stores only the SHA-256 of the token (same `Session` table as the website). Signing out calls `/api/auth/logout`, deletes the token and clears every cached query, the outbox and the profile (`kv.clearExcept([prefs, pushToken])`).
- Cached data (query cache, offline outbox) sits in the app's private SQLite storage. It contains financial data: turn on the app lock (Settings → Security) on shared phones.
- Mobile requests send `Authorization: Bearer …` plus `X-Totalio-Client: mobile/…`; cookies are never set for the app, so the website's CSRF protections are unaffected.

## App lock
- Optional Face ID / Touch ID / fingerprint / device PIN (`expo-local-authentication`), with a grace period and a privacy cover in the app switcher.

## Sign-in
- Google / Apple: the server issues a one-time state + nonce (`GET /api/auth/oauth/:provider/native`), verifies the ID token's signature against the provider's JWKS, issuer, audience (the app's client IDs) and nonce (Google's native SDK may omit it: then the token must be under 10 minutes old).
- Password reset and email verification use the website's endpoints, rate limits and lockouts unchanged.

## Transport
- HTTPS only (no cleartext exceptions in `app.config.ts`). Universal / app links are verified (`/.well-known/apple-app-site-association`, `/.well-known/assetlinks.json`).

## Before release
- [ ] `npm run typecheck`, `npm test`, `npx expo-doctor` clean.
- [ ] Maestro flows pass on an iOS simulator and an Android emulator (`npm run e2e`).
- [ ] `APPLE_TEAM_ID`, `ANDROID_CERT_SHA256` set on the server; `https://<host>/.well-known/*` return the right IDs.
- [ ] Production build has no `EXPO_PUBLIC_API_URL` pointing at a dev server.
- [ ] Run MobSF (or similar) on the release APK/IPA: no secrets in the bundle (only public client IDs), no cleartext traffic, no exported activities beyond the launcher and link filters.
- [ ] Review the privacy labels (App Store) / Data safety form (Play): email, name, financial info, device push token; uploaded statements are processed and not stored.
