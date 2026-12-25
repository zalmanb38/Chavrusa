import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { CompatInput } from "@/lib/suggestions";
import type { Level, Side } from "./model";
import { validateAnswers } from "./validate";

const LEVELS = ["beginner", "intermediate", "advanced"];
const level = (x: unknown): Level => (typeof x === "string" && LEVELS.includes(x) ? (x as Level) : null);

/**
 * Loads the viewer's and the candidates' private answers for ranking. Service role only (the database function refuses everyone
 * else), called from the Suggested page on the server; the answers are scored there and never returned or serialised. Any failure
 * returns undefined, so Suggested simply ranks as it did before.
 */
export async function loadCompatInput(
  viewerId: string,
  viewerLevel: unknown,
  candidates: ReadonlyArray<{ id: string; level: unknown }>,
): Promise<CompatInput | undefined> {
  try {
    const ids = candidates.map((c) => c.id).slice(0, 200);
    if (ids.length === 0) return undefined;
    const { data, error } = await createAdminClient().rpc("learning_compat_rows_for", { p_viewer: viewerId, p_ids: ids });
    if (error || !Array.isArray(data)) return undefined;
    const answers = new Map<string, Side["answers"]>();
    for (const row of data as Array<{ member_id: string; answers: unknown }>) {
      try {
        const checked = validateAnswers(row.answers);
        if (checked.ok) answers.set(row.member_id, checked.value);
      } catch { /* one malformed row must never switch ranking off for everyone */ }
    }
    if (answers.size === 0) return undefined;
    const byId = new Map<string, Side>();
    for (const c of candidates) {
      const a = answers.get(c.id);
      if (a) byId.set(c.id, { answers: a, level: level(c.level) });
    }
    return { viewer: { answers: answers.get(viewerId) ?? null, level: level(viewerLevel) }, byId };
  } catch {
    return undefined;
  }
}
