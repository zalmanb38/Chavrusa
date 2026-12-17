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
