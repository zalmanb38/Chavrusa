import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import DataControls from "@/components/learning/DataControls";
import LearningHeader from "@/components/learning/LearningHeader";
import SettingsForm from "@/components/learning/SettingsForm";
import { Ornament } from "@/components/library/Ornament";
import { requireMember } from "@/lib/learning-center/page";
import { loadSettings } from "@/lib/learning-center/server";
import { timeZoneChoices } from "@/lib/learning-center/settings";
import { pageMetadata } from "@/lib/seo";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Learning" });
  return pageMetadata({ locale, path: "/learning/settings", title: t("settingsTitle"), description: t("metaDescription"), noindex: true });
}

export default async function SettingsPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { supabase, user } = await requireMember(locale, "/learning/settings");
  const t = await getTranslations("Learning");
  const settings = await loadSettings(supabase, user.id);
  const card = "rounded-2xl border border-[rgba(196,143,42,.42)] bg-white p-6 shadow-[0_6px_18px_rgba(14,36,69,.07)]";

  return (
    <div className="library-parchment pb-16">
      <LearningHeader active="settings" title={t("settingsTitle")} intro={t("settingsIntro")} />
      <div className="mx-auto grid max-w-3xl gap-8 px-6 sm:px-10">
        <section className={`${card} -mt-5`} aria-labelledby="set-h">
          <h2 id="set-h" className="sr-only">{t("settingsTitle")}</h2>
          <SettingsForm
            initial={settings}
            zones={timeZoneChoices(settings.timezone)}
            labels={{
              tz: t("tzLabel"), location: t("locationLabel"), diaspora: t("locDiaspora"), israel: t("locIsrael"),
              week: t("weekLabel"), sunday: t("weekSunday"), monday: t("weekMonday"),
              save: t("saveSettings"), saved: t("settingsSaved"), failed: t("failed"),
            }}
          />
        </section>
        <section className={card} aria-labelledby="data-h">
          <h2 id="data-h" className="font-serif text-3xl text-[#0e2445]">{t("yourDataH")}</h2>
          <Ornament variant="rule" className="mt-2" />
          <p className="mt-4 mb-5 text-[16px] leading-relaxed text-[#1b2430]">{t("yourDataBody")}</p>
          <DataControls labels={{ exportBtn: t("exportBtn"), deleteBtn: t("deleteBtn"), confirm: t("deleteConfirm"), yes: t("deleteYes"), cancel: t("cancel"), done: t("deleteDone"), failed: t("failed") }} />
        </section>
      </div>
    </div>
  );
}
