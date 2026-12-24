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

**Standing rule (Zalman, 23 Dec 2026):** when a thread stops because it hit a usage limit, it does not just wait to be told to continue — it resumes automatically once the limit lifts. Two supported mechanisms cover this and should both be used together, not just one:
- The harness itself resumes an interrupted turn once capacity is available, for the same session, without a new scheduled task.
- Whenever a limit's reset time is known (a 5-hour window or the weekly reset both post a stated reset time), schedule a one-shot wake at that exact time rather than polling for it — this is what the demonstration scheduled task in this thread does. Do not create a recurring/polling schedule to "check" whether the limit lifted; schedule the single wake at the known time instead.

**Local, verified 24 Dec:** the Claude desktop app itself restarted the same Local session after usage limits (five times on 22-23 Dec; the session log marks those messages as sent by the app, not typed). It needs the app open and only continues a session that the limit interrupted. So Local does not use a separate scheduled task.

Cross-agent claims: private repo `zalmanb38/chavrusa-coordination` (`claims/<TASK-ID>.json`, see its PROTOCOL.md). Local can read and push files there but cannot reach its Issues (no `gh`).

## 3a. Why a thread goes idle despite outstanding work, and what to do before stopping

Investigated again 24 Dec 2026, after Zalman reported threads sitting idle with real work still open. Root cause: **a recorded assignment is not an executing agent.** Filing a register row, a `CONTINUATION.md` line, or a coordination-repo issue only describes work — nothing then goes and does it unless one of these actually happens:
- a person writes in the thread,
- a subscribed PR gets a review/CI/merge event (`subscribe_pr_activity` — genuinely push-based, no polling, but only covers PRs that thread opened or was asked to watch),
- a scheduled task that thread itself created earlier fires.

There is no fourth mechanism. In particular: **there is no GitHub-triggered workflow that wakes an arbitrary Claude session on a new issue, comment, or label in the coordination repo** — Issues have no push-subscription equivalent here (see the coordination repo's `PROTOCOL.md` §3). There is no persistent background loop or daemon separate from a session's own scheduled tasks. A thread cannot schedule a wake inside a *different* thread's session from the outside; each thread has to set up its own before it stops.

**So the fix is procedural, not a new capability:** before a Cloud thread ends a turn with nothing further for a human to do (not blocked, not waiting on review, just "nothing left right now"), it should schedule its own next check-in instead of simply going idle — a one-shot wake, not a recurring poll, with a back-off: if that check-in finds nothing newly unblocked, schedule the next one further out (e.g. a few hours, then same-day-later, then next morning), capped at a small number of consecutive empty check-ins (e.g. 3) before it stops scheduling and genuinely goes idle until a human or a PR event wakes it. This keeps "no aggressive polling" while closing the real gap: work appearing after a thread's last active turn (a new register item, a coordination-repo issue, another thread's finished dependency) that nothing currently notices.

This cannot be retrofitted into threads that are already idle from outside — each thread (or whoever re-opens it) has to apply this when it next runs. It is written here so every new and resumed thread picks it up.

## 4. One shared continuation record, not a second register

`/mnt/project-files/handoff/CONTINUATION.md` is the single cross-thread status board (current priorities, active assignment owners, completed/pending/outstanding-validation, blockers, required approvals, exact next actions, latest verified release status). It is built from, and must stay reconciled with, `/mnt/project-files/master-audit/REGISTER.md` (the single source for item-level status) and `/mnt/project-files/handoff/CHATGPT-HANDOFF.md` (the ChatGPT-facing summary). Do not start a competing tracking file; update the existing one.

## 5. Authorization boundaries are unchanged

Nothing above authorizes a thread to: apply a DB migration, change auth/authz/RLS/privacy-sensitive code without the required independent review, run a destructive data operation, activate external communications or notification delivery, spend money, or publish to an app store. Those still need Zalman's separate explicit approval, exactly as `docs/STANDARDS.md`, `AI_COLLABORATION.md` and the register's "Restrictions in force" already state.
