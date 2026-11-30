/**
 * A run of text somebody typed, isolated from the direction of the page
 * around it.
 *
 * A Latin name on the Hebrew side of the site is a left-to-right run
 * inside a right-to-left paragraph, and the bidi algorithm resolves the
 * neutral characters at its edges against the paragraph rather than
 * against the name. "Zalman B." comes out as ".Zalman B" — the full stop
 * belongs to the name but is placed at the paragraph's end, which is the
 * visual left. The same goes the other way for a Hebrew name on the
 * English side, and for anything with a trailing bracket, quote or comma.
 *
 * `bdi` is the fix the algorithm provides for exactly this: it isolates
 * the run so its own direction is worked out on its own, and nothing
 * leaks either way. ProfileHandle already pins a handle to `dir="ltr"`
 * because handles are Latin by definition; a display name, a city or a
 * line of prose can be in any script, so it has to be isolated rather
 * than pinned.
 *
 * Use this for every value a member typed. Wrapping a translated string
 * costs nothing — it is already in the page's direction, so isolating it
 * changes nothing — which is why the shared pieces below (a tag, a
 * labelled row) wrap unconditionally rather than trying to sort the
 * typed values from the translated ones.
 */
export default function UserText({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return <bdi className={className}>{children}</bdi>;
}
