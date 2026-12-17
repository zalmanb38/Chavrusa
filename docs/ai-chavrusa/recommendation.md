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
