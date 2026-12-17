# AI Learning Chavrusa (key-free build, flag OFF)

Spec: P8 section 7 (project files) and cross-cutting rules in P8 section 0.
- Code: `src/lib/ai-chavrusa/*`, route `src/app/api/ai-chavrusa/route.ts`. Off unless `AI_CHAVRUSA_ENABLED=true` plus key, model, monthly cap and both prices; off means 404 before the session or library is read.
- Grounding: only Torah Library catalogue metadata (titles, references, links). No publisher text is read, stored, indexed or sent. The server picks sources and resolves links; the model may only cite ids it was given, and an invented id voids the answer.
- Privacy: no question or answer is stored or logged. Database holds consent plus counts and cost only (`supabase/migrations/0065_ai_chavrusa.sql`, cascades on account deletion, RLS: own rows only).
- Screen: `/[locale]/ai-chavrusa` (consent, question, cited sources, withdraw), copy in `messages/*.json` (`AiChavrusa`). The page, menu link and privacy/terms lines appear only while the feature is fully configured.
- Still needed before turning on: database backup, then apply 0065; API key and budget (`recommendation.md`); a live-model evaluation and red-team run.
- Tests: `node --test "scripts/test-ai-chavrusa*.mjs"` (no network). SQL: `docs/ai-chavrusa/sql-checks.sql` against a throwaway Postgres after applying 0065.
