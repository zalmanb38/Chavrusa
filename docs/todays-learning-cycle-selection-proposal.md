# Proposal: members choose which daily cycles show in Today's Learning

Status: proposal only. Nothing in this PR implements it; no database change is made or drafted as a migration.

## What members would get
A short "Choose what to show" control beside "Settings" on the Today's Learning card. Each program is a checkbox: Chumash, Tehillim (monthly), Tanya, Rambam 1 chapter, Rambam 3 chapters, Sefer Hamitzvos, Daf Yomi, Mishnah Yomi (Tehillim weekly and Hayom Yom join when verified). Default is everything on, so nothing changes for existing members. An empty selection is not allowed (at least one program stays on).

## Where the choice lives
Option 1 (recommended): a new nullable column `learning_settings.programs text[]` (null means all). It follows the existing settings row, already read on the Learning page and already saved by `PUT /api/learning/settings`. Needs a migration (next free number from main at the time), RLS unchanged because the row is already owner-only, and validation against a fixed list of program keys in the API route.

Option 2: no database. Keep it in a cookie or local storage. Zero approvals needed, but it is per device, it flashes on first render because the server cannot see local storage, and it is lost on a new device.

Option 3: no member control; show all programs always (today).

## How it would render
`TodayLearning` already builds each row independently, so hiding a row is a filter on program keys; a group with no visible rows disappears, and the grid reflows from three columns to two or one. The empty-state rule above avoids a blank card.

## Work and tests
Small: one settings control (4 locales; wording needs approval), one API validation, one filter in the card, and tests for the default (all on), a partial selection, and rejection of unknown keys. About half a day plus the migration.

## Needs from Zalman
Which option, and approval of the wording and, for option 1, the migration.
