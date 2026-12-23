"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import ErrorNote from "@/components/ErrorNote";
import { transition, type Choice, type Toggle } from "@/lib/activity-choice";

export default function NotificationChannel({ initial, owner, verified, countryAllowed, failed, reminders = null }: {
  initial: Choice; owner: string; verified: boolean; countryAllowed: boolean; failed: boolean;
  /** Session-reminder opt-in; null hides the switch (reminders are not offered). */
  reminders?: boolean | null;
}) {
  const t = useTranslations("Notifications");
  const a = useTranslations("Account");
  const [p, set] = useState(initial);
  const [rem, setRem] = useState(reminders);
  const [status, show] = useState<"idle" | "saving" | "saved" | "saveError">("idle");
  const eligible = verified && countryAllowed;
  const mixed = p.channel === "sms" && p.activity_emails;
  const locked = p.channel !== "email" && (!p.consent || p.stopped);

  async function save(key: Toggle) {
    const patch = transition(p, key, eligible);
    if (!patch || failed || status === "saving") return;
    show("saving");
    try {
      const client = createClient();
      const { data: { user } } = await client.auth.getUser();
      if (user?.id !== owner) throw new Error();
      const table = client.from("notification_preferences");
      // Refuse a stale write after a STOP, unsubscribe or another tab's edit.
      const write = p.updated_at
        ? table.update(patch).eq("id", owner).eq("updated_at", p.updated_at)
        : table.insert({ id: owner, ...patch });
      const { data, error } = await write.select("updated_at, sms_consent_at, sms_opted_out_at").single();
      if (error || !data?.updated_at) throw new Error();
      set({ ...p, ...patch, updated_at: data.updated_at, consent: !!data.sms_consent_at, stopped: !!data.sms_opted_out_at });
      show("saved");
    } catch {
      show("saveError");
    }
  }

  async function saveReminders(next: boolean) {
    if (failed || status === "saving") return;
    show("saving");
    try {
      const client = createClient();
      const { data: { user } } = await client.auth.getUser();
      if (user?.id !== owner) throw new Error();
      const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || null;
      const patch = { session_reminders: next, reminder_time_zone: zone };
      const table = client.from("notification_preferences");
      // Same stale-write guard as the channel choice above.
      const write = p.updated_at
        ? table.update(patch).eq("id", owner).eq("updated_at", p.updated_at)
        : table.insert({ id: owner, ...patch });
      const { data, error } = await write.select("updated_at").single();
      if (error || !data?.updated_at) throw new Error();
      set({ ...p, updated_at: data.updated_at });
      setRem(next);
      show("saved");
    } catch {
      show("saveError");
    }
  }

  function control(key: Toggle, label: string, checked: boolean) {
    return <label className="flex min-h-11 items-center gap-2 text-sm font-medium">
      <input type="checkbox" className="size-4 shrink-0 accent-primary"
        ref={node => { if (node) node.indeterminate = key === "email" && mixed; }}
        disabled={status === "saving" || !transition(p, key, eligible)}
        checked={checked} onChange={() => void save(key)} />
      {label}
    </label>;
  }

  if (failed) return <ErrorNote>{t("saveError")}</ErrorNote>;
  return <section id="sec-email" className="scroll-mt-24 rounded-2xl border border-border bg-surface p-3">
    <fieldset>
      <legend className="text-sm font-medium">{t("title")}</legend>
      <p className="text-sm text-muted">{t("hint")}</p>
      <div className="flex flex-wrap gap-x-5">
        {control("email", t("channelEmail"), p.activity_emails && !mixed)}
        {control("text", t("channelSms"), p.channel !== "email" && !p.stopped)}
      </div>
      <p className="text-xs text-muted">{p.stopped ? t("stoppedNote") : mixed ? t("fallbackNote") : !countryAllowed ? t("countryUnavailable") :
        !verified ? t("verifyPrompt") : t("stopNote")}</p>
    </fieldset>
    <div className="mt-3 border-t border-border">
      {control("weekly", a("newMemberEmailsLabel"), p.new_member_emails)}
      <p className="text-xs text-muted">{a("newMemberEmailsHint")}</p>
    </div>
    {rem !== null && <div className="mt-3 border-t border-border">
      <label className="flex min-h-11 items-center gap-2 text-sm font-medium">
        <input type="checkbox" className="size-4 shrink-0 accent-primary"
          disabled={status === "saving"} checked={rem} onChange={e => void saveReminders(e.target.checked)} />
        {t("remindersLabel")}
      </label>
      <p className="text-xs text-muted">{t("remindersHint")}</p>
    </div>}
    {(locked && !p.stopped) || status === "saveError" ? <ErrorNote>{t("saveError")}</ErrorNote> :
      <p role="status" className="text-xs">{status === "idle" ? null : t(status)}</p>}
  </section>;
}
