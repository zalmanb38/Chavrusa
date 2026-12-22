import { getLocale, getTranslations } from "next-intl/server";
import DataControls from "@/components/learning/DataControls";

/** "Your data": download and delete-all, with the existing wording. Shared by the Settings tab and the always-available page. */
export default async function YourDataCard({ headingId = "data-h", embedded = false }: { headingId?: string; embedded?: boolean }) {
  const t = await getTranslations("Learning");
  const print = {
    action: t("printRecord"),
    locale: await getLocale(),
    labels: { heading: t("recordHeading"), empty: t("shelfEmpty"), note: t("noteLabel"), status: t("statusLabel"), saved: t("statusSaved"), learning: t("statusLearning"), done: t("statusDone") },
  };
  return (
    <section className={embedded && headingId === "data-h" ? "" : "rounded-2xl border border-[rgba(196,143,42,.42)] bg-white p-5 shadow-[0_6px_18px_rgba(14,36,69,.07)]"} aria-labelledby={headingId}>
      {embedded ? null : <h2 id={headingId} className="font-serif text-2xl text-[#0e2445]">{t("yourDataH")}</h2>}
      <p className="mt-2 mb-4 text-[16px] leading-relaxed text-[#1b2430]">{t("yourDataBody")}</p>
      <DataControls labels={{ print, exportBtn: t("exportBtn"), deleteBtn: t("deleteBtn"), confirm: t("deleteConfirm"), yes: t("deleteYes"), cancel: t("cancel"), done: t("deleteDone"), failed: t("failed") }} />
    </section>
  );
}
