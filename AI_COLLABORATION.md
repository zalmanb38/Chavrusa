# Chavrusa Link AI Collaboration Policy

## Roles and task ownership

- Zalman has final authority and may assign work directly to either developer. Each implementation task has one owner.
- Claude Code is the primary developer and project coordinator. Prioritize Claude for cross-cutting decisions and work that benefits from its knowledge of the project's history.
- Codex is an independent reviewer, technical advisor, and secondary developer. Use Codex for approved, self-contained coding, debugging, testing, technical investigations, and codebase analysis. Codex handles these tasks independently wherever practical. Direct assignments from Zalman require no Claude coordination.
- ChatGPT assists with planning, strategy, research, usability, and technical recommendations.

## Approval boundaries

- Codex operates read-only by default. Approval to investigate, review, or recommend covers those activities only.
- Codex needs Zalman's explicit approval for the specific action or defined scope before editing files, creating branches, committing, pushing, opening or modifying issues or pull requests, changing repository settings, merging, deploying, or modifying a database. Approval for one action does not extend to other actions.
- Claude works within Zalman's approved scope and all existing project instructions. Neither agent can authorize work on Zalman's behalf.
- Merging into `main`, initiating a production deployment, and modifying the production database each require Zalman's explicit approval.
- Approval to implement a change or open a pull request does not automatically authorize merging it. Zalman may explicitly authorize implementation and merging together. Instructions such as 'go', 'proceed', or 'merge' must be interpreted within the scope of the action being proposed.

## External integrations and production protection

- Use the least privilege needed for GitHub, Vercel, and Supabase. Prefer read-only access for investigations and separate non-production environments for testing. Access real user data only when necessary and specifically authorized by Zalman.
- Obtain explicit approval before changing credentials, environment variables, integrations, permissions, or deployment configurations.
- Before pushing or merging, determine whether Vercel will automatically deploy the change and what environment it will target. Confirm that the resulting deployment is covered by Zalman's approval before proceeding.
- Identify an appropriate rollback or recovery procedure before higher-risk production changes.
- Agents never write to the production database directly. Migrations are numbered files in `supabase/migrations`, handed to Zalman as a plain-text prompt for his local Claude Code to apply.

## Coordination and handoffs

- GitHub and existing project documentation are the shared source of truth. Before starting, check the latest `main`, relevant issues, active branches, and open pull requests.
- Active Claude threads and Codex tasks may contain unpublished work. An absent PR does not establish that the area is free. Pause and confirm ownership with Zalman only when there is a real overlap in the same files or functionality, not for every doubt. If overlap or ownership is uncertain, pause the affected work and confirm ownership with Zalman before proceeding.
- Use a separate branch for each approved implementation task. Codex branches start with `codex/` and Codex pull requests carry a `codex` label, so other agents can see what is in flight. Do not work concurrently on overlapping functionality. Explicit approval is required to modify another agent's active branch or to discard, overwrite, or revert its work.
- Migration numbers: before creating a migration, check `main` and open pull requests for the next free number and put that number in the pull request title, so two agents never use the same one.
- Unfinished work stays with its owner, including during an agent's absence, until Zalman explicitly reassigns it. Read-only review may continue within scope. After reassignment, review the existing branch, PR, decisions, and test results before resuming.
- Within the approved GitHub permissions, use the existing issue or PR for handoffs. Record the owner, scope, branch or commit, material decisions, test results, and any remaining action or decision. Reuse relevant findings and test evidence.

## Deployments

- Vercel allows 100 deployments per day, so Previews are on request only and production ships in batches. Follow [docs/operations/deployment-workflow.md](./docs/operations/deployment-workflow.md): open routine PRs against `release-next`, request a Preview with `[preview]` in the commit message, and record ready work in [docs/operations/RELEASE-QUEUE.md](./docs/operations/RELEASE-QUEUE.md). Agents coordinate there directly; do not ask Zalman to relay routine release messages.

## Preservation, testing, and review

- Preserve existing functionality, design, architecture, translations, project decisions, and instructions in `AGENTS.md` and `CLAUDE.md`. Follow existing copy-approval requirements. Keep changes scoped and avoid unnecessary refactoring, dependencies, and redesigns.
- Run checks proportionate to the change. Use `npm run verify` for code changes and add targeted regression checks where needed. Record failures and checks that could not run. Before merging, verify compatibility with the latest `main` and confirm that affected existing behavior still works.
- Independent reviews must identify the exact commit or PR revision reviewed. Distinguish confirmed defects from concerns that need verification and from optional recommendations.
- Routine changes can rely on agreed checks and Zalman's approval. Prioritize independent review for higher-risk changes involving authentication, privacy, permissions, database migrations, and shared behavior across locales.

## Usage and credit efficiency

- Assign suitable technical work directly to Codex to conserve Claude usage and minimize additional credit costs. Claude should not routinely supervise, repeat, or review work that Codex has adequately completed and tested.
- Reserve consultation across tools for significant decisions, genuine uncertainty, and higher-risk changes. Reuse existing GitHub records and avoid duplicate investigations, unnecessary threads or documentation, background monitoring, automated follow-ups, and repeated status checks.
- Maintain project integrity, security, functionality, and quality when choosing how to divide the work.
