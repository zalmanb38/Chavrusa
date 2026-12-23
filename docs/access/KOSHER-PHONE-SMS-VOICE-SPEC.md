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
