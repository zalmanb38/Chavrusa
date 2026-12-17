# AI Learning Chavrusa (key-free build, flag OFF)

Spec: P8 section 7 (project files) and cross-cutting rules in P8 section 0.
- Code: `src/lib/ai-chavrusa/*`, route `src/app/api/ai-chavrusa/route.ts`. Off unless `AI_CHAVRUSA_ENABLED=true` plus key, model, monthly cap and both prices; off means 404 before the session or library is read.
- Grounding: only Torah Library catalogue metadata (titles, references, links). No publisher text is read, stored, indexed or sent. The server picks sources and resolves links; the model may only cite ids it was given, and an invented id voids the answer.
- Privacy: no question or answer is stored or logged. Database holds consent plus counts and cost only (`ai_chavrusa_proposed.sql`, cascades on account deletion, RLS: own rows only).
- Not done (needs approval): chat screen and all copy (`copy-for-approval.md`), consent screen, migration number and application, API key and spend (`recommendation.md`), approved evaluation set and red-team before launch.
- Tests: `node --test scripts/test-ai-chavrusa.mjs` (no network). SQL: `docs/ai-chavrusa/sql-checks.sql` against a throwaway Postgres after applying the SQL (passed 2026-12-17).
