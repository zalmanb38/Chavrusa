# AI Chavrusa: Anthropic Console and Vercel setup (for Zalman)

Nothing here is done for you. Do these in order; the feature stays off until the last step.

## A. Anthropic Console (console.anthropic.com, separate from claude.ai)
1. Sign in, then Billing: add prepaid credit of $20 (turn auto-reload OFF). This is the outside spending cap.
2. Create a Workspace named "Chavrusa" and, if offered, set its monthly spend limit to $20.
3. In that Workspace create an API key named "chavrusa-production". Copy it once; never paste it into chat.
4. Settings, Privacy/Data: note the current retention and training terms for API data (API inputs are not used for training under the commercial terms; confirm on the page) and keep a screenshot for your records.
5. Confirm the model name and price on the Console model/pricing page: `claude-haiku-5-5`, $0.10 per million input tokens and $0.50 per million output tokens (prompts up to 100K tokens). Docs I could reach say the same; if the Console differs, change the two price variables to match.

## B. Database
Migration `0065_ai_chavrusa.sql` is already applied in production (verified read-only 2026-12-18: both tables, both functions, row security and permissions present, 0 rows). Do not run it again.

## C. Vercel (Project, Settings, Environment Variables, Preview first)
Add these (Preview for the evaluation, later Production):
- `ANTHROPIC_API_KEY` = the key (mark Sensitive)
- `AI_CHAVRUSA_MODEL` = `claude-haiku-5-5`
- `AI_CHAVRUSA_MONTHLY_CAP_USD` = `20` (code never allows above $20)
- `AI_CHAVRUSA_PRICE_IN_PER_MTOK` = `0.10`
- `AI_CHAVRUSA_PRICE_OUT_PER_MTOK` = `0.50`
- `AI_CHAVRUSA_ALLOWED_MEMBER_IDS` = your member id (profile id), comma-separated for more people. While this is set only they can see or use it.
- `AI_CHAVRUSA_ENABLED` = `true` (add this LAST)
Optional: `AI_CHAVRUSA_MEMBER_HOURLY` (default 10), `AI_CHAVRUSA_MEMBER_DAILY` (default 30), `AI_CHAVRUSA_EFFORT` (default low). The Torah Library switch must also be on.
Redeploy. Sign in as yourself, open AI Chavrusa from the menu, agree, and run the evaluation (`evaluation/plan.md`).

## D. Emergency stop
Delete `AI_CHAVRUSA_ENABLED` (or set it to anything but `true`) and redeploy: the route answers 404 immediately and nothing is sent to Anthropic. Revoking the API key in the Console also stops calls at once.

## E. Opening to all members (only after the evaluation passes and you approve)
Delete `AI_CHAVRUSA_ALLOWED_MEMBER_IDS` and redeploy. The privacy and terms lines then appear for everyone.

## Privacy summary
Sent to Anthropic per question: the typed question, the optional chapter or reference, the language, the chosen mode and level, and the matching Torah Library catalogue entries. Not sent: name, email, profile, member id. Stored by Chavrusa Link: only the member's agreement, counts and cost (no question or answer text), deleted with the account. The consent screen and privacy page already say this in four languages.

## Restricted pilot without any AI spend (demo mode)
To review the whole screen, limits and citations before any provider exists: in a Vercel Preview set `AI_CHAVRUSA_ENABLED=true`, `AI_CHAVRUSA_PROVIDER=demo`, `AI_CHAVRUSA_MONTHLY_CAP_USD=20`, `AI_CHAVRUSA_PRICE_IN_PER_MTOK=0.10`, `AI_CHAVRUSA_PRICE_OUT_PER_MTOK=0.50` and `AI_CHAVRUSA_ALLOWED_MEMBER_IDS=<your member id>`. No API key is needed and no network call is made. Answers are labelled "[Demo: no AI was used]", are built from the real catalogue sources, and go through the real consent, limits and cost ledger (cost is a tiny number, no money is spent). Demo refuses to start without the allow-list. Switch to real answers later by removing `AI_CHAVRUSA_PROVIDER` and adding the key.
