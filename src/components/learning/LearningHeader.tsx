import { learningCenterEnabled } from "@/lib/learning-center/flag";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";

export type LearningTab = "overview" | "shelf" | "settings";

/** Navy hero and tab bar shared by the three Learning Center pages. */
export default async function LearningHeader({ active, title, intro, bare = false }: { active: LearningTab; title: string; intro?: string; bare?: boolean }) {
  const t = await getTranslations("Learning");
  const tabs: { id: LearningTab; href: string; label: string }[] = [
    { id: "overview", href: "/learning", label: t("tabOverview") },
    { id: "shelf", href: "/learning/shelf", label: t("tabShelf") },
    { id: "settings", href: "/learning/settings", label: t("tabSettings") },
  ];
  return (
    <section className="library-pattern pb-2.5 pt-2 text-white">
      <div className="mx-auto max-w-6xl px-6 text-center sm:px-10 lg:px-14">
        <p className="text-[12.5px] font-semibold uppercase tracking-[0.14em] text-[#e8cd8a]">{t("kicker")}</p>
        <h1 id={bare ? "owner-data-title" : undefined} className="font-serif text-[26px] leading-tight">{title}</h1>
        {intro ? <p className="mx-auto hidden max-w-2xl text-[14px] leading-snug text-slate-200 sm:block">{intro}</p> : null}
        {bare && !learningCenterEnabled() ? null : <nav aria-label={t("tabsLabel")} className="mt-1.5 flex flex-wrap justify-center gap-2">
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
