# WhatsApp interactive flow (design, inert)

Status: design only. Nothing is sent, no number is registered, no webhook exists. Code stub: `src/lib/channels/conversation.ts` (tested, not wired).

## Principles
- Same account: a WhatsApp number is a *verified binding* on the member's profile (member sends a one-time code from the website, then confirms from WhatsApp). No account is created from WhatsApp.
- Every action calls the same server functions as the website (suggestions, send request, accept, session proposal/confirm), so blocking, 18+, suspension, rate limits, visibility rules and silent-decline all apply unchanged.
- Utility messages only (no marketing). Opt-in per member and per channel; STOP/HELP always work.
- Message keys, not text: all wording needs Zalman's approval and Meta template approval, per language (en, he, fr, es; Yiddish members get Hebrew or English).

## Conversation (state machine in conversation.ts)
`idle` -> member taps **Find a chavrusa** -> `browsing` (up to 3 suggestions as a WhatsApp list: first name, subject, city, never neighbourhood or contact details) -> member picks one -> `confirm_request` (reply buttons Yes / No) -> request sent (`idle`). Incoming requests arrive as a template with buttons **Accept / Not now**; Not now is silent (never tell the requester). After acceptance: `scheduling` offers up to 3 time slots (member's time zone, Shabbos/yom tov excluded, reusing the session-reminder engine) -> pick one -> confirmed; the other member gets a confirmation template.

## Templates to register (utility category; DRAFT KEYS, text pending approval)
| key | when | buttons |
|---|---|---|
| request_received | someone requested you | Accept, Not now |
| request_accepted | your request was accepted | View, Suggest times |
| session_proposed | other member proposed a time | Confirm, Other time |
| session_confirmed | time agreed | – |
| session_reminder | before a confirmed session (opt-in, quiet hours) | – |
| opt_in_confirm | after binding the number | – |
Free-form replies inside the 24-hour window (suggestions list, confirmations) need no template.

## Webhook contract (when approved)
`POST /api/whatsapp/inbound`: verify Meta/Twilio signature; look up binding by number (unknown number -> one fixed reply pointing to the website, no data); dedupe by message id; rate-limit per number; step(); execute effects server-side with the member's identity; reply. Log message ids and action types only, not message bodies.

## Data
`channel_bindings(profile_id, channel, address_hash/address, verified_at, opted_in_at, opted_out_at, locale)` (proposed migration, not applied). Delete with the account. Conversation state held in a short-lived table (expires in 24 h) or recomputed from the last list sent.

## Needs before activation
Meta business verification, a dedicated number, approved templates, legal checklist (docs/access/COMPLIANCE-CHECKLIST.md), Zalman's explicit activation.
