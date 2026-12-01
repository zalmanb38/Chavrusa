"use client";

/**
 * Last resort: only reached when the locale layout itself fails, which
 * means the nav, the stylesheet and the translation provider are all
 * gone. Everything here is therefore self-contained — its own <html>,
 * inline styles rather than Tailwind, and English rather than a lookup
 * that would need the provider that just failed.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          textAlign: "center",
          background: "#f8f6f0",
          color: "#1b2430",
          fontFamily: "system-ui, -apple-system, 'Segoe UI', sans-serif",
          padding: "1.5rem",
        }}
      >
        <div style={{ maxWidth: "32rem", display: "grid", gap: "0.75rem", justifyItems: "center" }}>
          <h1
            style={{
              margin: 0,
              fontFamily: "Georgia, 'Times New Roman', serif",
              fontWeight: 500,
              fontSize: "1.75rem",
            }}
          >
            Something went wrong
          </h1>
          <p style={{ margin: 0, color: "#59544c", lineHeight: 1.6 }}>
            Chavrusa Link hit an unexpected problem. Trying again often
            works — if it doesn&apos;t, please let us know at{" "}
            <a href="mailto:info@chavrusalink.com" style={{ color: "#173d75" }}>
              info@chavrusalink.com
            </a>
            .
          </p>
          <div style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap", justifyContent: "center", marginTop: "0.75rem" }}>
            <button
              type="button"
              onClick={reset}
              style={{
                border: "none",
                borderRadius: "2px",
                padding: "0.65rem 1.25rem",
                background: "#1c4b8f",
                color: "#faf8f3",
                fontWeight: 600,
                fontSize: "0.875rem",
                cursor: "pointer",
              }}
            >
              Try again
            </button>
            {/* A plain anchor on purpose: this renders when the React
                tree has already failed, so a client-side <Link /> would
                be trusting the very thing that just broke. A full page
                load is what actually recovers. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a
              href="/"
              style={{
                borderRadius: "2px",
                padding: "0.65rem 1.25rem",
                border: "1px solid rgba(27, 36, 48, 0.16)",
                color: "#1b2430",
                fontWeight: 500,
                fontSize: "0.875rem",
                textDecoration: "none",
              }}
            >
              Go home
            </a>
          </div>
          {error.digest && (
            <p style={{ margin: 0, fontSize: "0.75rem", color: "#59544c" }}>
              Reference: {error.digest}
            </p>
          )}
        </div>
      </body>
    </html>
  );
}
