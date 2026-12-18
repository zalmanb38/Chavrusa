# AI Learning Chavrusa: provider, model, cost and setup (for Zalman)

Status: recommendation only. No key is set, nothing is spent, the feature is OFF.
Prices are Anthropic's published API rates as cached 2026-11-03; confirm on the Console pricing page before relying on them.

## Recommendation
- **Provider: Anthropic (Claude API), called directly from the server.** It is the provider already supported by the code, and API inputs are not used to train models under Anthropic's commercial terms (confirm when you read the terms; the privacy policy must say the question goes to Anthropic).
- **Model: `claude-haiku-5-5`** to start. The job is narrow: point to catalogue entries, cite them, offer review questions. The answer is built only from titles, references and links the server supplies, and every citation is checked by the server, so a small model is enough. Move to `claude-sonnet-5-5` only if the approved evaluation set shows Haiku's Hebrew or review questions are not good enough (about 20x the cost).
- **Effort: low** (default in the code). Thinking tokens bill as output, so low effort keeps the cost small.

## Price per million tokens
| Model | Input | Output |
|---|---|---|
| Haiku 5.5 `claude-haiku-5-5` | $0.10 | $0.50 |
| Sonnet 5.5 `claude-sonnet-5-5` | $2.00 | $10.00 |
| Opus 5.5 `claude-opus-5-5` | $4.00 | $20.00 |

## Estimated monthly cost
Assumption for one question: about 1,200 input tokens (instructions, up to 12 catalogue lines, the question; Hebrew uses more tokens) and about 800 output tokens (answer plus low-effort thinking). That is about **$0.0005 on Haiku, $0.0104 on Sonnet, $0.0208 on Opus** per question. Caching is not worth setting up at this size.

| Usage level | Questions / month | Haiku 5.5 | Sonnet 5.5 | Opus 5.5 |
|---|---|---|---|---|
| Pilot: 100 members x 10 | 1,000 | about $0.50 | about $10 | about $21 |
| Growing: 500 members x 20 | 10,000 | about $5 | about $104 | about $208 |
| Busy: 2,000 members x 30 | 60,000 | about $30 | about $624 | about $1,248 |

These are estimates; real usage may vary by about 2x either way. Questions the app refuses (rulings, self-harm) or cannot ground in the catalogue cost nothing.

## Spending controls (built into the code; each must be set to turn the feature on)
1. **Hard monthly cap** `AI_CHAVRUSA_MONTHLY_CAP_USD`: the worst-case cost of each call is reserved in the database before the call, so concurrent calls cannot go past the cap. No cap set means the feature stays off. Suggested start: **$20**.
2. **Per-member limits**: 10 per hour and 30 per day by default (`AI_CHAVRUSA_MEMBER_HOURLY`, `_DAILY`).
3. **Token limits**: questions capped at 600 characters; output capped at 1,200 tokens (`AI_CHAVRUSA_MAX_OUTPUT_TOKENS`, max 2,500).
4. **Opt-in per member** (consent row in the database); a refused or source-less question never reaches the provider.
5. **Second layer outside the app (recommended):** in the Anthropic Console create a separate workspace for Chavrusa, use prepaid credits with auto-reload off, and set a workspace spend limit if your account offers it.

## Setup steps (you do these; I never set keys)
1. Create or sign in to a Claude Console account (console.anthropic.com, separate from claude.ai) and add a small prepaid credit (for example $20).
2. Create a workspace named for Chavrusa, then create an API key in that workspace. Copy it once.
3. Read the four-language wording (`messages/*.json`, `AiChavrusa`); it is in place and appears only once the feature is on.
4. Have your local Claude Code apply the database SQL (`supabase/migrations/0065_ai_chavrusa.sql`) as the next numbered migration; I will give you the paste prompt and number when you say go.
5. In Vercel (Production) add: `ANTHROPIC_API_KEY`, `AI_CHAVRUSA_MODEL=claude-haiku-5-5`, `AI_CHAVRUSA_MONTHLY_CAP_USD=20`, `AI_CHAVRUSA_PRICE_IN_PER_MTOK=0.10`, `AI_CHAVRUSA_PRICE_OUT_PER_MTOK=0.50`. Set `AI_CHAVRUSA_ENABLED=true` last. Redeploy.
6. To stop instantly: set `AI_CHAVRUSA_ENABLED` to anything else and redeploy; the route answers 404.

## Update 2026-12-18: provider comparison and activation checklist

Prices below come from third-party price guides found by web search (Finout, verified by them 2026-10-20; others for OpenAI). They are NOT from the vendors' own pages: confirm both before setting the price variables.

| Option | Input / output per MTok | Note |
|---|---|---|
| Anthropic Haiku 5.5 | $0.10 / $0.50 | Recommended start. Already built in. |
| Anthropic Sonnet 5.5 | $2 / $10 | Fallback if the evaluation shows weak Hebrew or review questions. |
| OpenAI GPT-6 Luna (smallest tier) | $0.10 / $0.50 | Same price as Haiku 5.5; no adapter exists, so choosing it means a small code change. |
| OpenAI GPT-6.1 Terra (mid tier) | $1 / $5 | About 10x Haiku. |

Neither vendor publishes a Torah or Hebrew accuracy score, so the choice cannot be settled on paper. The model only points to catalogue entries and writes review questions, and the server checks every citation, so the cheapest tier is a sound start. Before turning it on, run the evaluation set (20 questions per language in English, Hebrew, French and Spanish: finding a daf, a plan, an orientation, review questions, plus rulings and injection attempts) and read the answers. If Hebrew or review quality is weak, switch only `AI_CHAVRUSA_MODEL` and the two prices to Sonnet 5.5.

**Recommendation:** Anthropic, `claude-haiku-5-5`, effort low, monthly cap $20 (about 40,000 questions at estimated cost; the cap also bounds any mistake), member limits 10/hour and 30/day.

### What the assistant can do now (server side)
- Four modes chosen by the server (member text cannot change them): `find`, `plan` (3 to 6 step learning path), `explain` (orientation to a sefer or topic), `review` (3 to 6 questions to discuss with the chavrusa).
- Three levels: beginner, intermediate, advanced.
- Optional scope: a library `workId` (validated against the catalogue and always retrieved first) and a short free-text reference such as "Perek 2" or "2a", fenced as untrusted.
- Source versus AI: `answer` may state only what the catalogue shows and every statement cites a server-resolved source; `background` (explain/plan, at most 3 sentences) and `questions` (review only) are AI-written and uncited, so the screen must label them as AI-written. Any invented citation voids the whole answer. URLs are stripped from all text.
- Request body: `{question, locale, mode, level, scope: {workId, reference}}`.

### Exact activation steps (Zalman only)
1. Back up the database, then have your local Claude Code apply `supabase/migrations/0065_ai_chavrusa.sql` (check it is not already applied; if it is, skip). 
2. Console.anthropic.com: new workspace "Chavrusa", prepaid credit $20, auto-reload off, create a key.
3. Vercel, Production, add: `ANTHROPIC_API_KEY`, `AI_CHAVRUSA_MODEL=claude-haiku-5-5`, `AI_CHAVRUSA_MONTHLY_CAP_USD=20`, `AI_CHAVRUSA_PRICE_IN_PER_MTOK=0.10`, `AI_CHAVRUSA_PRICE_OUT_PER_MTOK=0.50`.
4. Run the evaluation set in a Preview deployment first (same variables plus the flag).
5. Add `AI_CHAVRUSA_ENABLED=true` last and redeploy. To stop: remove or change it and redeploy (the route answers 404).

### Pre-activation verification (2026-12-18)
- **$20 ceiling, all members, concurrent and in-flight:** `HARD_CEILING_USD = 20` in code (env can only lower it). The database function `ai_chavrusa_reserve` takes one global advisory lock, then adds every row of the month (reserved and unsettled included, at its worst-case estimate) before allowing a new call; an unsettled or crashed call keeps its full reservation. Verified on a throwaway Postgres: `sql-checks.sql` passes, and `concurrency-check.sh` fires 40 simultaneous members against a 10,000 micro-USD cap: exactly 10 granted, ledger total exactly the cap. Note the real Anthropic Console prepaid balance is the second, outside layer.
- **Links never fabricated:** the model sees only server-chosen catalogue entries with ids; it may only return those ids; one unknown id voids the whole answer; URLs in model text are stripped; the screen links only `/library/...` paths or `https://` catalogue URLs.
- **AI vs sources:** the answer, background and review questions are labelled as AI-written; only "Sources from the Torah Library" holds verified links; the model's `background` is uncited and kept separate.
- **Not a Rav:** the page always shows "This is an AI study aid, not a rabbi ... ask your rabbi"; the prompt forbids rulings and impersonating a rabbi or the Rebbe; rulings and self-harm questions are refused before any provider call.
- **Layout:** previews in four languages, desktop and mobile, Hebrew RTL and dark mode in `/mnt/project-files/ai-chavrusa/learning-screen-previews/`.
- **Privacy:** the question and reference are sent to Anthropic with the language and level only (no name, no profile, no email); nothing is stored except consent, counts and cost; privacy and terms lines appear only while the feature is on.

### Model id and API behaviour for `claude-haiku-5-5` (checked 2026-12-18)
Anthropic's own pages were not reachable from this environment (host not on the allowed list). The Anthropic API reference bundled with Claude Code lists `claude-haiku-5-5` at $0.10 input / $0.50 output per million tokens for prompts up to 100K tokens ($0.50 / $2.50 above), 1M context. Its listing is dated 2026-11-03, so confirm on the Console pricing page at setup. Behaviour that matters here: thinking is adaptive and on by default and counts toward `max_tokens` (we cap output at 1,200 and send effort `low`); non-default sampling parameters (temperature and so on) are rejected, and we send none; no assistant prefill, and we send none; a safety refusal arrives as `stop_reason: "refusal"` with no text, which our provider treats as an error and keeps the reservation (fails closed).
