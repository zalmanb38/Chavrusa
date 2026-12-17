# AI Learning Chavrusa: copy needing approval before any screen is built

No user-facing text has been added to the site. The API returns codes only (`ok`, `refused: psak | self_harm | empty | too_long`, `no_sources`, `limited: member_hourly | member_daily | monthly_cap | no_consent | unavailable`, `error`). The chat screen, consent step, and privacy-policy addition each need exact wording in en/he/fr/es approved by Zalman first. Needed strings:

1. Label that it is an AI, not a rabbi (always visible).
2. First-use consent: what is sent (the question only), that it is not stored, not used for training, and goes to Anthropic.
3. One message per refusal code: ruling question ("ask your rabbi"), self-harm (support message), no sources found, daily or hourly limit reached, temporarily unavailable.
4. Citation list heading and the "withdraw consent" control.
5. Privacy policy paragraph and Terms line.
