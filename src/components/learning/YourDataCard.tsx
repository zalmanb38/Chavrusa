import { getTranslations } from "next-intl/server";
import DataControls from "@/components/learning/DataControls";
import { Ornament } from "@/components/library/Ornament";

/** "Your data": download and delete-all, with the existing wording. Shared by the Settings tab and the always-available page. */
export default async function YourDataCard({ headingId = "data-h" }: { headingId?: string }) {
  const t = await getTranslations("Learning");
  return (
    <section className="rounded-2xl border border-[rgba(196,143,42,.42)] bg-white p-6 shadow-[0_6px_18px_rgba(14,36,69,.07)]" aria-labelledby={headingId}>
      <h2 id={headingId} className="font-serif text-3xl text-[#0e2445]">{t("yourDataH")}</h2>
      <Ornament variant="rule" className="mt-2" />
      <p className="mt-4 mb-5 text-[16px] leading-relaxed text-[#1b2430]">{t("yourDataBody")}</p>
      <DataControls labels={{ exportBtn: t("exportBtn"), deleteBtn: t("deleteBtn"), confirm: t("deleteConfirm"), yes: t("deleteYes"), cancel: t("cancel"), done: t("deleteDone"), failed: t("failed") }} />
    </section>
  );
}
