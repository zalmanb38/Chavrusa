import AdTotals from "@/components/AdTotals";
import { mayBeNewRegistration } from "@/lib/attribution/server";
import { getRequestAuth } from "@/lib/supabase/request-auth";

/**
 * Only rendered while advertising totals are switched on (ATTRIBUTION_START).
 * It needs the member's account dates, so it reads the session: while totals
 * are on, pages that include it are rendered per request, not cached.
 */
export default async function AdTotalsSession() {
  const { user } = await getRequestAuth();
  return <AdTotals newAccount={mayBeNewRegistration(user?.created_at, user?.email_confirmed_at)} />;
}
