# Mobile readiness report (23 Dec 2026)

Everything here is unpublished. No developer account, payment, store submission, migration or deploy has happened. Test levels are labelled: **Emulator/Simulator** (a virtual device in CI), **Browser** (desktop browser at a phone-sized viewport), **Physical device** (a real phone), **None** (code reviewed and type-checked only).

## Status by capability
| Capability | State | Verified how |
|---|---|---|
| Android debug APK build | Built in GitHub Actions (`Mobile builds`), artifact `chavrusa-link-debug-apk` | Build only; not launched. Emulator: **None**. Physical device: **None** |
| iOS simulator app build | Built on macOS runner, artifact `chavrusa-link-ios-simulator-app` | Build only; not launched. Simulator: **None**. Physical device: **None** |
| Safe areas (notch, status bar, home indicator, landscape sides) | Added in this PR (`globals.css`, section nav, floating Save button) | None yet: needs simulator launch or a notch-sized device |
| Android back button | Added: back one page, minimise at the first page | None yet |
| Refresh on return to the app | Added: at most once a minute | None yet |
| Deep links and notification taps | Done in PR 239, allow-listed sections only | Unit tests (pure link parsing) |
| Native share, calendar (.ics) | Done in PR 239 | Unit tests; not on device |
| Offline / error screen | Done in PR 239 (`offline.html`) | None yet |
| Secure session persistence | Same Supabase cookie session as the site, kept by the WebView's own cookie store | None; see "Gaps" |
| Push readiness | Token request exists; token is not sent anywhere. Needs migration 0084 (unapplied, on hold) | None |
| Icons / splash | Android icons are Capacitor defaults; branded sources are in `apps/mobile/www/icons` | None |

## Gaps that need a decision or a device
1. **Launch test.** Neither build has been launched. First next step (free): a GitHub Actions job that boots an Android emulator and an iOS simulator, installs the artifact and takes screenshots. This still shows only the shell loading the live site; production is under the Vercel restrictions, so it needs a staging URL or approval.
2. **Google sign-in** must use the system browser (Google blocks embedded WebViews). The bridge has `openInSystemBrowser`; the sign-in button is not yet wired to it. Apple guideline 4.8 then also requires Sign in with Apple (plan in `SIGN-IN-WITH-APPLE-PLAN.md`; changes production authentication, so it needs approval).
3. **Splash screen and final icons** need design approval (branding).
4. **Universal Links / App Links** need `apple-app-site-association` and `assetlinks.json` under `public/.well-known/`; the iOS one needs the Apple Team ID, which exists only after enrolment.
5. **Apple guideline 4.2** (not just a website wrapper): argued by native push, share sheet, calendar, deep links, offline screen. Push is the strongest and is blocked on migration 0084 plus an APNs key.
6. **Physical devices:** none available here. Only emulator, simulator and browser levels are possible without a person with a phone.

## Reproducible builds
Android (any Linux machine with JDK 21): `cd apps/mobile && npm ci && npx cap sync android && cd android && ./gradlew assembleDebug` → `app/build/outputs/apk/debug/app-debug.apk`. Install: enable "Install unknown apps", open the APK (or `adb install app-debug.apk`).
iOS simulator (Mac with Xcode): `cd apps/mobile && npm ci && npx cap add ios && npx cap sync ios && xcodebuild -project ios/App/App.xcodeproj -scheme App -sdk iphonesimulator -configuration Debug -derivedDataPath build CODE_SIGNING_ALLOWED=NO build`, then drag `build/Build/Products/Debug-iphonesimulator/App.app` onto a running Simulator. The CI workflow `.github/workflows/mobile-builds.yml` is the authoritative recipe and uploads both artifacts (kept 14 days).
A signed release build (AAB / IPA) is deliberately not set up: it needs signing keys and developer accounts.

## What publication still needs (exact list)
**Both stores:** an organisation (D-U-N-S) or personal developer account (Zalman's approval; see `ORGANIZATION-ACCOUNT-READINESS.md`), approved listing text per language, screenshots, privacy policy URL (exists), support URL (exists), a demo reviewer account with sample data, age-rating answers, account-deletion available in-app and on the web (the `ACCOUNT_SELF_DELETE` flag must be ON).
**Apple:** $99/year membership (nonprofit waiver possible later), Sign in with Apple, App Privacy labels, a real-iPhone TestFlight pass, App Store review notes, associated-domains file.
**Google Play:** $25 one-time fee, Data safety form, content rating, target-API compliance, closed testing with 12 testers for 14 days if the account is personal and created after Nov 2023, Play App Signing, `assetlinks.json`.

## Privacy disclosure draft (for professional review before submission)
Data the app collects (same as the website, nothing extra): name, email, optional phone number, location (city level), profile text and photo, messages and scheduling. Used only to run the matching service. Not sold, no advertising, no cross-app tracking. Push token (when enabled) is stored per device and deleted on sign-out or account deletion. Deletion available in the app and on the web.

## Store listing drafts
Not written into the repository as site copy. Listing text (name, subtitle, description in en/he/fr/es) is new public wording, so it needs Zalman's approval of exact text before use; proposals will be posted in the project chat. Screenshots need a launched simulator/emulator and are blocked on gap 1.
