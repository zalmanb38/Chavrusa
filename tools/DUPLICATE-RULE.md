# One rule for duplicate addresses

The rule is `canonicalUrl` in `src/lib/library/validate.ts`. Every other check must give the same answer: `tools/check-duplicates.mjs` here, and Cloud's `apply_batch.py`. Change `canonicalUrl` first, then the others. The cases below are in `tools/duplicate-cases.json`, so any of them can be tested.

**The same resource**, so the second one is rejected:
- a `www`, `beta` or `m` host, `http` or `https`, a trailing slash, a `#` fragment
- percent-encoded or plain letters, and any order of the parameters
- tracking parameters: `utm_*`, `fbclid`, `gclid`, `si`, `uo`, `feature`
- different words after a Chabad.org article number

**Different resources**, always kept apart:
- editions: two HebrewBooks numbers, two PDF files, the English and Hebrew versions of a page
- chapters: two article numbers, two sections of a path
- lessons: two YouTube videos (`v`), two playlists (`list`), a video alone and the same video in a playlist, two Apple episodes (`i`), a show and one of its episodes
- capital and small letters in an ID or path

One page that serves two Sefarim is one record with two associations, not two records. Never add a parameter to the ignored list without checking that no provider uses it to choose an edition, chapter or lesson.
