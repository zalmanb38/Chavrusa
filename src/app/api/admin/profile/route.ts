import { NextResponse } from "next/server";
import { requireAdminRequest, logAdminAction } from "@/lib/admin-api";
import { TOPIC_KEYS, type TopicKey } from "@/lib/profile-options";

const USERNAME_PATTERN = /^[a-z0-9_]{3,20}$/;

function text(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

/**
 * Correct a member's profile on their behalf.
 *
 * Deliberately narrower than the member's own form: the fields here are
 * the ones an admin would realistically fix — a misspelt name, a city
 * left blank, subjects that don't match what the blurb says. Contact
 * details are not among them. An admin can already see them on the
 * profile page, but changing where somebody is reached is a different
 * kind of power from correcting how they are described, and nothing in
 * the privacy policy prepares a member for it.
 *
 * The write goes through the service role because save_profile is keyed
 * to auth.uid() — it can only ever save the caller's own profile, which
 * is exactly right for the form members use and useless here.
 */
export async function POST(request: Request) {
  const gate = await requireAdminRequest();
  if (gate.response) return gate.response;
  const { admin, adminId } = gate;

  const body = await request.json().catch(() => null);
  const profileId = text(body?.profileId, 64);
  const name = text(body?.name, 60);

  if (!profileId || !name) {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  const username = text(body?.username, 20).toLowerCase();
  if (username !== "" && !USERNAME_PATTERN.test(username)) {
    return NextResponse.json({ error: "username_invalid" }, { status: 400 });
  }

  const topics = Array.isArray(body?.topics)
    ? (body.topics as unknown[]).filter((topic): topic is TopicKey =>
        TOPIC_KEYS.includes(topic as TopicKey),
      )
    : [];

  if (topics.length === 0) {
    return NextResponse.json({ error: "topics_required" }, { status: 400 });
  }

  const { data: before } = await admin
    .from("profiles")
    .select("name")
    .eq("id", profileId)
    .maybeSingle();

  if (!before) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }

  const { error: profileError } = await admin
    .from("profiles")
    .update({
      name,
      username,
      topics,
      topic_other: text(body?.topicOther, 100),
      topic_detail: text(body?.topicDetail, 120),
      country: text(body?.country, 60),
      region: text(body?.region, 80),
      city: text(body?.city, 80),
      neighborhood: text(body?.neighborhood, 80),
      meeting_spot: text(body?.meetingSpot, 120),
      blurb: text(body?.blurb, 2000),
    })
    .eq("id", profileId);

  if (profileError) {
    // Same two failures the member's own form can hit, named the same
    // way so the admin form can say something better than a database
    // message about a constraint.
    if (profileError.code === "23505") {
      return NextResponse.json({ error: "username_taken" }, { status: 409 });
    }
    if (profileError.code === "23514") {
      return NextResponse.json({ error: "username_invalid" }, { status: 400 });
    }
    console.error("Admin profile save failed", profileError);
    return NextResponse.json({ error: "update_failed" }, { status: 500 });
  }

  const fullName = text(body?.fullName, 120);
  const { error: nameError } = await admin
    .from("profile_names")
    .upsert({ id: profileId, full_name: fullName });

  if (nameError) {
    console.error("Admin full name save failed", nameError);
    return NextResponse.json({ error: "update_failed" }, { status: 500 });
  }

  await logAdminAction(admin, {
    adminId,
    action: "profile_edited",
    targetId: profileId,
    targetLabel: name,
  });

  return NextResponse.json({ ok: true });
}
