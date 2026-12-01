// Long-form pages — legal documents, About — live in TypeScript modules
// rather than messages/*.json. They're prose, not interface strings, and
// mixing them in would bloat the translation files past the point of
// being reviewable.

export type ProseBlock =
  | {
      type: "p";
      text: string;
      /**
       * Set only on About, whose renderer reads it. A `lead` paragraph is
       * the standfirst; a `quote` paragraph is set apart behind a brass
       * rule. Both are about how a paragraph is set, never about what it
       * says — the words are identical either way. ProseDocument ignores
       * the field, so Privacy and Terms are unaffected.
       */
      emphasis?: "lead" | "quote";
    }
  | { type: "h2"; text: string }
  | { type: "ul"; items: string[] };

export interface ProseDoc {
  title: string;
  /**
   * Already formatted for the locale — prose, not a date to parse.
   * Absent on pages where a revision date means nothing, like About.
   */
  lastUpdated?: string;
  blocks: ProseBlock[];
}

/**
 * Splits `**bold**` runs out of a string so the renderer can emit <strong>
 * without dangerouslySetInnerHTML. Odd indices are the emphasised parts.
 */
export function splitBold(text: string): string[] {
  return text.split("**");
}
