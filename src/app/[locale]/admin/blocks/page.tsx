import { getTranslations, setRequestLocale } from "next-intl/server";
import UserText from "@/components/UserText";
import { Link } from "@/i18n/navigation";
import { requireAdmin } from "@/lib/admin";
import AdminTabs from "@/components/AdminTabs";
import AdminPager, {
  ADMIN_PAGE_SIZE,
  pageFrom,
} from "@/components/AdminPager";

interface ProfileSummary {
  id: string;
  name: string;
}

interface BlockRow {
  id: string;
  created_at: string;
  blocker: ProfileSummary | null;
  blocked: ProfileSummary | null;
}

export default async function AdminBlocksPage({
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

  // count: "exact" asks for the size of the whole set alongside the slice,
  // which is what the pager needs and what range() alone cannot say.
  const { data, count } = await supabase
    .from("blocks")
    .select(
      "id, created_at, blocker:blocker_id(id, name), blocked:blocked_id(id, name)",
      { count: "exact" },
    )
    .order("created_at", { ascending: false })
    .range(from, from + ADMIN_PAGE_SIZE - 1);

  const blocks = (data ?? []) as unknown as BlockRow[];
  const total = count ?? 0;

  return (
    <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-5 px-6 py-7 sm:px-10">
      <div className="flex flex-col gap-3">
        <h1 className="text-[22px] font-semibold sm:text-[24px]">
          {t("blocksTitle")}
        </h1>
        <AdminTabs />
      </div>

      {blocks.length === 0 ? (
        <p className="text-sm text-muted">{t("noBlocksRecorded")}</p>
      ) : (
        <ul className="flex flex-col border-t border-border">
          {blocks.map((row) => (
            <li
              key={row.id}
              className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-border py-2 text-[14.5px]"
            >
              {row.blocker ? (
                <Link
                  href={`/admin/profiles/${row.blocker.id}`}
                  className="font-medium underline"
                >
                  <UserText>{row.blocker.name || t("unknownUser")}</UserText>
                </Link>
              ) : (
                <span className="font-medium">{t("unknownUser")}</span>
              )}
              <span className="text-muted">{t("blockedArrow")}</span>
              {row.blocked ? (
                <Link
                  href={`/admin/profiles/${row.blocked.id}`}
                  className="font-medium underline"
                >
                  <UserText>{row.blocked.name || t("unknownUser")}</UserText>
                </Link>
              ) : (
                <span className="font-medium">{t("unknownUser")}</span>
              )}
              <time
                className="ms-auto text-[13px] text-muted tabular-nums"
                dateTime={row.created_at}
              >
                {new Date(row.created_at).toLocaleString(locale)}
              </time>
            </li>
          ))}
        </ul>
      )}

      <AdminPager pathname="/admin/blocks" page={page} total={total} query={{}} />
    </div>
  );
}
