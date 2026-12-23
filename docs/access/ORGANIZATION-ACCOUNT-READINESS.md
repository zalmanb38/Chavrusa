# Organizational developer account readiness (future nonprofit)

Chavrusa Link is not a legal entity yet (Zalman, 23 Dec 2026): it will operate under a DBA now and form a nonprofit corporation later. **Apple does not accept DBAs, fictitious business names or trade names for organization enrollment**, so the Apple and Google organization accounts wait for the corporation. Nothing here has been registered or paid. Requirements below are from Apple/Google public pages and third-party summaries; re-verify at enrollment time.

## Sequence
1. Incorporate the nonprofit (state/country, name check, registered agent, bylaws, directors) - owner and lawyer.
2. Get an EIN (US) / registration number, and confirm tax-exempt status (501(c)(3) for fee-waiver eligibility; apply with IRS).
3. Set up a domain email (e.g. name@chavrusalink.com, already exists for info@) and keep the public website live and functional (it is).
4. Register a **D-U-N-S number** for the exact legal name and address (free from Dun & Bradstreet via Apple's lookup tool; typically days to ~30 days; names and addresses must match the incorporation papers).
5. Choose an **Account Holder** with legal authority to bind the organization (Apple verifies by call). Needs a phone reachable at the organization.
6. Apple: enroll as Organization ($99/yr). Eligible nonprofits can request a fee waiver during or after enrollment (nonprofit status, free apps only, no sale of digital goods; IRS documentation; verify any US-only limit).
7. Google Play: create an Organization account ($25 one-time; D-U-N-S and verification; reported exemption from the 12-testers-for-14-days rule that applies to new personal accounts: verify).
8. Create: Apple Team ID, App ID `com.chavrusalink.app`, APNs key, Sign in with Apple service ID; Google: signing via Play App Signing, FCM project.
9. Only then: TestFlight, Play internal testing, store listings, review submissions.

## Documents to have ready
Certificate of incorporation, EIN letter, IRS determination letter (once granted), D-U-N-S confirmation, authorized signatory ID, domain email, privacy policy and terms naming the entity, support URL, entity address and phone.

## Interim (DBA) position
- Developing, CI builds, sideloaded Android APKs and the iOS Simulator need no account (see NO-PAID-ACCOUNT-DEV-AND-TESTING.md).
- Do not publish under a personal account and "transfer later": app transfers are possible but complicate bundle ownership, Sign in with Apple and push keys. Waiting for the organization is cleaner.
- If publication becomes urgent before incorporation, the decision (personal account vs wait) is Zalman's, with the transfer risks above in mind.

## Owner actions pending
Incorporation timeline and jurisdiction; who is the Account Holder; whether 501(c)(3) will be applied for (affects waiver and donations); approval before any paid or external registration.
