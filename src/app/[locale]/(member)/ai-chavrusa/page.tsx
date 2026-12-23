import { notFound } from "next/navigation";
import { isSuspendedMember } from "@/lib/supabase/active-member";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { learningCenterEnabled } from "@/lib/learning-center/flag";
import { libraryProjection, loadShelf } from "@/lib/learning-center/server";
import { parseAiLink } from "@/lib/ai-chavrusa/links";
import { shelfChoices, type ShelfChoice } from "@/lib/ai-chavrusa/shelf-context";
import AiChavrusa from "@/components/AiChavrusa";
import PageMasthead, { MASTHEAD_PHOTOS } from "@/components/PageMasthead";
import { redirect } from "@/i18n/navigation";
import { mayInteract } from "@/lib/age-confirmation";
import { aiChavrusaConfigured, aiChavrusaOffered } from "@/lib/ai-chavrusa/offered";
import { getRequestAuth } from "@/lib/supabase/request-auth";

export const dynamic = "force-dynamic";

/** Off (404) unless the feature is fully configured. */
export default async function AiChavrusaPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  // A suspended member sees only the suspension screen: fetch nothing about anyone else.
  if (await isSuspendedMember()) return null;
  if (!aiChavrusaConfigured()) notFound();

  const { supabase, user } = await getRequestAuth();
  if (!user) return redirect({ href: "/login", locale });
  // Private evaluation: anyone not on the allow-list sees a plain 404.
  if (!aiChavrusaOffered(user.id)) notFound();
  if (!(await mayInteract(supabase, user.id))) return redirect({ href: "/confirm-age", locale });

  const { data: consent, error } = await supabase
    .from("ai_chavrusa_consent")
    .select("member_id")
    .eq("member_id", user.id)
    .maybeSingle();
  const t = await getTranslations("AiChavrusa");

  // My Shelf items that can start a session (only while My Learning is on; a failed read just means no choices).
  let choices: ShelfChoice[] = [];
  if (learningCenterEnabled()) {
    try {
      choices = shelfChoices(await loadShelf(supabase, user.id), libraryProjection());
    } catch {
      choices = [];
    }
  }
  const initial = parseAiLink(await searchParams);

  return (
    <>
      <PageMasthead src={MASTHEAD_PHOTOS.profile} width="reading" priority>
        <h1 className="text-[1.75rem] font-semibold sm:text-[28px]">{t("title")}</h1>
      </PageMasthead>
      <main className="mx-auto w-full max-w-[940px] px-6 py-8 sm:px-8">
        {/* Always visible: it is an AI, not a rabbi. */}
        <p className="border-s-4 border-primary ps-3 text-[15px]">{t("notRabbi")}</p>
        {error ? (
          <p role="alert" className="mt-6 text-[15px]">{t("unavailable")}</p>
        ) : (
          <AiChavrusa memberId={user.id} consented={Boolean(consent)} choices={choices} initial={initial} />
        )}
      </main>
    </>
  );
}
