import { createAdminClient } from "@/lib/supabase/admin";

type AdminClient = ReturnType<typeof createAdminClient>;

export interface OrphanLogin {
  id: string;
  email: string;
  createdAt: string;
}

/** Bounded so a very large user base cannot make the dashboard slow: 5 pages of 1,000 logins. */
const PER_PAGE = 1000;
const MAX_PAGES = 5;

/**
 * Logins (auth.users) that have no profile row. Sign-up creates the profile by trigger, so there should be none;
 * one would appear if a profile were removed some other way. The admin Users list is built from profiles, so such a
 * login is otherwise invisible. Read-only, service role, admin-gated by the caller. Returns null when it cannot be checked.
 */
export async function listOrphanLogins(admin: AdminClient): Promise<OrphanLogin[] | null> {
  const orphans: OrphanLogin[] = [];
  try {
    for (let page = 1; page <= MAX_PAGES; page++) {
      const { data, error } = await admin.auth.admin.listUsers({ page, perPage: PER_PAGE });
      if (error) return null;
      const users = data?.users ?? [];
      if (users.length === 0) break;
      const { data: rows, error: profileError } = await admin
        .from("profiles")
        .select("id")
        .in("id", users.map((u) => u.id));
      if (profileError) return null;
      const have = new Set((rows ?? []).map((r) => r.id as string));
      for (const u of users) {
        if (!have.has(u.id)) orphans.push({ id: u.id, email: u.email ?? "", createdAt: u.created_at });
      }
      if (users.length < PER_PAGE) break;
    }
  } catch {
    return null;
  }
  return orphans;
}
