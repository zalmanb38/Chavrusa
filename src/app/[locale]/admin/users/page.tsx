import { getTranslations, setRequestLocale } from "next-intl/server";
import UserText from "@/components/UserText";
import { Link } from "@/i18n/navigation";
import { requireAdmin } from "@/lib/admin";
import AdminTabs from "@/components/AdminTabs";
import AdminPager, {
  ADMIN_PAGE_SIZE,
  pageFrom,
} from "@/components/AdminPager";
import { LANGUAGE_CODES } from "@/lib/profile-options";

interface AdminUserRow {
  id: string;
  name: string;
  email: string | null;
  city: string;
  languages: string[];
  phone: string | null;
  phone_verified: boolean;
  is_active: boolean;
  suspended: boolean;
  is_admin: boolean;
  created_at: string;
  report_count: number;
  /** The size of the whole filtered set, repeated on every row. */
  total_count: number;
}

const controlClass =
  "border border-border bg-transparent px-2.5 py-1.5 text-[13px] focus:border-primary focus:ring-2 focus:ring-primary/30 focus:outline-none";

/** One line of the table on a wide screen; a small stack on a phone. */
const ROW_GRID =
  "grid grid-cols-1 gap-x-4 gap-y-1 border-b border-border py-2 sm:grid-cols-[1.3fr_1.5fr_0.8fr_0.9fr_auto] sm:items-baseline sm:py-1.5";

type SearchParams = {
  search?: string;
  language?: string;
  city?: string;
  verified?: string;
  page?: string;
};

export default async function AdminUsersPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const filters = await searchParams;

  const t = await getTranslations("Admin");
  const tLanguages = await getTranslations("Languages");
  const tLocation = await getTranslations("Location");
  const { supabase } = await requireAdmin(locale);

  const page = pageFrom(filters.page);
  const { data } = await supabase.rpc("admin_list_users", {
    search: filters.search ?? "",
    filter_language: filters.language ?? "",
    filter_city: filters.city ?? "",
    filter_verified: filters.verified ?? "",
    page_size: ADMIN_PAGE_SIZE,
    page_offset: (page - 1) * ADMIN_PAGE_SIZE,
  });

  const users = (data ?? []) as AdminUserRow[];
  // The function counts the whole filtered set in a window, so the total
  // rides back on each row rather than costing a second query.
  const total = users[0]?.total_count ?? 0;

  /** The one word that says where this account stands. */
  const statusOf = (user: AdminUserRow) => {
    if (user.suspended) {
      return { label: t("badgeSuspended"), tone: "text-clay" };
    }
    if (!user.is_active) {
      return { label: t("inactiveBadge"), tone: "text-muted" };
    }
    return user.phone_verified
      ? { label: t("badgeVerified"), tone: "text-accent" }
      : { label: t("badgeUnverified"), tone: "text-muted" };
  };

  return (
    <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-5 px-6 py-7 sm:px-10">
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h1 className="text-[22px] font-semibold sm:text-[24px]">
            {t("usersTitle")}
          </h1>
          <p className="text-[13px] text-muted">
            {t("userCount", { count: total || users.length })}
          </p>
        </div>
        <AdminTabs />
      </div>

      {/* One row, not a panel: the filters are used once and the people
          are the page. */}
      <form className="flex flex-col gap-2 border-b border-border pb-3 sm:flex-row sm:items-center">
        <input
          type="text"
          name="search"
          defaultValue={filters.search ?? ""}
          placeholder={t("searchPlaceholder")}
          aria-label={t("searchLabel")}
          className="min-w-0 flex-1 border border-border bg-transparent px-3 py-1.5 text-[14px] focus:border-primary focus:ring-2 focus:ring-primary/30 focus:outline-none"
        />
        <div className="flex flex-wrap items-center gap-2">
          <select
            name="language"
            defaultValue={filters.language ?? ""}
            aria-label={t("filterLanguage")}
            className={controlClass}
          >
            <option value="">{t("filterLanguageAll")}</option>
            {LANGUAGE_CODES.map((code) => (
              <option key={code} value={code}>
                {tLanguages(code)}
              </option>
            ))}
          </select>

          <select
            name="verified"
            defaultValue={filters.verified ?? ""}
            aria-label={t("filterStatus")}
            className={controlClass}
          >
            <option value="">{t("filterStatusAll")}</option>
            <option value="verified">{t("filterVerified")}</option>
            <option value="unverified">{t("filterUnverified")}</option>
            <option value="suspended">{t("filterSuspended")}</option>
          </select>

          <input
            type="text"
            name="city"
            defaultValue={filters.city ?? ""}
            placeholder={t("filterCity")}
            aria-label={t("filterCity")}
            className={`w-28 ${controlClass}`}
          />

          <button
            type="submit"
            className="rounded-sm bg-primary px-4 py-1.5 text-[13px] font-semibold text-primary-foreground"
          >
            {t("applyFilters")}
          </button>
        </div>
      </form>

      {users.length === 0 ? (
        <p className="text-sm text-muted">{t("noUsers")}</p>
      ) : (
        <div className="flex flex-col">
          <div className="hidden grid-cols-[1.3fr_1.5fr_0.8fr_0.9fr_auto] items-baseline gap-4 border-b border-border pb-1.5 text-[12px] tracking-[0.08em] text-muted uppercase sm:grid">
            <span>{t("colName")}</span>
            <span>{t("colEmail")}</span>
            <span>{tLocation("sectionTitle")}</span>
            <span>{t("filterStatus")}</span>
            <span className="text-end">{t("joinedLabel")}</span>
          </div>

          {users.map((user) => {
            const status = statusOf(user);
            return (
              <div key={user.id} className={ROW_GRID}>
                <span className="flex flex-wrap items-baseline gap-2">
                  <Link
                    href={`/admin/profiles/${user.id}`}
                    className={`font-medium underline ${user.name ? "" : "text-muted"}`}
                  >
                    <UserText>{user.name || t("unnamedUser")}</UserText>
                  </Link>
                  {user.is_admin && (
                    <span className="rounded-sm border border-primary/50 px-1.5 py-px text-[11px] text-primary">
                      {t("badgeAdmin")}
                    </span>
                  )}
                  {user.report_count > 0 && (
                    <span className="rounded-sm border border-border px-1.5 py-px text-[11px] text-muted">
                      {t("badgeReports", { count: user.report_count })}
                    </span>
                  )}
                </span>

                <span className="text-[13.5px] text-muted" dir="ltr">
                  <UserText>{user.email ?? "—"}</UserText>
                </span>

                <span className="text-[13.5px] text-muted">
                  <UserText>{user.city || "—"}</UserText>
                </span>

                <span className={`text-[13.5px] ${status.tone}`}>
                  {status.label}
                </span>

                <time
                  className="text-[13px] text-muted tabular-nums sm:text-end"
                  dateTime={user.created_at}
                >
                  {new Date(user.created_at).toLocaleDateString(locale)}
                </time>
              </div>
            );
          })}
        </div>
      )}

      <AdminPager
        pathname="/admin/users"
        page={page}
        total={total}
        query={{
          search: filters.search ?? "",
          language: filters.language ?? "",
          city: filters.city ?? "",
          verified: filters.verified ?? "",
        }}
      />
    </div>
  );
}
