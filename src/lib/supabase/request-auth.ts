import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

/**
 * The signed-in member for the page being rendered, verified once.
 *
 * The root layout and the page under it (and any helper they call) each
 * used to call `auth.getUser()` themselves, and every one of those is a
 * network round trip to the Auth server. React's cache() gives all of
 * them the same answer within one request, so a page view costs one
 * verification here instead of two or three.
 *
 * This is still `getUser()`: the Auth server verifies the session on
 * every request, so a deleted or banned account is refused immediately.
 * The result is never shared between requests or between members; cache()
 * lives only for the one render. Route handlers and server actions keep
 * calling `auth.getUser()` directly, because each of those is a single
 * call in its own request.
 */
export const getRequestAuth = cache(async () => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return { supabase, user };
});
