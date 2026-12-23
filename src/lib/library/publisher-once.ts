/**
 * A card names its publisher on its own line, so a title or edition that names it again drops the repeat:
 * "Chabad.org: X", "X: Chabad.org", "X (Chabad.org)", "X (HebrewBooks, Kapust)" → "X (Kapust)".
 * Returns "" when nothing but the publisher's name is left.
 */
export function publisherOnce(text: string, provider: string): string {
  const name = provider.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const out = text
    .replace(new RegExp(`\\(\\s*${name}(?:\\s+(?:edition|collection))?\\s*(?:[,;]\\s*)?`, "i"), "(")
    .replace(new RegExp(`[,;]\\s*${name}(?:\\s+edition)?\\s*\\)`, "i"), ")")
    .replace(/\s*\(\s*\)/g, "")
    .replace(new RegExp(`^\\s*${name}(?:\\s*[:—–|]\\s*|$)`, "i"), "")
    .replace(new RegExp(`\\s*[:—–|]\\s*${name}(?:\\s+(?:edition|collection))?\\s*$`, "i"), "")
    .trim();
  return new RegExp(`^${name}$`, "i").test(out) ? "" : out;
}
