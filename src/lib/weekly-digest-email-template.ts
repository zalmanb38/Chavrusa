import { SITE_URL } from "@/lib/site";

/**
 * The weekly "new members who share your subjects" email's layout.
 *
 * Same identity as the welcome email (welcome-email-template.ts): ivory
 * page, gold rule under the logo, serif type, rounded card, blue button.
 * It is a separate file so that email, and the shared shell every other
 * notification uses, stay untouched.
 *
 * Pure on purpose. It takes finished copy, finished links and finished
 * subject labels, and imports nothing but SITE_URL, so it can be rendered
 * for every locale in a test or a preview with no database, no mail
 * provider and no message-catalogue machinery.
 *
 * Direction: the logo and the English brand name are always left to right.
 * Everything else follows the language. Hebrew text is right-aligned with
 * dir="rtl" on every block, so each wrapped line is right-aligned and
 * flows right to left. The recipient's name is isolated with <bdi>, and
 * English brand names inside Hebrew text with <bdi dir="ltr">, so neither
 * can reorder the punctuation around it.
 */

const PAPER = "#f8f6f0";
const CARD = "#fcfaf5";
const INK = "#1b2430";
const MUTED = "#59544c";
const SLATE = "#1c4b8f";
const GOLD = "#c48f2a";
const HAIRLINE = "#ddd8cc";
// The matching summary panel.
const SAGE = "#eaf3e6";
const SAGE_EDGE = "#c3dcbc";
const SAGE_INK = "#24502f";
const SAGE_MUTED = "#4a6b4f";

/**
 * Stand-ins for the two values that need markup around them. The builder
 * hands them to the message formatter in place of the real values, so the
 * finished sentence already has the right punctuation around them; the
 * renderer then swaps in the escaped, isolated name and the counted
 * phrase. Private-use characters, which cleanName() removes from names.
 */
export const NAME_MARK = "name";
export const COUNT_MARK = "count";

export interface WeeklyDigestCopy {
  heading: string;
  /** May contain NAME_MARK. */
  greeting: string;
  intro: string;
  /** Already the message summaryMessageKey() chose. May contain COUNT_MARK. */
  summary: string;
  sharedLabel: string;
  closing: string;
  action: string;
  alreadyHeading: string;
  alreadyBody: string;
  profileLink: string;
  questions: string;
  contact: string;
  manage: string;
  unsubscribe: string;
}

export interface WeeklyDigestSubjectLink {
  label: string;
  url: string;
}

export interface WeeklyDigestData {
  /** Null means the greeting without a name. */
  profileName: string | null;
  /** Distinct matching people, at least 1. */
  count: number;
  subjects: WeeklyDigestSubjectLink[];
}

export interface WeeklyDigestLinks {
  action: string;
  profile: string;
  contact: string;
  manage: string;
  unsubscribe: string | null;
}

function esc(v: string): string {
  return v
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Escape, then isolate the brand so RTL text can't reorder around it. */
function rich(v: string, rtl: boolean): string {
  const e = esc(v);
  return rtl
    ? e.replace(/Chavrusa Link/g, '<bdi dir="ltr">Chavrusa Link</bdi>')
    : e;
}

/**
 * The name as written, made safe to place in a line of text. Nothing is
 * guessed or translated: only characters that could change how the
 * surrounding line is drawn or broken are removed — directional
 * overrides, embeddings and isolates, control characters (a newline in a
 * name would split the plain-text line), and the private-use characters
 * the placeholders use — and runs of whitespace are collapsed.
 */
export function cleanName(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") return null;
  const name = raw
    .replace(/[‪-‮⁦-⁩\u0000-\u001F\u007F-\u009F-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return name.length > 0 ? name : null;
}

/** Counts up to here are written as Hebrew words; above it, as numerals. */
const HEBREW_SPELLED_OUT_MAX = 10;

const HEBREW_MASCULINE_WORDS: Record<number, string> = {
  3: "שלושה",
  4: "ארבעה",
  5: "חמישה",
  6: "שישה",
  7: "שבעה",
  8: "שמונה",
  9: "תשעה",
  10: "עשרה",
};

/**
 * "A new learner", "two new learners", ... in Hebrew, with the number as a
 * word where Hebrew would write one and the noun agreeing with it. Learner
 * (לומד) is masculine. One takes no number; two uses the construct שני;
 * three to ten use the masculine words; from eleven a numeral is what
 * people write, with the plural noun. A line that opens with a numeral is
 * avoided by the sentence it sits in; see summaryMessageKey().
 */
export function hebrewLearnersPhrase(count: number): string {
  assertCount(count);
  if (count === 1) return "לומד חדש";
  if (count === 2) return "שני לומדים חדשים";
  const counted =
    HEBREW_MASCULINE_WORDS[count] ?? count.toLocaleString("he-IL");
  return `${counted} לומדים חדשים`;
}

function assertCount(count: number): void {
  if (!Number.isSafeInteger(count) || count < 1) {
    throw new RangeError("matching count must be a whole number, at least 1");
  }
}

/** What stands where COUNT_MARK is: the phrase in Hebrew, else the number. */
export function countText(locale: string, count: number): string {
  assertCount(count);
  return locale === "he"
    ? hebrewLearnersPhrase(count)
    : new Intl.NumberFormat(locale).format(count);
}

/**
 * Which summary message a count calls for. One person is singular. In
 * Hebrew, a count too large to spell out (eleven and up) is introduced by a
 * verb — "נמצאו 12 לומדים חדשים שעשויים להתאים לכם" — so the panel's line
 * never opens with a numeral, which is awkward at the start of a
 * right-to-left line. Other languages keep the plural message.
 */
export function summaryMessageKey(
  locale: string,
  count: number,
): "summaryOne" | "summaryMany" | "summaryLarge" {
  assertCount(count);
  if (count === 1) return "summaryOne";
  return locale === "he" && count > HEBREW_SPELLED_OUT_MAX
    ? "summaryLarge"
    : "summaryMany";
}

function summaryHtml(copy: WeeklyDigestCopy, data: WeeklyDigestData, locale: string): string {
  return esc(copy.summary).split(COUNT_MARK).join(esc(countText(locale, data.count)));
}

function summaryText(copy: WeeklyDigestCopy, data: WeeklyDigestData, locale: string): string {
  return copy.summary.split(COUNT_MARK).join(countText(locale, data.count));
}

export function renderWeeklyDigestHtml(
  copy: WeeklyDigestCopy,
  data: WeeklyDigestData,
  links: WeeklyDigestLinks,
  locale: string,
): string {
  const rtl = locale === "he";
  const dir = rtl ? "rtl" : "ltr";
  const align = rtl ? "right" : "left";
  const font = "Georgia,'Times New Roman',serif";
  const link = `color:${SLATE};text-decoration:underline;`;
  const name = cleanName(data.profileName);

  const greeting = rich(copy.greeting, rtl)
    .split(NAME_MARK)
    .join(name ? `<bdi>${esc(name)}</bdi>` : "");

  // Chips flow in the page's own direction, so the gap that separates
  // them goes on the side the next chip is on.
  const gap = rtl ? "0 0 8px 8px" : "0 8px 8px 0";
  const chips = data.subjects
    .map(
      (s) =>
        `<a href="${esc(s.url)}" dir="${dir}" style="display:inline-block;margin:${gap};padding:6px 13px;background:#ffffff;border:1px solid ${SAGE_EDGE};border-radius:16px;font-size:14px;line-height:1.3;color:${SLATE};text-decoration:none;">${esc(s.label)}</a>`,
    )
    .join("");

  const sep = ` <span style="color:${MUTED};">&nbsp;·&nbsp;</span> `;
  const bottom = [
    `<a href="${esc(links.manage)}" style="${link}">${esc(copy.manage)}</a>`,
    links.unsubscribe
      ? `<a href="${esc(links.unsubscribe)}" style="${link}">${esc(copy.unsubscribe)}</a>`
      : null,
  ]
    .filter(Boolean)
    .join(sep);

  const block = (v: string, extra = "") =>
    `<p dir="${dir}" style="margin:0 0 16px;text-align:${align};font-size:16px;line-height:1.55;color:${INK};text-wrap:pretty;${extra}">${rich(v, rtl)}</p>`;

  return `<!doctype html>
<html lang="${locale}" dir="${dir}">
  <head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /><title>${esc(copy.heading)}</title>
    <style>
      @media only screen and (max-width:480px) {
        .dg-wrap { padding:12px 8px 24px !important; }
        .dg-card { padding:22px 18px 20px !important; }
        .dg-h1 { font-size:25px !important; }
        .dg-count { font-size:20px !important; }
        .dg-panel { padding:16px 16px 8px !important; }
        .dg-btn { display:block !important; text-align:center !important; }
      }
    </style>
  </head>
  <body style="margin:0;padding:0;background:${PAPER};">
    <div class="dg-wrap" style="max-width:560px;margin:0 auto;padding:24px 12px 32px;">
      <div class="dg-card" style="background:${CARD};border:1px solid ${HAIRLINE};border-radius:10px;padding:28px 28px 24px;font-family:${font};">
        <div dir="ltr" style="text-align:left;border-bottom:2px solid ${GOLD};padding-bottom:12px;margin-bottom:26px;">
          <a href="${SITE_URL}/${locale}" style="text-decoration:none;color:${INK};">
            <img src="${SITE_URL}/email/logo.png" width="32" height="32" alt="" style="display:inline-block;vertical-align:middle;border:0;margin-right:10px;" />
            <span style="font-size:22px;vertical-align:middle;color:${INK};">Chavrusa Link</span>
          </a>
        </div>

        <h1 class="dg-h1" dir="${dir}" style="margin:0 0 18px;text-align:${align};font-size:28px;line-height:1.2;font-weight:700;color:${INK};text-wrap:balance;">${rich(copy.heading, rtl)}</h1>
        <p dir="${dir}" style="margin:0 0 16px;text-align:${align};font-size:16px;line-height:1.55;color:${INK};">${greeting}</p>
        ${block(copy.intro)}

        <div class="dg-panel" dir="${dir}" style="background:${SAGE};border:1px solid ${SAGE_EDGE};border-radius:10px;padding:18px 20px 10px;margin:22px 0 22px;text-align:${align};">
          <p class="dg-count" dir="${dir}" style="margin:0 0 6px;text-align:${align};font-size:22px;line-height:1.3;font-weight:700;color:${SAGE_INK};">${summaryHtml(copy, data, locale)}</p>
          <p dir="${dir}" style="margin:0 0 12px;text-align:${align};font-size:15px;line-height:1.4;color:${SAGE_MUTED};">${esc(copy.sharedLabel)}</p>
          <div dir="${dir}" style="text-align:${align};">${chips}</div>
        </div>

        ${block(copy.closing)}
        <p dir="${dir}" style="margin:24px 0 0;text-align:${align};">
          <a class="dg-btn" href="${esc(links.action)}" style="display:inline-block;background:${SLATE};color:${PAPER};text-decoration:none;padding:12px 26px;font-size:16px;font-weight:600;border-radius:6px;">${esc(copy.action)}</a>
        </p>

        <div style="border-top:1px solid ${HAIRLINE};margin-top:28px;padding-top:22px;">
          <h2 dir="${dir}" style="margin:0 0 8px;text-align:${align};font-size:20px;line-height:1.25;font-weight:700;color:${INK};">${rich(copy.alreadyHeading, rtl)}</h2>
          <p dir="${dir}" style="margin:0 0 14px;text-align:${align};font-size:16px;line-height:1.55;color:${INK};text-wrap:pretty;">${rich(copy.alreadyBody, rtl)}</p>
          <p dir="${dir}" style="margin:0;text-align:${align};font-size:16px;"><a href="${esc(links.profile)}" style="${link}">${esc(copy.profileLink)}</a></p>
        </div>

        <div dir="${dir}" style="border-top:1px solid ${HAIRLINE};margin-top:26px;padding-top:16px;text-align:center;font-size:14px;line-height:1.9;color:${INK};">
          <div>${esc(copy.questions)} <a href="${esc(links.contact)}" style="${link}">${esc(copy.contact)}</a></div>
          <div dir="ltr"><a href="${SITE_URL}/${locale}" style="${link}">chavrusalink.com</a></div>
          <div>${bottom}</div>
        </div>
      </div>
    </div>
  </body>
</html>`;
}

export function renderWeeklyDigestText(
  copy: WeeklyDigestCopy,
  data: WeeklyDigestData,
  links: WeeklyDigestLinks,
  locale: string,
): string {
  const name = cleanName(data.profileName);
  // In plain text there is no markup to isolate with. Hebrew gets the
  // Unicode isolate characters around the name; other languages read the
  // name correctly in the line's own direction.
  const shown = name ? (locale === "he" ? `⁨${name}⁩` : name) : "";
  const greeting = copy.greeting.split(NAME_MARK).join(shown);

  // A URL goes on its own line, so a right-to-left line never has to
  // order a colon and an address against Hebrew words.
  const lines = [
    copy.heading,
    "",
    greeting,
    "",
    copy.intro,
    "",
    summaryText(copy, data, locale),
    copy.sharedLabel,
    ...data.subjects.flatMap((s) => [`- ${s.label}`, `  ${s.url}`]),
    "",
    copy.closing,
    "",
    `${copy.action}:`,
    links.action,
    "",
    copy.alreadyHeading,
    copy.alreadyBody,
    `${copy.profileLink}:`,
    links.profile,
    "",
    `${copy.questions} ${copy.contact}:`,
    links.contact,
    SITE_URL,
    `${copy.manage}:`,
    links.manage,
  ];
  if (links.unsubscribe) lines.push(`${copy.unsubscribe}:`, links.unsubscribe);
  return lines.join("\n");
}
