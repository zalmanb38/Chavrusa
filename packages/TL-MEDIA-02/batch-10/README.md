# TL-MEDIA-02, batch 10: Rebbe Rashab by year, original farbrengens, and corrections

Built on release-next 5134480, after your batch 09 receipt. 13 new records and 18 corrections. No new works.

## 1. New records

`TL-MEDIA-02-10-fragment.json`: TMP-M10-0001 to TMP-M10-0013, orders 99001 to 99013.

- **Sefer Hamaamarim — Rebbe Rashab (W0968):** Inside Chassidus series for 5643, 5657, 5659, 5660, 5661, 5662 and 5668, and the ChassidusHub index of volumes. The year is in `referenceLabel`; please show them in year order. This is more than the usual five per work, because each year is different material.
- **ChassidusHub:** the index of the Rebbe's farbrengens by year, and one farbrengen with a Hadran on the Rambam. These are original recordings of the Rebbe. They are `related_material`, never a shiur or a reading of a Sefer. Also two volume indexes of Igros Kodesh.
- **Shemiras Halashon and Ahavas Chesed:** a podcast of short lessons.

## 2. Corrections: `corrections.json`

Apply each `set` to the existing record. Do not add new ones.

- **W0968:** use the Hebrew title that the owner approved.
- **R10461, R10462 (Kuntres Etz Hachaim), R10463, R10470, R10475:** each link opens one lesson. The title says so, and the relationship is `related_material`, not `related_series`.
- **R10484, R10485:** add the year, 5655 and 5678.
- **R0074:** attach to W0968 and remove `standalone`. **R10441:** add W0968 for the year 5666, and keep its link to Hemshech Samech Vov.
- **R10476 to R10483 (Neirot):** name the publisher and translators. The credits differ between books. Author, languages and coverage are in `neirot-details.json`.

Hemshech Samech Vov, Hemshech Ayin Beis and the kuntreisim stay separate works.

## 3. Language

Leave `language` empty for every lesson. The spoken language was not checked by ear, and a title does not show it.

## 4. Duplicate rule

See `tools/DUPLICATE-RULE.md`. Please confirm in the receipt that `apply_batch.py` uses `canonicalUrl`.

## 5. ChassidusHub access

The site asked for slower reading, and bulk reading stopped then. Open single pages, with pauses, and do not crawl it. No recording of the Frierdiker Rebbe speaking was found there: 118 event pages up to 5710 say "No recording". That is not proof that none exists.

## Checks

0 validator errors with the corrections applied, no repeated destination or title, and a planted repeat was caught. 80 works still have no media: `still-without-media.json`.
