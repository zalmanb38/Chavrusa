import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import LearningStyleForm from "@/components/LearningStyleForm";
import { compatEnabled } from "@/lib/compat/flag";
import { sectionOf, SECTIONS } from "@/lib/compat/options";
import { validateAnswers } from "@/lib/compat/validate";
import { pageMetadata } from "@/lib/seo";
import { requireActiveMember } from "@/lib/supabase/active-member";
import { createClient } from "@/lib/supabase/server";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Compat" });
  return pageMetadata({ locale, path: "/learning-style", title: t("title"), description: t("private"), noindex: true });
}

/** Private, optional learning-style answers. Not linked from registration or the public profile. */
export default async function LearningStylePage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireActiveMember(locale);
  if (!compatEnabled()) notFound();
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect(`/${locale}/login`);
  const [{ data: row }, { data: profile }] = await Promise.all([
    supabase.from("learning_compat").select("answers").eq("member_id", user.id).maybeSingle(),
    supabase.from("profiles").select("topics").eq("id", user.id).maybeSingle(),
  ]);
  const checked = row ? validateAnswers(row.answers) : null;
  const sections = [...new Set(((profile?.topics ?? []) as string[]).map(sectionOf))].filter((s) => s in SECTIONS);
  return <LearningStyleForm initial={checked && checked.ok ? checked.value : null} sections={sections} />;
}
