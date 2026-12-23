"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import type { TopicKey } from "@/lib/profile-options";

/**
 * Three starting points for someone who does not know which of the
 * subjects to pick. Shown only while nothing is ticked; picking one ticks
 * existing subjects (no new fields), and the member can change them.
 */
export default function SubjectStartHere({
  onPick,
}: {
  onPick: (keys: TopicKey[]) => void;
}) {
  const t = useTranslations("Profile");
  const [dismissed, setDismissed] = useState(false);
  if (dismissed) return null;
  const btn =
    "min-h-11 rounded-lg border border-border bg-surface px-3 py-2 text-sm font-medium hover:bg-neutral-100";
  return (
    <div role="group" aria-label={t("startHereTitle")} className="flex flex-col gap-2">
      <p className="text-sm font-medium">{t("startHereTitle")}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={btn} onClick={() => onPick(["dafYomi"])}>
          {t("startHereDaily")}
        </button>
        <button type="button" className={btn} onClick={() => onPick(["parsha", "chumash"])}>
          {t("startHereParsha")}
        </button>
        <button type="button" className={btn} onClick={() => setDismissed(true)}>
          {t("startHereBrowse")}
        </button>
      </div>
    </div>
  );
}
