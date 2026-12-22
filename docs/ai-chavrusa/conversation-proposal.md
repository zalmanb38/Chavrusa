# AI Chavrusa conversations: cost and privacy proposal

Prepared 22 December 2026 for Zalman's decision. Nothing here is switched on. It needs no paid provider, no database change and no spending to build and test with the free demo.

## Recommendation in short

1. **Keep the conversation only in the open page.** Refreshing, closing the tab or pressing "Start over" erases it. Chavrusa Link stores none of it.
2. **Start any approved pilot on Haiku 5.5** with the existing $20 monthly ceiling. An eight-reply conversation is estimated at under one cent. Compare it with Sonnet 5.6 in the evaluation before choosing for members.
3. **Limit conversations to 12 replies**, sending only the last 6 exchanges each time. This is what keeps cost predictable.
4. **Correct the privacy wording before any real provider is used.** Today it does not say that Anthropic itself normally keeps API inputs and outputs for up to 30 days.
5. **Do not build saved history now.** Revisit it only if members ask for it.

## What members would experience

One message box. A member can simply talk: "I'm new", "explain that more simply", "say it in Hebrew", "quiz me on it", "what should we learn next week?". The six modes become small optional shortcuts under the box. Level and chapter move out of the way and are picked up from the conversation.

| Goal | How it works |
|---|---|
| Follow-up questions | The last 6 exchanges go with each new message, and the sefarim already under discussion stay available. |
| Adapting to the learner | The AI uses what the member says about background, interests, goals and time in this conversation only. It may ask one short question at a time. No learner profile is stored. |
| Explain, simplify, translate, review, quiz | Any of these at any point, without changing a mode. A quiz asks one question, waits, then responds to the answer. |
| Reliable sources | Unchanged rule: only sources the server found can be cited, and one invented citation rejects the reply. Links always come from the Library, never from the AI. |
| Uncertainty | Each reply separates what the listed sources support from general knowledge, and says plainly when it is not sure or found nothing. |
| A human chavrusa | At natural points, such as after a plan or quiz, it suggests learning the piece with a chavrusa and offers a link to find one, or a question to bring to an existing one. Not in every reply. It never contacts members or sees their profiles. |

### A limit to know about
The Torah Library supplies titles, references and links, **not the text of the sefarim**. So the AI cannot reliably translate or explain a particular passage from memory. The proposal is that a member may paste a short passage (up to 1,500 characters) to have it translated, simplified or quizzed on, labelled as AI-written. Supplying the texts ourselves would be a later project that needs a licence review for each text.

### What happens today
Each question stands alone. In a test, "Can you explain that more simply?" searched the Library for those words, and "Quiz me on it" returned "not found".

## Privacy

| Option | What is kept | Benefit | Cost to privacy |
|---|---|---|---|
| **A. Open page only (recommended)** | Nothing. Erased on refresh or close | Matches today's promise that we do not save questions or answers | Members cannot return to a conversation |
| B. This browser tab | Kept in the tab until it closes, so it survives a refresh | More forgiving | Visible to someone else using the same open tab |
| C. Saved to the account | Stored in our database | Return on any device | New duties: retention, deletion, export, access control, sensitive content. Needs a migration and separate approval |

With option A:
- The page sends the recent exchanges with each message. The server uses them for that reply and discards them. They are not written to the database or to our logs.
- The server signs its own replies, so nobody can alter an earlier AI reply and send it back as if the AI had said it.
- The ruling and self-harm checks run on every message, not only the first. The AI is also told to refuse a ruling reached through follow-ups ("so may I do it?").
- We keep only what we keep now: consent, number of replies, token counts, cost and outcome.
- No name, email, profile or My Shelf list is sent. If a member picks a shelf item, only that sefer and reference are sent.

**What we do not control.** Anthropic's published policy (read 22 December 2026) says API inputs and outputs are deleted within 30 days by default, are not used for training by default, and may be kept up to 2 years if flagged for a policy violation, or as the law requires. A zero-retention agreement exists for some customers; I have not confirmed whether Chavrusa Link would qualify. A conversation also reveals more than one question does, which is why the wording should be corrected.

### Draft wording (English, for discussion only)
Nothing changes on the site until you approve the exact text in all four languages.

- **Now:** "Your question is sent to Anthropic, the company that provides the AI model. Your name and profile are not sent with it, so please do not include personal details in your question."
- **Proposed:** "Your messages in this conversation are sent to Anthropic, the company that provides the AI model. Your name and profile are not sent with them, so please do not include personal details. Anthropic normally deletes them within 30 days, but may keep them longer if required by law or if they are flagged for breaking its rules."
- **Now:** "Chavrusa Link does not save your questions or the answers, and does not use them to train AI. ..."
- **Proposed:** "Chavrusa Link does not save your conversation, and does not use it to train AI. It disappears when you close or refresh this page. We keep only your agreement, the number of messages, and their processing cost."

The matching privacy-policy paragraph would change too. Anyone who agreed to the earlier wording should be asked again.

## Cost

Prices from Anthropic's pricing page, read 22 December 2026: Haiku 5.5 is $0.10 per million input tokens and $0.50 per million output tokens; Sonnet 5.6 is $2 and $10.

| Conversation | Haiku 5.5 | $20 buys about | Sonnet 5.6 | $20 buys about |
|---|---|---|---|---|
| 1 reply | $0.0006 | 32,000 | $0.013 | 1,600 |
| 4 replies | $0.003 | 7,200 | $0.055 | 360 |
| 8 replies | $0.006 | 3,200 | $0.12 | 160 |
| 12 replies | $0.010 | 2,000 | $0.20 | 100 |

These are estimates, not measurements: about 2,250 input tokens of instructions and sources, 450 more per remembered exchange, and 800 output tokens per reply including the AI's thinking. Hebrew and pasted passages use more. Allow for twice these amounts until a pilot measures it.

### Spending controls
| Control | Today | Proposed |
|---|---|---|
| Monthly ceiling, fixed in code | $20 | Keep $20 |
| Replies per member | 10 an hour, 30 a day | 20 an hour, 40 a day (one conversation can use 12) |
| Replies per conversation | none | 12, then offer a fresh start |
| Remembered context | none | Last 6 exchanges, each shortened |
| Message length | 600 characters | 600, or 1,500 for a pasted passage |
| Reply length | 1,200 tokens | Keep |
| Reservation before every call | Yes | Keep. **Corrected now:** it could undercount Hebrew, so it now reserves the largest amount the text could possibly use |
| Provider account | none | Prepaid credit with automatic top-up off |

When the monthly ceiling is reached, the AI stops and the rest of the site is unaffected.

## Stages

| Stage | Work | Needs from you |
|---|---|---|
| 1 | Conversation in the open page, using the free demo: context, limits, signed replies, optional shortcuts | Approval of this proposal, then of the on-screen wording |
| 2 | Conversation tests: follow-ups, quiz, translation, uncertainty, rulings by follow-up, attempts to override the rules, all four languages | None |
| 3 | Private evaluation with a real provider, for you and your chosen reviewers | Separate approval of provider and spend, wording live, a Rav or experienced learner to score accuracy |
| 4 | Small member pilot, then a decision on wider release | Separate approval |

The demo can prove that context, limits, sources and privacy work. It cannot show how good real explanations are; only stage 3 can.

## Decisions needed
1. Option A: conversations exist only in the open page. **Recommended.**
2. The limits above: 12 replies per conversation, 20 an hour, 40 a day, $20 a month. **Recommended.**
3. Members may paste a short passage for translation or explanation, labelled as AI-written. **Recommended.**

## Sources
- Pricing: https://platform.claude.com/docs/en/about-claude/pricing
- Retention: https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data
- Training: https://privacy.claude.com/en/articles/7996868-is-my-data-used-for-model-training
