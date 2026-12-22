# Today's Learning (PR #186): Chabad.org browser check, 2026-12-22

Read in the built-in browser (public, not signed in). Source pages: `https://www.chabad.org/dailystudy/default.asp?tdate=M/D/YYYY`. No migrations, no production change, no flag change.

## 1. Matches (engine = Chabad.org on every compared field)

| Date (Chabad.org header) | Chumash (Chabad.org) | Tehillim | Tanya | Rambam 1 | Rambam 3 | Daily Mitzvah |
|---|---|---|---|---|---|---|
| Wed 29 Kislev 5787 / 9 Dec 2026 | Parshat Mikeitz, 4th Portion (Gen 41:53-42:18) | Chapters 140-144 | Likutei Amarim, beginning of Chapter 4 | Shechitah ch. 12 | Nachalot ch. 3, 4, 5 | Day 310: Positive Commandment 248 |
| Thu 30 Kislev 5787 / 10 Dec 2026 | Parshat Mikeitz, 5th Portion (Gen 42:19-43:15) | Chapters 145-150 | Likutei Amarim, middle of Chapter 4 | Shechitah ch. 13 | Nachalot ch. 6, 7, 8 | Day 311: Positive Commandment 248 |

Engine output for the same dates (from `docs/todays-learning.md`): Miketz 4 / 5; 140-144 / 145-150; Likkutei Amarim 4; Ritual Slaughter 12 / 13; Inheritances 3-5 / 6-8; day 310 P248 / day 311 P248. All match. Name differences only: "Shechitah" = Ritual Slaughter, "Nachalot" = Inheritances (same labels note as in the doc). 30 Kislev (10 Dec) exists in 5787 and shows Tehillim 145-150, as the 30-day rule says.

Section address pattern seen on both dates (checklist item 9; needs a third date to replace the page-level fallback):
`/dailystudy/torahreading.asp?tdate=D`, `/dailystudy/tehillim.asp?tdate=D`, `/dailystudy/tanya.asp?tdate=D`, `/dailystudy/hayomyom.asp?tdate=D`, `/dailystudy/rambam.asp?tdate=D` and `...&rambamChapters=3`.

Weekly Tehillim: the page lists only the monthly "Chapters a-b" link for Tehillim; no weekly cycle link was present on either date. Supports keeping weekly Tehillim gated, but is not proof that Chabad.org publishes none elsewhere.

## 2. Could not be checked, and why

| Item | Result |
|---|---|
| Fixtures 25 Mar 2027 (16 Adar II), 3, 4, 5 Oct 2027 (Tishrei) | **Not readable.** Chabad.org serves the Daily Study page without a login only for about the next 30 days (last readable date found: 20 Jan 2027; 24 Jan 2027 onward redirects to its sign-in page). 3 Oct 2027 returns the Cloudflare block (403). |
| Past dates (Sep 2026 Tishrei weeks, Mar-Jul 2026 combined parshiyos, Pesach/Shavuos 2026) | Page returned without the study sections (sign-in wall), so no Tishrei, Yom Tov or combined-parsha evidence. |
| Israel/Diaspora Yom Tov differences | No Israel setting was found on the public page, and the 12 and 19 Jun 2027 dates are outside the window. Not checked. |
| Hayom Yom entry mapping (30 Cheshvan, 30 Kislev, plain-year Adar) | Link pattern confirmed (`hayomyom.asp?tdate=D`); the entry text itself was not read before Chabad.org began rate limiting. |
| Weekdays 22 Dec 2026 - 20 Jan 2027 comparison | Not completed: requests were rate limited (HTTP 429, then 403) after a burst of parallel page loads on my side. My mistake; I stopped. |

## 3. What would finish it (needs a person)

1. Signing in to Chabad.org (a free account) in the browser pane, or any logged-in browser, removes the 30-day window; credentials must be entered by Zalman only, not by Claude. Then the six fixtures plus Tishrei, Yom Tov, combined parshiyos, Pesach and Shavuos can be read.
2. Wait for the rate limit to clear (it is per address, not permanent) and read pages one at a time.
3. Israel toggle: needs the Chabad.org "Israel" preference, set while signed in.
