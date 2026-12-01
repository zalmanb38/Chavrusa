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
    <div className="mx-auto max-w-2xl px-4 py-8">
      <h1 className="text-[1.75rem] font-semibold sm:text-[28px]">
        {t("title")}
      </h1>
      <div className="mt-1.5 border-t-2 border-brass" />

      <div className="mt-6">
        <ContactForm />
      </div>

      {/* The fallback for anyone the form fails, kept as a footnote under
          a hairline rather than a paragraph with the weight of the form. */}
      <p className="mt-6 border-t border-border pt-3 text-sm text-muted">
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
