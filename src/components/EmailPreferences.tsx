"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import ErrorNote from "@/components/ErrorNote";

/**
 * Which emails the site may send: the ones about the reader's own
 * requests, chavrusas and messages, and the weekly "people have joined
 * who learn what you learn".
 *
 * Not account email — confirming an address, resetting a password — which
 * has no switch here and no unsubscribe link in it either: there would be
 * no way back into the account afterwards.
 *
 * Saves on the flip rather than waiting for the profile form's Save
 * button below it. A notification preference is the one setting people
 * change in a hurry, usually because they want it to stop, and a switch
 * that needs a second click somewhere else to take effect is a switch
 * that did not work.
 */
export default function EmailPreferences({
  initialEnabled,
  initialActivityEnabled,
}: {
  /** The weekly new-members email. */
  initialEnabled: boolean;
  /** Email about their own requests, chavrusas and messages. */
  initialActivityEnabled: boolean;
}) {
  const t = useTranslations("Account");
  const [enabled, setEnabled] = useState(initialEnabled);
  const [activityEnabled, setActivityEnabled] = useState(
    initialActivityEnabled,
  );
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  async function save(
    column: "new_member_emails" | "activity_emails",
    next: boolean,
    revert: (value: boolean) => void,
  ) {
    setError(null);
    setSaved(false);

    const supabase = createClient();
    const { data: userData } = await supabase.auth.getUser();
    const id = userData.user?.id;

    if (!id) {
      revert(!next);
      setError(t("emailPrefsError"));
      return;
    }

    const { error: updateError } = await supabase
      .from("notification_preferences")
      .upsert({ id, [column]: next }, { onConflict: "id" });

    if (updateError) {
      revert(!next);
      setError(t("emailPrefsError"));
      return;
    }

    setSaved(true);
  }

  return (
    <section className="flex flex-col gap-4 border-t border-border pt-5">
      <div className="flex flex-col gap-1.5">
        <label className="flex items-center gap-2 text-sm font-medium">
          <input
            type="checkbox"
            checked={activityEnabled}
            onChange={(e) => {
              const next = e.target.checked;
              setActivityEnabled(next);
              void save("activity_emails", next, setActivityEnabled);
            }}
            className="accent-primary h-4 w-4 shrink-0"
            aria-describedby="activity-emails-hint"
          />
          {t("activityEmailsLabel")}
        </label>
        <p id="activity-emails-hint" className="text-xs text-muted">
          {t("activityEmailsHint")}
        </p>
      </div>

      <div className="flex flex-col gap-1.5">
        <label className="flex items-center gap-2 text-sm font-medium">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(e) => {
              const next = e.target.checked;
              setEnabled(next);
              void save("new_member_emails", next, setEnabled);
            }}
            className="accent-primary h-4 w-4 shrink-0"
            aria-describedby="new-member-emails-hint"
          />
          {t("newMemberEmailsLabel")}
        </label>
        <p id="new-member-emails-hint" className="text-xs text-muted">
          {t("newMemberEmailsHint")}
        </p>
      </div>

      {saved && <p className="text-xs text-accent">{t("emailPrefsSaved")}</p>}
      {error && <ErrorNote>{error}</ErrorNote>}
    </section>
  );
}
