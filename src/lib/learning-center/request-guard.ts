// Pure request checks for the Learning Center API (no framework imports, so they are unit-tested directly).

const firstToken = (v: string | null) => (v ?? "").split(",")[0].trim().toLowerCase();

/**
 * The scheme the browser used. Behind the host's proxy the public scheme arrives in X-Forwarded-Proto; otherwise it is the
 * scheme of the request URL. Anything other than http or https is treated as unknown (and so never matches).
 */
function requestScheme(request: Request): "http" | "https" | null {
  const forwarded = firstToken(request.headers.get("x-forwarded-proto"));
  if (forwarded === "http" || forwarded === "https") return forwarded;
  try {
    const p = new URL(request.url).protocol;
    return p === "https:" ? "https" : p === "http:" ? "http" : null;
  } catch {
    return null;
  }
}

/** A browser form post from another site must never write to a member's shelf. */
export function sameOrigin(request: Request): boolean {
  const host = request.headers.get("host");
  const origin = request.headers.get("origin");
  if (origin) {
    // The Origin must be exactly this site: same scheme, same host, same port, and nothing else
    // (no credentials, path or query: a real browser Origin has none).
    const scheme = requestScheme(request);
    if (!host || !scheme) return false;
    try {
      const o = new URL(origin);
      if (o.username || o.password) return false;
      if (origin.toLowerCase() !== o.origin) return false;
      return o.origin === `${scheme}://${host.toLowerCase()}`;
    } catch {
      return false;
    }
  }
  // No Origin: accept only what the browser itself marks as same-origin.
  // A request that says nothing at all is not a page of ours.
  return request.headers.get("sec-fetch-site") === "same-origin";
}

export const MAX_BODY_BYTES = 8 * 1024;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);

/** Exactly application/json, optionally with a UTF-8 charset. Not application/jsonp, +json variants or anything longer. */
export function isJsonContentType(value: string | null): boolean {
  if (!value) return false;
  const [type, ...params] = value.split(";").map((s) => s.trim());
  if (type.toLowerCase() !== "application/json") return false;
  return params.every((p) => /^charset\s*=\s*"?utf-8"?$/i.test(p));
}

/** Read at most `limit` bytes of the body; null if it is larger (the rest is never buffered). */
async function readLimited(request: Request, limit: number): Promise<Uint8Array | null> {
  const declared = request.headers.get("content-length");
  if (declared !== null && (!/^[0-9]+$/.test(declared) || Number(declared) > limit)) return null;
  if (!request.body) return new Uint8Array(0);
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > limit) {
        await reader.cancel().catch(() => undefined);
        return null;
      }
      chunks.push(value);
    }
  } catch {
    return null;
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.byteLength; }
  return out;
}

/** A small JSON object body, or null: wrong content type, more than 8 KB of actual bytes, invalid UTF-8, or not JSON. */
export async function readJson(request: Request): Promise<Record<string, unknown> | null> {
  if (!isJsonContentType(request.headers.get("content-type"))) return null;
  const bytes = await readLimited(request, MAX_BODY_BYTES);
  if (!bytes) return null;
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
  try {
    const v = JSON.parse(text);
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}
