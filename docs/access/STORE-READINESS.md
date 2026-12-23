# App store readiness checklist (Apple App Store, Google Play)

Nothing below has been done; each paid or external step needs Zalman's approval.

## Accounts
- [ ] Apple Developer Program as an **organization**: legal entity, D-U-N-S number (no DBA), authority to bind, domain-based email, working public site. $99/year; nonprofits may request a fee waiver (free apps, no digital sales; verify US-only limits). Takes days to weeks.
- [ ] Google Play Console: organization account (D-U-N-S, verification up to ~30 days reported) or personal account ($25; 12 testers for 14 days before production for accounts created after Nov 2023).
- [ ] App identifiers: `com.chavrusalink.app` (confirm), Team ID, Android signing key (use Play App Signing).

## Product requirements both stores check
- [ ] Account deletion in the app and a web URL (ACCOUNT_SELF_DELETE flag must be ON).
- [ ] Sign in with Apple added (Google sign-in exists); Google sign-in through system browser, not an embedded WebView.
- [ ] Report/block member, contact/support, terms and privacy links (exist).
- [ ] Native value beyond the website (guideline 4.2): push notifications, share sheet, add session to calendar, deep links, biometric/app lock, native offline/error screen.
- [ ] Privacy labels (Apple) and Data Safety (Google) filled to match the privacy policy.
- [ ] Age rating questionnaire (user-to-user messaging, 18+ gate); demo reviewer account with sample data; reviewer notes explaining the community.
- [ ] Screenshots per language (en, he, fr, es; +yi when reviewed), RTL shots; listing text approved by Zalman.
- [ ] iOS Universal Links and Android App Links (`apple-app-site-association`, `assetlinks.json` in `public/.well-known/`).
- [ ] Push: APNs key + FCM project, `push_subscriptions` migration (needs OK), opt-in prompt copy, content privacy decision.

## Build and test
- [ ] Android: build in GitHub Actions (Linux). iOS: Mac or Xcode Cloud; TestFlight and Play internal testing; real iPhone and Android devices.
- [ ] Accessibility: VoiceOver/TalkBack, dynamic type, RTL, dark mode.
- [ ] Crash reporting only if privacy-reviewed.

## Release
Staged rollout (Google %), phased release (Apple), monitor reviews and crash rate; plan for one rejection cycle.
