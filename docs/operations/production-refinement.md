# Production usability and design refinement (owner assignment, 22 December 2026)

Single tracker for this assignment. Release in small batches to `main`; an item is done only once confirmed on chavrusalink.com.
Release authorization is standing for routine design, wording and usability work. Database migrations, sensitive
permissions, external communications, AI activation and spending still need separate approval. Preserve the Royal
navy-and-gold identity, existing functionality and the link-only policy.

## Scope

1. Recover every previously approved change (nothing should need repeating by the owner); reconcile each walkthrough
   observation and screenshot against this list.
2. Global design, homepage (shorter hero, compact How to Find a Chavrusa and FAQ), gold outlines, self-explanatory theme control.
3. Profile; explain members listed on Browse without subjects or location.
4. Browse, Suggested, List cards, More Info, Map, Requests.
5. Shared Library design: compact banners (English left, Hebrew right), back link upper-left, section dividers, centred
   headings, equal card sizes, right-to-left Sefer order, compact Save to My Shelf, clear resource cards, no repeated
   publisher names.
6. Structured navigation per work (Tanach, Mishnayos, Gemara Daf and Perek, Halacha, Rambam, Midrash, searchable
   dropdowns for large works). Never present an unverified link as verified.
7. All Resources filters; audit the "Other formats" resources; compact My Shelf.
8. Verified optional daily learning programs, added through Customize.
9. Curated Torah Learning Websites & Apps directory, reachable from the Library and subject pages: websites, apps,
   teachers, mashpiim, shiurim, structured programs, collaborating organizations (for example Rabbi Yossi Paltiel, Rabbi YY
   Jacobson, Inside Chassidus, TheYeshiva.net, All Daf, All Mishnah, Dirshu, TorahAnytime, Shas Chabura). Mark confirmed
   partnerships apart from ordinary external resources; link only; no duplicates.
10. Permanent, reusable design and development standards so new features, Sefarim and resources follow them.
11. Independent final audit: every public, signed-in and admin page, all journeys, the whole Library; desktop and mobile,
    light and dark, four languages and RTL; organized screenshots. Fix routine issues directly.

## Decisions

- Owner approved "Option A" for the English interface and the Sefer-oriented approach for Hebrew (22 December).
  The Hebrew headings follow the brief (גוף הספר, מפרשים, שיעורים). The English Option A text is not in this repository;
  confirm it before changing English headings.

## Released

- Batch 1: the Profile refinements that had never been merged (compact layout, separate Email / Text / weekly choices,
  language menus on phones, copy); Shulchan Aruch HaRav and Aruch HaShulchan no longer offer Simanim with no text
  (`node scripts/audit-structure-gaps.mjs`), labelled Siman and Se'if; Midrash Rabbah direct link for Bereishis Rabbah.

## Waiting on the owner

- Four, five and six times a week (frequency) needs a database constraint change.

## Split between Cloud and Local (observed from the repository, 22 December)

- Cloud has shipped or has branches for: standards (#213, #214), Bavli Perek picker (#212), Browse notices (#211, #215),
  Requests button (#220), media series under Listen and Watch with a narrower "Other formats" (#218), the Websites & Apps
  directory (#219), daily learning programs (migration 0081 pending) and the Library reference box.
- Local: Profile, navigation dead ends, homepage and global design, Browse cards, search and filters, shared Library
  design, My Shelf, verification of everything live, and the final audit.
- Before starting an item, fetch and check `main` and recent `origin/claude/*` branches for overlap.

## Release blocker (22 December, about 18:00)

Vercel reports "Deployment rate limited — retry in 24 hours". Production is still at 32e8dff; everything merged after it is
on `main` but **not live**. Until deployments succeed again: batch work instead of merging many small commits, avoid
pushing branches that only build previews, and do not mark anything live. Upgrading the Vercel plan is the owner's decision.

## Release state, 22 December, evening

- **Live** (deployed with 5eb56ba; Vercel's build limit had refused 051f0c0 earlier and then lifted): homepage and gold outlines, compact banners, Browse cards and More Info, search and spoken-language labels, Profile recovery, dead-link fixes, centred single-language Library headings, shared Library title banner with back links at the upper left, Parshiyos open, My Shelf search, sort and bookshelf view.
- **Checked on production, signed out:** homepage, Library home, Tanach subject, Brachos, Bereishis (Hebrew).
- **Checked locally only, with invented accounts:** Browse, More Info, Profile, My Shelf.
- **Still open:** searchable dropdowns for large works, grouped edition selection, repeated publisher names on resource cards, Bavli/Yerushalmi spacing, the full page-by-page audit with screenshots, signed-in checks on production.

## Checkpoint, 23 December

Design refinements are live (main 10dbe19). The owner approved leaving incomplete profiles (no saved subject) off Browse: accounts are unchanged and become eligible automatically once saved, under the existing privacy and matching rules. Substantial development is paused and nothing more is deployed until the owner says so. Next: the owner's walkthrough.

Outstanding:
- All Resources filter consolidation.
- Review of resources listed as "Other formats" (reclassify only with evidence).
- Further Gemara Yerushalmi, Mishnah and Midrash navigation.
- 4-6 times weekly frequency: approved in principle; needs the exact database migration reviewed before anything is applied.
- Admin-page audit.
