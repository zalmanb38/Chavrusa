# Native app features: what exists, what is stubbed, what needs an account

Capacitor shell in `apps/mobile` loads the live site; web code reaches native features through `src/lib/native/bridge.ts` (safe no-ops in a normal browser). Name "Chavrusa Link", id `com.chavrusalink.app` (proposed).

| Feature | Status | Where | Needs |
|---|---|---|---|
| Shell loads site, one login/backend | PoC | apps/mobile/capacitor.config.json | - |
| Offline / error screen (no words: logo + retry arrow, so no copy to approve) | built | apps/mobile/www/offline.html (`server.errorPath`) | text version needs approval + 4/5 languages |
| Sharing (native share sheet) | helper built | bridge.shareLink; plugin @capacitor/share | UI button placement + copy approval |
| System-browser sign-in (Google blocks WebViews) | helper built | bridge.openInSystemBrowser; @capacitor/browser | redirect to universal link; tested on device later |
| Deep links / notification taps | strict parser built + tested | src/lib/native/deep-links.ts, bridge.onDeepLink | AASA + assetlinks files (need Team ID / signing fingerprint) |
| Add session to calendar | .ics builder built + tested | src/lib/calendar/ics.ts | an authenticated route + button (copy approval); native: opening an .ics works on both OSes without a plugin |
| Push permission + token | helper built (does not send the token) | bridge.requestPushToken | migration 0084 approval, APNs key (paid Apple), FCM project |
| Sign in with Apple | plan only | docs/access/SIGN-IN-WITH-APPLE-PLAN.md | paid Apple team; production auth unchanged |
| Biometric/app lock | not started | optional plugin | decision |
| Minimum functionality (guideline 4.2) | argued by: push, share, calendar export, deep links, native error screen, app lock | | reviewer notes |

## Deep-link file templates (do not publish until real values exist)
`public/.well-known/apple-app-site-association` (no extension, JSON):
`{"applinks":{"details":[{"appIDs":["<TEAMID>.com.chavrusalink.app"],"components":[{"/":"/*"}]}]}}`
`public/.well-known/assetlinks.json`:
`[{"relation":["delegate_permission/common.handle_all_urls"],"target":{"namespace":"android_app","package_name":"com.chavrusalink.app","sha256_cert_fingerprints":["<PLAY APP SIGNING SHA-256>"]}}]`
Exclude `/auth/*`, `/api/*`, `/admin/*` from app handling in the final component lists (the parser already refuses them).

## Security notes
- `allowNavigation` limits the WebView to chavrusalink.com and Supabase.
- The bridge never sends tokens; deep links only open allow-listed sections on our host.
- No secrets in the app; no analytics SDKs.
