# library-duplicate-destinations.patch

Closes a gap in `validateProjection`: it rejected repeated IDs but accepted two records with the same destination.

- `src/lib/library/validate.ts`: a new `destinationKey` compares addresses after ignoring `www`/`beta`/`m` hosts, a trailing slash, the fragment, tracking parameters and the descriptive part of a Chabad.org address. Two records with one destination now give `resource X: same destination as Y`.
- `scripts/test-library.mjs`: one new test.

Made against main `3fb2be9`; `git apply --check` passes on `ee17ea3`. Type check clean. Library tests: 254 passed, 0 failed, 27 skipped (they need the private projection). On the catalogue of 7,358 resources, with and without batches 07-r2 and 08, the rule reports nothing.

**Not live until it is merged.** Please apply it with your next integration commit, so that it does not cause a separate Preview:

```
git show origin/handoff/research:patches/library-duplicate-destinations.patch | git apply --index
```

Then run the library tests with the private projection, because 27 of them could not run here.

`tools/check-duplicates.mjs` makes the same comparison without the application code. Every delivery is checked with it from now on.

# library-duplicate-addresses-2.patch

For `release-next` at `061d8af`. It adds to your `canonicalUrl` guard, which replaces the patch above.

Seven re-spelled addresses were tried against the guard. It caught `www` and `utm_`, and missed five: different words after a Chabad.org article number, no words after it, a `beta` host, an `m` host, and Apple's `uo` parameter. With this patch all seven are caught, and the catalogue of 7,387 resources still gives 0 errors.

- `src/lib/library/validate.ts`: `canonicalUrl` only.
- `scripts/test-library-duplicates.mjs`: more cases in the first test.

Type check clean. Library tests: 255 passed, 0 failed, 27 skipped (they need the private projection). **Not live until it is merged.**

```
git show origin/handoff/research:patches/library-duplicate-addresses-2.patch | git apply --index
```
