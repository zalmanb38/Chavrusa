# Torah Library layout rules

## Permanent rule: Torah content is ordered right to left in every language

Subjects, Sefarim, Chumash / Nevi'im / Kesuvim, Sedarim, Rambam's Sefarim and Hilchos, Perakim, Dafim, Simanim, Parshiyos and
every other canonically ordered run of Torah content read **right to left, first item on the right**, in English, French,
Spanish and Hebrew alike. Tanach is the rightmost subject; Bereishis is the rightmost Chumash.

Resource card collections (Main Text, Meforshim, Targumim, Additional Learning) also flow right to left, English-only cards included; the text inside each card keeps its own direction.

Everything else follows the page: text, controls, forms and resource rows read left to right in English, French and Spanish, and
right to left in Hebrew. The whole Hebrew interface is right to left.

### How it is implemented (do not work around it)

* One constant, `TORAH_ORDER_DIR` (`src/lib/library/direction.ts`), is put as an explicit `dir` on the container of every
  canonically ordered sequence. `pageDir(locale)` is for page text and controls.
* The value is explicit, never a conditional on the locale, so it is identical in Hebrew: nothing is reversed twice.
* Document order equals the canonical order, so keyboard focus and screen readers follow the displayed sequence.
* Cards inside a sequence keep the page direction for their own text.
* A new canonical list must use `TORAH_ORDER_DIR`. `scripts/test-library-order.mjs` fails if an existing one is changed back.

## Other Library rules (summary)

* Arch-shaped subject and Sefer cards, five per row on wide desktops, three on tablets, two on phones.
* Resource rows are compact; a Sefer page shows at most 20 resources per list with "Show more". Large sectioned works
  (Mishneh Torah) are navigated Sefer, Hilchos, Perek; every resource stays reachable (`scripts/test-library-hierarchy.mjs`).
* Link-only curated catalogue: no external texts are imported or embedded.
