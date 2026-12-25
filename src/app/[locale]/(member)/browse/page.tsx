import { notFound, redirect } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { editionBrowsePath } from "@/lib/weekly-digest-template";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import InviteBlock from "@/components/InviteBlock";
import { getRequestAuth } from "@/lib/supabase/request-auth";
import { requireActiveMember } from "@/lib/supabase/active-member";
import {
  LANGUAGE_CODES,
  STUDY_LANGUAGE_CODES,
  TOPIC_KEYS,
  isTopicKey,
  PREFERENCES,
  AGE_RANGES,
  ageRangeLabel,
  FREQUENCIES,
  TIMES_OF_DAY,
  SESSION_LENGTHS,
  preferenceMessageKey,
  frequencyMessageKey,
  timeOfDayMessageKey,
  type Profile,
  type TopicKey,
  type Preference,
  type Frequency,
  type TimeOfDay,
} from "@/lib/profile-options";
import { locationRequired } from "@/lib/locations";
import { topicTitle } from "@/lib/topic-names";
import { PHONE_VERIFICATION_REQUIRED } from "@/lib/verification";
import { metaFor } from "@/lib/page-metadata";
import { attachAgeRanges, idsWithAgeRange } from "@/lib/age-ranges";
import { BROWSE_PAGE_SIZE, fetchEveryRow, shownCount } from "@/lib/browse-filters";
import { publicLearnerCount, publicPreviewCards, publicSubjectCounts } from "@/lib/public-counts";
import {
  PROFILE_COLUMNS,
  proximityOptions,
  activeFilterChips,
  applyLocalFilters,
  applyQueryFilters,
  coordsOf,
  countAdvancedFilters,
  toValues,
  type BrowseFilters,
} from "@/lib/browse-filters";
import LocationFilter from "@/components/LocationFilter";
import BrowseCard from "@/components/BrowseCard";
import ImageSlot from "@/components/ImageSlot";
import PageMasthead, { MASTHEAD_PHOTOS } from "@/components/PageMasthead";
import BrowseWall, { type PreviewCard } from "@/components/BrowseWall";
import MultiSelectFilter from "@/components/MultiSelectFilter";
import FilterPopover from "@/components/FilterPopover";
import BrowseMapView from "@/components/BrowseMapView";
import SuggestedSections from "@/components/SuggestedSections";
import { buildSuggestions, type Viewer } from "@/lib/suggestions";
import { compatBadgesEnabled, compatEnabled } from "@/lib/compat/flag";
import { loadCompatInput } from "@/lib/compat/server";
import { signedPhotoUrls } from "@/lib/photos";
import {
  buildConnectStatusMap,
  type ConnectRequestRow,
  type ConnectInfo,
} from "@/lib/connect";

// "Label — the only chrome voice": 11.5px, wide tracking, uppercase.
const filterLabelClass =
  "text-[13px] tracking-[0.14em] text-muted uppercase";

const selectClass =
  "w-full border border-border bg-transparent px-3 py-2 text-sm focus:border-primary focus:outline-none";


/**
 * A title of its own, so a tab, a bookmark and a search result all say
 * what this page is. The word is the navigation's own label rather than a
 * new string to translate — and deliberately not the page heading
 * ("Browse Learners"), which is longer than a tab can show.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  // Out of the index, but still followed and fully open to visitors. The
  // signed-out preview is a handful of anonymised cards; while the
  // membership is small, a city, subjects and times could point at one
  // person, so it is not offered to search engines. The filters live in
  // the query string and point back at the plain /browse address.
  return metaFor(locale, "browse", "/browse", { noindex: true });
}

export default async function BrowsePage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<BrowseFilters>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const filters = await searchParams;

  const editionRequested = filters.edition !== undefined || filters.editionTopic !== undefined;
  const editionPath = editionRequested ? editionBrowsePath(locale, filters.edition, filters.editionTopic) : null;
  if (editionRequested && !editionPath) notFound();

  const t = await getTranslations("Browse");
  const tProfile = await getTranslations("Profile");
  const tLanguages = await getTranslations("Languages");
  const tMap = await getTranslations("Map");
  const tLocation = await getTranslations("Location");
  const tSuggested = await getTranslations("Suggested");
  const tShare = await getTranslations("Share");
  // A stored value from an older subject list is shown as it was saved
  // rather than crashing the page on a missing name.
  const topicLabel = (key: string) =>
    isTopicKey(key) ? topicTitle(key, locale) : key;
  const mapView = filters.view === "map";
  // The third view. Suggestions are not a filter of the list — they are
  // built from the viewer's own profile — so this one turns the filter
  // panel off rather than feeding it.
  const suggestedView = !editionPath && filters.view === "suggested";
  // Everything except the view itself, so each toggle link carries the
  // current filters rather than resetting them.
  const { view: _view, shown: _shown, ...filterQuery } = filters;
  void _view;
  void _shown;
  const advancedFilterCount = countAdvancedFilters(filters);
  // What the Place button shows on its face: the three inputs behind it
  // count as one filter each, the same way a chip does.
  const placeFilterCount =
    toValues(filters.country).length +
    (filters.region ? 1 : 0) +
    (filters.city ? 1 : 0);
  const selectedAges = toValues(filters.age);
  const selectedTopics = toValues(filters.topic);
  const selectedLanguages = toValues(filters.language);
  const selectedStudyLanguages = toValues(filters.studyLanguage);
  const selectedPreferences = toValues(filters.preference);
  const selectedFrequencies = toValues(filters.frequency);
  const selectedTimesOfDay = toValues(filters.timeOfDay);
  const selectedSessionLengths = toValues(filters.sessionLength);
  const selectedCountries = toValues(filters.country);

  await requireActiveMember(locale);
  const { supabase, user } = await getRequestAuth();

  // A signed-out visitor gets the wall rather than a redirect: being
  // bounced to a login form says nothing about what is behind it, and the
  // real count is the most honest argument the page has.
  if (!user && editionPath) redirect(`/${locale}/login?next=${encodeURIComponent(editionPath)}`);
  if (!user) {
    // Through a function, not the table: a signed-out visitor cannot read
    // profiles under RLS, so a direct count here would always be zero —
    // and a wall whose whole argument is a real number must not invent it.
    const [
      { data: count, error: countError },
      { data: counts, error: countsError },
      { data: previewCards, error: cardsError },
    ] = await Promise.all([
      publicLearnerCount(),
      // The preview's cards are real subjects with real numbers, read the
      // same way and for the same reason: it is the only anonymous slice
      // of Browse a signed-out visitor may see.
      publicSubjectCounts(),
      // Four nameless rows, so the preview shows what a Browse card
      // looks like rather than repeating the homepage's subject grid.
      // The function decides what may leave the database (migration
      // 0044); nothing is filtered down to safety here.
      publicPreviewCards(),
    ]);
    if (countError) console.error("Browse wall count failed", countError);
    if (countsError) console.error("Browse wall subjects failed", countsError);
    if (cardsError) console.error("Browse wall cards failed", cardsError);

    // Four cards, the best-attended subjects first. Anything that is not
    // a subject we still offer is dropped rather than shown by its raw
    // key, and a subject nobody has listed never reaches the page.
    const subjects = ((counts ?? []) as { topic: string; learners: number }[])
      .filter((row) => isTopicKey(row.topic) && Number(row.learners) > 0)
      .map((row) => ({
        topic: row.topic as TopicKey,
        learners: Number(row.learners),
      }))
      .sort((a, b) => b.learners - a.learners)
      .slice(0, 4);

    return (
      <BrowseWall
        learnerCount={Number(count ?? 0)}
        subjects={subjects}
        cards={(previewCards ?? []) as PreviewCard[]}
      />
    );
  }

  // RLS only hides profiles from people who blocked *you*; profiles you've
  // blocked yourself are excluded from Browse here at the query level so
  // your own Blocked-users list can still read their name to display it.
  const [
    { data: blocks, error: blocksError },
    { data: viewer, error: viewerError },
  ] = await Promise.all([
    supabase.from("blocks").select("blocked_id").eq("blocker_id", user.id),
    supabase
      .from("profiles")
      // The suggested view scores the viewer against everyone else, so it
      // needs the viewer's own answers and not just their city. One row,
      // read once, whichever view is being rendered.
      // One literal, unsplit: PostgREST infers the row shape from the
      // string itself, and a concatenation hands back GenericStringError.
      .select(
        "name, phone_verified, is_looking, country, region, city, neighborhood, topics, level, languages, study_languages, preference, frequency, time_of_day, session_length, hidden_fields",
      )
      .eq("id", user.id)
      .maybeSingle(),
  ]);
  const blockedIds = (blocks ?? []).map((b) => b.blocked_id);

  // Browsing still works while unverified, but nobody can see you back —
  // so say so here rather than leaving someone to wonder why no requests
  // ever arrive. Only true while verification is a requirement: with it
  // optional, an unverified profile is as visible as any other and the
  // notice would be a warning about nothing.
  const viewerHidden =
    PHONE_VERIFICATION_REQUIRED && !(viewer?.phone_verified ?? false);

  // Someone who switched themselves off is still welcome to browse, but
  // the switch is on another page and its effect shows up here as silence.
  // Say it where the silence is.
  const viewerLooking = viewer?.is_looking ?? true;

  // Browse hides anyone without a name or a subject, and the map can only place
  // someone with a country and city. Say so to the person it affects.
  const viewerIncomplete: "name" | "topics" | "city" | null = !viewer
    ? null
    : !(viewer.name ?? "").trim()
      ? "name"
      : !(viewer.topics ?? []).length
        ? "topics"
        : locationRequired(viewer.preference ?? "") && (!viewer.country || !viewer.city)
        ? "city"
        : null;

  // "Near me" is measured from the viewer's own city. Without one there's
  // no origin to measure from, so the option is offered but explained.
  const viewerCoords = viewer ? coordsOf(viewer) : null;

  // Miles for someone in the US, kilometres for everyone else; the URL
  // carries kilometres either way.
  const proximity = proximityOptions(viewer?.country, filters.near);

  // While PHONE_VERIFICATION_REQUIRED is on, only phone-verified people
  // are discoverable, per the safety spec: a verified number is what
  // makes a bad actor costly to replace after being blocked or
  // suspended. phone_verified can only be set by the SMS route (service
  // role) or an admin — the profiles trigger reverts a user's own write
  // to it — so this can't be self-granted. It is off until launch, so
  // anybody named and looking is listed; see src/lib/verification.ts.
  // The plain list is paged in the database: only the people on screen
  // are read, and the exact total comes back with them. Map, Suggested,
  // a distance filter and the weekly edition work over the whole result
  // set, so they read it a thousand rows at a time instead — the API's
  // row limit must never silently cut membership off.
  const pagedList = !editionPath && !suggestedView && !mapView && !filters.near;
  const shown = shownCount(filters.shown);
  let query = supabase
    .from("profiles")
    .select(PROFILE_COLUMNS, pagedList ? { count: "estimated" } : undefined)
    .neq("id", user.id)
    .eq("is_active", true)
    // The person's own switch, and not negotiable from the filter panel:
    // somebody who has taken themselves off Browse is off it, the way
    // is_active works for an account an admin has hidden.
    .eq("is_looking", true)
    .not("name", "eq", "")
    // A sign-up that never saved a profile has no subjects (the form requires one) and nothing to match on.
    // It stays off Browse until its owner adds them; nothing about the member's record is changed.
    .not("topics", "eq", "{}");

  if (PHONE_VERIFICATION_REQUIRED) {
    query = query.eq("phone_verified", true);
  }

  const blockedIdFilter = blockedIds.length ? `(${blockedIds.join(",")})` : null;
  if (blockedIdFilter) {
    query = query.not("id", "in", blockedIdFilter);
  }

  // Every filter lives in one module so the list and the map cannot drift
  // apart — they render the same array, filtered once. The suggested view
  // is the exception on purpose: it has no filter panel, and applying a
  // stale one from the URL would silently narrow a list the person has no
  // way of seeing was narrowed.
  if (!suggestedView) {
    query = applyQueryFilters(query, filters);
    // Age is filtered through the protected view, so a hidden age cannot be
    // probed by filtering on it. No match at all gives an impossible id.
    const ageIds = await idsWithAgeRange(supabase, toValues(filters.age));
    if (ageIds) {
      query = query.in("id", ageIds.length ? ageIds : ["00000000-0000-0000-0000-000000000000"]);
    }
  }

  // The server obtains the viewer from verified Auth. Only this trusted path
  // can supply the live phone gate to the service-only RPC.
  // PostgREST orders RPC rows after projecting the selected columns.
  const resultsQuery = editionPath
    ? applyQueryFilters(createAdminClient().rpc("weekly_digest_browse", {
        p_viewer: user.id, p_week: filters.edition, p_phone: PHONE_VERIFICATION_REQUIRED,
        p_topic: filters.editionTopic ?? null,
      }).select(PROFILE_COLUMNS + ", created_at") as unknown as typeof query, filters)
    : query;
  const ordered = resultsQuery.order("created_at", { ascending: false }).order("id") as typeof query;

  let rows: unknown[] | null;
  let rowsError: unknown = null;
  let listTotal: number | null = null;
  let hasMore = false;
  if (pagedList) {
    const counted = ordered as unknown as {
      range(a: number, b: number): PromiseLike<{ data: unknown[] | null; error: unknown; count: number | null }>;
    };
    // One more than will show, so "Show more" appears only when there is
    // someone to show. The total is exact while the result is small and
    // the database's own estimate once it is large: an exact count has to
    // test every member against the visibility rules on every page load,
    // which is the cost this paging exists to remove.
    const res = await (ordered as unknown as typeof counted).range(0, shown);
    hasMore = (res.data?.length ?? 0) > shown;
    rows = res.data ? res.data.slice(0, shown) : res.data;
    rowsError = res.error;
    listTotal = res.count ?? null;
  } else {
    const all = await fetchEveryRow<unknown>((from, to) =>
      ordered.range(from, to) as unknown as PromiseLike<{ data: unknown[] | null; error: unknown }>,
    );
    rows = all.data;
    rowsError = all.error;
    if (all.truncated) console.error("Browse: result set exceeded the read ceiling");
  }

  for (const [label, queryError] of [
    ["blocks", blocksError],
    ["viewer", viewerError],
    ["profiles", rowsError],
  ] as const) {
    if (queryError) {
      console.error(`Browse: ${label} query failed`, queryError);
    }
  }

  if (rowsError) throw new Error("Browse profiles query failed");

  const { data: connectRequests, error: connectError } = await supabase
    .from("connect_requests")
    .select("id, requester_id, recipient_id, status, updated_at")
    .or(`requester_id.eq.${user.id},recipient_id.eq.${user.id}`);

  if (connectError) console.error("Browse: connect_requests query failed", connectError);

  // PROFILE_COLUMNS is a runtime constant, so PostgREST can't infer the
  // row shape from it the way it does for a literal select string.
  // Other members' age ranges come from the protected view, one read for the
  // whole page, and the viewer's own the same way.
  const rowList = (rows ?? []) as unknown as (Profile & { age_range: string })[];
  const viewerWithAge = viewer
    ? ({ ...viewer, id: user.id, age_range: "" } as typeof viewer & { id: string; age_range: string })
    : null;
  await attachAgeRanges(supabase, [...rowList, viewerWithAge]);
  const { profiles, unplaceableExcluded } = applyLocalFilters(
    rowList as unknown as Profile[],
    suggestedView ? {} : filters,
    viewerCoords,
  );

  const connectStatusMap = buildConnectStatusMap(
    (connectRequests ?? []) as ConnectRequestRow[],
    user.id,
  );

  // Both views are client components, and a Map doesn't survive the
  // server/client boundary — hand them a plain object instead.
  const connectStatuses: Record<string, ConnectInfo> =
    Object.fromEntries(connectStatusMap);

  // The design's empty state quantifies the way out — "widening the
  // search finds N learners" — which needs the unfiltered total, not just
  // the knowledge that this query found nothing.
  const resultTotal = pagedList
    ? Math.max(listTotal ?? 0, profiles.length + (hasMore ? 1 : 0))
    : profiles.length;
  let totalDiscoverable = profiles.length;
  if (profiles.length === 0 && !editionPath) {
    let totalQuery = supabase
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .neq("id", user.id)
      .eq("is_active", true)
      .eq("is_looking", true)
      .not("name", "eq", "")
      .not("topics", "eq", "{}");
    if (PHONE_VERIFICATION_REQUIRED) {
      totalQuery = totalQuery.eq("phone_verified", true);
    }
    if (blockedIdFilter) {
      totalQuery = totalQuery.not("id", "in", blockedIdFilter);
    }
    const { count } = await totalQuery;
    totalDiscoverable = count ?? 0;
  }

  // One list, in one order. It used to be split, with everybody who had
  // a chavrusa pushed to the bottom under a heading that explained why —
  // but the subjects on a profile are the subjects that person still
  // wants somebody for, so a chavrusa for Gemara says nothing about the
  // Chumash they are listed under. Sorting on it ranked people by a fact
  // that has no bearing on the pairing in front of the reader.
  // (Zalman, 2 Dec 2026.)

  // Suggestions are arithmetic over the rows already read — no second
  // query, no stored ranking, nothing anybody else can see.
  const viewerTopics = ((viewer?.topics ?? []) as string[]).filter(isTopicKey);
  // Private learning compatibility (flag off by default): loaded on the server, scored here, only a tier ever leaves it.
  const compat =
    suggestedView && viewer && compatEnabled()
      ? await loadCompatInput(user.id, viewer.level, profiles)
      : undefined;
  const suggestions =
    suggestedView && viewer
      ? buildSuggestions(
          { ...(viewerWithAge as unknown as Viewer), id: user.id },
          profiles,
          compat,
        )
      : { groups: [], shown: 0, heldBack: 0 };
  const showFit = compatBadgesEnabled();
  for (const group of suggestions.groups) {
    for (const sug of group.suggestions) {
      if (!showFit) delete sug.fit;
      // The order already reflects private compatibility; the raw points would let a card's position reveal its nudge.
      if (compat) { sug.score = 0; sug.possible = 1; }
    }
  }

  // Photos for the people on this page who chose to be seen.
  //
  // Asked for rather than worked out here: 0038 releases an approved
  // photo to any member only where its owner set photo_public, so a row
  // coming back is itself the entitlement. The profile's own flag
  // narrows the query first, so this is not a list of who has uploaded.
  const photoOwners = profiles
    .filter((profile) => profile.photo_public)
    .map((profile) => profile.id);

  const { data: publicPhotos, error: photosError } = photoOwners.length
    ? await supabase
        .from("profile_photos")
        .select("id, storage_path")
        .in("id", photoOwners)
        .eq("status", "approved")
    : { data: [], error: null };

  if (photosError) console.error("Browse: photos query failed", photosError);

  // One signing call for the page, not one per face.
  const photoUrls = Object.fromEntries(
    await signedPhotoUrls(
      (publicPhotos ?? []) as unknown as { id: string; storage_path: string }[],
    ),
  );

  const filterChips = activeFilterChips(filters, {
    topic: (v: string) => topicLabel(v),
    language: (v: string) => tLanguages(v),
    studyLanguage: (v: string) => tLanguages(v),
    preference: (v: string) => tProfile(preferenceMessageKey[v as Preference]),
    frequency: (v: string) => tProfile(frequencyMessageKey[v as Frequency]),
    timeOfDay: (v: string) => tProfile(timeOfDayMessageKey[v as TimeOfDay]),
    sessionLength: (v: string) => tProfile("sessionLengthValue", { minutes: Number(v) }),
    country: (v: string) => tLocation(`country_${v}`),
  });

  return (
    <>
      {/* ── Masthead ────────────────────────────────────── */}
      <PageMasthead
        src={MASTHEAD_PHOTOS.browse}
        priority
        className="flex flex-wrap items-end justify-between gap-4"
      >
        <div className="flex flex-col gap-1">
          <h1 className="text-[1.75rem] font-semibold sm:text-[28px]">
            {t("title")}
          </h1>
          {/* Not `text-muted`: this line sits on a photograph, where a
              grey at 13.5px stops being quiet and starts being hard to
              read. Full text colour, one step up in size. */}
          <p className="max-w-[44em] text-[14.5px]">
            {suggestedView
              ? tSuggested("intro")
              : (pagedList && resultTotal > 1000 ? t("resultCountApprox", { count: resultTotal }) : t("resultCount", { count: resultTotal }))}
          </p>
          {suggestedView && compatEnabled() && (
            <Link href="/learning-style" className="inline-flex min-h-11 items-center text-[14.5px] font-semibold text-accent underline underline-offset-2">
              {tSuggested("improveLink")}
            </Link>
          )}
        </div>

        {/* Suggested / List / Map as a segmented control on a hairline.
            Opaque rather than transparent: over a photograph a control
            with nothing behind it reads as part of the picture, and the
            two views you are not on go nearly invisible. */}
        <div className="flex overflow-hidden rounded-full border border-slate-800 bg-background shadow-[0_1px_0_color-mix(in_srgb,var(--color-text)_8%,transparent)]">
          {(["suggested", "list", "map"] as const).map((view) => {
            const active =
              view === "list" ? !mapView && !suggestedView : filters.view === view;
            const query =
              view === "suggested" && editionPath ? { view } :
              view === "list" ? filterQuery : { ...filterQuery, view };
            return (
              <Link
                key={view}
                href={{ pathname: "/browse", query }}
                aria-current={active ? "page" : undefined}
                className={
                  active
                    ? "flex min-h-[44px] items-center bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground"
                    : "flex min-h-[44px] items-center px-4 py-2 text-sm hover:bg-surface"
                }
              >
                {view === "suggested"
                  ? t("suggestedView")
                  : tMap(view === "map" ? "mapView" : "listView")}
              </Link>
            );
          })}
        </div>
      </PageMasthead>

      <div className="mx-auto w-full max-w-[1240px] px-6 pt-6 sm:px-11">

      {viewerHidden && (
        <div className="mb-6 flex flex-col gap-2 border-s-2 border-brass bg-surface p-4">
          <p className="font-semibold">{t("notVisibleTitle")}</p>
          <p className="text-sm text-muted">{t("notVisibleBody")}</p>
          <Link
            href="/profile"
            className="w-fit bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-slate-600"
          >
            {t("verifyNow")}
          </Link>
        </div>
      )}

      {/* The same shape as the unverified notice above, and for the same
          reason: an empty inbox is indistinguishable from a quiet week
          unless the page says which it is. Unlike that one, this is a
          choice the person made — so it reads as a reminder, not a
          warning. */}
      {!viewerLooking && (
        <div className="mb-6 flex flex-col gap-2 border-s-2 border-brass bg-surface p-4">
          <p className="font-semibold">{t("notLookingTitle")}</p>
          <p className="text-sm text-muted">{t("notLookingBody")}</p>
          <Link
            href="/profile"
            className="w-fit bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-slate-600"
          >
            {t("notLookingFix")}
          </Link>
        </div>
      )}

      {viewerIncomplete && (
        <div className="mb-6 flex flex-col gap-2 border-s-2 border-brass bg-surface p-4">
          <p className="font-semibold">
            {t(viewerIncomplete === "name" ? "incompleteName" : viewerIncomplete === "topics" ? "incompleteTopics" : "incompleteCity")}
          </p>
          <Link
            href="/profile"
            className="w-fit bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-slate-600"
          >
            {t("incompleteFix")}
          </Link>
        </div>
      )}

      {/* ── Sidebar + results ──────────────────────────────────────── */}
      <div className="flex flex-col pb-16">
        {/* No filter panel in the suggested view: the suggestion is the
            filter, and a filtered suggestion list is Browse with extra
            steps. The subject headings link into Browse for anyone who
            wants the controls back. */}
        {!suggestedView && (
<form className="royal-card flex flex-col gap-2 px-4 py-3">
          {editionPath && <input type="hidden" name="edition" value={filters.edition} />}
          {editionPath && filters.editionTopic && <input type="hidden" name="editionTopic" value={filters.editionTopic} />}
          {/*
            One row, not a panel.

            The filters used to be a stacked form: a labelled search box,
            then four labelled controls on a grid, then a checkbox, then a
            disclosure, then a button — 560px of chrome on a desktop and
            800px on a phone, which put every person on the page below the
            fold. Nobody comes to Browse to look at the filters.

            Each control now carries its own label on its face and is
            sized to its text, so the whole set fits on one line beside
            the search box and the people start where the page does. The
            chips under the results stay the record of what is actually
            applied.
          */}
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              name="q"
              defaultValue={filters.q ?? ""}
              placeholder={t("filterKeywordPlaceholder")}
              aria-label={t("filterKeyword")}
              className="min-h-[44px] w-full min-w-[12rem] border border-border bg-transparent px-3 py-2 text-sm focus:border-primary focus:outline-none sm:w-auto sm:flex-1"
            />

            {/* Phones: the dropdowns sit behind one button so people and the map start on the first screen. A plain
                checkbox keeps this working without JavaScript; the hidden fields still submit with the form. */}
            <input id="browse-filters" type="checkbox" className="peer sr-only sm:hidden" />
            <label htmlFor="browse-filters" className="flex min-h-[44px] cursor-pointer items-center border border-border px-4 text-[13.5px] font-semibold select-none peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 sm:hidden">
              {t("showFilters")}
              {placeFilterCount + selectedTopics.length + selectedLanguages.length + selectedPreferences.length > 0 ? ` (${placeFilterCount + selectedTopics.length + selectedLanguages.length + selectedPreferences.length})` : ""}
              <span aria-hidden="true" className="ms-2">▾</span>
            </label>
            <div className="hidden w-full flex-wrap items-center gap-2 peer-checked:flex sm:contents">

            <MultiSelectFilter
              inline
              name="topic"
              label={t("filterTopic")}
              options={TOPIC_KEYS.map((key) => ({
                value: key,
                label: topicLabel(key),
              }))}
              initialSelected={selectedTopics}
              emptyLabel={t("all")}
            />

            <MultiSelectFilter
              inline
              name="language"
              label={t("filterLanguage")}
              options={LANGUAGE_CODES.map((code) => ({
                value: code,
                label: tLanguages(code),
              }))}
              initialSelected={selectedLanguages}
              emptyLabel={t("all")}
            />

            {/* "Both" is a real answer on a profile but never a filter:
                someone open to either already answers both boxes, so as a
                filter value it selected everyone — which is what leaving
                this empty means. */}
            <MultiSelectFilter
              inline
              name="preference"
              label={t("filterPreference")}
              options={PREFERENCES.filter((p) => p !== "both").map((p) => ({
                value: p,
                label: tProfile(preferenceMessageKey[p]),
              }))}
              initialSelected={selectedPreferences}
              emptyLabel={t("all")}
            />

            {/* Three inputs that narrow each other, so they travel
                together behind one button rather than taking three
                places in the row. */}
            <FilterPopover
              label={tSuggested("dimPlace")}
              count={placeFilterCount}
            >
              <LocationFilter
                initialCountries={selectedCountries}
                initialRegion={filters.region ?? ""}
                initialCity={filters.city ?? ""}
              />
            </FilterPopover>

            <button
              type="submit"
              className="min-h-[44px] bg-primary px-4 py-2 text-[13.5px] font-semibold text-primary-foreground hover:bg-slate-600"
            >
              {t("applyFilters")}
            </button>
            </div>
          </div>


          {/*
            A plain <details> rather than a client component: it needs no
            JavaScript, keeps the GET form intact, and is a disclosure
            widget the browser already knows how to make accessible.

            Opened by default whenever one of the filters inside is active,
            so an applied filter is never hidden behind a closed section —
            that would leave people wondering why their results look odd.
          */}
          <details className={`group${advancedFilterCount > 0 ? "" : " max-sm:[form:not(:has(#browse-filters:checked))_&]:hidden"}`} open={advancedFilterCount > 0}>
            <summary className="flex min-h-[44px] w-fit cursor-pointer items-center text-[13.5px] text-slate-600 underline underline-offset-4 select-none hover:text-brass">
              <span className="group-open:hidden">
                {t("moreFilters")}
                {advancedFilterCount > 0 && ` (${advancedFilterCount})`}
              </span>
              <span className="hidden group-open:inline">{t("fewerFilters")}</span>
            </summary>

            <div className="mt-4 grid gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-4">
              <MultiSelectFilter
                name="studyLanguage"
                label={t("filterStudyLanguage")}
                options={STUDY_LANGUAGE_CODES.map((code) => ({
                  value: code,
                  label: tLanguages(code),
                }))}
                initialSelected={selectedStudyLanguages}
                emptyLabel={t("all")}
              />

  <MultiSelectFilter
                name="age"
                label={t("filterAge")}
                options={AGE_RANGES.map((range) => ({
                  value: range,
                  label: ageRangeLabel(range, tProfile),
                }))}
                initialSelected={selectedAges}
                emptyLabel={t("all")}
              />

              <MultiSelectFilter
                name="frequency"
                label={t("filterFrequency")}
                options={FREQUENCIES.map((f) => ({
                  value: f,
                  label: tProfile(frequencyMessageKey[f]),
                }))}
                initialSelected={selectedFrequencies}
                emptyLabel={t("all")}
              />

              <MultiSelectFilter
                name="timeOfDay"
                label={t("filterTimeOfDay")}
                options={TIMES_OF_DAY.map((tod) => ({
                  value: tod,
                  label: tProfile(timeOfDayMessageKey[tod]),
                }))}
                initialSelected={selectedTimesOfDay}
                emptyLabel={t("all")}
              />

              <MultiSelectFilter
                name="sessionLength"
                label={t("filterSessionLength")}
                options={SESSION_LENGTHS.map((len) => ({
                  value: len,
                  label: tProfile("sessionLengthValue", { minutes: Number(len) }),
                }))}
                initialSelected={selectedSessionLengths}
                emptyLabel={t("all")}
              />

              {/*
                With no coordinates for the viewer's own city there is no
                origin to measure from. Show why, and where to fix it —
                a disabled dropdown just looks broken.
              */}
              {viewerCoords ? (
                <label className="flex flex-col gap-1.5">
            <span className={filterLabelClass}>{t("filterNear")}</span>
                  <select
                    name="near"
                    defaultValue={filters.near ?? ""}
                    className={selectClass}
                  >
                    <option value="">{t("all")}</option>
                    {proximity.options.map((option) => (
                      <option key={option.value} value={option.value}>
                        {proximity.unit === "mi"
                          ? t("withinMiles", { miles: option.amount })
                          : t("withinKm", { km: option.amount })}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <div className="flex flex-col gap-1.5 sm:col-span-2 lg:col-span-4">
                  <span>{t("filterNear")}</span>
                  <p className="text-xs text-muted">
                    {t("nearNeedsCity")}{" "}
                    <Link href="/profile" className="underline">
                      {t("nearSetCityLink")}
                    </Link>
                  </p>
                </div>
              )}
            </div>
          </details>

          {mapView && <input type="hidden" name="view" value="map" />}

        </form>
        )}

        <section className="flex flex-col gap-4 pt-4">
          {suggestedView ? (
            viewerTopics.length === 0 ? (
              // Nothing to suggest from. One sentence on what happened,
              // one on what fixes it, one action — the page's rule for
              // every empty state.
              <div className="flex max-w-[34em] flex-col items-start gap-4 py-6">
                <h2 className="text-[19px] font-semibold">
                  {tSuggested("noSubjectsTitle")}
                </h2>
                <p className="text-[15px] text-muted">
                  {tSuggested("noSubjectsBody")}
                </p>
                <Link
                  href="/profile"
                  className="bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-slate-600"
                >
                  {tSuggested("noSubjectsCta")}
                </Link>
                <Link
                  href="/profile#sec-subjects"
                  className="text-sm text-muted underline"
                >
                  {tSuggested("noSubjectsStart")}
                </Link>
              </div>
            ) : suggestions.groups.length === 0 ? (
              <div className="flex max-w-[34em] flex-col items-start gap-4 py-6">
                <h2 className="text-[19px] font-semibold">
                  {tSuggested("emptyTitle")}
                </h2>
                <p className="text-[15px] text-muted">
                  {tSuggested("emptyBody")}
                </p>
                <Link
                  href="/browse"
                  className="bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-slate-600"
                >
                  {tSuggested("emptyCta")}
                </Link>
                <InviteBlock line={tShare("inviteLine")} />
              </div>
            ) : (
              <>
                <h2 className="text-[13px] tracking-[0.14em] text-muted uppercase">
                  {tSuggested("heading")}
                </h2>
                <SuggestedSections
                  groups={suggestions.groups}
                  heldBack={suggestions.heldBack}
                  currentUserId={user.id}
                  viewerTopics={viewerTopics}
                  connectStatuses={connectStatuses}
                  photoUrls={photoUrls}
                  showFit={showFit}
                />
              </>
            )
          ) : (
            <>
          {filterChips.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[13px] text-muted">
                {t("filteringBy")}
              </span>
              {filterChips.map((chip) => (
                <Link
                  key={`${chip.key}-${chip.value}`}
                  href={{ pathname: "/browse", query: chip.without }}
                  className="flex items-center gap-2 bg-slate-100 px-2.5 py-1 text-[13px] text-slate-700 hover:bg-slate-200"
                >
                  {chip.label}
                  <span aria-hidden>×</span>
                  <span className="sr-only">{t("removeFilter")}</span>
                </Link>
              ))}
              <Link
                href="/browse"
                className="text-[13px] text-slate-600 underline hover:text-brass"
              >
                {t("clearAll")}
              </Link>
            </div>
          )}

          {unplaceableExcluded > 0 && (
            <p className="text-xs text-muted">
              {t("nearExcluded", { count: unplaceableExcluded })}
            </p>
          )}

          {profiles.length === 0 ? (
            /*
              One sentence saying what happened, one saying what fixes it,
              and exactly one action — the design's rule for empty states.
              No illustration, no apology.
            */
            <div className="flex max-w-[34em] flex-col items-start gap-4 py-6">
              <ImageSlot
                direction="A chumash with a bookmark ribbon"
                src="/photos/p5-chumash-ribbon.jpg"
                alt=""
                height={200}
              />
              <h2 className="text-[19px] font-semibold">
                {filterChips.length > 0
                  ? t("emptyFilteredTitle")
                  : t("emptyTitle")}
              </h2>
              <p className="text-[15px] text-muted">
                {filterChips.length > 0
                  ? t("emptyFilteredBody", { count: totalDiscoverable })
                  : t("emptyBody")}
              </p>
              {filterChips.length > 0 && (
                <Link
                  href="/browse"
                  className="bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-slate-600"
                >
                  {t("widenSearch")}
                </Link>
              )}
              <InviteBlock line={tShare("inviteLine")} />
            </div>
          ) : mapView ? (
            <BrowseMapView
              key={JSON.stringify([selectedCountries, filters.region, filters.city, filters.near])}
              viewerCity={viewerCoords}
              placeFiltered={placeFilterCount > 0 || !!filters.near}
              profiles={profiles}
              currentUserId={user.id}
              viewerTopics={viewerTopics}
              connectStatuses={connectStatuses}
              photoUrls={photoUrls}
            />
          ) : (
            <>
              {profiles.length > 0 && (
                /* One column on a phone, two on a tablet, three on a desktop: a
                   card holds a name and a few tags, not a full row. */
                <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                  {profiles.map((profile) => (
                    <BrowseCard
                      key={profile.id}
                      profile={profile}
                      currentUserId={user.id}
                      viewerTopics={viewerTopics}
                      connectStatus={connectStatuses[profile.id]?.status ?? "none"}
                      requestId={connectStatuses[profile.id]?.requestId ?? null}
                      retryAfter={connectStatuses[profile.id]?.retryAfter ?? null}
                      photoUrl={photoUrls[profile.id] ?? null}
                      showName
                    />
                  ))}
                </ul>
              )}
              {pagedList && hasMore && (
                <div className="mt-8 flex justify-center">
                  <Link
                    href={{
                      pathname: "/browse",
                      query: { ...filterQuery, shown: String(shown + BROWSE_PAGE_SIZE) },
                    }}
                    scroll={false}
                    className="inline-flex min-h-[44px] items-center border border-slate-800 bg-background px-6 py-2 text-sm font-semibold hover:bg-surface"
                  >
                    {t("showMore")}
                  </Link>
                </div>
              )}
            </>
          )}
            </>
          )}
        </section>
      </div>
    </div>
    </>
  );
}
