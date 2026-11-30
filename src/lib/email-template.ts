import { SITE_URL } from "@/lib/site";

/**
 * The transactional email shell.
 *
 * Email is not the web: no external stylesheet, no custom font that will
 * load, no grid. So this is a table-free single column with inline styles
 * and the palette's hex values written out — the token layer doesn't
 * reach here, which means a palette change has to be repeated in this
 * file by hand.
 *
 * There is no header image. Many clients block remote images by default,
 * so one would be missing for a good share of readers anyway — and the
 * halftone that carries the photography elsewhere on the site is a CSS
 * mask no mail client will run, so what did arrive looked like a
 * different brand.
 *
 * Every message also goes out as plain text. Some clients show that
 * instead, and a notification that only exists as HTML is a notification
 * some people never receive.
 */

const PAPER = "#f8f6f0";
const INK = "#1b2430";
const MUTED = "#59544c";
const SLATE = "#1c4b8f";
const GOLD = "#c48f2a";
const HAIRLINE = "#ddd8cc";

export interface EmailContent {
  /** Shown large at the top of the body. */
  heading: string;
  /** One or more paragraphs. */
  paragraphs: string[];
  /**
   * `path` is relative to the site and picks up the locale prefix; `url`
   * is absolute and used exactly as given. The auth emails need the
   * second kind: their links point at Supabase's verify endpoint, which
   * is not a page on this site.
   */
  action?: { label: string; path: string } | { label: string; url: string };
  /** Quiet line under the action — context, not instruction. */
  footnote?: string;
  /**
   * The footer link that stops this kind of email. Absent on account
   * email, which has nothing to unsubscribe from.
   */
  unsubscribe?: { label: string; url: string };
}

function resolveActionUrl(
  action: EmailContent["action"],
  locale: string,
): string | null {
  if (!action) return null;
  return "url" in action ? action.url : `${SITE_URL}/${locale}${action.path}`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function renderEmailHtml(content: EmailContent, locale: string): string {
  const url = resolveActionUrl(content.action, locale);

  // A newline inside a paragraph is a deliberate line break, and HTML
  // would otherwise collapse it. Applied after escaping, never before, so
  // the break is the only markup a message string can introduce.
  const paragraphs = content.paragraphs
    .map(
      (p) =>
        `<p style="margin:0 0 16px;font-size:16px;line-height:1.55;color:${INK};">${escapeHtml(p).replace(/\n/g, "<br />")}</p>`,
    )
    .join("");

  const action =
    content.action && url
      ? `<p style="margin:24px 0 0;">
           <a href="${escapeHtml(url)}" style="display:inline-block;background:${SLATE};color:${PAPER};text-decoration:none;padding:12px 24px;font-size:16px;font-weight:600;border-radius:2px;">${escapeHtml(content.action.label)}</a>
         </p>`
      : "";

  const footnote = content.footnote
    ? `<p style="margin:20px 0 0;font-size:13px;line-height:1.5;color:${MUTED};">${escapeHtml(content.footnote)}</p>`
    : "";

  // dir is set from the locale so Hebrew reads correctly; the serif stack
  // degrades to whatever the client has, since webfonts don't load here.
  const dir = locale === "he" ? "rtl" : "ltr";

  // In the footer beside the site name rather than under the footnote:
  // the footnote explains why this email arrived, and somebody looking
  // for the way out looks at the bottom.
  const unsubscribe = content.unsubscribe
    ? ` &nbsp;·&nbsp; <a href="${escapeHtml(content.unsubscribe.url)}" style="color:${MUTED};">${escapeHtml(content.unsubscribe.label)}</a>`
    : "";

  return `<!doctype html>
<html lang="${locale}" dir="${dir}">
  <body style="margin:0;padding:0;background:${PAPER};">
    <div style="max-width:560px;margin:0 auto;padding:32px 24px 40px;font-family:Georgia,'Times New Roman',serif;">
      <div style="border-bottom:2px solid ${GOLD};padding-top:8px;padding-bottom:12px;margin-bottom:28px;">
        <span style="font-size:20px;color:${INK};">Chavrusa Link</span>
      </div>

      <h1 style="margin:0 0 18px;font-size:26px;line-height:1.15;font-weight:600;color:${INK};">${escapeHtml(content.heading)}</h1>

      ${paragraphs}
      ${action}
      ${footnote}

      <div style="border-top:1px solid ${HAIRLINE};margin-top:36px;padding-top:16px;">
        <p style="margin:0;font-size:12px;line-height:1.5;color:${MUTED};">
          <a href="${SITE_URL}/${locale}" style="color:${MUTED};">chavrusalink.com</a>${unsubscribe}
        </p>
      </div>
    </div>
  </body>
</html>`;
}

/** The same content as plain text, for clients that show that instead. */
export function renderEmailText(content: EmailContent, locale: string): string {
  // Paragraphs are separated by a blank line, not a newline: run together,
  // two of them read as one wrapped sentence in a plain-text client.
  const lines = [content.heading, "", content.paragraphs.join("\n\n")];
  if (content.action) {
    lines.push(
      "",
      `${content.action.label}: ${resolveActionUrl(content.action, locale)}`,
    );
  }
  if (content.footnote) lines.push("", content.footnote);
  lines.push("", `${SITE_URL}/${locale}`);
  if (content.unsubscribe) {
    lines.push(
      `${content.unsubscribe.label}: ${content.unsubscribe.url}`,
    );
  }
  return lines.join("\n");
}
