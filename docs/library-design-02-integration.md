# CL-LIBRARY-DESIGN-02: presentation layer and integration notes (for Codex)

Branch `claude/library-design-02`, from `main` at `abd39fb`. Local only: not pushed, not merged, not deployed.

## What is in the patch (new files only)
`src/components/library-v2/`: `theme.module.css`, `Shell.tsx` (Page, Masthead, Crumbs, SectionDivider, ArchGrid), `JumpTabs.tsx`, `HierarchyNav.tsx`, `ResourceRows.tsx` (ResourceRows, RoleSection), `FilterBar.tsx`, `Learning.tsx` (LearningNav, Dashboard), `Settings.tsx` (TimeZoneSelect, Choice).

Preview only (do **not** integrate): `src/app/[locale]/design-preview/`. It returns 404 unless `DESIGN_PREVIEW=1`. Its `strings.ts` holds **proposed, unapproved** wording.

## Ownership handoff requested
No existing file is modified. Each swap below needs Codex to make it, or an explicit handoff to Claude.

| Existing file | Replace | With | Keep unchanged |
|---|---|---|---|
| `src/app/[locale]/library/subject/[slug]/page.tsx` | hero, Halacha start card, section bar, dividers, card lists | `Page`, `Masthead`, `Crumbs`, shortcut, `JumpTabs`, `SectionDivider`, `ArchGrid` | data loading, `?c=`, `?talmud=`, search, pagination, `planSections` anchors, `ChumashEntries`, Bavli/Yerushalmi toggle, showing-count, disclaimer |
| `src/app/[locale]/library/[work]/page.tsx` | hero, role section headers, resource cards, Hilchos chip block | `Masthead`, `Crumbs`, `RoleSection`, `ResourceRows`, `HierarchyNav` | reference box, `?ref` `?sec` `?format` `?lang` `?ed`, Parshiyos (open by default), language filter, `SaveControl`, derived links, `OpenOnHash` ids |
| `src/app/[locale]/library/resources/page.tsx` | chip rows | `FilterBar` | server-side filtering and pagination (map each select to the existing query parameter) |
| `src/app/[locale]/learning/page.tsx` | overview body | `Dashboard` | data reads, Learning Center flag |
| `src/components/learning/LearningHeader.tsx` | tab row | `Masthead` + `LearningNav` | routes |
| `src/components/learning/SettingsForm.tsx` | time zone, calendar, week start inputs | `TimeZoneSelect`, `Choice` | state, saving, stored values |

## Integration details
- The "Show more" button in the preview work page is inert; the integration needs its own.
- `ResourceRows` has a placeholder save button (`data-save-slot`). Replace it with the existing `SaveControl`.
- `ResourceRows` shows no format icon or translation-coverage line. The existing `ResultCard` shows "Partial translation"; add that to `Row` before swapping, so no information is lost.
- `HierarchyNav` expands in place and builds `?sec=&ref=` links. Keep the existing `?sec=` behaviour by passing the current section as `initialOpen`.
- `ArchGrid`, `JumpTabs`, `HierarchyNav` keep `TORAH_ORDER_DIR`; add the new files to `scripts/test-library-order.mjs`.
- `theme.module.css` follows `data-theme` and the system setting itself; it does not rely on the `[data-library]` class overrides.
- `JumpTabs` is sticky at `top: 3.6rem` (the site header height).
- Codex's `d98bbbe` checkpoint changes `learning/page.tsx`, `LearningHeader.tsx`, `SettingsForm.tsx` and `messages/*.json`; integrate on top of it.

## Not covered
Today's Learning is not on `main`; it is on `origin/claude/todays-learning` (unmerged), which also changes `learning/page.tsx` and `LearningHeader.tsx`, so `Dashboard` and `LearningNav` need to be combined with it. Calendar location (`location`: israel or diaspora) and `week_starts_on` are already stored settings with inputs in `SettingsForm`; `Choice` only changes how they look.
