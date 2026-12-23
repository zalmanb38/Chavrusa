# TL-MEDIA-02, batch 09: learning series for the Rebbeim's Sefarim and Mishnayos

**19 records to integrate**, on providers the library already uses: 14 new, and 5 released from batch 06. A lesson from every one was played. `evidence.json` gives teacher, coverage, lesson count and which lesson was played.

First media for 5 Sefarim: Shaarei Orah — Mitteler Rebbe, Kuntres Etz Hachaim, Ner Mitzvah V’Torah Or, Peirush HaMilos, Sefer HaMitzvos HaKatzar.

## Integration

- Add `TL-MEDIA-02-09-fragment.json`: TMP-M9-0001 to TMP-M9-0014, orders 98001 to 98014; and TMP-M6-0001 to 0005, orders 95001 to 95005. Checked against release-next 061d8af (7387 resources): 0 validator errors, no repeated destination or title.
- **Do not integrate `HOLD-neirot-fragment.json` yet.** It holds 8 translations, TMP-M9-0015 to TMP-M9-0022, from neirot.com, a new provider that waits for the owner. The files are the publisher's own copies on its own site, marked all rights reserved: link only, never copy.
- TMP-M6-0017 is withdrawn. TMP-M9-0006 replaces it.
- Several records open one lesson because no clean playlist exists. Their titles say so.
- `patches/library-duplicate-addresses-2.patch` extends your duplicate guard. See `patches/README.md`.

## Held

`held.json` gives 4 leads with a reason code. Two are maamarim of the Rebbe Rashab: the library has no Sefer HaMaamarim of the Rebbe Rashab, and adding one is the owner's decision. The batch 06 series held for identity stay held.

## Still without media

80 works, in `still-without-media.json`. Not searched: YUTorah, which shows a human check, and YouTube's own search, which its rules close to automated tools.
