"use client";

import { useEffect } from "react";
import { LOCALE_COOKIE } from "@/lib/geo-locale";

/**
 * Remembers the language the visitor is reading, as the server used to do
 * with a Set-Cookie on every page. Doing it in the browser keeps the page
 * itself free of cookies, so it can be cached and shared. Same name, path
 * and lifetime as next-intl's own cookie, so bare-path visits still open in
 * the remembered language.
 */
export default function LocaleRemember({ locale }: { locale: string }) {
  useEffect(() => {
    if (document.cookie.split("; ").includes(`${LOCALE_COOKIE}=${locale}`)) return;
    document.cookie = `${LOCALE_COOKIE}=${locale}; Path=/; Max-Age=31536000; SameSite=Lax`;
  }, [locale]);
  return null;
}
