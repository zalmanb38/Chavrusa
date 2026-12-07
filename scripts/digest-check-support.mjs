// Helpers for check-digest-local-stack.mjs. They are kept apart so the part
// that decides what gets printed — and what must never be — can be tested
// without a Supabase stack. Nothing here touches the network.

const LOOPBACK = new Set(["127.0.0.1", "localhost", "[::1]"]);

/** True only for http(s) URLs whose host is this machine. */
export function isLoopbackUrl(value) {
  try {
    const url = new URL(value);
    return /^https?:$/.test(url.protocol) && LOOPBACK.has(url.hostname);
  } catch {
    return false;
  }
}

/**
 * A function that removes anything credential-shaped from text before it is
 * printed: the stack's own keys, any JWT, and the value of a Supabase
 * session cookie.
 */
export function makeRedactor(secrets) {
  const known = secrets.filter((s) => typeof s === "string" && s.length > 8);
  return (text) => {
    let out = String(text);
    for (const secret of known) out = out.split(secret).join("[key]");
    return out
      .replace(/eyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]{8,}/g, "[jwt]")
      .replace(/(sb-[\w-]+-auth-token[\w.]*=)[^;\s"]+/g, "$1[redacted]")
      .replace(/(base64-)[A-Za-z0-9_-]{20,}/g, "$1[redacted]");
  };
}

/** The visible text of a page's start, for a failure message. */
export function textSnippet(html, length = 160) {
  const text = String(html)
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&[a-z#0-9]+;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  return text.length > length ? text.slice(0, length) + "…" : text;
}

/** Synthetic member names on a page, once each, in the order they appear. */
export function syntheticNames(html) {
  const found = [];
  for (const [name] of String(html).matchAll(/Synthetic [A-Z][a-z]+/g)) {
    if (!found.includes(name)) found.push(name);
  }
  return found;
}

/** One line saying what a page request came back with. */
export function describePage(page) {
  const parts = [`HTTP ${page.status}`];
  if (page.location) parts.push(`redirecting to ${page.location}`);
  if (page.ms !== undefined) parts.push(`${page.ms} ms`);
  if (page.status >= 300 || page.status < 200) {
    const body = textSnippet(page.html);
    if (body) parts.push(`page text begins "${body}"`);
  }
  return parts.join(", ");
}

/** Names found, as a phrase: used in messages about what a page contained. */
export function listNames(html) {
  const names = syntheticNames(html);
  return names.length ? names.join(", ") : "no synthetic members";
}

/** A GitHub Actions error annotation. Message text must already be redacted. */
export function annotation(title, message) {
  const escape = (v) =>
    String(v).replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
  return `::error title=${escape(title).replace(/:/g, "%3A").replace(/,/g, "%2C")}::${escape(message)}`;
}

/**
 * The report. `setup` is null when it succeeded, else the failure message;
 * in that case no check could run and each is listed as not run.
 */
export function summarize(names, setupFailure, results) {
  const rows = names.map((name) => {
    const result = results.find((r) => r.name === name);
    if (setupFailure) return { name, status: "not run", detail: "setup failed first" };
    if (!result) return { name, status: "not run", detail: "" };
    return result.ok
      ? { name, status: "passed", detail: `${result.ms} ms` }
      : { name, status: "FAILED", detail: result.detail };
  });
  const ok = !setupFailure && rows.every((r) => r.status === "passed");
  const lines = [];
  if (setupFailure) lines.push(`SETUP FAILED  ${setupFailure}`);
  rows.forEach((r, i) =>
    lines.push(`${String(i + 1)}. ${r.name.padEnd(36)} ${r.status}${r.detail ? "  " + r.detail : ""}`),
  );
  const markdown = [
    "### Weekly digest: signed-in checks",
    ...(setupFailure ? [`**Setup failed:** ${setupFailure}`, ""] : []),
    "| # | Check | Result | Detail |",
    "|---|---|---|---|",
    ...rows.map((r, i) => `| ${i + 1} | ${r.name} | ${r.status} | ${String(r.detail).replace(/\|/g, "\\|").replace(/\n/g, " ")} |`),
  ].join("\n");
  return { ok, lines, markdown, rows };
}
