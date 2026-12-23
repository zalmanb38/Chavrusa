import { loadNeedsCount } from "@/lib/in-app-notifications";
import type { Metadata, Viewport } from "next";
import ServiceWorkerRegister from "@/components/ServiceWorkerRegister";
import NativeAppEvents from "@/components/NativeAppEvents";
import { NextIntlClientProvider, hasLocale } from "next-intl";
import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import "./globals.css";
import { getTranslations } from "next-intl/server";
import { routing, isRtl, type Locale } from "@/i18n/routing";
import ContactForm from "@/components/ContactForm";
import YourDataCard from "@/components/learning/YourDataCard";
import { learningStorageState } from "@/lib/learning-center/server";
import MessageScreen from "@/components/MessageScreen";
import NavBar from "@/components/NavBar";
import Footer from "@/components/Footer";
import AdTotals from "@/components/AdTotals";
import { attributionStart, mayBeNewRegistration } from "@/lib/attribution/server";
import { getRequestAuth } from "@/lib/supabase/request-auth";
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

  // One profile read per request, shared by the nav (admin link) and the
  // suspension gate below, so a suspended account can't keep using the app
  // by navigating straight to a URL.
  const { supabase, user } = await getRequestAuth();

  let isAdmin = false;
  let suspended = false;
  let unreadMessages = 0;
  // null = could not be read (shown as unavailable, not as zero).
  let needsCount: number | null = null;
  if (user) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("is_admin, suspended")
      .eq("id", user.id)
      .maybeSingle();
    isAdmin = profile?.is_admin ?? false;
    suspended = profile?.suspended ?? false;

    // Every read starts from the member's OWN connections (RLS alone would
    // let an admin see other pairs' reported threads). Each number is null
    // when its own read failed: the bell then says "unavailable" and the
    // Requests badge is hidden, never shown as a false zero.
    const needs = await loadNeedsCount(supabase, user.id);
    unreadMessages = needs.unreadMessages ?? 0;
    needsCount = needs.count;
  }

  const t = await getTranslations("Common");
  const tContact = await getTranslations("Contact");
  // A suspended member can still take or erase their own saved learning data.
  // Skipped where the learning tables do not exist, so no dead controls show.
  const showData = suspended && (await learningStorageState()) !== "absent";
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
              'try{var t=localStorage.getItem("cl-theme");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}',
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
        <NativeAppEvents />
        <NextIntlClientProvider locale={locale as Locale}>
          <a href="#main-content" className="skip-link">
            {tNav("skipToContent")}
          </a>
          <NavBar
            signedIn={Boolean(user)}
            isAdmin={isAdmin}
            unreadMessages={unreadMessages}
            needsCount={needsCount}
            userId={user?.id ?? null}
          />
          <main id="main-content" tabIndex={-1} className="flex-1 outline-none">
            {suspended ? (
              <>
                <MessageScreen
                  title={t("suspendedTitle")}
                  body={t("suspendedBody")}
                  actions={
                    <a
                      href="#suspended-contact"
                      className="rounded-sm bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground"
                    >
                      {t("suspendedContact")}
                    </a>
                  }
                />
                {/* Suspension replaces every page, so the two things a
                    suspended member is still owed sit on this screen: a way
                    to reach support, and their own data. Neither gives
                    access to anything else. */}
                <div className="mx-auto grid w-full max-w-2xl gap-10 px-4 pb-16">
                  <section id="suspended-contact" aria-labelledby="suspended-contact-h" className="scroll-mt-24">
                    <h2 id="suspended-contact-h" className="mb-4 text-[1.375rem] font-semibold">
                      {tContact("title")}
                    </h2>
                    <ContactForm />
                  </section>
                  {showData && <YourDataCard headingId="suspended-data-h" />}
                </div>
              </>
            ) : (
              children
            )}
          </main>
          {/* Outside the suspension gate: a suspended account still needs
              the contact link to appeal, and the legal pages stay
              reachable from every page for Google's OAuth review. */}
          <Footer />
          {attributionStart() && <AdTotals newAccount={mayBeNewRegistration(user?.created_at, user?.email_confirmed_at)} />}
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
