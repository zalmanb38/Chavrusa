import { getRequestConfig } from "next-intl/server";
import { hasLocale } from "next-intl";
import { routing } from "./routing";

type Messages = { [key: string]: Messages | string | string[] };

function merge(base: Messages, over: Messages): Messages {
  const out: Messages = { ...base };
  for (const [k, v] of Object.entries(over)) {
    const b = out[k];
    out[k] =
      v && typeof v === "object" && !Array.isArray(v) && b && typeof b === "object" && !Array.isArray(b)
        ? merge(b as Messages, v as Messages)
        : v;
  }
  return out;
}

// Yiddish is a partial translation: any key not yet translated and reviewed
// shows the English text instead of a missing-message error.
async function loadMessages(locale: string) {
  const own = (await import(`../../messages/${locale}.json`)).default;
  if (locale !== "yi") return own;
  const en = (await import("../../messages/en.json")).default;
  return merge(en as Messages, own as Messages);
}

export default getRequestConfig(async ({ requestLocale }) => {
  const requested = await requestLocale;
  const locale = hasLocale(routing.locales, requested)
    ? requested
    : routing.defaultLocale;

  return {
    locale,
    messages: await loadMessages(locale),
  };
});
