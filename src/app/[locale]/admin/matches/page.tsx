import { getTranslations, setRequestLocale } from "next-intl/server";
import UserText from "@/components/UserText";
import { requireAdmin } from "@/lib/admin";
import AdminTabs from "@/components/AdminTabs";
import UnmatchButton from "@/components/UnmatchButton";
import { Link } from "@/i18n/navigation";

interface MatchRow {
  id: string;
  created_at: string;
  updated_at: string;
  requester_id: string;
  recipient_id: string;
}

interface EndingRow {
  id: string;
  participant_a: string;
  participant_b: string;
  ended_at: string;
  ended_by: string | null;
  ended_by_admin: boolean;
}

export default async function AdminMatchesPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const t = await getTranslations("Admin");
  const { supabase } = await requireAdmin(locale);

  const [
    { data: matches, error: matchesError },
    { data: endings, error: endingsError },
  ] = await Promise.all([
    supabase
      .from("connect_requests")
      .select("id, created_at, updated_at, requester_id, recipient_id")
      .eq("status", "accepted")
      .order("updated_at", { ascending: false }),
    supabase
      .from("match_endings")
      .select("id, participant_a, participant_b, ended_at, ended_by, ended_by_admin")
      .order("ended_at", { ascending: false })
      .limit(50),
  ]);

  if (matchesError) console.error("Admin matches query failed", matchesError);
  if (endingsError) console.error("Match endings query failed", endingsError);

  const matchRows = (matches ?? []) as MatchRow[];
  const endingRows = (endings ?? []) as EndingRow[];

  // Names are fetched separately: connect_requests has two foreign keys to
  // profiles, so a bare embed can't be resolved (PGRST201).
  const ids = [
    ...new Set([
      ...matchRows.flatMap((m) => [m.requester_id, m.recipient_id]),
      ...endingRows.flatMap((e) => [e.participant_a, e.participant_b]),
    ]),
  ];

  const { data: people } = ids.length
    ? await supabase.from("profiles").select("id, name").in("id", ids)
    : { data: [] };

  const nameById = new Map(
    ((people ?? []) as { id: string; name: string }[]).map((p) => [p.id, p.name]),
  );
  const nameOf = (id: string) => nameById.get(id) || t("unknownUser");

  return (
    <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-5 px-6 py-7 sm:px-10">
      <div className="flex flex-col gap-3">
        <h1 className="text-[22px] font-semibold sm:text-[24px]">
          {t("matchesTitle")}
        </h1>
        <AdminTabs />
      </div>

      <section className="flex flex-col gap-1.5">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 border-b border-border pb-1.5">
          <h2 className="text-[13px] font-medium tracking-[0.1em] text-muted uppercase">
            {t("activeMatches")} ({matchRows.length})
          </h2>
          <p className="max-w-[60ch] text-[12px] text-muted">
            {t("matchesIntro")}
          </p>
        </div>

        {matchesError ? (
          <p className="border border-border bg-surface p-4 text-sm">
            {t("matchesQueryFailed")}
          </p>
        ) : matchRows.length === 0 ? (
          <p className="text-sm text-muted">{t("noActiveMatches")}</p>
        ) : (
          <ul className="flex flex-col">
            {matchRows.map((row) => (
              <li
                key={row.id}
                className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-border py-2 text-[14.5px]"
              >
                <Link
                  href={`/admin/profiles/${row.requester_id}`}
                  className="underline"
                >
                  <UserText>{nameOf(row.requester_id)}</UserText>
                </Link>
                <span className="text-muted">·</span>
                <Link
                  href={`/admin/profiles/${row.recipient_id}`}
                  className="underline"
                >
                  <UserText>{nameOf(row.recipient_id)}</UserText>
                </Link>
                <time
                  className="ms-auto text-[13px] text-muted tabular-nums"
                  dateTime={row.updated_at}
                >
                  {new Date(row.updated_at).toLocaleString(locale)}
                </time>
                <UnmatchButton requestId={row.id} variant="admin" />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="flex flex-col gap-1.5">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 border-b border-border pb-1.5">
          <h2 className="text-[13px] font-medium tracking-[0.1em] text-muted uppercase">
            {t("recentUnmatches")}
          </h2>
          <p className="max-w-[70ch] text-[12px] text-muted">
            {t("unmatchLogIntro")}
          </p>
        </div>

        {endingRows.length === 0 ? (
          <p className="text-sm text-muted">{t("noUnmatches")}</p>
        ) : (
          <ul className="flex flex-col">
            {endingRows.map((row) => (
              <li
                key={row.id}
                className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-border py-2 text-[14px]"
              >
                <UserText>{nameOf(row.participant_a)}</UserText>
                <span className="text-muted">·</span>
                <UserText>{nameOf(row.participant_b)}</UserText>
                <span className="text-[13px] text-muted">
                  {row.ended_by_admin
                    ? t("endedByAdmin")
                    : t("endedByParticipant", {
                        name: row.ended_by ? nameOf(row.ended_by) : "",
                      })}
                </span>
                <time
                  className="ms-auto text-[13px] text-muted tabular-nums"
                  dateTime={row.ended_at}
                >
                  {new Date(row.ended_at).toLocaleString(locale)}
                </time>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
