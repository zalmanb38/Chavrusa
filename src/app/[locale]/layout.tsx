import type { Metadata, Viewport } from "next";
import LocaleRemember from "@/components/LocaleRemember";
import ServiceWorkerRegister from "@/components/ServiceWorkerRegister";
import { NextIntlClientProvider, hasLocale } from "next-intl";
import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import "./globals.css";
import { getTranslations } from "next-intl/server";
import { routing, isRtl, type Locale } from "@/i18n/routing";
import NavBar from "@/components/NavBar";
import Footer from "@/components/Footer";
import AdTotalsSession from "@/components/AdTotalsSession";
import { attributionStart } from "@/lib/attribution/server";
import { SITE_URL } from "@/lib/site";
import { OG_LOCALES, SHARE_IMAGE, SITE_NAME } from "@/lib/seo";

// "One serif for everything, including UI chrome." Source Serif 4 carries
// Latin; it has no Hebrew glyphs, so Frank Ruhl Libre sits behind it in
// the stack rather than being applied separately.
//
// That ordering does two jobs at once. In the Hebrew locale the whole
// interface falls through to Frank Ruhl Libre automatically. And in a
// mixed run like "Gemara · בבא מציעא" each script picks up its own face
// within the same element — which is exactly what the handoff asks for,
// without needing a span around every Hebrew word.
//
// Both faces are declared in globals.css against files in public/fonts,
// rather than fetched by next/font/google at build time: see the note
// there for why a build must not depend on reaching Google.
//
// The one latin file each locale certainly needs, asked for early so the
// first paint isn't waiting on the stylesheet to discover it.
const PRELOADED_FONT = {
  latin: "/fonts/source-serif-4-latin.woff2",
  hebrew: "/fonts/frank-ruhl-libre-hebrew.woff2",
} as const;

// The fallback for pages that set no metadata of their own (the account and
// recovery pages). Every public page builds its own title, description,
// canonical and share card with pageMetadata() in lib/seo.ts; this one just
// keeps the rest in the reader's language rather than English.
//
// The share card is typographic rather than photographic, because feeds
// crop and downscale it. It stays English only: BRAND-ASSETS.md §3 asks for
// approval on each locale's wording before localised cards exist, so every
// locale shares this one.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Meta" });
  const description = t("description");

  return {
    metadataBase: new URL(SITE_URL),
    title: "Chavrusa Link",
    description,
    appleWebApp: { capable: true, title: "Chavrusa", statusBarStyle: "default" },
    openGraph: {
      type: "website",
      siteName: SITE_NAME,
      locale: OG_LOCALES[locale as Locale],
      title: "Chavrusa Link",
      description,
      images: [SHARE_IMAGE],
    },
    twitter: {
      card: "summary_large_image",
      title: "Chavrusa Link",
      description,
      images: [{ url: SHARE_IMAGE.url, alt: SHARE_IMAGE.alt }],
    },
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f7f8fa" },
    { media: "(prefers-color-scheme: dark)", color: "#14191f" },
  ],
};

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;

  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }

  setRequestLocale(locale);

  // Nothing here reads the session. The header, the footer and every
  // public page are the same for everyone, so they can be built once and
  // served from the cache; who is signed in is filled in by the browser
  // (SessionNav). Member pages check the session themselves, and their
  // route layouts apply the suspension screen (SuspensionGate).
  const tNav = await getTranslations("Nav");

  return (
    <html
      lang={locale}
      dir={isRtl(locale) ? "rtl" : "ltr"}
      className="h-full antialiased"
      suppressHydrationWarning
    >
      <head>
        {/* Applies a saved light/dark choice before first paint. With no
            saved choice the system preference decides, through CSS. */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              'try{var t=localStorage.getItem("cl-theme");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}try{if(/(?:^|;\\s*)sb-[^=;]*-auth-token(?:\\.\\d+)?=/.test(document.cookie))document.documentElement.dataset.session="1"}catch(e){}',
          }}
        />
        <link
          rel="preload"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
          href={isRtl(locale) ? PRELOADED_FONT.hebrew : PRELOADED_FONT.latin}
        />
      </head>
      <body className="min-h-full flex flex-col font-sans">
        <ServiceWorkerRegister />
        <LocaleRemember locale={locale} />
        <NextIntlClientProvider locale={locale as Locale}>
          <a href="#main-content" className="skip-link">
            {tNav("skipToContent")}
          </a>
          <NavBar />
          <main id="main-content" tabIndex={-1} className="flex-1 outline-none">
            {children}
          </main>
          {/* Outside the suspension gate: a suspended account still needs
              the contact link to appeal, and the legal pages stay
              reachable from every page for Google's OAuth review. */}
          <Footer />
          {attributionStart() && <AdTotalsSession />}
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
