export type Choice = {
  channel: "email" | "sms" | "both";
  activity_emails: boolean;
  new_member_emails: boolean;
  updated_at: string | null;
  stopped: boolean;
  consent: boolean;
};
export type Toggle = "email" | "text" | "weekly";

export function transition(p: Choice, key: Toggle, eligible: boolean) {
  // 0035 can stamp missing consent on ANY update of an existing SMS row.
  // Hold inconsistent records. Never clear STOP from this surface.
  if (p.channel !== "email" && (!p.consent || p.stopped)) return null;
  if (key === "weekly") return { new_member_emails: !p.new_member_emails };
  // SMS with fallback is neither ordinary email nor a complete opt-out.
  if (p.channel === "sms" && p.activity_emails) return null;
  if (key === "email") {
    return p.channel === "sms"
      ? { activity_emails: true, channel: "both" as const }
      : { activity_emails: !p.activity_emails };
  }
  if (p.channel !== "email") return { channel: "email" as const };
  if (!eligible || p.stopped) return null;
  return { channel: "both" as const };
}
