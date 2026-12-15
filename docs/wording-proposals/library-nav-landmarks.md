# Wording proposal: accessible names for the Gemara page navigation landmarks

Status: **awaiting Zalman's approval.** Nothing below is in `messages/*.json` or the Library copy yet.

Problem: on `/library/subject/gemara` the Talmud selector (Bavli / Yerushalmi) and the Seder navigation are both
`<nav aria-label="Gemara">`, so a screen-reader landmark list shows two identical names.

These are aria-labels (not visible text). Proposed keys in the `Library` namespace:

| Key | en | he | fr | es |
|---|---|---|---|---|
| `talmudNav` (the Bavli / Yerushalmi selector) | Choose a Talmud | בחירת תלמוד | Choisir un Talmud | Elegir un Talmud |
| `collectionsNav` (the Seder / collection chips) | Browse by Seder or collection | עיון לפי סדר או אוסף | Parcourir par Seder ou par collection | Explorar por Seder o colección |

Please approve or edit each of the 8 strings.

## What ships before approval

The code reads the keys only when they exist (`t.has`). Until then it uses existing, already approved copy:

- Talmud selector: the subject name, exactly as today.
- Seder navigation: when the Talmud selector is also on the page, the existing `subjectsH` string ("Explore by Sefer or Subject" and its he/fr/es forms); on every other subject page, the subject name, exactly as today.

The two names are distinct in all four locales either way. `collectionsNav` also applies to the other subject pages that have a collection navigation (Mishnah, Chumash and so on) once added, so its wording is generic on purpose.
