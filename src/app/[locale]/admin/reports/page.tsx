import { getTranslations, setRequestLocale } from "next-intl/server";
import UserText from "@/components/UserText";
import { Link } from "@/i18n/navigation";
import { requireAdmin } from "@/lib/admin";
import AdminTabs from "@/components/AdminTabs";
import AdminPager, {
  ADMIN_PAGE_SIZE,
  pageFrom,
} from "@/components/AdminPager";
import AdminDeactivateButton from "@/components/AdminDeactivateButton";
import AdminReopenReportButton from "@/components/AdminReopenReportButton";
import AdminDismissReportButton from "@/components/AdminDismissReportButton";

interface ProfileSummary {
  id: string;
  name: string;
}

interface ReportedProfile extends ProfileSummary {
  is_active: boolean;
}

interface ReportRow {
  id: string;
  reason: string;
  created_at: string;
  connect_request_id: string | null;
  // Name snapshots kept by migration 0067 for when a member has left.
  reporter_label: string;
  reported_label: string;
  reporter: ProfileSummary | null;
  reported: ReportedProfile | null;
}

// One kept message of a reported conversation (migration 0068). Holds a
// role, never a member id.
interface EvidenceRow {
  id: string;
  report_id: string;
  sender_role: "reporter" | "reported" | "other";
  body: string;
  sent_at: string;
}

// Start of the 90-day window in which a dismissed report can be reopened.
function reopenWindowStart() {
  return new Date(Date.now() - 90 * 86_400_000).toISOString();
}

export default async function AdminReportsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ page?: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const filters = await searchParams;

  const t = await getTranslations("Admin");

  const { supabase } = await requireAdmin(locale);

  const page = pageFrom(filters.page);
  const from = (page - 1) * ADMIN_PAGE_SIZE;

  const { data: reports, count } = await supabase
    .from("reports")
    .select(
      "id, reason, created_at, connect_request_id, reporter_label, reported_label, reporter:reporter_id(id, name), reported:reported_id(id, name, is_active)",
      { count: "exact" },
    )
    .eq("status", "open")
    .order("created_at", { ascending: false })
    .range(from, from + ADMIN_PAGE_SIZE - 1);

  const reportRows = (reports ?? []) as unknown as ReportRow[];

  // Dismissed in the last 90 days: the window in which the database lets an
  // admin reopen a report (migration 0056).
  const { data: dismissed } = await supabase
    .from("reports")
    .select(
      "id, reason, created_at, reviewed_at, reporter:reporter_id(id, name), reported:reported_id(id, name)",
    )
    .eq("status", "dismissed")
    .not("connect_request_id", "is", null)
    .gte("created_at", reopenWindowStart())
    .order("created_at", { ascending: false })
    .limit(20);
  const dismissedRows = (dismissed ?? []) as unknown as {
    id: string;
    reason: string;
    created_at: string;
    reporter: { id: string; name: string } | null;
    reported: { id: string; name: string } | null;
  }[];
  const total = count ?? 0;

  // Only the threads that reports actually name. The RLS policy grants
  // exactly this and no more, so a query for anything else comes back
  // empty rather than being quietly allowed.
  const reportedThreadIds = [
    ...new Set(
      reportRows
      .map((r) => r.connect_request_id)
      .filter((id): id is string => Boolean(id)),
    ),
  ];

  const { data: threadMessages } = reportedThreadIds.length
    ? await supabase
        .from("messages")
        .select("id, connect_request_id, sender_id, body, created_at")
        .in("connect_request_id", reportedThreadIds)
        .order("created_at", { ascending: true })
    : { data: [] };

  const threadsByRequest = new Map<
    string,
    { id: string; sender_id: string; body: string; created_at: string }[]
  >();
  for (const message of (threadMessages ?? []) as {
    id: string;
    connect_request_id: string;
    sender_id: string;
    body: string;
    created_at: string;
  }[]) {
    const list = threadsByRequest.get(message.connect_request_id) ?? [];
    list.push(message);
    threadsByRequest.set(message.connect_request_id, list);
  }

  // Conversation text kept when a thread or a member was deleted. Admin-only
  // by row policy; an empty result simply hides the section.
  const evidenceByReport = new Map<string, EvidenceRow[]>();
  if (reportRows.length > 0) {
    const { data: evidence } = await supabase
      .from("report_evidence")
      .select("id, report_id, sender_role, body, sent_at")
      .in(
        "report_id",
        reportRows.map((r) => r.id),
      )
      .order("sent_at", { ascending: true });
    for (const item of (evidence ?? []) as EvidenceRow[]) {
      const list = evidenceByReport.get(item.report_id) ?? [];
      list.push(item);
      evidenceByReport.set(item.report_id, list);
    }
  }

  const nameById = new Map<string, string>();
  for (const row of reportRows) {
    if (row.reporter) nameById.set(row.reporter.id, row.reporter.name);
    if (row.reported) nameById.set(row.reported.id, row.reported.name);
  }

  return (
    <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-5 px-6 py-7 sm:px-10">
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h1 className="text-[22px] font-semibold sm:text-[24px]">
            {t("reportsTitle")}
          </h1>
          {total > 0 && (
            <p className="text-[13px] text-muted">
              {total} {t("queueReports", { count: total })}
            </p>
          )}
        </div>
        <AdminTabs />
      </div>

      {reportRows.length === 0 ? (
        <p className="text-sm text-muted">{t("noReports")}</p>
      ) : (
        <ul className="flex flex-col border-t border-border">
          {reportRows.map((row) => {
            const thread = row.connect_request_id
              ? (threadsByRequest.get(row.connect_request_id) ?? [])
              : [];
            return (
              <li
                key={row.id}
                className="flex flex-col gap-1.5 border-b border-border py-3"
              >
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <p className="text-[14.5px]">
                    <span className="font-medium">
                      {row.reporter ? (
                        <Link
                          href={`/admin/profiles/${row.reporter.id}`}
                          className="underline"
                        >
                          <UserText>{row.reporter.name || t("unknownUser")}</UserText>
                        </Link>
                      ) : (
                        <UserText>{row.reporter_label || t("unknownUser")}</UserText>
                      )}
                    </span>{" "}
                    <span className="text-muted">{t("reportedArrow")}</span>{" "}
                    <span className="font-medium">
                      {row.reported ? (
                        <Link
                          href={`/admin/profiles/${row.reported.id}`}
                          className="underline"
                        >
                          <UserText>{row.reported.name || t("unknownUser")}</UserText>
                        </Link>
                      ) : (
                        <UserText>{row.reported_label || t("unknownUser")}</UserText>
                      )}
                    </span>
                  </p>
                  {row.reported && !row.reported.is_active && (
                    <span className="rounded-sm border border-border px-1.5 py-px text-[11px] text-muted">
                      {t("inactiveBadge")}
                    </span>
                  )}
                  <time
                    className="ms-auto text-[13px] text-muted tabular-nums"
                    dateTime={row.created_at}
                  >
                    {new Date(row.created_at).toLocaleString(locale)}
                  </time>
                </div>

                <p className="max-w-[85ch] text-[14.5px]">
                  <UserText>{row.reason}</UserText>
                </p>

                {row.connect_request_id && (
                  <details>
                    <summary className="w-fit cursor-pointer text-[12.5px] text-primary underline select-none">
                      {t("reportedConversation", { count: thread.length })}
                    </summary>
                    <ol className="mt-2 flex flex-col gap-2">
                      {thread.map((message) => (
                        <li key={message.id} className="text-sm">
                          <span className="text-[11px] tracking-[0.14em] text-muted uppercase">
                            {nameById.get(message.sender_id) ?? t("unknownUser")}
                            {" · "}
                            {new Date(message.created_at).toLocaleString(locale)}
                          </span>
                          <p className="whitespace-pre-wrap">
                            <UserText>{message.body}</UserText>
                          </p>
                        </li>
                      ))}
                      {thread.length === 0 && (
                        <li className="text-sm text-muted">
                          {t("conversationEmpty")}
                        </li>
                      )}
                    </ol>
                  </details>
                )}

                {(evidenceByReport.get(row.id) ?? []).length > 0 && (
                  <details>
                    <summary className="w-fit cursor-pointer text-[12.5px] text-primary underline select-none">
                      {t("evidenceTitle")}
                    </summary>
                    <ol className="mt-2 flex flex-col gap-2">
                      {(evidenceByReport.get(row.id) ?? []).map((item) => (
                        <li key={item.id} className="text-sm">
                          <span className="text-[11px] tracking-[0.14em] text-muted uppercase">
                            {(item.sender_role === "reporter"
                              ? row.reporter?.name || row.reporter_label
                              : item.sender_role === "reported"
                                ? row.reported?.name || row.reported_label
                                : "") || t("unknownUser")}
                            {" · "}
                            {new Date(item.sent_at).toLocaleString(locale)}
                          </span>
                          <p className="whitespace-pre-wrap">
                            <UserText>{item.body}</UserText>
                          </p>
                        </li>
                      ))}
                    </ol>
                  </details>
                )}

                <div className="flex flex-wrap items-center gap-3 pt-0.5">
                  {row.reported && (
                    <AdminDeactivateButton
                      profileId={row.reported.id}
                      isActive={row.reported.is_active}
                    />
                  )}
                  <AdminDismissReportButton reportId={row.id} />
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {dismissedRows.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-[15px] font-semibold">{t("dismissedReportsTitle")}</h2>
          <ul className="flex flex-col border-t border-border">
            {dismissedRows.map((row) => (
              <li key={row.id} className="flex flex-col gap-1 border-b border-border py-3">
                <p className="text-[14.5px]">
                  <UserText>{row.reporter?.name || t("unknownUser")}</UserText>{" "}
                  <span className="text-muted">{t("reportedArrow")}</span>{" "}
                  <UserText>{row.reported?.name || t("unknownUser")}</UserText>
                  <time
                    className="ms-3 text-[13px] text-muted tabular-nums"
                    dateTime={row.created_at}
                  >
                    {new Date(row.created_at).toLocaleString(locale)}
                  </time>
                </p>
                <p className="max-w-[85ch] text-[14.5px]">
                  <UserText>{row.reason}</UserText>
                </p>
                <AdminReopenReportButton reportId={row.id} />
              </li>
            ))}
          </ul>
        </section>
      )}

      <AdminPager pathname="/admin/reports" page={page} total={total} query={{}} />
    </div>
  );
}
