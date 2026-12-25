# Rabbinic endorsements (ENDORSEMENTS-01)

Registry: `src/content/endorsements/entries.ts` (typed, `src/lib/endorsements/types.ts`).
Components: `EndorsementHome` (homepage, `compact` or `editorial`), `EndorsementLetter` (page `/[locale]/endorsements`).

## Adding an endorsement
Append an `EndorsementEntry` to `ENDORSEMENTS`. Required: stable `id`, `name`, `language`, `excerpt`, `approval`, `order`.
Optional: `title`, `affiliation` (only if the endorser confirmed), `letter` (opening, paragraphs, closing, typed signature),
`original` link, `photo`, `translations`, `featured`. No migration, no new component.

## Rules the code enforces
- Shown only when `approval.status === "approved"` AND `approval.publicationPermission === true`.
- No published entry → homepage section renders nothing; `/endorsements` returns 404. No placeholders.
- The reader's language is shown only if an entry has a `translations[locale]` with `reviewedBy` and `authorized: true`;
  otherwise the original is shown unchanged, marked `lang`/`dir`, with an "original language" note.
- Typed signature only; photographs only when supplied and approved.
- This repository is public: do NOT commit a letter before permission is recorded. Local design review uses
  `ENDORSEMENTS_PREVIEW_FILE=<json outside git>` (ignored on Vercel; `/.endorsements-preview/` is gitignored).
- Preview-only: `?endorsement=editorial` shows the second homepage concept when the preview file is set.

Not yet wired (add when a first entry is published): sitemap entry, footer/nav link, structured data.
