import { notFound } from "next/navigation";

/**
 * Unmatched URLs under a locale.
 *
 * `not-found.tsx` only answers an explicit `notFound()`; an address that
 * matches no route at all is handled above the layout, and with the root
 * layout living in a dynamic `[locale]` segment that meant Next's own
 * bare English 404 — white page, no nav, no footer, no Hebrew. This
 * catch-all gives those URLs a route to land on, so they reach the site's
 * own not-found page in the reader's language.
 */
export default function CatchAll(): never {
  notFound();
}
