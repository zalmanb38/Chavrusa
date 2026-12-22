/** A time zone as a person says it: "America/New_York" is "New York", "Asia/Jerusalem" is "Jerusalem". The stored value never changes. */
export function friendlyTimeZone(zone: string): string {
  if (zone === "UTC" || zone === "Etc/UTC") return "UTC";
  const last = zone.split("/").pop() ?? zone;
  return last.replace(/_/g, " ");
}
