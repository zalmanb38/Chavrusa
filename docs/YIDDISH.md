# Yiddish (yi) — fifth interface language

Status (23 Dec 2026): wired, **OFF**. Zalman approved Yiddish as the fifth language; public release needs native-speaker review of every string.

- Flag: `NEXT_PUBLIC_YIDDISH_ENABLED=true` (build-time, Vercel Production + redeploy). While unset, `/yi` does not exist, the language switcher hides it, the sitemap and hreflang omit it, emails never use it.
- RTL: `yi` is in `rtlLocales`; the Hebrew-script fonts in `public/fonts` cover Yiddish letters (ײ ײַ װ etc., checked).
- Fallback: `messages/yi.json` is an overlay on English (`src/i18n/request.ts`), so untranslated keys show English, never a missing-message error. It is `{}` until reviewed strings arrive.
- Workbook: 1,229 strings (~7,450 words); 446 priority strings (auth, profile, browse, requests, scheduling, messages, suggested, nav) have a DRAFT Yiddish translation in messages/yi.json, prepared by Claude, NOT reviewed. Glossary: docs/access/YIDDISH-GLOSSARY.md. Check with `node scripts/check-yiddish-messages.mjs`.
- Copy rule: AGENTS.md applies; no Yiddish text ships without Zalman's approval of the final wording.
- Decide before translating: orthography (community/Hasidic spelling vs YIVO), register, and how to render "Chavrusa", subject names and Hebrew terms. Existing locale conventions are in the memory notes (he/fr/es).
- Still to do after strings exist: check date/time and plural formatting for `yi` in target browsers (fall back to `he-IL` formatting for dates if `yi` is poor), email templates (`lib/*email-template.ts` have per-locale tables; yi falls back to English until added), library content direction (`lib/library/direction.ts`), and a real-device RTL pass.
- WhatsApp/SMS/voice: Yiddish is not an approved WhatsApp template language, so those channels use Hebrew or English.
