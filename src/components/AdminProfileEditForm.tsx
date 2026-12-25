"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter, Link } from "@/i18n/navigation";
import {
  TOPIC_KEYS,
  OTHER_TOPIC,
  type TopicKey,
} from "@/lib/profile-options";
import { topicTitle } from "@/lib/topic-names";
import LocationFields, { type LocationValue } from "@/components/LocationFields";
import ErrorNote from "@/components/ErrorNote";

const inputClass =
  "border border-border bg-transparent px-3 py-2 text-[14px] focus:border-primary focus:ring-2 focus:ring-primary/30 focus:outline-none";

/** The label above a field: small, muted, with the value in body size. */
const fieldClass = "flex flex-col gap-1 text-[13px] text-muted";

const sectionHeading =
  "border-b border-border pb-1.5 text-[13px] font-medium tracking-[0.1em] text-muted uppercase";

export interface AdminEditableProfile {
  id: string;
  name: string;
  username: string;
  fullName: string;
  topics: TopicKey[];
  topicOther: string;
  topicDetail: string;
  country: string;
  region: string;
  city: string;
  neighborhood: string;
  meetingSpot: string;
  blurb: string;
}

/**
 * The admin's version of the profile form, and deliberately a short one.
 *
 * It carries the fields an admin would correct for somebody — a name, a
 * handle, where they are, what they want to learn, how they describe
 * themselves — and nothing that decides who may reach them or what the
 * site is allowed to show. Availability, the looking switch, hidden
 * fields and contact details stay the member's own, because each of
 * those is a choice rather than a fact that can be wrong.
 */
export default function AdminProfileEditForm({
  profile,
}: {
  profile: AdminEditableProfile;
}) {
  const t = useTranslations("Admin");
  const tProfile = useTranslations("Profile");
  const tCommon = useTranslations("Common");
  const locale = useLocale();
  const router = useRouter();

  const [name, setName] = useState(profile.name);
  const [username, setUsername] = useState(profile.username);
  const [fullName, setFullName] = useState(profile.fullName);
  const [topics, setTopics] = useState<TopicKey[]>(profile.topics);
  const [topicOther, setTopicOther] = useState(profile.topicOther);
  const [topicDetail, setTopicDetail] = useState(profile.topicDetail);
  const [location, setLocation] = useState<LocationValue>({
    country: profile.country,
    region: profile.region,
    city: profile.city,
    neighborhood: profile.neighborhood,
    meetingSpot: profile.meetingSpot,
  });
  const [blurb, setBlurb] = useState(profile.blurb);

  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaved(false);
    setError(null);

    if (topics.length === 0) {
      setError(tProfile("topicsRequired"));
      return;
    }

    setSaving(true);

    const response = await fetch("/api/admin/profile", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        profileId: profile.id,
        name,
        username,
        fullName,
        topics,
        topicOther: topics.includes(OTHER_TOPIC) ? topicOther : "",
        topicDetail,
        country: location.country,
        region: location.region,
        city: location.city,
        neighborhood: location.neighborhood,
        meetingSpot: location.meetingSpot,
        blurb,
      }),
    }).catch(() => null);

    setSaving(false);

    const result = await response?.json().catch(() => null);

    if (!response?.ok) {
      // The handle has its own two answers; everything else is one
      // message, because an admin cannot act on the difference between
      // a failed update and a failed upsert.
      if (result?.error === "username_taken") {
        setError(tProfile("usernameTaken"));
      } else if (result?.error === "username_invalid") {
        setError(tProfile("usernameInvalid"));
      } else {
        setError(t("editSaveFailed"));
      }
      return;
    }

    setSaved(true);
    router.refresh();
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-5">
      <p className="text-[13px] text-muted">{t("editIntro")}</p>

      <section className="flex flex-col gap-3">
        <h2 className={sectionHeading}>{t("editSectionName")}</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <label className={fieldClass}>
            {tProfile("displayName")}
            <input
              type="text"
              required
              maxLength={60}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={`${inputClass} text-foreground`}
            />
          </label>

          <label className={fieldClass}>
            {tProfile("fullName")}
            <input
              type="text"
              maxLength={120}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className={`${inputClass} text-foreground`}
            />
          </label>

          <label className={fieldClass}>
            {tProfile("username")}
            <input
              type="text"
              maxLength={20}
              value={username}
              dir="ltr"
              onChange={(e) => setUsername(e.target.value.trim().toLowerCase())}
              className={`${inputClass} text-foreground`}
            />
          </label>
        </div>
        <p className="text-[12px] text-muted">{tProfile("usernameHint")}</p>
      </section>

      <fieldset className="flex flex-col gap-3">
        <legend className="sr-only">{tProfile("topicsOfInterest")}</legend>
        <h2 className={sectionHeading}>{tProfile("topicsOfInterest")}</h2>
        <div className="grid grid-cols-2 gap-x-6 gap-y-1.5 sm:grid-cols-3">
          {TOPIC_KEYS.map((key) => (
            <label key={key} className="flex items-center gap-2 text-[14px]">
              <input
                type="checkbox"
                checked={topics.includes(key)}
                onChange={() =>
                  setTopics((prev) =>
                    prev.includes(key)
                      ? prev.filter((topic) => topic !== key)
                      : [...prev, key],
                  )
                }
                className="shrink-0 accent-primary"
              />
              {topicTitle(key, locale)}
            </label>
          ))}
        </div>

        {topics.includes(OTHER_TOPIC) && (
          <label className={`${fieldClass} sm:max-w-sm`}>
            {tProfile("topicOtherLabel")}
            <input
              type="text"
              maxLength={100}
              value={topicOther}
              onChange={(e) => setTopicOther(e.target.value)}
              className={`${inputClass} text-foreground`}
            />
          </label>
        )}

        <label className={`${fieldClass} sm:max-w-sm`}>
          {tProfile("topicDetailLabel")}
          <input
            type="text"
            maxLength={120}
            value={topicDetail}
            onChange={(e) => setTopicDetail(e.target.value)}
            className={`${inputClass} text-foreground`}
          />
        </label>
      </fieldset>

      <div className="flex flex-col gap-3">
        {/* required={false}: the rule that ties a location to meeting in
            person belongs to the member's own form, where the preference
            that triggers it can be changed in the same breath. */}
        <LocationFields
          value={location}
          onChange={setLocation}
          required={false}
        />
      </div>

      <section className="flex flex-col gap-3">
        <h2 className={sectionHeading}>{tProfile("blurb")}</h2>
        <label className="flex flex-col gap-1">
          <span className="sr-only">{tProfile("blurb")}</span>
          <textarea
            rows={3}
            maxLength={2000}
            value={blurb}
            onChange={(e) => setBlurb(e.target.value)}
            className={inputClass}
          />
        </label>
      </section>

      {error && <ErrorNote>{error}</ErrorNote>}
      {saved && <p className="text-sm text-accent">{t("editSaved")}</p>}

      {/* Save stays with you instead of living at the bottom of a long
          form. */}
      <div className="sticky bottom-0 -mx-6 flex flex-wrap items-center gap-4 border-t border-border bg-background px-6 py-3 sm:-mx-10 sm:px-10">
        <button
          type="submit"
          disabled={saving}
          className="rounded-sm bg-primary px-5 py-2 text-[14px] font-semibold text-primary-foreground disabled:opacity-50"
        >
          {tCommon("save")}
        </button>
        <Link
          href={`/admin/profiles/${profile.id}`}
          className="text-[13px] text-muted underline"
        >
          {t("backToProfile")}
        </Link>
      </div>
    </form>
  );
}
