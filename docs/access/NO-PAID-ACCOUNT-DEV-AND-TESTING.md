# Developing and testing the apps without paid developer memberships

Status 23 Dec 2026. Nothing here needs an Apple ($99/yr) or Google ($25) account, spending, or a legal entity.

## Android
| Need | Free option |
|---|---|
| Compile | GitHub Actions `mobile-builds.yml` builds a debug APK on every PR touching `apps/mobile` (ubuntu runner has the Android SDK; no download from this sandbox needed). |
| Install on a phone | Download the APK artifact, enable "install unknown apps", sideload. Debug-signed, fine for testing. |
| Emulator | Android Studio emulator on any Windows/Mac/Linux PC (free). |
| Push | FCM is free and needs only a Firebase project (a Google account, no Play fee). |
| Play Console | Not needed until publishing. Internal testing track needs the $25 account. |

## iOS
| Need | Free option | Limit |
|---|---|---|
| Compile | `mobile-builds.yml` macOS job: unsigned Simulator build, free because the repo is public. | No device install, no TestFlight. |
| Run | Xcode Simulator on a Mac (free). | A Mac is required. Zalman's computer is Windows: use a cloud Mac only for builds (free GitHub macOS runners), not interactive testing. |
| Real iPhone | Xcode "Personal Team" with a free Apple ID can sideload for 7 days, no push, no associated domains (universal links), no Sign in with Apple. | Mac only; short-lived. |
| Push (APNs) | Needs the paid program (APNs key). Simulator can receive pushes from dropped `.apns` files (Xcode 14+), so UI handling can be tested without APNs. | Real-device push waits for the organization account. |
| TestFlight / Xcode Cloud | Both need paid membership (Xcode Cloud: 25 compute hours/month included with it). | Wait. |
| Universal links, Sign in with Apple | Need the paid team ID / capabilities. Code is prepared and tested on the Simulator with a stubbed provider. | Real test after enrollment. |
| Other | BrowserStack/Appetize-style simulators have free tiers; third-party, no secrets should be shared. | Optional. |

## Web/PWA (already live)
Installable from Chrome/Edge/Android with no store; iOS Home-Screen install gives web push on iOS 16.4+ with no developer account.

## Plan
1. Build everything against Android (APK sideload) and the iOS Simulator now.
2. Keep Apple-only features (push, universal links, Sign in with Apple) behind interfaces with fakes, tested in CI, and finish them in a short window after the organization account exists.
3. Do not enroll a personal Apple/Google account; wait for the organization identity (Zalman, 23 Dec).
