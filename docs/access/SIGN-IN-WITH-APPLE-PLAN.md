# Sign in with Apple (preparation only; production auth unchanged)

Why: App Store guideline 4.8 requires an equivalent privacy-preserving login if a third-party login (Google) is offered. Needs the paid Apple team, so enable after the organization account exists. Nothing in this plan changes production sign-in today.

## Design
- Supabase supports Apple as a provider (`signInWithIdToken` with an Apple identity token, or the web OAuth flow).
- **iOS app:** native Apple sheet (plugin `@capacitor-community/apple-sign-in` or equivalent) returns an identity token + nonce; the web page calls `supabase.auth.signInWithIdToken({ provider: "apple", token, nonce })`, creating or matching the same Supabase user (same email or Apple relay email). One account system.
- **Web and Android:** Apple OAuth redirect via the existing `/auth/callback` (optional; only the iOS app strictly needs it).
- Apple's "Hide my email" relay: our emails (confirmations, notifications) must be sent from a domain registered in Apple's Private Email Relay settings (SPF/DKIM for chavrusalink.com via Resend).
- First sign-in must still pass the existing 18+ confirmation gate and profile setup; no gate is bypassed.
- Account deletion must also revoke the Apple token (`/auth/revoke`) per Apple's rule; requires the .p8 key (server secret in Vercel).
- Name/email arrive only on the first authorization: store immediately.

## Prerequisites (owner/account)
Apple team (organization), Services ID, Sign in with Apple key (.p8, key id), Supabase Apple provider config, relay email domain config.

## Test plan (when unblocked)
Simulator/real device: new user, returning user, hidden email, same email as an existing Google account (must not create a duplicate or hijack: require the existing-account confirmation path), deletion revokes token, 18+ gate still shown.
