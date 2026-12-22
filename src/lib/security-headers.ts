/**
 * Browser security headers sent on every response (next.config.ts).
 *
 * Deliberately conservative and reversible: none of these can break a page
 * that does not embed itself, sniff a type, or use the camera, microphone or
 * location. A full Content-Security-Policy is NOT set here: it needs a nonce
 * pass (inline scripts, Google sign-in, map tiles) and is proposed
 * separately. `frame-ancestors` alone is safe and stops clickjacking.
 */
export const SECURITY_HEADERS = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  },
];

/** Path segments (after the locale) that are private or carry a token. */
export const NOINDEX_SEGMENTS = [
  "admin",
  "profile",
  "requests",
  "notifications",
  "matches",
  "reset-password",
  "forgot-password",
  "confirm-age",
  "email-change",
  "unsubscribe",
  "ai-chavrusa",
];

export const NOINDEX_PATH_PATTERN = `:segment(${NOINDEX_SEGMENTS.join("|")})/:path*`;
