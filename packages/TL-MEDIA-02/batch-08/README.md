# TL-MEDIA-02, batch 08: Sefarim without media

9 videos on providers the library already uses. **All verified: each one was played.** First media for five works: Unesaneh Tokef, Shalom Aleichem, Shir HaKavod, Yedid Nefesh and Akdamus. Lecha Dodi gains two.

## Integration

- Add `TL-MEDIA-02-08-fragment.json`: TMP-M8-0001 to 0009, orders 97001 to 97009.
- Checked against main ce7ff60 (7358 resources) plus batch 07-r2: 0 validator errors, no repeated URL or title. No dependency on earlier batches.
- **Link an existing record, do not add a new one:** R0312, Sichos Kodesh Audio, is on main with no Sefer attached. Suggested association: `{"workId":"W0815","relationship":"related_series"}`, with `standalone` removed. It holds the Rebbe's recorded sichos by year and date, 5711 onward; the first sichah of 10 Shevat 5711 was played. That gives Sichos Kodesh its first audio.

Titles are working titles and need the owner's approval before they appear on the site.

## Still without media

85 works, in `still-without-media.json`. Some have a held record from batch 06. Searches this round by Sefer name, in English or Hebrew, found no usable series for Sifra, Sifrei, Mechilta, Midrash Tehillim, Pesikta DeRav Kahana, Yalkut Shimoni, Seder Olam, Semag, Semak, Sefer Yereim, Shelah, Sefer Chasidim, Akeidas Yitzchak, Ohev Yisrael, the two Maharal drashos, Toras Chaim, Sefer HaChakirah, Igros Kodesh of the Frierdiker Rebbe, Ma'aneh Lashon or Hadran. That is not proof that none exists.

Not searched: YUTorah, which shows a human check, and YouTube's own search, which its rules close to automated tools. YUTorah has single shiurim on some of these.
