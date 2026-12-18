import { SITE_URL } from "@/lib/site";

/**
 * The one-time welcome email's layout. Separate from email-template.ts so
 * the shared shell used by every other email is untouched.
 *
 * Same palette and serif stack as the shell. The header (logo + name) is
 * always left-to-right, even in Hebrew; the body, headings and footer
 * follow the language's direction, and every English brand name inside
 * Hebrew text is isolated with <bdi dir="ltr"> so it cannot reorder the
 * punctuation around it.
 */

const PAPER = "#f8f6f0";
const CARD = "#fcfaf5";
const INK = "#1b2430";
const MUTED = "#59544c";
const SLATE = "#1c4b8f";
const GOLD = "#c48f2a";
const HAIRLINE = "#ddd8cc";

export interface WelcomeCopy {
  heading: string;
  paragraphs: string[];
  action: string;
  safetyHeading: string;
  safetyBody: string;
  safetyLink: string;
  wish: string;
  team: string;
  questions: string;
  contact: string;
  manage: string;
  unsubscribe: string;
}

export interface WelcomeLinks {
  action: string;
  safety: string;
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

/** Escape, then isolate brand/domain so RTL text can't reorder around it. */
function rich(v: string, rtl: boolean): string {
  const e = esc(v);
  return rtl
    ? e.replace(/Chavrusa Link/g, '<bdi dir="ltr">Chavrusa Link</bdi>')
    : e;
}

export function renderWelcomeHtml(
  copy: WelcomeCopy,
  links: WelcomeLinks,
  locale: string,
): string {
  const rtl = locale === "he";
  const dir = rtl ? "rtl" : "ltr";
  const align = rtl ? "right" : "left";
  const font = "Georgia,'Times New Roman',serif";
  const link = `color:${SLATE};text-decoration:underline;`;

  const paragraphs = copy.paragraphs
    .map(
      (p) =>
        `<p dir="${dir}" style="margin:0 0 16px;text-align:${align};font-size:16px;line-height:1.55;color:${INK};">${rich(p, rtl)}</p>`,
    )
    .join("");

  // Each link stays whole, and the separator belongs to the link before it, so a narrow screen wraps between links and never
  // leaves a separator stranded at the start of a line.
  const nw = "white-space:nowrap;";
  const items = [
    `<a href="${esc(links.manage)}" style="${link}">${esc(copy.manage)}</a>`,
    links.unsubscribe ? `<a href="${esc(links.unsubscribe)}" style="${link}">${esc(copy.unsubscribe)}</a>` : null,
  ].filter(Boolean) as string[];
  const bottom = items
    .map((it, i) => `<span style="${nw}display:inline-block;margin:0 6px;">${it}${i < items.length - 1 ? `<span style="color:${MUTED};">&nbsp;&nbsp;·</span>` : ""}</span>`)
    .join(" ");

  return `<!doctype html>
<html lang="${locale}" dir="${dir}">
  <head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /><title>${esc(copy.heading)}</title></head>
  <body style="margin:0;padding:0;background:${PAPER};">
    <div style="max-width:560px;margin:0 auto;padding:24px 12px 32px;">
      <div style="background:${CARD};border:1px solid ${HAIRLINE};border-radius:10px;padding:28px 28px 24px;font-family:${font};">
        <div dir="ltr" style="text-align:left;border-bottom:2px solid ${GOLD};padding-bottom:12px;margin-bottom:26px;">
          <a href="${SITE_URL}/${locale}" style="text-decoration:none;color:${INK};">
            <img src="${SITE_URL}/email/logo.png" width="32" height="32" alt="" style="display:inline-block;vertical-align:middle;border:0;margin-right:10px;" />
            <span style="font-size:22px;vertical-align:middle;color:${INK};">Chavrusa Link</span>
          </a>
        </div>

        <h1 dir="${dir}" style="margin:0 0 18px;text-align:${align};font-size:28px;line-height:1.2;font-weight:700;color:${INK};">${rich(copy.heading, rtl)}</h1>
        ${paragraphs}
        <p dir="${dir}" style="margin:24px 0 0;text-align:${align};">
          <a href="${esc(links.action)}" style="display:inline-block;background:${SLATE};color:${PAPER};text-decoration:none;padding:12px 26px;font-size:16px;font-weight:600;border-radius:6px;">${esc(copy.action)}</a>
        </p>

        <div style="border-top:1px solid ${HAIRLINE};margin-top:28px;padding-top:22px;">
          <h2 dir="${dir}" style="margin:0 0 8px;text-align:${align};font-size:20px;line-height:1.25;font-weight:700;color:${INK};">${rich(copy.safetyHeading, rtl)}</h2>
          <p dir="${dir}" style="margin:0 0 14px;text-align:${align};font-size:16px;line-height:1.55;color:${INK};">${rich(copy.safetyBody, rtl)}</p>
          <p dir="${dir}" style="margin:0 0 26px;text-align:${align};font-size:16px;"><a href="${esc(links.safety)}" style="${link}">${esc(copy.safetyLink)}</a></p>
          <p dir="${dir}" style="margin:0 0 4px;text-align:${align};font-size:16px;line-height:1.55;color:${INK};">${rich(copy.wish, rtl)}</p>
          <p dir="${dir}" style="margin:0;text-align:${align};font-size:16px;line-height:1.55;font-weight:700;color:${INK};">${rich(copy.team, rtl)}</p>
        </div>

        <div dir="${dir}" style="border-top:1px solid ${HAIRLINE};margin-top:26px;padding-top:16px;text-align:center;font-size:14px;line-height:1.9;color:${INK};">
          <div>${esc(copy.questions)} <a href="${esc(links.contact)}" style="${link}white-space:nowrap;">${esc(copy.contact)}</a></div>
          <div dir="ltr"><a href="${SITE_URL}/${locale}" style="${link}">chavrusalink.com</a></div>
          <div>${bottom}</div>
        </div>
      </div>
    </div>
  </body>
</html>`;
}

export function renderWelcomeText(copy: WelcomeCopy, links: WelcomeLinks): string {
  const lines = [
    copy.heading,
    "",
    copy.paragraphs.join("\n\n"),
    "",
    `${copy.action}: ${links.action}`,
    "",
    copy.safetyHeading,
    copy.safetyBody,
    `${copy.safetyLink}: ${links.safety}`,
    "",
    copy.wish,
    copy.team,
    "",
    `${copy.questions} ${copy.contact}: ${links.contact}`,
    SITE_URL,
    `${copy.manage}: ${links.manage}`,
  ];
  if (links.unsubscribe) lines.push(`${copy.unsubscribe}: ${links.unsubscribe}`);
  return lines.join("\n");
}
