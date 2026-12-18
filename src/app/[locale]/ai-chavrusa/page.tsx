import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import AiChavrusa from "@/components/AiChavrusa";
import { redirect } from "@/i18n/navigation";
import { mayInteract } from "@/lib/age-confirmation";
import { aiChavrusaConfigured, aiChavrusaOffered } from "@/lib/ai-chavrusa/offered";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/** Off (404) unless the feature is fully configured. */
export default async function AiChavrusaPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  if (!aiChavrusaConfigured()) notFound();

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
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

  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-8">
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      {/* Always visible: it is an AI, not a rabbi. */}
      <p className="mt-3 border-s-4 border-primary ps-3 text-sm">{t("notRabbi")}</p>
      {error ? (
        <p role="alert" className="mt-6 text-sm">{t("unavailable")}</p>
      ) : (
        <AiChavrusa memberId={user.id} consented={Boolean(consent)} />
      )}
    </main>
  );
}
