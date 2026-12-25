import { learningCenterEnabled, learningPlansEnabled } from "@/lib/learning-center/flag";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";

export type LearningTab = "overview" | "shelf" | "plans" | "settings";

/** Navy hero and tab bar shared by the three Learning Center pages. */
export default async function LearningHeader({ active, title, bare = false }: { active: LearningTab; title: string; bare?: boolean }) {
  const t = await getTranslations("Learning");
  const tabs: { id: LearningTab; href: string; label: string }[] = [
    { id: "overview", href: "/learning", label: t("tabOverview") },
    { id: "shelf", href: "/learning/shelf", label: t("tabShelf") },
    ...(learningPlansEnabled() ? [{ id: "plans" as const, href: "/learning/plans", label: t("tabPlans") }] : []),
    { id: "settings", href: "/learning/settings", label: t("tabSettings") },
  ];
  return (
    <section className="library-pattern py-2.5 text-white">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-6 sm:px-10 lg:px-14">
        <div>
          <p className="text-[11.5px] font-semibold uppercase tracking-[0.14em] text-[#e8cd8a] rtl:tracking-normal">{t("kicker")}</p>
          <h1 id={bare ? "owner-data-title" : undefined} className="font-serif text-[24px] leading-tight sm:text-[26px]">{title}</h1>
        </div>
        {bare && !learningCenterEnabled() ? null : <nav aria-label={t("tabsLabel")} className="flex flex-wrap gap-2">
          {tabs.map((tab) => (
            <Link
              key={tab.id}
              href={tab.href}
              aria-current={tab.id === active ? "page" : undefined}
              className={`inline-flex min-h-11 items-center rounded-full border px-5 text-[14.5px] sm:min-h-10 font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e8cd8a] ${
                tab.id === active ? "border-[#e8cd8a] bg-[#e8cd8a] text-[#0e2445]" : "border-[#e8cd8a]/60 text-white hover:bg-white/10"
              }`}
            >
              {tab.label}
            </Link>
          ))}
        </nav>}
      </div>
    </section>
  );
}
