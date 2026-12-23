# Legal, privacy and compliance checklist (for professional review)

Prepared 23 Dec 2026 by Claude for Zalman. This is a checklist of questions for a qualified lawyer, not legal advice. **No external messaging (WhatsApp, additional SMS, voice, push) and no app-store publication until reviewed and approved.**

## A. Entity and ownership
- [ ] Which legal entity operates Chavrusa Link (name, country, nonprofit status)? Needed for Apple/Google organization accounts, Meta Business, Twilio, privacy policy controller identity.
- [ ] Who has legal authority to bind the entity (Apple requires it)?
- [ ] D-U-N-S number (free; Apple needs the exact legal entity, no DBAs; 5-30 day lead time).

## B. Messaging consent and rules
- [ ] USA: TCPA (prior express consent for texts, STOP handling), CTIA guidelines, toll-free verification kept current; quiet hours.
- [ ] Canada: CASL (express consent, identification, unsubscribe within 10 business days), CRTC.
- [ ] Israel: Communications Law "Spam Law" Amendment 40 (opt-in for commercial messages, unsubscribe), Privacy Protection Law; whether notifications to members are "advertising".
- [ ] EU/UK members (France, UK): GDPR/ePrivacy, lawful basis for each channel.
- [ ] WhatsApp Business Terms and Commerce Policy: opt-in evidence, template categories, number display name rules, no marketing without separate opt-in.
- [ ] Proof of consent stored (timestamp, wording version, channel); consent per channel, withdrawable by STOP and in settings.
- [ ] Shabbos/yom tov and quiet-hours policy for sending (religious sensitivity, also a product rule).

## C. Privacy and data protection
- [ ] Privacy policy and terms updated to name processors: Meta (WhatsApp), Twilio, any Israeli SMS gateway, Apple (APNs), Google (FCM), Supabase, Vercel, Resend; cross-border transfers (Israel/EU adequacy, SCCs).
- [ ] Data minimisation: messages carry first name, subject, time, city only; no phone numbers, contact details, neighbourhood or age range in any channel message; lock-screen push content decision.
- [ ] Phone numbers: stored in `profiles`; now hidden from other members; binding table must be deleted with the account; retention for consent records.
- [ ] Data subject rights (access, deletion, correction) across channels; account deletion must remove bindings and push tokens.
- [ ] Children/age: 18+ gate applies on every channel and in the apps; app-store age ratings answered consistently.
- [ ] Security: webhook signature checks, rate limits, no message bodies in logs, secrets in Vercel only, incident process.
- [ ] Voice: no recording by default; if voicemail is stored, notice, retention, access limits; call-recording consent laws (two-party consent states).

## D. App stores
- [ ] Apple: organization enrollment (D-U-N-S, legal entity, domain email, public website), fee waiver for nonprofits if eligible (free apps only, no digital sales), Sign in with Apple (required because Google sign-in is offered), in-app account deletion, privacy nutrition labels, UGC rules (report, block, moderation, contact), guideline 4.2 minimum functionality.
- [ ] Google: organization account (D-U-N-S), Data Safety form, account-deletion URL and in-app path, testing requirement for new personal accounts (12 testers x 14 days; organization accounts reportedly exempt: verify), target-API and policy deadlines.
- [ ] Both: privacy policy URL, support URL, export-compliance (encryption) answers, content rights for Torah text (link-only policy), AI Chavrusa disclosures if enabled.
- [ ] Payments: none now; if donations or paid features are ever added, store rules and tax change.

## E. Content and community
- [ ] Moderation and safety process for member-to-member messaging, reporting, suspension (exists; confirm adequacy for store review).
- [ ] Yiddish and Hebrew copy: native review; no machine-only text published.
- [ ] Hebcal/Sefaria/other source licences and attribution (separate legal review item already noted).

## F. Sign-offs needed from Zalman before activation
Entity and account owner; Apple/Google/Meta/Twilio sign-ups and any spend; each channel activation; policy text changes; store listing copy and screenshots.
