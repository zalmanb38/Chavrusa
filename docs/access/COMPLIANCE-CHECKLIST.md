# Legal, privacy and compliance checklist (for professional review)

Prepared 23 Dec 2026 by Claude for Zalman. This is a checklist of questions for a qualified lawyer, not legal advice. **No external messaging (WhatsApp, additional SMS, voice, push) and no app-store publication until reviewed and approved.**

## A. Entity and ownership
- STATUS (Zalman, 23 Dec 2026): Chavrusa Link is NOT a legal entity yet. It will operate under a DBA now; a nonprofit corporation is the longer-term goal. D-U-N-S and organization accounts are pending incorporation (see ORGANIZATION-ACCOUNT-READINESS.md). Apple does not accept DBAs for organization accounts.
- [ ] Who is the data controller in the privacy policy while operating under a DBA (the owner personally)? Liability, insurance, and what changes at incorporation (assignment of contracts, accounts, domain, Twilio/Meta/Apple/Google ownership).
- [ ] Which legal entity will operate Chavrusa Link (name, country, nonprofit status)? Needed for Apple/Google organization accounts, Meta Business, Twilio, privacy policy controller identity.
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

## G. Secure account linking (WhatsApp, SMS commands, voice, push)
- [ ] A phone number is linked to a member only after a one-time code proves control (server-side code, hashed, expires in 1 hour, 10 attempts, per-number and per-IP rate limits); members cannot self-mark a number verified (enforced in migration 0085 draft).
- [ ] Linking requires an already signed-in, 18+ confirmed, non-suspended account; no account is ever created from a WhatsApp/SMS/voice contact.
- [ ] Unknown numbers get one fixed reply pointing to the website and no member data.
- [ ] Actions over a channel run with that member's identity and the same rules as the site (blocks, visibility, rate limits, silent decline); high-risk actions (changing contact details, deleting the account, linking a new number) are web-only.
- [ ] Voice: caller ID can be spoofed, so voice actions need a PIN set on the website.
- [ ] Binding evidence (consent version, timestamp, salted number hash) retained for the period counsel advises; retention period: ____.

## H. Recycled and shared phone numbers
- [ ] Recycled numbers: carriers reassign numbers; a new owner may receive a previous member's messages. Controls: re-confirm every 180 days; revoke on STOP, bounce or "wrong number" reply; messages carry first name and subject only; no sensitive detail ever by SMS/WhatsApp.
- [ ] Reassignment reports: a "this number is not X" reply (any channel) revokes the binding immediately and notifies the member by email/in-app to re-link.
- [ ] Shared phones (family or kosher phones used by several people): one verified number maps to one member per channel (unique index); a second member cannot bind the same number; messages never reveal other members' contact details; document that a shared device can expose messages to others.
- [ ] Lock-screen and notification previews: push defaults to generic wording (`show_details` false); detail wording is opt-in per device.
- [ ] Number change flow: unlink old number (web), link new; old binding revoked, history kept as hash only.

## I. Consent withdrawal and channel opt-out
- [ ] STOP/הפסק/ARRET/PARAR (per language) works on every channel and from every state; confirmation sent once; member returned to email so no one is left without notifications (existing SMS behaviour).
- [ ] Withdrawing on one channel does not withdraw others; settings page shows each channel's state; opt-out is honored immediately (target: no message sent after the opt-out timestamp).
- [ ] WhatsApp opt-in evidence satisfies Meta's policy; opt-out via block or STOP; no re-contact without fresh opt-in.
- [ ] Push: revoking permission in the OS or signing out revokes the token (server removes tokens on 404/410 from APNs/FCM/web push).
- [ ] Re-opt-in requires a new explicit action (START) and records a new consent version.

## J. Account deletion across channels
- [ ] Deleting the account removes: push tokens, channel bindings (cascade), pending codes; unlinks WhatsApp/SMS/voice; stops all messaging immediately; a final deletion confirmation goes by email only.
- [ ] What remains and why: salted number hashes in consent/safety evidence, report/safety records per the retention rules already approved (0066); counsel to confirm the minimum.
- [ ] Apple: deleting an account that used Sign in with Apple must revoke the Apple token; Apple/Google store rules require in-app deletion and a web deletion URL.
- [ ] WhatsApp/Twilio/Meta message logs: provider retention periods documented in the privacy policy; request deletion where available.
- [ ] Deleted member's number can be re-bound by a new account only after the old binding is gone (cascade guarantees it).

## K. Channel-specific privacy matrix
| Channel | Data processed | Provider | Content rule | Retention to confirm |
|---|---|---|---|---|
| Push (web/iOS/Android) | device token, locale | browser vendor push services, Apple APNs, Google FCM | generic by default; no names/subjects unless the member opts in per device | token life; delete on revoke |
| WhatsApp | number, message ids, template sends, replies | Meta (and Twilio if used) | first name, subject, time, city only; no contact details, neighbourhood or age range; utility templates only | provider logs; our log keeps ids and action types, not bodies |
| SMS commands | number, command text | Twilio / Israeli gateway | same minimum; plain text, no links with tokens; STOP always | carrier/provider logs |
| Voice | caller number, DTMF, optional voicemail | Twilio / Israeli provider | no recording by default; voicemail only with notice | voicemail retention ____; two-party-consent states |
| Apps | account id, push token, app version | Apple, Google | privacy labels/Data Safety match this table | crash logging only if reviewed |
| Yiddish/Hebrew content | locale | - | Yiddish templates not supported by WhatsApp: use Hebrew/English | - |

## L. Cross-border and language
- [ ] Israeli members' data processed by Meta/Twilio/Supabase/Vercel (US/EU): transfer basis under the Israeli Privacy Protection Law and GDPR (for EU/UK members).
- [ ] Notices and consent text available in en/he/fr/es/yi; Yiddish text only after native review.
- [ ] Israel: Spam Law Amendment 40 treatment of service notifications vs advertising; registered database obligations (Privacy Protection Authority) once thresholds apply.
- [ ] Interim operation under a DBA: who signs provider terms (Meta, Twilio, Apple, Google) and how they transfer to the nonprofit.
