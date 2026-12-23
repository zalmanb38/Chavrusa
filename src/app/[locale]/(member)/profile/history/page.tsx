import { Fragment, type ReactNode } from "react";
import { isSuspendedMember } from "@/lib/supabase/active-member";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { getRequestAuth } from "@/lib/supabase/request-auth";
import LocalDateTime from "@/components/LocalDateTime";
import { pageMetadata } from "@/lib/seo";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "StudyHistory" });
  return pageMetadata({
    locale,
    path: "/profile/history",
    title: t("title"),
    description: t("intro"),
    noindex: true,
  });
}

interface HistoryRow {
  id: string;
  kind: "session" | "recurring";
  starts_at: string;
  ended_at: string | null;
}

// The translated sentence is formatted with plain markers, then split so the dates can be client components that
// show the viewer's own time zone. (Passing elements or functions as plain placeholders crashes the page.)
const START_MARK = "\u0001";
const END_MARK = "\u0002";

function recurringLine(text: string, start: ReactNode, end: ReactNode) {
  return text.split(/([\u0001\u0002])/).map((part, i) =>
    part === START_MARK ? (
      <Fragment key={i}>{start}</Fragment>
    ) : part === END_MARK ? (
      <Fragment key={i}>{end}</Fragment>
    ) : (
      part
    ),
  );
}

/**
 * What was preserved when a study partner left (migration 0066): one line per confirmed past session or weekly
 * series, holding only the time. It is NOT the member's whole study history, and it carries no name or detail, so
 * there is nothing here to render but dates. Row security shows a member only their own lines.
 */
export default async function StudyHistoryPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  // A suspended member sees only the suspension screen: fetch nothing about anyone else.
  if (await isSuspendedMember()) return null;

  const { supabase, user } = await getRequestAuth();
  if (!user) {
    redirect({ href: "/login", locale });
    return null;
  }

  const t = await getTranslations("StudyHistory");
  const { data } = await supabase
    .from("session_history")
    .select("id, kind, starts_at, ended_at")
    .order("starts_at", { ascending: false })
    .limit(500);
  const rows = (data ?? []) as HistoryRow[];

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5 px-6 py-10 sm:px-10">
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      <p className="max-w-[65ch] text-[15px] text-muted">{t("intro")}</p>
      {rows.length === 0 ? (
        <p className="text-[15px]">{t("empty")}</p>
      ) : (
        <ul className="flex flex-col border-t border-border">
          {rows.map((row) => (
            <li key={row.id} className="border-b border-border py-3 text-[15px]">
              {row.kind === "recurring" ? (
                recurringLine(
                  t("recurring", { start: START_MARK, end: END_MARK }),
                  <LocalDateTime iso={row.starts_at} locale={locale} withTime={false} />,
                  <LocalDateTime iso={row.ended_at ?? row.starts_at} locale={locale} withTime={false} />,
                )
              ) : (
                <>
                  <span className="font-medium">{t("session")}</span>
                  {" · "}
                  <LocalDateTime iso={row.starts_at} locale={locale} />
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
