import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { createClient } from "@/lib/supabase/server";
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

/**
 * What was preserved when a study partner left (migration 0066): one line per confirmed past session or weekly
 * series, holding only the time. It is NOT the member's whole study history, and it carries no name or detail, so
 * there is nothing here to render but dates. Row security shows a member only their own lines.
 */
export default async function StudyHistoryPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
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
                t.rich("recurring", {
                  start: () => <LocalDateTime iso={row.starts_at} locale={locale} withTime={false} />,
                  end: () => (
                    <LocalDateTime iso={row.ended_at ?? row.starts_at} locale={locale} withTime={false} />
                  ),
                })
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
