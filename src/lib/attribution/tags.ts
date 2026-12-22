// The advertising links this site knows, and how a link becomes one of a fixed set of labels.
//
// Every value here is printed in a QR code or listed in the QR-Link-Register, so none may be renamed. A new outlet is
// one more word in SOURCES. Anything unknown becomes "other": a link can hold any text, including somebody's name, and
// free text must never reach the database.

const SOURCES = new Set([
  // Printed in QR codes
  "collive", "5tjt", "flyer", "bulletin", "magazine", "outreach",
  // {platform} in the register
  "whatsapp", "facebook", "instagram", "x", "telegram", "youtube", "linkedin", "email",
  // {outlet} in the register
  "anash", "chabadinfo", "jewishpress", "chabadorg", "mishpacha", "ami", "yated", "yeshivaworld", "vinnews", "jewishlink", "hamodia",
]);
const MEDIUMS = new Set(["print", "social", "display", "newsletter"]);
const CONTENTS = new Set([
  "mag-full", "mag-half-h", "mag-half-v", "mag-quarter", "news-full", "news-half-h", "news-half-v",
  "flyer-letter", "flyer-a4", "bulletin", "social-landscape", "social-portrait", "social-square", "story",
  "leaderboard", "mpu", "mobile-large", "mobile", "halfpage-display", "newsletter", "feature-tile", "a-full", "c-full",
]);

/** How the outlets write their own names. The general ones (flyer, magazine...) are translated: Admin.visitsSources. */
export const OUTLET_NAMES: Record<string, string> = {
  collive: "COLlive", "5tjt": "5 Towns Jewish Times",
  whatsapp: "WhatsApp", facebook: "Facebook", instagram: "Instagram", x: "X", telegram: "Telegram", youtube: "YouTube", linkedin: "LinkedIn",
  anash: "Anash.org", chabadinfo: "ChabadInfo", jewishpress: "The Jewish Press", chabadorg: "Chabad.org", mishpacha: "Mishpacha", ami: "Ami Magazine",
  yated: "Yated Ne'eman", yeshivaworld: "The Yeshiva World", vinnews: "VINnews", jewishlink: "The Jewish Link", hamodia: "Hamodia",
};

export interface AdTag {
  source: string;
  medium: string;
  content: string;
}

/** The label for a registration that came through no advertising link we saw. */
export const DIRECT = "direct";

const known = (set: Set<string>, value: unknown) => {
  const v = typeof value === "string" ? value.trim().toLowerCase() : "";
  return set.has(v) ? v : "other";
};

export const knownSource = (value: unknown): string => known(SOURCES, value);

export function knownTag(value: { source?: unknown; medium?: unknown; content?: unknown }): AdTag {
  return { source: knownSource(value.source), medium: known(MEDIUMS, value.medium), content: known(CONTENTS, value.content) };
}

/** The advertising link in a page address, or null when it is an ordinary address. */
export function tagFromSearch(search: string): AdTag | null {
  const q = new URLSearchParams(search);
  if (!q.get("utm_source")) return null;
  return knownTag({ source: q.get("utm_source"), medium: q.get("utm_medium"), content: q.get("utm_content") });
}
