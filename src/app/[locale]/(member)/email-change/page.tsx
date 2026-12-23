import type { Metadata } from "next";
import { isSuspendedMember } from "@/lib/supabase/active-member";
import { getTranslations, setRequestLocale } from "next-intl/server";
import EmailChangeCard from "@/components/EmailChangeCard";
import EmailChangeCheck from "@/components/EmailChangeCheck";
import { redirect } from "@/i18n/navigation";

// Reached from the auth callback after an email-change confirmation link.
// Works signed out: the new address may be confirmed in another browser.
export const dynamic = "force-dynamic";

type Status = "pending" | "done" | "check";

function readStatus(value: string | string[] | undefined): Status | null {
  return value === "pending" || value === "done" || value === "check" ? value : null;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "EmailChange" });
  return { title: `${t("doneTitle")} · Chavrusa Link`, robots: { index: false, follow: false } };
}

export default async function EmailChangePage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ status?: string | string[] }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  // A suspended member sees only the suspension screen: fetch nothing about anyone else.
  if (await isSuspendedMember()) return null;
  const status = readStatus((await searchParams).status);

  // Anything hand-typed that is not one of the three states is not a
  // success to show: send it to the normal recovery screen.
  if (!status) redirect({ href: "/login?error=auth_callback_failed", locale });

  const t = await getTranslations({ locale, namespace: "EmailChange" });

  return (
    <div className="flex min-h-[60vh] items-center px-4 py-12">
      <div className="mx-auto w-full max-w-[34rem]">
        {status === "check" ? (
          <EmailChangeCheck />
        ) : status === "done" ? (
          <EmailChangeCard title={t("doneTitle")} body={t("doneBody")} />
        ) : (
          <EmailChangeCard title={t("pendingTitle")} body={t("pendingBody")} />
        )}
      </div>
    </div>
  );
}
