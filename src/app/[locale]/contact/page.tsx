import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import ContactForm from "@/components/ContactForm";
import { SUPPORT_EMAIL } from "@/lib/site";
import { localeAlternates } from "@/lib/seo";

// Public by design: no auth check, so anyone — including someone locked
// out of their account, or suspended — can reach us.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Contact" });
  return {
    title: `${t("title")} · Chavrusa Link`,
    alternates: localeAlternates(locale, "/contact"),
  };
}

export default async function ContactPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const t = await getTranslations("Contact");

  return (
    <div className="mx-auto flex max-w-lg flex-col gap-6 px-4 py-8">
      <h1 className="text-[1.75rem] font-semibold sm:text-[28px]">{t("title")}</h1>

      <ContactForm />

      <p className="text-sm text-muted">
        {t("orEmail")}{" "}
        <a
          href={`mailto:${SUPPORT_EMAIL}`}
          className="font-medium text-primary underline"
          dir="ltr"
        >
          {SUPPORT_EMAIL}
        </a>
      </p>
    </div>
  );
}
