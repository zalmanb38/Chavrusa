# Environments and databases

Production and Preview deployments use separate Supabase projects. Nothing here is a secret; the values live only in Vercel.

| Vercel environment | Supabase project | Purpose |
|---|---|---|
| Production | `pjlzngbaroswqgcvynro` | The live site, chavrusalink.com |
| Preview | `tjnwhabmbahderazercv` (`chavrusa-preview`) | Testing, synthetic members only |

Each of `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` has one Production-only entry and one Preview-only entry in Vercel (set by hand on 22 Dec 2026).

Rules:
- Preview data is fictional (`synthetic<N>@example.invalid`). Cleanup, when testing ends: `delete from auth.users where email like '%@example.invalid';` on the preview project only.
- Do not set notification, digest, welcome-email or SMS variables for Preview.
- Preview migrations stop at 0074 until Zalman approves otherwise. Production migrations are applied only on his approval.
- Do not point a Preview deployment at the production project, and do not copy production data into the preview project.
