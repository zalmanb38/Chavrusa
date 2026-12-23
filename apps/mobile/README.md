# Chavrusa Link mobile (Capacitor proof of concept)

Status: PoC. Not published, no developer accounts, nothing purchased. The Android project was generated here (`npx cap add android`) and syncs; it has not been compiled (no Android SDK in the build sandbox). iOS needs a Mac (or Xcode Cloud): run `npx cap add ios` there.

## How it works
The app is a native shell that loads https://chavrusalink.com (`server.url` in `capacitor.config.json`), so one codebase, one Supabase login, one backend, and every website fix ships to the apps immediately. `www/` is only a fallback page. Navigation is limited to chavrusalink.com and Supabase.

## Run it (developer machine)
```
cd apps/mobile && npm install
npx cap sync
npm run open:android   # Android Studio -> Run
npm run add:ios && npm run open:ios   # on a Mac -> Xcode -> Run
```

## What is still to build (see docs/access/STORE-READINESS.md)
Native push (APNs/FCM) + `push_subscriptions` migration (needs approval), Google sign-in via system browser, Sign in with Apple, universal/app links (`.well-known` files), add-to-calendar/share, offline/error screen, icons/splash, account-deletion path, store listings.

## Evaluation
Capacitor passes if: Google sign-in works in the system browser, push works on real devices, and it clears Apple guideline 4.2 with native push, share, calendar, deep links and biometric unlock. If Apple rejects it, fall back to React Native/Expo against the same API.
