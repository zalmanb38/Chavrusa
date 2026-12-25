# Migrations 0084 (push_subscriptions) and 0085 (channel_bindings): review notes

DRAFT, NOT APPLIED. Applying needs Zalman's explicit approval and a separate security review (Opus/High); Local runs it. Numbers re-checked on main/release-next/open PRs on 23 Dec 2026 (0082 reminders and 0083 subject keys reserved).

## Threat model and how the drafts answer it
| Risk | Control | Test |
|---|---|---|
| Member registers a device token on someone else's account | insert policy `user_id = auth.uid()`; column grants block changing user_id/endpoint | push tests 3, 5 |
| Member or admin reads another member's tokens | owner-only select; no admin policy; web secrets not selectable even by owner | push test 4 |
| Token flood / fan-out cost | max 10 active devices per member (trigger), unique token | push test 7 |
| Plain-http or malformed web endpoint | check constraint `https://` + keys required; native tokens carry no keys | push test 6 |
| Lock screen leaks private details | `show_details` defaults false (generic wording); member must opt in | push test 2 |
| Member self-verifies a phone binding (account takeover of a number) | no insert/update grant on bindings; verification only through service role code | bindings test 9 |
| Code hash read by member | select grant excludes code_hash, attempts, code_expires_at | bindings test 10 |
| Shared phone acting for two accounts | unique active verified (channel, address) | test 11 |
| Recycled number reaches a previous owner's account | reconfirm_after, revoke reasons (`number_reassigned`, `stop_reply`, `bounced`); STOP revokes; server job to re-confirm every 180 days | test 11 (re-bind after revoke) |
| Binding without consent | `verified_at` requires `opted_in_at` | test 12 |
| Verification-code spam | max 3 pending per hour per member; attempts cap 10; server rate limits per number | test 14 |
| Account deletion leaves personal data | cascade on both tables; events keep only a number hash with user_id set null | tests 8, 15 |
| Rollback | docs/operations/rollbacks/0084-0085-rollback.sql, tested | test 16 |

## Known gaps for the reviewer / app code (not in SQL)
1. Code generation and checking, per-number and per-IP rate limits, and expiry (1 hour) must be in the server route; the table only stores the hash and expiry.
2. address_hash for events must be salted/peppered server-side (HMAC with a secret in Vercel); a plain hash of a phone number is guessable.
3. Retention period of channel_binding_events (consent evidence) is a legal question (compliance checklist section G).
4. Push sender must delete or revoke tokens that APNs/FCM/web push report invalid (410/404).
5. Delivery must respect the member's channel preference, quiet hours, Shabbos/yom tov and the 18+/suspension checks; and never include names or subjects unless `show_details` is true.
6. Admin tools must not display tokens or full bound numbers.
7. `profiles.phone` privacy (0054 series) is separate; bindings use their own E.164 column, never exposed to other members.

## Independent review round (23 Dec 2026) and fixes (this revision)
Two independent reviews (/mnt/project-files/migration-review-artifacts/review-0082-0084-0085.md). All findings fixed in SQL where SQL can enforce them; 21 DB tests pass on a throwaway Postgres (still NOT applied).
| Finding | Fix |
|---|---|
| H1 SSRF: any https push endpoint | CHECK allow-list of real push services (FCM, Mozilla, Apple, Windows), no userinfo/port/localhost/IPs; tested with 9 hostile URLs. **Sender still must** resolve DNS, refuse private ranges, and not follow redirects (code, not SQL). |
| M1 recycled number acts for old owner | `find_active_binding()` is the only lookup and requires verified, not revoked, not opted out, `reconfirm_after > now()` (default 90 days); `verify_channel_binding()` takes the number over from the old owner with a `revoked`/`number_reassigned` event. Code should also demand fresh proof before state-changing commands when `last_confirmed_at` is over 30 days old. |
| M2 member deletes own binding (erases STOP) | DELETE grant and policy removed; unlink only via `unlink_channel_binding()` which writes the event first. Tested. |
| M3 token conflict reveals endpoint; old owner keeps alerts | Members cannot insert; `register_push_device()` (service role) re-keys a device that changes hands (also revoked rows), resets details to generic, returns a neutral id. Tested. |
| second review: admin_safety revocation deletable | members cannot delete bindings at all. |
| second review: per-number code throttle | `request_binding_code()`: 3 codes per number per hour for everyone, advisory-locked. Tested. |
| second review: racy 10-device cap | advisory lock per member in the trigger; 30 parallel registrations leave exactly 10. Tested. Same lock for pending bindings. |
| second review: events keep free text / unkeyed hash | `detail` limited to a fixed vocabulary regex (no numbers/text); hash must be HMAC with a server pepper (code); retention function `purge_channel_binding_events()` (default 730 days, legal to confirm). |
| L4 code_hash/pepper | cleared on verify; HMAC documented. L5 attempts: server locks at 5. L7 created_at/last_seen_at: members cannot insert/set. L8 locks: done. L10 header test path: fixed. L11 SMS opt-out sync: documented requirement in header (code). Retention purge for push devices added. |
| L1-L3, M4-M6 (0082) | belong to PR #242, not this PR. |

## Decision (Zalman, 23 Dec 2026): Option A, one verified number per member
Shared household numbers are a later consideration. The schema already enforces one active verified owner per channel + address. How each required flow maps to the drafts:

| Flow | Design |
|---|---|
| Secure number replacement | New number goes through `request_binding_code` + `verify_channel_binding` (consent required). Old binding is revoked by `unlink_channel_binding` (event written first). A member has at most one active verified binding per channel; replacing never leaves two live. Sender app code: a replacement requires a signed-in session (fresh proof), never an SMS command alone. |
| Consent withdrawal | STOP/opt-out revokes the binding for that channel and sets the existing SMS opt-out; a later START only re-enables sending after a new in-app confirmation. Withdrawal events are never deleted by members. |
| Recycled-number protection | `reconfirm_after` (90 days) + `find_active_binding` ignores stale bindings; a new owner proving control takes the number over, with `revoked` / `number_reassigned` events; the former owner is told by email/in-app (app code). |
| Account recovery | A member who loses the phone signs in on the website (email/Google), unlinks the old number and links a new one. Phone alone never recovers or changes an account; state-changing commands need fresh proof when last_confirmed_at is over 30 days old. |

Migration numbering: 0086 is now taken by the urgent profile_age_ranges security fix. 0084 and 0085 remain unapplied; renumber at apply time if main moves (check main for the next free number; the AI Chavrusa migration must also be renumbered).
