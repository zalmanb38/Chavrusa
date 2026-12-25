"use client";

import { useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { createClient } from "@/lib/supabase/client";
import { isValidOptionalPhone } from "@/lib/country-codes";
import {
  LANGUAGE_CODES,
  TOPIC_KEYS,
  isTopicKey,
  LEVELS,
  PREFERENCES,
  OTHER_TOPIC,
  AGE_RANGES,
  ageRangeLabel,
  isAgeRange,
  STUDY_LANGUAGE_CODES,
  FREQUENCIES,
  TIMES_OF_DAY,
  SESSION_LENGTHS,
  frequencyMessageKey,
  timeOfDayMessageKey,
  type StudyLanguageCode,
  levelMessageKey,
  preferenceMessageKey,
  type Profile,
  type LanguageCode,
  type TopicKey,
  type Level,
  type Preference,
} from "@/lib/profile-options";
import { topicTitle } from "@/lib/topic-names";
import type { ProfileContacts } from "@/lib/contacts";
import LocationFields, { type LocationValue } from "@/components/LocationFields";
import { locationRequired } from "@/lib/locations";
import ErrorNote from "@/components/ErrorNote";
import RequiredMark from "@/components/RequiredMark";
import { ANCHORS } from "@/lib/profile-progress";

const inputClass =
  "rounded-xl border border-border bg-transparent px-3.5 py-2 text-sm focus:border-primary focus:ring-2 focus:ring-primary/30 focus:outline-none";

function toggle<T>(list: T[], value: T): T[] {
  return list.includes(value)
    ? list.filter((v) => v !== value)
    : [...list, value];
}

/**
 * Loose on purpose: something@something.something. A wrong address costs
 * what a wrong phone number costs, which is checked no harder, and the
 * strict rule rejects addresses that work.
 */
function isValidOptionalEmail(raw: string): boolean {
  const value = raw.trim();
  if (value === "") return true;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export default function ProfileForm({
  initialProfile,
  initialContacts,
  initialFullName,
  accountEmail,
  titleInMasthead = false,
}: {
  initialProfile: Profile | null;
  initialContacts: ProfileContacts | null;
  initialFullName: string;
  /** Offered as a one-click fill, never filled in by itself. */
  accountEmail: string;
  /** The page is showing the heading above the form, in its masthead. */
  titleInMasthead?: boolean;
}) {
  const t = useTranslations("Profile");
  const tCommon = useTranslations("Common");
  const tSec = useTranslations("ProfileSections");
  const tLocation = useTranslations("Location");
  const tLanguages = useTranslations("Languages");
  const locale = useLocale();
  const router = useRouter();

  const [name, setName] = useState(initialProfile?.name ?? "");
  const [spokenOpen, setSpokenOpen] = useState(false);
  const [studyOpen, setStudyOpen] = useState(false);
  const [fullName, setFullName] = useState(initialFullName);
  const [languages, setLanguages] = useState<LanguageCode[]>(
    initialProfile?.languages ?? [],
  );
  const [topics, setTopics] = useState<TopicKey[]>(
    // Drop keys no longer offered (e.g. a retired subject), so the next save
    // strips them from the stored array.
    (initialProfile?.topics ?? []).filter(isTopicKey),
  );
  const [topicDetail, setTopicDetail] = useState(
    initialProfile?.topic_detail ?? "",
  );
  const [topicOther, setTopicOther] = useState(
    initialProfile?.topic_other ?? "",
  );
  const [level, setLevel] = useState<Level | "">(initialProfile?.level ?? "");
  const [location, setLocation] = useState<LocationValue>({
    country: initialProfile?.country ?? "",
    region: initialProfile?.region ?? "",
    city: initialProfile?.city ?? "",
    neighborhood: initialProfile?.neighborhood ?? "",
    meetingSpot: initialProfile?.meeting_spot ?? "",
  });
  const [preference, setPreference] = useState<Preference>(
    initialProfile?.preference ?? "both",
  );
  const [availability, setAvailability] = useState(
    initialProfile?.availability ?? "",
  );
  const [ageRange, setAgeRange] = useState(initialProfile?.age_range ?? "");
  const [studyLanguages, setStudyLanguages] = useState<StudyLanguageCode[]>(
    initialProfile?.study_languages ?? [],
  );
  const [frequency, setFrequency] = useState(initialProfile?.frequency ?? "");
  const [timeOfDay, setTimeOfDay] = useState(initialProfile?.time_of_day ?? "");
  const [sessionLength, setSessionLength] = useState(
    initialProfile?.session_length ?? "",
  );
  const [blurb, setBlurb] = useState(initialProfile?.blurb ?? "");
  // Sensitive fields default to visible — the point is to let people opt
  // out, not to make them opt in to being findable.
  const [hiddenFields, setHiddenFields] = useState<string[]>(
    initialProfile?.hidden_fields ?? [],
  );
  // Defaults to true for someone with no row yet: a new profile is being
  // filled in by somebody who came here to find a chavrusa.
  const [isLooking, setIsLooking] = useState(
    initialProfile?.is_looking ?? true,
  );
  const [whatsapp, setWhatsapp] = useState(initialContacts?.whatsapp ?? "");
  const [contactPhone, setContactPhone] = useState(
    initialContacts?.contact_phone ?? "",
  );
  // First-time setup only: with no contact detail of any kind saved yet, the verified sign-up address is filled in so the
  // required contact field is not an obstacle. It is still only a form value: contact details are shared only with a
  // confirmed chavrusa, never shown while browsing, and nothing is saved until the member saves. Anything already saved
  // (including a deliberately different or emptied email next to another detail) is left exactly as it is.
  const hasSavedContact = [initialContacts?.whatsapp, initialContacts?.contact_phone, initialContacts?.contact_email, initialContacts?.zoom_link].some((v) => (v ?? "").trim() !== "");
  const [contactEmail, setContactEmail] = useState(
    initialContacts?.contact_email ?? (hasSavedContact ? "" : accountEmail),
  );
  // No longer offered, and never sent back: a Zoom link saved while the
  // field existed stays in the database and keeps being shown to a
  // confirmed chavrusa, so it still counts as a way to be reached.
  const savedZoomLink = (initialContacts?.zoom_link ?? "").trim();

  // Existing profiles had their public name derived from a full name they
  // never chose, so say so once rather than letting a mangled surname sit
  // there unexplained.
  // Only meaningful when there's a derived name sitting there. A brand-new
  // signup has display_name_set false too, but nothing was shortened for
  // them, so the explanation would just be confusing.
  const needsDisplayNamePrompt =
    initialProfile !== null &&
    !initialProfile.display_name_set &&
    (initialProfile.name ?? "").trim() !== "";

  const [saving, setSaving] = useState(false);
  const [success, setSuccess] = useState(false);
  // Unsaved edits, and whether the form's own Save (at its foot) is on screen: the floating Save shows only while there are
  // pending edits and the foot is out of view, so it never covers a field it is not needed for.
  const [dirty, setDirty] = useState(false);
  const [footVisible, setFootVisible] = useState(true);
  const footRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = footRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setFootVisible(e.isIntersecting));
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const [error, setError] = useState<string | null>(null);
  const errorRef = useRef<HTMLDivElement>(null);

  // The error is rendered at the foot of the form, but Save is a sticky
  // bar, so on a phone the person is looking at the middle of the form
  // when they press it and a refusal below the fold looks like nothing
  // happened. Bring the message to them.
  useEffect(() => {
    if (error) {
      errorRef.current?.scrollIntoView({
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "auto"
          : "smooth",
        block: "center",
      });
    }
  }, [error]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSuccess(false);
    setError(null);

    // Nothing on Browse works without this one: a profile with no
    // subject gives a reader nothing to decide on and matches nobody's
    // filters, so it is worth stopping here rather than saving a card
    // that cannot be found.
    if (topics.length === 0) {
      setError(t("topicsRequired"));
      return;
    }

    // Someone who only meets in person can't be matched without somewhere
    // to meet, so this is the one case where location is compulsory.
    if (
      locationRequired(preference) &&
      (!location.country || !location.city.trim())
    ) {
      setError(tLocation("requiredError"));
      return;
    }

    // A profile nobody can reach is a dead end at the last step, after
    // two people have already agreed to learn together, so one way in is
    // the floor. Which one is up to the person.
    if (
      !whatsapp.trim() &&
      !contactPhone.trim() &&
      !contactEmail.trim() &&
      !savedZoomLink
    ) {
      setError(t("contactRequired"));
      return;
    }

    // The two contact numbers are handed to a confirmed match as their
    // way of reaching this person, so an unusable one is worth catching
    // here rather than discovering when someone tries to dial it.
    if (!isValidOptionalPhone(whatsapp) || !isValidOptionalPhone(contactPhone)) {
      setError(t("contactPhoneInvalid"));
      return;
    }

    if (!isValidOptionalEmail(contactEmail)) {
      setError(t("contactEmailInvalid"));
      return;
    }

    setSaving(true);

    const supabase = createClient();
    // One call, one transaction. These were three sequential upserts, and
    // a failure on the second or third left the first saved with no way
    // back — a profile half-written, reported as a generic error.
    const { error: saveError } = await supabase.rpc("save_profile", {
      p_profile: {
        name,
        languages,
        topics,
        topic_other: topics.includes(OTHER_TOPIC) ? topicOther.trim() : "",
        topic_detail: topicDetail.trim(),
        level: level || null,
        city: location.city.trim(),
        country: location.country,
        region: location.region,
        neighborhood: location.neighborhood.trim(),
        meeting_spot: location.meetingSpot.trim(),
        preference,
        availability,
        age_range: ageRange,
        study_languages: studyLanguages,
        frequency,
        time_of_day: timeOfDay,
        session_length: sessionLength,
        blurb: blurb.trim(),
        hidden_fields: hiddenFields,
        is_looking: isLooking,
        // Saving the form is the person confirming their public name,
        // whether they edited the derived one or left it as it stands.
        display_name_set: true,
      },
      p_full_name: fullName.trim(),
      // zoom_link is deliberately absent rather than empty: 0040 reads a
      // missing key as "leave it alone", so a link saved while the field
      // was still offered survives every later save.
      p_contacts: {
        whatsapp: whatsapp.trim(),
        contact_phone: contactPhone.trim(),
        contact_email: contactEmail.trim(),
      },
    });

    setSaving(false);

    if (saveError) {
      // The handle is checked while someone types, but the window between
      // that answer and this save belongs to whoever gets there first, so
      // the clash has to be sayable here too.
      if (saveError.message === "username_taken") {
        setError(t("usernameTaken"));
      } else if (saveError.message === "username_invalid") {
        setError(t("usernameInvalid"));
      } else {
        setError(saveError.message);
      }
      return;
    }

    setSuccess(true);
    setDirty(false);
    router.refresh();
  }

  return (
    <form
      onSubmit={handleSubmit}
      onChange={() => { setDirty(true); setSuccess(false); }}
      onInput={() => setDirty(true)}
      onClickCapture={(e) => { if ((e.target as HTMLElement).closest("[aria-pressed], [role='checkbox'], [role='radio'], [role='switch']")) setDirty(true); }}
      className="form-roles flex flex-col gap-3"
    >
      {/* The page puts this in its masthead, over the photograph; it is
          still rendered here wherever the form is used without one. */}
      {!titleInMasthead && (
        <h1 className="text-[1.75rem] font-semibold sm:text-[28px]">
          {initialProfile?.name ? t("editTitle") : t("title")}
        </h1>
      )}
      {!initialProfile?.name && (
        <p className="text-sm text-muted">{t("completeYourProfile")}</p>
      )}

      {/* Said once, at the top, because the alternative is tagging forty
          fields "optional" — and a form where nearly every label carries
          a tag is no easier to skim than one where none does. */}
      <p className="text-sm text-muted">
        {/* An asterisk is a neutral character, so at the head of a Hebrew
            line it would be laid out as if it belonged to the Latin run
            and jump to the far end. bdi isolates it, and it stays where
            the sentence starts. */}
        {locale !== "en" && <bdi aria-hidden="true" className="text-clay">
          *
        </bdi>}{" "}
        {/* The asterisk inside the sentence matches the red mark on the fields. */}
        {t("formRequiredLegend").split("*").flatMap((part, i) => (i ? [<bdi key={i} className="text-clay">*</bdi>, part] : [part]))}
      </p>

      {needsDisplayNamePrompt && (
        <div className="flex flex-col gap-1 rounded-2xl border border-primary/60 bg-primary/10 p-4">
          <p className="font-medium">{t("displayNamePromptTitle")}</p>
          <p className="text-sm text-muted">{t("displayNamePromptBody")}</p>
        </div>
      )}

      {/*
        First, because it decides whether anything else on this page is
        seen at all. A switch rather than a button: it is a standing
        answer to "are you looking?", not an action taken once, and
        someone whose circumstances change should find it where they left
        it.
      */}
      <section id="sec-about" className="royal-card flex scroll-mt-24 flex-col gap-2.5 p-4">
        <h2 className="border-b-2 border-brass pb-2 text-xl font-semibold">{tSec("about")}</h2>
      <div
        id={ANCHORS.looking}
        className="flex scroll-mt-20 flex-col gap-1.5"
      >
        {/* One line: the box sits with its own wording, so the section
            needs no separate heading above it to repeat. */}
        <label className="flex items-center gap-2 text-sm font-medium">
          <input
            type="checkbox"
            checked={isLooking}
            onChange={(e) => setIsLooking(e.target.checked)}
            className="accent-primary h-4 w-4 shrink-0"
            aria-describedby="looking-hint"
          />
          {t("lookingLegend")}
        </label>
        <p id="looking-hint" className="text-xs text-muted">
          {t("lookingHint")}
        </p>
        {/* Said only to the people it is actually about. Somebody who has
            just found a chavrusa is the one most likely to read this
            switch as "I'm done" and turn it off by reflex. */}
        {(initialProfile?.match_count ?? 0) > 0 && (
          <p className="text-xs text-muted">{t("lookingMatchedNote")}</p>
        )}
      </div>

      {/* Two to a row from sm. These are short answers, and a column of
          one-line fields each the width of the page reads as a longer
          form than it is. */}
      <div className="grid gap-5 sm:grid-cols-2">
      <label
        id={ANCHORS.name}
        className="flex scroll-mt-20 flex-col gap-1.5 text-sm"
      >
        <span>
          <RequiredMark /> {t("displayName")}
        </span>
        <input
          type="text"
          required
          maxLength={60}
          value={name}
          placeholder={t("displayNamePlaceholder")}
          onChange={(e) => setName(e.target.value)}
          className={inputClass}
        />
        <span className="text-xs text-muted">{t("displayNameHint")}</span>
      </label>

      <label className="flex flex-col gap-1.5 text-sm">
        {t("fullName")}
        <input
          type="text"
          maxLength={120}
          value={fullName}
          placeholder={t("fullNamePlaceholder")}
          onChange={(e) => setFullName(e.target.value)}
          className={inputClass}
        />
        <span className="text-xs text-muted">{t("fullNameHint")}</span>
      </label>

      </div>



      <fieldset className="flex flex-col gap-2.5 border-t border-border pt-4">
        <legend className="px-1 text-sm font-medium">
          {t("languagesSpoken")}
        </legend>
        <button type="button" aria-expanded={spokenOpen} aria-controls="spoken-options"
          onClick={() => setSpokenOpen(v => !v)}
          className="flex min-h-11 items-center justify-between rounded-lg border border-border px-3 text-start text-sm md:hidden">
          <span>{languages.map(code => tLanguages(code)).join(", ") || t("languagesSpoken")}</span>
          <span aria-hidden="true">{spokenOpen ? "▴" : "▾"}</span>
        </button>
        <div id="spoken-options" className={`${spokenOpen ? "grid" : "hidden"} grid-cols-2 gap-2 md:grid md:grid-cols-5`}>
          {LANGUAGE_CODES.map((code) => (
            <label key={code} className="flex min-h-10 items-center gap-2 text-sm md:min-h-7">
              <input
                type="checkbox"
                checked={languages.includes(code)}
                onChange={() => setLanguages((prev) => toggle(prev, code))}
                className="accent-primary"
              />
              {tLanguages(code)}
            </label>
          ))}
        </div>
      </fieldset>


      <label className="flex flex-col gap-1.5 text-sm">
        {t("ageRange")}
        <select
          value={ageRange}
          onChange={(e) => setAgeRange(e.target.value)}
          className={inputClass}
        >
          <option value="">{t("ageRangeUnset")}</option>
          {/* A value saved under an older set of ranges is kept as its own
              option. Without it the select would show no match, quietly
              reset to "unset", and save that over the person's answer the
              next time they edited anything else on the page. */}
          {ageRange && !isAgeRange(ageRange) && (
            <option value={ageRange}>{ageRange}</option>
          )}
          {AGE_RANGES.map((range) => (
            <option key={range} value={range}>
              {ageRangeLabel(range, t)}
            </option>
          ))}
        </select>
        {ageRange && (
          <span className="flex items-center gap-2 text-xs text-muted">
            <input
              type="checkbox"
              checked={!hiddenFields.includes("age_range")}
              onChange={() =>
                setHiddenFields((prev) =>
                  prev.includes("age_range")
                    ? prev.filter((f) => f !== "age_range")
                    : [...prev, "age_range"],
                )
              }
              className="accent-primary"
            />
            {t("showOnProfile")}
          </span>
        )}
        <span className="text-xs text-muted">{t("ageRangeVisibilityHint")}</span>
      </label>
      </section>

      <section id="sec-subjects" className="royal-card flex scroll-mt-24 flex-col gap-2.5 p-4">
        <h2 className="border-b-2 border-brass pb-2 text-xl font-semibold">{tSec("subjects")}</h2>
      <fieldset
        id={ANCHORS.subjects}
        className="flex scroll-mt-20 flex-col gap-4 border-t border-border pt-4"
      >
        <legend className="px-1 text-sm font-medium">
          <RequiredMark /> {t("topicsOfInterest")}
        </legend>
        {/* Said to everybody, before they tick anything, and in the
            page's ordinary voice rather than as a quiet footnote. The
            whole of Browse now reads these boxes as "subjects this
            person wants a chavrusa for", so the instruction has to be
            read before the boxes, not after a match. (Zalman,
            2 Dec 2026.) */}
        <p className="text-sm leading-relaxed">{t("topicsUncheckHint")}</p>
        {/* Optional, collapsed and easy to ignore: gentle first subjects for
            someone unsure what to pick. Tapping one only adds it; every
            subject stays freely choosable. */}
        {(topics.length === 0 || level === "beginner") && (
          <details className="rounded-lg border border-border px-3 py-2 text-sm">
            <summary className="cursor-pointer font-medium">{t("startToggle")}</summary>
            <p className="mt-2 leading-relaxed text-muted">{t("startIntro")}</p>
            <ul className="mt-2 flex flex-col gap-1.5">
              {(["chumash", "tehillim", "mishnah", "pirkeiAvos", "halacha", "chassidus"] as const).map((key) => (
                <li key={key}>
                  <button
                    type="button"
                    onClick={() => setTopics((prev) => (prev.includes(key) ? prev : toggle(prev, key)))}
                    className="text-start underline-offset-2 hover:underline"
                  >
                    <span className="font-medium">{topicTitle(key, locale)}</span>
                    {" — "}
                    {t(`start_${key}`)}
                    {topics.includes(key) ? " ✓" : ""}
                  </button>
                </li>
              ))}
            </ul>
          </details>
        )}
        {/* Columns sized to the longest pair of names rather than to a
            share of the row: an even split left the two columns far
            apart, with every label trailing white space. One column on a
            phone, where the pair needs the full width; three where there
            is room, which takes seventeen subjects from nine rows to
            six. */}
        <div className="grid grid-cols-2 gap-x-4 px-1 sm:grid-cols-3 md:grid-cols-4">
          {TOPIC_KEYS.map((key) => (
            <label key={key} className="flex min-h-11 items-center gap-2 text-[0.95rem] md:min-h-9">
              <input
                type="checkbox"
                checked={topics.includes(key)}
                onChange={() => setTopics((prev) => toggle(prev, key))}
                className="size-[1.1rem] shrink-0 accent-primary"
              />
              {topicTitle(key, locale)}
            </label>
          ))}
        </div>

        {topics.includes(OTHER_TOPIC) && (
          <label className="flex flex-col gap-1.5 text-sm">
            {t("topicOtherLabel")}
            <input
              type="text"
              maxLength={100}
              value={topicOther}
              placeholder={t("topicOtherPlaceholder")}
              onChange={(e) => setTopicOther(e.target.value)}
              className={inputClass}
            />
          </label>
        )}

        {/* One optional line carrying what a checkbox cannot: which
            masechta, which chelek, which perek, bekius or iyun. It is
            what keeps the list at twenty boxes rather than a hundred,
            and the keyword box on Browse searches it. */}
        <label className="flex flex-col gap-1.5 text-sm">
          {t("topicDetailLabel")}
          <input
            type="text"
            maxLength={120}
            value={topicDetail}
            placeholder={t("topicDetailPlaceholder")}
            onChange={(e) => setTopicDetail(e.target.value)}
            className={inputClass}
          />
          <span className="text-[13px] text-muted">{t("topicDetailHint")}</span>
        </label>
      </fieldset>

      <label className="flex flex-col gap-1.5 text-sm">
        {t("learningLevel")}
        <select
          value={level}
          onChange={(e) => setLevel(e.target.value as Level | "")}
          className={`${inputClass} bg-transparent`}
        >
          <option value="">{t("levelUnset")}</option>
          {LEVELS.map((l) => (
            <option key={l} value={l}>
              {t(levelMessageKey[l])}
            </option>
          ))}
        </select>
      </label>
      </section>

      <section id="sec-more" className="royal-card flex scroll-mt-24 flex-col gap-2.5 p-4">
        <h2 className="border-b-2 border-brass pb-2 text-xl font-semibold">{tSec("more")}</h2>
      <fieldset className="flex flex-col gap-2.5 border-t border-border pt-4">
        <legend className="px-1 text-sm font-medium">
          {t("studyLanguages")}
        </legend>
        <p className="-mt-2 text-xs text-muted">{t("studyLanguagesHint")}</p>
        <button type="button" aria-expanded={studyOpen} aria-controls="study-options"
          onClick={() => setStudyOpen(v => !v)}
          className="flex min-h-11 items-center justify-between rounded-lg border border-border px-3 text-start text-sm md:hidden">
          <span>{studyLanguages.map(code => tLanguages(code)).join(", ") || t("studyLanguages")}</span>
          <span aria-hidden="true">{studyOpen ? "▴" : "▾"}</span>
        </button>
        <div id="study-options" className={`${studyOpen ? "grid" : "hidden"} grid-cols-2 gap-2 md:grid md:grid-cols-3`}>
          {STUDY_LANGUAGE_CODES.map((code) => (
            <label key={code} className="flex min-h-10 items-center gap-2 text-sm md:min-h-7">
              <input
                type="checkbox"
                checked={studyLanguages.includes(code)}
                onChange={() => setStudyLanguages((prev) => toggle(prev, code))}
                className="accent-primary"
              />
              {tLanguages(code)}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-3">
        <label className="flex flex-col gap-1.5 text-sm">
          {t("frequency")}
          <select
            value={frequency}
            onChange={(e) => setFrequency(e.target.value)}
            className={inputClass}
          >
            <option value="">{t("noPreference")}</option>
            {FREQUENCIES.map((f) => (
              <option key={f} value={f}>
                {t(frequencyMessageKey[f])}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1.5 text-sm">
          {t("timeOfDay")}
          <select
            value={timeOfDay}
            onChange={(e) => setTimeOfDay(e.target.value)}
            className={inputClass}
          >
            <option value="">{t("noPreference")}</option>
            {TIMES_OF_DAY.map((tod) => (
              <option key={tod} value={tod}>
                {t(timeOfDayMessageKey[tod])}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1.5 text-sm">
          {t("sessionLength")}
          <select
            value={sessionLength}
            onChange={(e) => setSessionLength(e.target.value)}
            className={inputClass}
          >
            <option value="">{t("noPreference")}</option>
            {SESSION_LENGTHS.map((len) => (
              <option key={len} value={len}>
                {t("sessionLengthValue", { minutes: Number(len) })}
              </option>
            ))}
          </select>
        </label>
      </div>

      <label
        id={ANCHORS.blurb}
        className="flex scroll-mt-20 flex-col gap-1.5 text-sm"
      >
        {t("blurb")}
        <textarea
          value={blurb}
          maxLength={400}
          rows={3}
          placeholder={t("blurbPlaceholder")}
          onChange={(e) => setBlurb(e.target.value)}
          className={inputClass}
        />
        <span className="text-xs text-muted">{t("blurbHint")}</span>
      </label>

      <fieldset className="flex flex-col gap-2.5 border-t border-border pt-4">
        <legend className="px-1 text-sm font-medium">
          {t("formLearningPreference")}
        </legend>
        <div className="flex flex-wrap gap-4">
          {PREFERENCES.map((p) => (
            <label key={p} className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name="preference"
                checked={preference === p}
                onChange={() => setPreference(p)}
                className="accent-primary"
              />
              {t(preferenceMessageKey[p])}
            </label>
          ))}
        </div>
      </fieldset>

      <div id={ANCHORS.location} className="scroll-mt-20">
        <LocationFields
          value={location}
          onChange={setLocation}
          required={locationRequired(preference)}
        />
      </div>

      <label className="flex flex-col gap-1.5 text-sm">
        {t("availability")}
        <textarea
          value={availability}
          placeholder={t("availabilityPlaceholder")}
          onChange={(e) => setAvailability(e.target.value)}
          rows={3}
          className={inputClass}
        />
      </label>

      </section>

      <section id="sec-contact" className="royal-card flex scroll-mt-24 flex-col gap-2.5 p-4">
        <h2 className="border-b-2 border-brass pb-2 text-xl font-semibold">{tSec("contact")}</h2>
      <fieldset
        id={ANCHORS.contact}
        className="flex scroll-mt-20 flex-col gap-4 border-t border-border pt-5"
      >
        <legend className="px-1 text-sm font-medium">
          <RequiredMark /> {t("contactSectionTitle")}
        </legend>
        <p className="-mt-2 text-xs text-muted">{t("contactSectionHint")}</p>
        {/* Said in the section as well as in the error: the asterisk sits
            on the heading because any one of the three satisfies it, and
            a mark on a group needs a sentence to be read correctly. */}
        <p className="-mt-1 text-xs text-muted">{t("contactRequiredHint")}</p>

        <div className="grid gap-5 sm:grid-cols-3">
        <label className="flex flex-col gap-1.5 text-sm">
          {t("whatsapp")}
          <input
            type="text"
            value={whatsapp}
            placeholder={t("whatsappPlaceholder")}
            onChange={(e) => setWhatsapp(e.target.value)}
            className={inputClass}
          />
        </label>

        <label className="flex flex-col gap-1.5 text-sm">
          {t("contactPhone")}
          <input
            type="text"
            value={contactPhone}
            placeholder={t("contactPhonePlaceholder")}
            onChange={(e) => setContactPhone(e.target.value)}
            className={inputClass}
          />
        </label>

        <label className="flex flex-col gap-1.5 text-sm">
          {t("contactEmail")}
          <input
            type="email"
            value={contactEmail}
            placeholder={t("contactEmailPlaceholder")}
            onChange={(e) => setContactEmail(e.target.value)}
            className={inputClass}
          />
        </label>
        </div>
        {/* Pre-filled only on first setup (see above); afterwards it is
            offered, never filled in by itself. */}
        {accountEmail && contactEmail.trim() !== accountEmail && (
          <button
            type="button"
            onClick={() => setContactEmail(accountEmail)}
            className="-mt-1 w-fit text-sm text-primary underline underline-offset-4"
          >
            {t("useAccountEmail", { email: accountEmail })}
          </button>
        )}
      </fieldset>
      </section>

      {error && (
        <div ref={errorRef} className="scroll-mb-24">
          <ErrorNote>{error}</ErrorNote>
        </div>
      )}

      {/*
        Save travels with you.

        The form is the longest page on the site, and the button used to
        sit at the end of it: somebody who corrected their city had to
        scroll past everything below it to save the correction, which is
        exactly the moment a form loses an edit. Sticky to the bottom of
        the viewport, on the page's own ground so the fields do not show
        through it.
      */}
      <div ref={footRef} className="royal-card flex flex-wrap items-center justify-end gap-4 px-4 py-3">
        <button
          type="submit"
          disabled={saving}
          className="w-fit rounded-full bg-[#d9b25f] px-6 py-2.5 text-sm font-semibold text-[#0a1a31] shadow-sm disabled:opacity-50"
        >
          {t("saveChanges")}
        </button>
        <p role="status" aria-live="polite" className="text-sm text-[#7a5a14]">
          {dirty ? <span className="inline-flex items-center gap-2"><span aria-hidden="true" className="h-2 w-2 rounded-full bg-[#d9b25f]" />{t("unsavedChanges")}</span> : success ? t("saveSuccess") : null}
        </p>
      </div>
      {dirty && !footVisible ? (
        <button
          type="submit"
          disabled={saving}
          className="fixed bottom-[calc(1rem+env(safe-area-inset-bottom))] end-4 z-20 inline-flex min-h-11 items-center gap-2 rounded-full bg-[#d9b25f] px-5 text-sm font-semibold text-[#0a1a31] shadow-lg ring-1 ring-[#0a1a31]/20 disabled:opacity-50"
        >
          <span aria-hidden="true" className="h-2 w-2 rounded-full bg-[#0a1a31]" />
          {t("saveChanges")}
        </button>
      ) : null}
    </form>
  );
}
