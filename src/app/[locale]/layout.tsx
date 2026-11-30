import type { Metadata } from "next";
import { NextIntlClientProvider, hasLocale } from "next-intl";
import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import "./globals.css";
import { getTranslations } from "next-intl/server";
import { routing, isRtl, type Locale } from "@/i18n/routing";
import { Link } from "@/i18n/navigation";
import NavBar from "@/components/NavBar";
import Footer from "@/components/Footer";
import { createClient } from "@/lib/supabase/server";
import { SITE_URL } from "@/lib/site";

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

// Localised because this is the line a search engine prints under the
// result, and until now every locale carried the same English sentence.
// The wording is each locale's own hero line plus the three ways to learn
// that the paragraph under it already lists, so nothing new is invented.
//
// The share card below is typographic rather than photographic, because
// feeds crop and downscale it. It stays English only for now:
// BRAND-ASSETS.md §3 asks for approval on each locale's wording before
// localised cards exist, so every locale shares this one rather than
// getting a machine translation of it.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Meta" });

  return {
    metadataBase: new URL(SITE_URL),
    title: "Chavrusa Link",
    description: t("description"),
    openGraph: OPEN_GRAPH,
    twitter: TWITTER,
  };
}

const SHARE_TITLE = "Chavrusa Link — find someone to learn with";
const SHARE_DESCRIPTION =
  "Post what you learn and when you are free. See everyone doing the same nearby.";

const OPEN_GRAPH: Metadata["openGraph"] = {
  type: "website",
  title: SHARE_TITLE,
  description: SHARE_DESCRIPTION,
  images: [{ url: "/og-image.png", width: 1200, height: 630 }],
};

const TWITTER: Metadata["twitter"] = {
  card: "summary_large_image",
  title: SHARE_TITLE,
  description: SHARE_DESCRIPTION,
  images: ["/og-image.png"],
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
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let isAdmin = false;
  let suspended = false;
  let unreadMessages = 0;
  if (user) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("is_admin, suspended")
      .eq("id", user.id)
      .maybeSingle();
    isAdmin = profile?.is_admin ?? false;
    suspended = profile?.suspended ?? false;

    // A head count, so the nav badge costs a count rather than the rows.
    // RLS already limits this to threads on the reader's own accepted
    // matches, so there is nothing further to scope it by here.
    const { count } = await supabase
      .from("messages")
      .select("id", { count: "exact", head: true })
      .neq("sender_id", user.id)
      .is("read_at", null);
    unreadMessages = count ?? 0;
  }

  const t = await getTranslations("Common");

  return (
    <html
      lang={locale}
      dir={isRtl(locale) ? "rtl" : "ltr"}
      className="h-full antialiased"
    >
      <head>
        <link
          rel="preload"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
          href={isRtl(locale) ? PRELOADED_FONT.hebrew : PRELOADED_FONT.latin}
        />
      </head>
      <body className="min-h-full flex flex-col font-sans">
        <NextIntlClientProvider locale={locale as Locale}>
          <NavBar
            signedIn={Boolean(user)}
            isAdmin={isAdmin}
            unreadMessages={unreadMessages}
          />
          <main className="flex-1">
            {suspended ? (
              <div className="mx-auto flex max-w-md flex-col gap-3 px-4 py-24 text-center">
                <h1 className="font-serif text-2xl font-medium">
                  {t("suspendedTitle")}
                </h1>
                <p className="text-sm text-muted">{t("suspendedBody")}</p>
                <Link
                  href="/contact"
                  className="mx-auto w-fit rounded-sm bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground"
                >
                  {t("suspendedContact")}
                </Link>
              </div>
            ) : (
              children
            )}
          </main>
          {/* Outside the suspension gate: a suspended account still needs
              the contact link to appeal, and the legal pages stay
              reachable from every page for Google's OAuth review. */}
          <Footer />
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
