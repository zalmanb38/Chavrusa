import { notFound } from "next/navigation";
import { isSuspendedMember } from "@/lib/supabase/active-member";
import { setRequestLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { getRequestAuth } from "@/lib/supabase/request-auth";
import MatchDetailView from "@/components/MatchDetailView";
import { MESSAGE_COLUMNS, type Message } from "@/lib/messages";
import { PROFILE_DETAIL_FIELDS } from "@/lib/browse-filters";
import { attachAgeRanges } from "@/lib/age-ranges";
import { type ProfileDetailFields } from "@/components/ProfileDetails";
import { signedPhotoUrl, type ProfilePhoto } from "@/lib/photos";
import type { StudySession } from "@/lib/sessions";
import type { SederExceptionRow, SederSeriesRow, SederSuggestionRow } from "@/components/RecurringSeder";

export default async function MatchDetailPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  // A suspended member sees only the suspension screen: fetch nothing about anyone else.
  if (await isSuspendedMember()) return null;

  const { supabase, user } = await getRequestAuth();

  if (!user) {
    redirect({ href: "/login", locale });
  }
  const userId = user!.id;

  const { data: match } = await supabase
    .from("connect_requests")
    .select("id, requester_id, recipient_id, status, topics")
    .eq("id", id)
    .maybeSingle();

  if (
    !match ||
    match.status !== "accepted" ||
    (match.requester_id !== userId && match.recipient_id !== userId)
  ) {
    notFound();
  }

  const otherId =
    match.requester_id === userId ? match.recipient_id : match.requester_id;

  // The same columns Browse and an incoming request select. A match should
  // show more of someone than a stranger can see, and this page was
  // showing less.
  const { data: otherProfileRow } = await supabase
    .from("profiles")
    .select(PROFILE_DETAIL_FIELDS)
    .eq("id", otherId)
    .maybeSingle();

  // A select built from a shared constant is not a string literal, so the
  // client cannot infer the row shape from it — the same cast the requests
  // page makes for the same reason.
  await attachAgeRanges(supabase, [otherProfileRow as { id?: string; age_range?: string } | null]);
  const otherProfile = otherProfileRow as unknown as
    | (ProfileDetailFields & { id: string; name: string; username: string })
    | null;

  const otherName = otherProfile?.name || "";

  // The first-meeting reminder is for pairs who could meet in person, so
  // it needs both preferences; a remote-only pair never sees it.
  const { data: viewerPreferenceRow } = await supabase
    .from("profiles")
    .select("preference")
    .eq("id", userId)
    .maybeSingle();
  const allowsInPerson = (value: unknown) => value === "in_person" || value === "both";
  const inPersonPossible =
    allowsInPerson(viewerPreferenceRow?.preference) &&
    allowsInPerson(otherProfile?.preference);

  // The match itself is what unlocks the full name — RLS on profile_names
  // enforces that, so an empty result here means "not entitled" or "never
  // filled in", and either way there's nothing to show.
  const { data: otherNameRow } = await supabase
    .from("profile_names")
    .select("full_name")
    .eq("id", otherId)
    .maybeSingle();

  const otherFullName =
    (otherNameRow as { full_name: string } | null)?.full_name?.trim() || "";

  // RLS on profile_photos already requires BOTH an accepted match and an
  // approved photo, so an empty result here means "not entitled, not
  // approved, or never uploaded" — all of which render the same way.
  const { data: partnerPhoto } = await supabase
    .from("profile_photos")
    .select("id, storage_path, status")
    .eq("id", otherId)
    .maybeSingle();

  const partnerPhotoRow = partnerPhoto as Pick<
    ProfilePhoto,
    "id" | "storage_path" | "status"
  > | null;
  const partnerPhotoUrl =
    partnerPhotoRow?.status === "approved"
      ? await signedPhotoUrl(partnerPhotoRow.storage_path)
      : null;

  const { data: messages, error: messagesError } = await supabase
    .from("messages")
    .select(MESSAGE_COLUMNS)
    .eq("connect_request_id", id)
    .order("created_at", { ascending: true });

  if (messagesError) console.error("Message thread query failed", messagesError);

  // Every column, not a list: replaces_session_id arrives with migration 0075,
  // and naming it before then would fail the whole read.
  const { data: sessions } = await supabase
    .from("study_sessions")
    .select("*")
    .eq("connect_request_id", id)
    .order("scheduled_at", { ascending: true });

  // An error here means the tables are not there yet (migration 0063): the
  // control is hidden rather than offered and then failing on save.
  const { data: seriesRow, error: seriesError } = await supabase
    .from("recurring_sedarim")
    .select("id, zone, weekday, start_local, minutes, starts_on, paused_until")
    .eq("connect_request_id", id)
    .is("ends_on", null)
    .maybeSingle();
  const { data: seriesExceptions } = seriesRow
    ? await supabase
        .from("recurring_seder_exceptions")
        .select("local_date, kind, moved_start_at")
        .eq("series_id", seriesRow.id)
    : { data: [] };
  // null only when migration 0079 is not there yet: changes then save at once, as before.
  const { data: suggestionRows, error: suggestionsError } = seriesError
    ? { data: null, error: null }
    : await supabase
        .from("recurring_seder_suggestions")
        .select("id, suggested_by, local_date, zone, weekday, start_local, minutes, starts_on, moved_start_at")
        .eq("connect_request_id", id);
  const notMigrated = seriesError || ["42P01", "PGRST205"].includes(suggestionsError?.code ?? "");
  if (suggestionsError && !notMigrated) console.error("Seder suggestions query failed", suggestionsError.code);
  const seriesSuggestions = notMigrated ? null : (suggestionRows ?? []);

  const sessionRows = (sessions ?? []) as StudySession[];
  const hasConfirmedSession = sessionRows.some((s) => s.status === "confirmed");

  const contacts = hasConfirmedSession
    ? (
        await supabase
          .from("profile_contacts")
          .select("whatsapp, contact_phone, zoom_link, contact_email")
          .eq("id", otherId)
          .maybeSingle()
      ).data
    : null;

  return (
    <MatchDetailView
      requestId={id}
      viewerId={userId}
      otherId={otherId}
      otherName={otherName}
      otherFullName={otherFullName}
      otherUsername={otherProfile?.username}
      otherProfile={otherProfile}
      partnerPhotoUrl={partnerPhotoUrl}
      messages={(messages ?? []) as unknown as Message[]}
      sessions={sessionRows}
      recurring={(seriesRow as SederSeriesRow | null) ?? null}
      recurringAvailable={!seriesError}
      recurringExceptions={(seriesExceptions ?? []) as SederExceptionRow[]}
      recurringSuggestions={seriesSuggestions as SederSuggestionRow[] | null}
      contacts={contacts}
      hasConfirmedSession={hasConfirmedSession}
      inPersonPossible={inPersonPossible}
      requestedTopics={match.topics ?? []}
    />
  );
}
