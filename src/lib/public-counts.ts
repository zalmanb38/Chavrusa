import { unstable_cache } from "next/cache";
import { createClient } from "@supabase/supabase-js";
import type { PreviewCard } from "@/components/BrowseWall";
import { isCompleteCard } from "@/lib/preview-cards";

/**
 * Cached reads of the public, caller-independent counts.
 *
 * The homepage and the signed-out Browse wall used to run these
 * SECURITY DEFINER functions on every page view. They return the same
 * answer to every visitor (counts and four nameless sample rows), so a
 * traffic spike of anonymous visitors only needs the database to answer
 * once a minute rather than once per visit. A plain anon client is used
 * on purpose: the cached function must not read cookies, and the
 * functions are already granted to anon.
 *
 * A failed read throws inside the cached function so an error is never
 * cached; each caller turns that into the same empty result it already
 * handled.
 */
const REVALIDATE_SECONDS = 60;

function anonClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
}

async function callRpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await anonClient().rpc(fn, args);
  if (error) throw new Error(`${fn}: ${error.message}`);
  return data as T;
}

const cachedSubjectCounts = unstable_cache(
  () => callRpc<{ topic: string; learners: number }[]>("subject_counts"),
  ["public-subject-counts"],
  { revalidate: REVALIDATE_SECONDS },
);
const cachedLearnerCount = unstable_cache(
  () => callRpc<number>("discoverable_learner_count"),
  ["public-learner-count"],
  { revalidate: REVALIDATE_SECONDS },
);
const cachedMemberCount = unstable_cache(
  () => callRpc<number>("active_member_count"),
  ["public-member-count"],
  { revalidate: REVALIDATE_SECONDS },
);
const cachedPreviewCards = unstable_cache(
  // Ask for the most the function gives (8), then keep up to four complete ones.
  async () =>
    (await callRpc<PreviewCard[]>("browse_preview_cards", { wanted: 8 }))
      .filter(isCompleteCard)
      .slice(0, 4),
  ["public-preview-cards-complete"],
  { revalidate: REVALIDATE_SECONDS },
);

type Result<T> = { data: T | null; error: Error | null };

async function settle<T>(read: () => Promise<T>): Promise<Result<T>> {
  try {
    return { data: await read(), error: null };
  } catch (e) {
    return { data: null, error: e as Error };
  }
}

export const publicSubjectCounts = () => settle(cachedSubjectCounts);
export const publicLearnerCount = () => settle(cachedLearnerCount);
export const publicMemberCount = () => settle(cachedMemberCount);
export const publicPreviewCards = () => settle(cachedPreviewCards);
