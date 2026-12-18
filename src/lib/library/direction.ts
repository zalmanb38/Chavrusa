// The Torah Library's ordering rule, in one place.
//
// Subjects, Sefarim, Chumash / Nevi'im / Kesuvim, Sedarim, Perakim, Dafim, Simanim and every other canonically ordered run of
// Torah content read right to left (the first one on the right) in EVERY language, English, French and Spanish included.
// Everything else (text, controls, resource rows, forms) follows the page: left to right, and right to left in Hebrew.
//
// The rule is an explicit `dir="rtl"` on the container of the sequence, never a conditional on the locale: an explicit value is
// the same in Hebrew, so nothing is reversed twice, and keyboard focus follows the displayed order because the document order
// is the canonical order. Every such container uses TORAH_ORDER_DIR; scripts/test-library-order.mjs fails if one is changed.

export const TORAH_ORDER_DIR = "rtl" as const;

/** Direction of the page's own text and controls: right to left in Hebrew only. */
export const pageDir = (locale: string): "rtl" | "ltr" => (locale === "he" ? "rtl" : "ltr");
