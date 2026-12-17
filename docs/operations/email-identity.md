# Email identity review (2026-12-17)

Read-only: repository code, public DNS (via a public DNS-over-HTTPS resolver), and Google's own help page. No sends, no DNS or credential changes, no spend.

## Owner update (recorded)
`info@chavrusalink.com` is set up in Gmail "Send mail as" through Resend SMTP with a dedicated API key (done by the owner, 2026-12-17). Not redone here. Incoming mail still arrives through the ImprovMX forward.

## 1. Display name and sender (website-generated mail)
Every site email goes through one function, `sendEmail` in `src/lib/email.ts`: the sign-up/recovery/email-change hook, welcome, weekly digests, activity notifications, admin alerts, contact-form alerts and admin replies. All send as **`Chavrusa Link <noreply@chavrusalink.com>`** (address taken from `CONTACT_FROM_EMAIL` if set, default `noreply@`). Result: consistent display name; one sender address for everything.
Recommendation (optional, no code change needed): keep one address; separate addresses (for example `accounts@` and `notifications@`) add DNS/Resend setup for little benefit at this size. If wanted later it is a one-line env change and a Resend domain already covers any address at the domain.

## 2. Reply-To
- Default for all member-facing mail: `info@chavrusalink.com`. No member's or the owner's personal address appears.
- Contact form alert: Reply-To is the visitor's own address, and the mail goes only to the info@ inbox, so replying answers the visitor.
- Admin replies to contact messages: From the site address, Reply-To `info@`. Good.
- Gmail Send-as via SMTP adds no personal address to headers. Note: replies to the owner's sent mail go to `info@` only if Gmail's "reply from the same address as the message was sent to" is on (it is the default).
Finding: nothing to fix.

## 3. DNS authentication (public lookups, 2026-12-17)
| Record | Value | Assessment |
|---|---|---|
| Root TXT (SPF) | `v=spf1 include:spf.improvmx.com ~all` | Covers the inbound forwarder only. Fine because Resend sends with its own envelope domain below. Do not add Resend or Google here unless Resend asks. |
| `resend._domainkey` | RSA DKIM public key present | Good; messages from both the website and Gmail-via-Resend are signed as `chavrusalink.com`. |
| `send.chavrusalink.com` TXT/MX | SPF include `_spf.forge.rmta.net`; MX feedback.forge.rmta.net | Resend return-path domain; aligns with the main domain under DMARC's relaxed mode. |
| `_dmarc` | `v=DMARC1; p=none;` | **No report address (`rua`), no enforcement.** This is the one real gap. |
| MX root | mx1/mx2.improvmx.com | Inbound forwarding intact. |
| MTA-STS, BIMI, CAA | none | Optional. |
Recommended DMARC steps (owner DNS change, not done): (1) add `rua=mailto:<a mailbox you read>` to the existing record (Resend's guidance is p=none with rua first); (2) read the reports for about two weeks, expecting Resend and the ImprovMX-forwarded mail to pass; (3) then move to `p=quarantine`. Free report readers exist; a mailbox on another domain needs a permission record, so use an address at chavrusalink.com (info@ is fine, but expect a few mails a day: a Gmail filter/label handles it).
Not verified: real inbox placement (needs real sends).

## 4. Logo, BIMI and business identity
- Gmail shows a brand logo for a domain only with **BIMI**, which needs: DMARC at `p=quarantine` or `p=reject` with `pct=100`, an SVG Tiny PS logo, a BIMI TXT record, and a certificate (VMC for the blue check, or the cheaper CMC for logo only) per [Google's BIMI setup page](https://support.google.com/a/answer/10911320?hl=en). Certificates are paid yearly; there is no free route to the Gmail logo. Confidence: Google's page for the requirements, high; prices are not verified here and vary by issuer.
- Free identity options: the "Chavrusa Link" display name (already consistent); for mail the owner sends from Gmail, set the Gmail account's profile photo to the logo (shown to Gmail recipients who have the sender in contacts); a logo in the email body header (templates already branded).
- Recommendation: do not buy a certificate before launch. Revisit when DMARC is enforced and volume justifies the yearly fee.

## 5. Gmail "Send as" and January 2027
Primary source: [Google's Gmail Help page, last updated 2026-12-16](https://support.google.com/mail/answer/17101213?hl=en). It states that Gmail **will no longer end** "Send as" for third-party addresses, including custom domains using an external SMTP server; existing setups need no action. What still ends in January 2027 is Gmailify and POP import on Gmail web; that does not affect this setup, because incoming mail is forwarded by ImprovMX rather than pulled by POP. Many articles written earlier say "Send as" is ending; they predate the reversal. Confidence that the current setup keeps working: high (primary source, read directly). Residual risk: Google could change policy again; Resend's SMTP is standard, so fallbacks exist.
Fallbacks if it ever ends (all free-tier or no new cost): send from the Resend dashboard or a desktop client (Thunderbird/Outlook) using the same SMTP credentials; or reply through the site's Admin, Messages reply, which already sends as the site address with Reply-To `info@`.

## 6. Preserved
No code or DNS touched: ImprovMX forward, Resend transactional mail, hook sending, and unsubscribe headers are unchanged.

## Owner actions
1. Add `rua` to the DMARC record (then later tighten the policy).
2. Monthly: send a test to `info@` from outside and confirm it arrives (the forward is a single point of failure, noted in the earlier audit).
3. Keep the Resend API key used by Gmail separate from the site's key (already the case) and note its name in the private secrets list.
4. Decide later on BIMI (paid certificate).

---
# Addendum (2026-12-17, after owner acceptance of the review)
Decisions recorded: keep the Gmail, forwarding and Resend setup; defer BIMI and certificates; keep DMARC `p=none` until reports have been read.

## A. Source review: failure handling, duplicates, retries
| Mail | Behaviour | Verdict |
|---|---|---|
| Sign-up / reset / email-change (Supabase hook) | A Resend failure returns 500 so Supabase surfaces and retries it; both messages of a secure email change are attempted in order. | Good. |
| Welcome | Disabled unless `WELCOME_EMAIL_ENABLED=true`; one claim per member in the database; Resend idempotency key; rate-limit/no-key releases the claim, other 4xx marks failed, ambiguous errors are marked unknown and never resent; 8s overall deadline so sign-in never waits. | Good. Open question from the earlier audit (two `sent` rows without `finished_at`): the current code writes `finished_at` together with `sent`, so those rows probably predate that code or the update failed silently; the code ignores a failed status update. Owner can look at the two rows; low priority. |
| Weekly digest | Disabled unless `NEW_MEMBER_DIGEST_ENABLED=true` (stays OFF); per-member claim function with `claimed`/`uncertain` outcomes; 60 s claim guard. | Good. CI workflow forces both flags to `false`. |
| Admin alerts / contact form | Failure is logged, never breaks the action; report alert now limited to a fresh report (commit a2a2060). | Good. |
| Activity emails/texts (`/api/notify`) | **Defect found and fixed (b10d7b5):** a signed-in member could re-post the same valid request id and email or text the other member again (and SMS costs money). Now only a row written in the last 10 minutes can notify, and the same row state notifies once per server instance. A complete fix is a once-only stamp on the row (a migration), proposed only. | Fixed, partial by design. |

## B. Rendering (templates, no sends)
All four account emails render in en/he/fr/es (tested; previews in launch-readiness/implementation-01/email-previews/). Findings: `dir="rtl"` for Hebrew; a plain-text part is always sent; layout is a single centred 560px column of `div`s with inline styles, which reads well on phones and in Gmail, Apple Mail and Outlook web. Not covered by tests, and recommendations only (no change made): the HTML has no `<head>`, viewport or `color-scheme` meta, so dark-mode clients auto-invert the pale background (readable but unbranded), and Outlook desktop ignores `max-width` centring (shows left-aligned full width, still readable). If wanted later: add `<meta name="color-scheme" content="light">` and a table wrapper. Real-client screenshots need a paid tool or manual sends, so they were not done.

## C. Exact owner instructions
### C1. DMARC reports through a dedicated forwarding alias (owner DNS and ImprovMX change; nothing done by me)
1. ImprovMX dashboard, domain chavrusalink.com, Aliases, add alias `dmarc` forwarding to your own Gmail. (ImprovMX's free plan allows aliases; confirm in your dashboard.)
2. In Gmail create a filter: To `dmarc@chavrusalink.com` then Skip Inbox, apply label "DMARC reports", never send to spam.
3. In your DNS provider, edit the existing TXT record at `_dmarc.chavrusalink.com` from `v=DMARC1; p=none;` to `v=DMARC1; p=none; rua=mailto:dmarc@chavrusalink.com;`. Keep `p=none`.
4. Within 1 to 3 days Google, Microsoft and Yahoo begin sending a daily zipped XML report per day. Open them with a free online DMARC report viewer, or ask a thread to summarise the XML (strip nothing: the reports contain only sending IPs and counts, no message content).
5. After 2 to 4 weeks, check that every source of your mail (Resend, Gmail via Resend) shows DKIM pass and aligned. Only then consider `p=quarantine`, and later `p=reject`. Any unknown sending source in the reports means someone is spoofing the domain.
### C2. Monthly forwarding and sending test (5 minutes)
1. From a different mail account (not chavrusalink.com), send a message to `info@chavrusalink.com`. It should reach your Gmail within a few minutes (check Spam too).
2. Reply from Gmail using the `info@chavrusalink.com` Send-as option. On the receiving account, open the message, More, Show original, and confirm SPF, DKIM and DMARC all say PASS and the sender name reads Chavrusa Link.
3. Glance at ImprovMX (forward errors) and Resend (delivery log) dashboards; note anything unusual. Put the date in your calendar for next month.
### C3. Display name and logo in Gmail Send-as without touching your personal identity
- **Display name (supported):** Gmail, Settings, See all settings, Accounts and Import, Send mail as, "edit info" next to `info@chavrusalink.com`, set Name to "Chavrusa Link", save. This applies only to that address; your personal name and address are unchanged. Leave "Treat as an alias" on, and choose "Reply from the same address the message was sent to" so replies always go out as the right identity.
- **Signature with logo (supported, free):** Settings, General, Signature, create one named "Chavrusa Link" with the logo image and the site address, then under "Signature defaults" assign it to be used for new emails and replies *for the info@ address only*; your personal signature stays as is.
- **Profile picture (not supported per alias):** the avatar Gmail shows to recipients comes from the Google Account, not from a Send-as address, so the Chavrusa Link logo cannot be attached to `info@` without also changing your own account photo. Free workaround: create a separate Google account for the business, add the Send-as there, and give that account the logo as its photo; this adds an account to maintain, so it is optional. A logo next to the sender in other people's inboxes otherwise needs BIMI with a paid certificate (deferred). Confidence: high on name and signature (standard Gmail settings); medium on the avatar limitation (based on how Gmail attributes pictures; Google's help pages do not spell it out).
