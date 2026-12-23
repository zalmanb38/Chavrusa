# Continuous development and automatic resumption (standing directive)

Recorded 23 Dec 2026 at Zalman's instruction ("PERMANENT OWNER DIRECTIVE — AUTONOMOUS DEVELOPMENT AND AUTOMATIC RESUMPTION"). This applies to every current and future Cloud/Local thread and worktree. It does not replace any approval boundary elsewhere in `AGENTS.md`, `AI_COLLABORATION.md` or `docs/STANDARDS.md` — it only says what to do between approvals.

## 1. Don't stop at one assignment

While authorized work remains in the shared continuation record (`/mnt/project-files/handoff/CONTINUATION.md`) or the master register (`/mnt/project-files/master-audit/REGISTER.md`), a thread that finishes its own assignment moves to the next highest-priority unblocked item instead of waiting to be told "continue." Resolve routine blockers independently; only interrupt Zalman for a consequential decision or a genuine blocker (see `docs/operations/AI_COLLABORATION.md` style boundaries and the register's "Restrictions in force").

## 2. Checkpoints, not silent stalls

When a thread is interrupted (context limit, weekly usage limit, service interruption), before stopping it must:
- leave finished work committed/pushed, not stranded locally;
- write or update its own entry in the continuation record with: current state, exact next action, and what it's blocked on;
- never claim a step is done ("merged", "applied", "verified") unless it actually completed.

## 3. What "automatic resumption" actually means here

Investigated 23 Dec 2026. Claude Code Cloud offers **scheduled tasks** (cron or one-shot) that wake a session — the same one or a fresh one — with a stored prompt. That is the only supported resumption primitive; there is no API to detect "capacity is now available" and no way to bypass a usage limit, so a scheduled wake during an active limit simply fails or queues like any other turn would. Concretely:
- A one-shot scheduled task can re-open a specific thread at a chosen time with "read CONTINUATION.md, resume the next action for <item>" — useful for *this* thread picking its own work back up after a known pause (e.g., a deploy hold lifting).
- A recurring scheduled task could do the same on an interval, but that is background monitoring and competes directly with the project's own credit-conservation instruction ("avoid unnecessary background monitoring and scheduled tasks", "max 3 simultaneous threads"). Treat a recurring autonomous-dev loop as something that needs Zalman's explicit sign-off per use, not a default — it is not "free" just because it is supported.
- There is no mechanism, here or in Local's own tooling, that detects weekly/5-hour usage-limit resets and fires on them; the closest supported substitute is a one-shot scheduled task timed to a known reset (e.g., "resume Wednesday 9:05 PM").

Local (the owner's own machine) has no scheduler of its own beyond whatever the owner sets up outside Claude Code; it is not addressed by this doc.

## 4. One shared continuation record, not a second register

`/mnt/project-files/handoff/CONTINUATION.md` is the single cross-thread status board (current priorities, active assignment owners, completed/pending/outstanding-validation, blockers, required approvals, exact next actions, latest verified release status). It is built from, and must stay reconciled with, `/mnt/project-files/master-audit/REGISTER.md` (the single source for item-level status) and `/mnt/project-files/handoff/CHATGPT-HANDOFF.md` (the ChatGPT-facing summary). Do not start a competing tracking file; update the existing one.

## 5. Authorization boundaries are unchanged

Nothing above authorizes a thread to: apply a DB migration, change auth/authz/RLS/privacy-sensitive code without the required independent review, run a destructive data operation, activate external communications or notification delivery, spend money, or publish to an app store. Those still need Zalman's separate explicit approval, exactly as `docs/STANDARDS.md`, `AI_COLLABORATION.md` and the register's "Restrictions in force" already state.
