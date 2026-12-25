// Synthetic, fictional fixtures for the visual audit. No real member data. Deterministic: same output every run.
export const USERS = {
  member: { id: "00000000-0000-4000-8000-000000000001", email: "synthetic1@example.invalid", token: "mock-token-member" },
  admin: { id: "00000000-0000-4000-8000-0000000000a1", email: "admin@example.invalid", token: "mock-token-admin" },
  suspended: { id: "00000000-0000-4000-8000-0000000000b1", email: "suspended@example.invalid", token: "mock-token-suspended" },
  newbie: { id: "00000000-0000-4000-8000-0000000000c1", email: "newbie@example.invalid", token: "mock-token-newbie" },
};
export const ORPHAN = { id: "00000000-0000-4000-8000-0000000000f1", email: "orphan@example.invalid", created_at: "2026-12-02T00:00:00Z" }; // a login with no profile row
const ME = USERS.member.id;
const id = (n) => `00000000-0000-4000-8000-0000000000${String(n).padStart(2, "0")}`;
const names = ["Synthetic One", "Dovid Test", "Moshe Sample", "Yosef Fiction", "Avrohom Demo", "Shmuel Mock", "Levi Placeholder", "Menachem Example", "Binyomin Fake", "Chaim Specimen", "Yitzchok Sandbox", "Eliyahu Dummy"];
const cities = ["Brooklyn", "Brooklyn", "Brooklyn", "Brooklyn", "Brooklyn", "Jerusalem", "Jerusalem", "Jerusalem", "Buenos Aires", "London", "Lakewood", "Toronto"];
// The Browse map hides areas with fewer than 3 learners, so two small clusters exist (Brooklyn x5, Jerusalem x3) plus singletons.
const coords = [[40.67, -73.94], [40.668, -73.942], [40.671, -73.939], [40.669, -73.945], [40.672, -73.941], [31.77, 35.21], [31.772, 35.212], [31.769, 35.208], [-34.6, -58.38], [51.5, -0.12], [40.09, -74.21], [43.65, -79.38]];
const topics = [["gemara", "chumash"], ["tanya", "chassidus"], ["mishnah"], ["halacha", "rambam"], ["dafYomi"], ["gemara"], ["chumash", "tanya"], ["rambamYomi"], ["chovosHalevavos"], ["gemara", "halacha"], ["chassidus"], ["tanya"]];
const base = (n, i) => ({
  id: id(i + 1), name: n, full_name: n, username: "user" + i, languages: ["en"], study_languages: ["en"], topics: topics[i], topic_other: null, topic_detail: "",
  level: ["beginner", "intermediate", "advanced"][i % 3], city: cities[i], country: i >= 5 && i <= 7 ? "IL" : "US", region: i >= 5 && i <= 7 ? null : "NY", neighborhood: null, meeting_spot: "Local coffee shop",
  preference: ["remote", "in_person", "both"][i % 3], availability: "Weekday evenings and Sunday mornings", frequency: ["once_week", "twice_week", "three_week", "daily"][i % 4],
  time_of_day: ["morning", "afternoon", "evening", "flexible"][i % 4], session_length: "60", blurb: "Synthetic profile for layout review only.", hidden_fields: [],
  is_active: true, is_looking: true, match_count: i % 3, photo_public: false, is_admin: false, suspended: false, phone_verified: true,
  created_at: "2026-12-01T00:00:00Z", time_zone: "America/New_York", lat: coords[i][0], lng: coords[i][1],
});
export function buildFixtures() {
  const profiles = names.map((n, i) => base(n, i));
  profiles[0].id = ME;
  profiles.push({ ...base("Synthetic Admin", 0), id: USERS.admin.id, name: "Synthetic Admin", full_name: "Synthetic Admin", username: "admin0", is_admin: true });
  profiles.push({ ...base("Synthetic Suspended", 1), id: USERS.suspended.id, name: "Synthetic Suspended", full_name: "Synthetic Suspended", username: "susp0", suspended: true });
  profiles.push({ ...base("", 2), id: USERS.newbie.id, name: "", full_name: "", username: null, topics: [], blurb: "", city: null, country: null, is_looking: false, availability: "", phone_verified: false });
  const now = "2026-12-20T12:00:00Z";
  const tables = {
    profiles, age_confirmations: [{ user_id: ME }, { user_id: USERS.admin.id }, { user_id: USERS.suspended.id }],
    connect_requests: [
      { id: "c1", created_at: now, status: "pending", topics: ["gemara"], requester_id: id(2), recipient_id: ME },
      { id: "00000000-0000-4000-8000-0000000000e2", created_at: now, status: "pending", topics: ["tanya"], requester_id: ME, recipient_id: id(3) },
      { id: "c3", created_at: now, updated_at: now, status: "accepted", topics: ["chumash"], requester_id: ME, recipient_id: id(4) },
      { id: "c4", created_at: now, status: "pending", topics: ["halacha"], requester_id: id(5), recipient_id: ME },
      { id: "c5", created_at: now, updated_at: now, status: "accepted", topics: ["tanya"], requester_id: id(6), recipient_id: ME },
      // A request waiting more than 21 days (shows the "no reply yet" hint) and a fresh connection with no session or message yet.
      { id: "00000000-0000-4000-8000-0000000000e6", created_at: "2026-11-10T12:00:00Z", status: "pending", topics: ["gemara"], requester_id: ME, recipient_id: id(8) },
      { id: "c7", created_at: now, updated_at: now, status: "accepted", topics: ["halacha"], requester_id: ME, recipient_id: id(9) },
    ],
    study_sessions: [
      { id: "s1", match_id: "c3", connect_request_id: "c3", proposer_id: ME, proposed_by: ME, scheduled_at: "2026-12-28T23:00:00Z", duration_minutes: 60, status: "confirmed", created_at: now },
      { id: "s2", match_id: "c5", connect_request_id: "c5", proposer_id: id(6), proposed_by: id(6), scheduled_at: "2026-12-30T18:00:00Z", duration_minutes: 45, status: "proposed", created_at: now },
    ],
    notification_preferences: [{ user_id: ME, channel: "email", email_activity: true }],
    learning_settings: [{ user_id: ME, time_zone: "America/New_York", place: "new-york" }],
    shelf_items: [
      { id: "sh1", user_id: ME, item_key: "work:W0001", kind: "work", status: "learning", note: "", created_at: now, updated_at: now },
      { id: "sh2", user_id: ME, item_key: "work:W0041", kind: "work", status: "saved", note: "Review Perek 1", created_at: now, updated_at: now },
      { id: "sh3", user_id: ME, item_key: "ref:W0041@2a", kind: "ref", status: "learning", note: "", created_at: now, updated_at: now },
    ],
    learning_plans: [
      { id: "00000000-0000-4000-8000-0000000000a1", user_id: ME, title: "Daily Gemara", subject: "gemara", level: "beginner", language: "en", format: "mixed", sessions_per_week: 3, minutes_per_session: 25, goal: "Finish the first perek of Berachos.", start_date: "2026-12-20", status: "active", created_at: now, updated_at: now },
    ],
    learning_plan_items: ["work:W0041", "ref:W0041@2a", "work:W0001", "resource:R0084", "work:W0041"].map((k, i) => ({ id: `00000000-0000-4000-8000-00000000b00${i}`, plan_id: "00000000-0000-4000-8000-0000000000a1", user_id: ME, position: i, item_key: k, note: "", done_at: i < 2 ? now : null })),
    contact_messages: [{ id: "m1", name: "Visitor A", email: "visitor@example.invalid", topic: "general", handled: false, spam: false, user_id: null, message: "Synthetic contact message.", created_at: now, status: "new" }],
    reports: [], messages: [], blocks: [], profile_photos: [], profile_names: [], profile_contacts: [],
  };
  const rpc = {
    discoverable_learner_count: 12,
    learning_plan_save: "00000000-0000-4000-8000-0000000000a1",
    subject_counts: [{ topic: "gemara", learners: 4 }, { topic: "chumash", learners: 2 }, { topic: "tanya", learners: 4 }],
    admin_dashboard_stats: { members: 12, pending_photos: 0, open_reports: 0, messages: 1 },
    admin_list_users: profiles.map((p) => ({ id: p.id, email: (p.name || "newbie").split(" ")[0].toLowerCase() + "@example.invalid", name: p.name, is_admin: p.is_admin, suspended: p.suspended, created_at: p.created_at, email_confirmed_at: p.created_at, last_sign_in_at: p.created_at })),
  };
  return { tables, rpc, fk: { requester_id: "profiles", recipient_id: "profiles", requester: "profiles", recipient: "profiles" } };
}
/** Supabase SSR auth cookie for one synthetic user (cookie name matches NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321). */
export function sessionCookie(userKey, domain = "localhost") {
  const u = USERS[userKey];
  const sess = { access_token: u.token, refresh_token: "mock-refresh", token_type: "bearer", expires_in: 9999999, expires_at: Math.floor(Date.now() / 1000) + 10 ** 7,
    user: { id: u.id, aud: "authenticated", role: "authenticated", email: u.email, app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" } };
  return [{ name: "sb-127-auth-token", value: "base64-" + Buffer.from(JSON.stringify(sess)).toString("base64url"), domain, path: "/", httpOnly: false, sameSite: "Lax" }];
}
