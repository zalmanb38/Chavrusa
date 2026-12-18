/**
 * Age ranges are read through the `profile_age_ranges` view (migration 0071),
 * never from `profiles.age_range`: after migration 0072 a member session can
 * no longer select that column. The view returns the real value for the member
 * themself, admins and accepted chavrusas, '' for a stranger who hid it, and the
 * real value otherwise, so the screens' existing "hidden means blank" handling
 * keeps working unchanged.
 */

/**
 * Until migration 0071 is applied the view does not exist. The app may deploy
 * first, and a blank own age range would then be saved back over the real one,
 * so a missing view falls back to the raw column exactly as before. After 0072
 * the view always exists, so this path is dead; any other error stays closed.
 */
function viewMissing(error: unknown): boolean {
  const e = error as { code?: string; message?: string } | null;
  return !!e && (e.code === "42P01" || e.code === "PGRST205" || /profile_age_ranges/.test(e.message ?? ""));
}

type ViewReader = {
  from: (table: string) => {
    select: (columns: string) => {
      in: (column: string, values: string[]) => PromiseLike<{
        data: unknown;
        error: unknown;
      }>;
    };
  };
};

type HasId = { id?: string | null; age_range?: string };

/**
 * Fills `age_range` on every row that has an id, in place. A row the view does
 * not return (or a failed read) gets '', which every screen treats as "not
 * shown", so a failure can only hide an age, never reveal one.
 */
export async function attachAgeRanges(
  supabase: unknown,
  rows: ReadonlyArray<HasId | null | undefined>,
): Promise<void> {
  const present = rows.filter((r): r is HasId & { id: string } => !!r?.id);
  if (present.length === 0) return;
  const ids = [...new Set(present.map((r) => r.id))];
  let { data, error } = await (supabase as ViewReader)
    .from("profile_age_ranges")
    .select("id, age_range")
    .in("id", ids);
  if (error && viewMissing(error)) {
    ({ data, error } = await (supabase as ViewReader)
      .from("profiles")
      .select("id, age_range")
      .in("id", ids));
  }
  if (error) console.error("profile_age_ranges read failed", error);
  const byId = new Map(
    ((data ?? []) as { id: string; age_range: string | null }[]).map((r) => [
      r.id,
      r.age_range ?? "",
    ]),
  );
  for (const r of present) r.age_range = byId.get(r.id) ?? "";
}

/**
 * Ids whose visible age range is one of `ages`. A member who hid their age is
 * '' to everyone but their connections, so the filter cannot be used to guess a
 * hidden value. Returns null when no age filter is set.
 */
export async function idsWithAgeRange(
  supabase: unknown,
  ages: string[],
): Promise<string[] | null> {
  if (ages.length === 0) return null;
  let { data, error } = await (supabase as ViewReader)
    .from("profile_age_ranges")
    .select("id")
    .in("age_range", ages);
  if (error && viewMissing(error)) {
    ({ data, error } = await (supabase as ViewReader)
      .from("profiles")
      .select("id")
      .in("age_range", ages));
  }
  if (error) {
    console.error("profile_age_ranges filter failed", error);
    return [];
  }
  return ((data ?? []) as { id: string }[]).map((r) => r.id);
}
