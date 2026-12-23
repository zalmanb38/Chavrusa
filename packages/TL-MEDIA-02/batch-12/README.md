# TL-MEDIA-02, batch 12: first media for 9 works, and more for thin ones

26 records and one correction. No new works or providers. With batch 11, works without audio or video go from 65 to 56.

- **First media:** Toras Chaim, Derashat Shabbat HaGadol, Derush al HaTorah, Siddur Eidos HaMizrach, Shaarei Orah (Gikatilla), Derech Etz Chaim (Ramchal), Akeidas Yitzchak, Sefer Chasidim, Sefer Mitzvos Katan.
- **Chabad Chassidus:** the Mitteler Rebbe's maamarim, and three long series from the Steinsaltz Center channel.
- **Series and single classes are kept apart.** Only a link to a whole series is `related_series`. The rest are `related_material` with a `referenceLabel`; please show it.
- **Seforimchatter episodes are conversations about a Sefer**, not shiurim in the text. Their labels say so.
- **Steinsaltz Center:** the teacher is in the title only for Derech Mitzvosecha, where the lesson descriptions name him.

**To integrate**

1. Integrate batch 11 first, or together with this one.
2. Add `TL-MEDIA-02-12-fragment.json`: TMP-M12-0001 to TMP-M12-0026, orders 99201 to 99226. Leave `language` empty.
3. Apply `corrections.json`: R10463 also belongs to Toras Chaim.

Checked against release-next 17d7f83 plus batch 11: 0 validator errors, no repeated destination or title.
