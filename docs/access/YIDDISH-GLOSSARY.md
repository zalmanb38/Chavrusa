# Yiddish glossary and spelling rules (DRAFT for native review)

Audience: Chabad and the broader Chassidishe community. Register: natural, respectful, plural "איר/אייך/אייער" to the member. Script: Hasidic-style Hebrew letters, **no pasekh/komets/diacritics** on screen (readable for the community; document if reviewers prefer YIVO marks). Hebrew/Aramaic terms keep their traditional spelling. All text is machine-prepared by Claude and **must be reviewed by a native Chassidish speaker before the flag is turned on**; Zalman approves final wording (AGENTS.md copy rule).

## Rules
1. Words of Hebrew/Aramaic origin are spelled as in lashon hakodesh (חברותא, סדר, שיעור, דף, מסכתא, פרק).
2. Double letters: וו = v, ײ/יי = ay, ױ/ויי = oy; long-i "ייד" with double yud only where it means "Jew"; pronoun "איך", "איר", "אייך".
3. Avoid anglicisms where a community word exists; keep common tech loans written phonetically: אימעיל, פאסווארט, אקאונט, פראפיל, לינק, ווצאפ, גוגל, זום.
4. Gender-neutral second person plural; no slashes.
5. Placeholders ({name}, {count}) and ICU plural syntax unchanged; "Chavrusa Link" is rendered חברותא לינק (confirm with Zalman whether the brand stays Latin in Yiddish).
6. Numbers stay as digits; dates come from the app formatter.

## Core terms
| English | Yiddish | Notes |
|---|---|---|
| chavrusa | חברותא (pl. חברותאס) | brand term |
| learn / learning | לערנען | "My Learning" = מיין לערנען |
| session (a time to learn) | סדר (pl. סדרים) | community usage |
| weekly seder | וועכנטליכער סדר | |
| request | בקשה (pl. בקשות) | "Connect Request" = בקשה צו פארבינדן |
| accept / decline | נעמט אן / לייגט אפ | decline is silent to requester (product rule) |
| profile | פראפיל | |
| browse | דורכקוקן | |
| suggested | פארגעשלאגן | |
| message(s) | מעסעדזש(עס) | |
| log in / log out / sign up | אריינגיין / ארויסגיין / זיך אנשרייבן | |
| password / email / account | פאסווארט / אימעיל / אקאונט | |
| verify | באשטעטיגן | |
| subject / topic | נושא (pl. נושאים) | |
| city / neighbourhood | שטאט / געגנט | |
| remote / in person | פון דער ווייטנס / פנים אל פנים | |
| beginner / intermediate / advanced | אנהייבער / מיטעלן / פארגעשריטן | |
| privacy / terms | פריוואטקייט / תנאים | |
| notifications | מעלדונגען | |
| Hebrew / Aramaic | לשון קודש / ארמיש | |
| Yiddish | אידיש | |
| "Learning together" | לערנען צוזאמען | |
| "good fit" (not "match") | פאסט צו | avoid romantic "שידוך" |
| Daf Yomi, Rambam Yomi, Chitas, Tanya, Likkutei Sichos | דף היומי, רמב"ם היומי, חת"ת, תניא, לקוטי שיחות | |

## Coverage (23 Dec 2026)
Translated draft: home, registration/login (Auth), profile, progress, location, browse, connect dialog, requests, scheduling (incl. weekly seder), messages, match, suggested, nav, footer, subjects, languages: **592 of 1,229 strings** (adds home, safety, phone, errors, notifications, age gate, contact). Not yet: Admin (196, admin-only, can stay English), emails, FAQ, home, library/learning, AI Chavrusa, phone/photo, safety, legal copy. Until reviewed and complete, remaining keys show English (fallback overlay).

## Review workflow
1. Reviewer opens `/mnt/project-files/access-roadmap/yiddish/yiddish-translation-workbook.csv` (all 1,229 keys; priority rows filled) and marks changes.
2. `node scripts/yiddish-import.mjs` rebuilds `messages/yi.json` from approved rows; `node scripts/check-yiddish-messages.mjs` verifies ICU syntax and arguments.
3. Preview with `NEXT_PUBLIC_YIDDISH_ENABLED=true`, RTL pass on mobile and desktop, then Zalman's approval, then enable.
