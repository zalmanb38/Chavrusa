# Kosher-phone SMS and telephone access (spec, inert)

Parser and state machine: `src/lib/channels/conversation.ts` (`parseSmsCommand`, tested). Not wired to `/api/sms/inbound` yet.

## Reality check (to validate with real users before building more)
Many kosher phones have voice and SMS but no internet; some carriers/filters block SMS entirely, or only allow numbers on an allow-list; some block international and short codes. Twilio SMS to Israel is about $0.26 per segment (Hebrew = 70 chars/segment), so Israel needs a local Israeli sender/gateway or a local voice number. First step: interview 5-10 kosher-phone users (which carrier/filter, can they receive from a local number, can they text/call a local number).

## SMS command set (English and Hebrew keywords, case-insensitive, one message each)
HELP/עזרה · STOP/הפסק · START/התחל · LIST/חפש (3 suggestions as numbered lines) · YES n / כן n (request person n) · YES / NO · ACCEPT/קבל · DECLINE/דחה · TIME n / זמן n (choose slot n). Plain GSM-7 text where possible to avoid Hebrew segment cost; Hebrew only for Israeli senders.
Safety: only a verified, bound number can act; replies carry first name + subject + city only; contact details are never sent by SMS; max N commands/hour per number; STOP switches the member to email (existing behaviour in `/api/sms/inbound`).

## Telephone (voice) access
Stage 1 (cheap, human): a voicemail line "leave your name, number and what you want to learn"; admin follows up and can create/complete the profile on the member's behalf only with the member's consent. Stage 2: DTMF menu (1 hear suggestions, 2 requests, 3 times) with recorded Hebrew/English prompts; caller identified by verified number plus a PIN set on the website. Twilio inbound: toll-free $0.022/min, local $0.0085/min, number $1.15-2.15/mo; Israeli number needs regulatory documents and a quote. No call recording by default. TTS for Yiddish is poor; use recorded prompts.

## Open items
Israeli gateway/number quotes; kosher-phone filtering findings; Spam Law (Israel) and TCPA/CASL (US/Canada) review via the compliance checklist; Zalman approval of all message wording.

## Research update (23 Dec 2026): Israeli SMS and voice options (prices unverified, quotes still needed)
- Twilio Israel SMS: $0.2575 per segment (official page). Other international gateways reported at roughly $0.08-0.17 (aggregator pages disagree; Infobip/Sinch/Plivo not confirmed). Local Israeli routes are far cheaper (an aggregator lists about EUR 0.008-0.22 per SMS depending on operator, about $0.012 on one flat local rate). Local providers (InforU, Cellact, 019) reportedly need an Israeli business entity and sender-ID registration: **blocked until the nonprofit/entity exists, or a reseller account is used**.
- Hebrew SMS = UCS-2, 70 characters per segment; send plain English/transliterated or very short Hebrew to control cost.
- Twilio Israel voice: inbound local number $0.0107/min + $5.50/month; mobile $0.035/min + $15/month; toll-free $0.1344/min + $22/month. Local number may need regulatory documents (not confirmed). A local +972 number is the practical way for a kosher-phone user to call without international charges.
- Plivo does not support inbound on Israeli local numbers.
- Cheapest first experiment: one Twilio Israel local number (about $5.50/month) for a human-assisted voicemail line, plus WhatsApp for smartphones; Israeli SMS only after local-provider quotes. No purchase made.

## Yiddish in channels
WhatsApp does not offer Yiddish as a template language (verify), SMS in Yiddish needs UCS-2 and a Hebrew-script-capable phone, and voice TTS for Yiddish is poor. Plan: Yiddish-interface members receive channel messages in Hebrew or English by their choice (stored in `locale`), with Yiddish added when a channel supports it; recorded Yiddish prompts for the voice line are possible with a native speaker.
