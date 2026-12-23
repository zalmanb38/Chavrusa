import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import SuspensionGate from "@/components/SuspensionGate";

/** The screen's own title; kept out of search results, like the sign-in steps behind it. */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "AgeGate" });
  return {
    title: `${t("title")} · Chavrusa Link`,
    robots: { index: false, follow: false },
  };
}

export default function ConfirmAgeLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <SuspensionGate>{children}</SuspensionGate>;
}
