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
