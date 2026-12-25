import Image from "next/image";

/**
 * A page's masthead: the title block, printed over a photograph.
 *
 * The density pass took the placeholder banners off the signed-in pages
 * because they cost most of a screen to say nothing. The photographs
 * were not the problem — the separate block was. This puts one back
 * underneath the title block rather than above it, so a page opens on an
 * image and the list below it still starts near where it starts today.
 *
 * Two things the first attempt got wrong, worth not repeating:
 *
 * `halftone` is for a photograph shown at full strength; behind text, at
 * low opacity, its dot screen stops reading as print and starts reading
 * as dirt on the screen. The band desaturates instead.
 *
 * And a 150px full-bleed strip crops a photograph to about 19:1, which
 * turns any of them into an unreadable sliver. The band is tall enough
 * to keep a recognisable piece of the frame, and the paper wash is
 * weighted to the side the text starts on — so the title sits on clean
 * paper and the photograph is most visible in the space that was empty
 * anyway.
 */
export default function PageMasthead({
  src,
  children,
  className,
  width = "wide",
  priority = false,
  compact = false,
}: {
  /** Photograph for this page. Each page has its own. */
  /** Omit for a clean background with no photograph. */
  src?: string;
  children: React.ReactNode;
  className?: string;
  /**
   * The column the page itself uses, so the title inside the band lines
   * up with the content below it.
   */
  width?: "wide" | "reading" | "profile" | "form" | "contact" | "formWithRail";
  priority?: boolean;
  /** A short band, for a long form page. */
  compact?: boolean;
}) {
  const column = {
    wide: "max-w-[1240px] px-6 sm:px-11",
    reading: "max-w-[940px] px-6 sm:px-8",
    profile: "max-w-[1060px] px-6 sm:px-8",
    form: "max-w-[420px] px-6",
    // Contact: a 672px column centred in the viewport, like the auth
    // forms but wider.
    contact: "max-w-[672px] px-4",
    // Sign-up: a 420px form with a rail beside it on wide screens. The
    // title lines up with the form, not with the pair, so this is the
    // grid's own width and the band's text starts at its left edge.
    formWithRail: "max-w-[420px] px-6 lg:max-w-[880px]",
  }[width];

  /*
    Where the text sits decides how the paper wash is weighted.

    On the wide pages the column starts near the left edge, so the wash
    is heaviest there and thins towards the far side. The auth pages are
    a 420px column centred in the viewport, and the same wash put the
    photograph straight through the middle of the title with a hard edge
    on each side of it — the band read as three pictures stitched
    together. Those get a symmetrical wash instead, heaviest in the
    middle where the form is, and no RTL mirror because it is the same
    either way round. It stops at 88% rather than going to near-solid:
    whiting the photograph out under the title is its own kind of ugly,
    and a 28px bold serif does not need more than this.
  */
  const centred =
    width === "form" || width === "contact" || width === "formWithRail";

  /*
    Written out in full rather than composed: Tailwind reads these class
    names out of the source text, so a gradient built by string
    interpolation produces no CSS at all.
  */
  const edgeWash =
    "bg-[linear-gradient(to_right,color-mix(in_srgb,var(--color-bg)_92%,transparent)_0%,color-mix(in_srgb,var(--color-bg)_78%,transparent)_45%,color-mix(in_srgb,var(--color-bg)_46%,transparent)_100%)] rtl:bg-[linear-gradient(to_left,color-mix(in_srgb,var(--color-bg)_92%,transparent)_0%,color-mix(in_srgb,var(--color-bg)_78%,transparent)_45%,color-mix(in_srgb,var(--color-bg)_46%,transparent)_100%)]";
  const centreWash =
    "bg-[linear-gradient(to_right,color-mix(in_srgb,var(--color-bg)_38%,transparent)_0%,color-mix(in_srgb,var(--color-bg)_84%,transparent)_24%,color-mix(in_srgb,var(--color-bg)_88%,transparent)_50%,color-mix(in_srgb,var(--color-bg)_84%,transparent)_76%,color-mix(in_srgb,var(--color-bg)_38%,transparent)_100%)]";

  return (
    <div className="relative isolate border-b border-brass/50 bg-surface">
      {/* aria-hidden and an empty alt: the photograph is atmosphere, and
          a screen reader announcing "a shelf of seforim" in front of the
          page title would be noise before the only thing up here that
          carries meaning. */}
      <div aria-hidden className="absolute inset-0 -z-10 overflow-hidden">
        {src && <Image
          src={src}
          alt=""
          fill
          // Full-bleed at every width, so the browser should pick on the
          // viewport rather than on a column width.
          sizes="100vw"
          priority={priority}
          className="object-cover object-center opacity-[0.55] saturate-[0.45] contrast-[0.95]"
        />}
        {/* Paper over the photograph, weighted to wherever the text is. */}
        <div
          className={`absolute inset-0 ${centred ? centreWash : edgeWash}`}
        />
      </div>

      <div
        className={`mx-auto flex w-full flex-col justify-end ${compact ? "min-h-[52px] pt-2 pb-2" : "min-h-[96px] pt-5 pb-4 sm:min-h-[116px]"} ${column}`}
      >
        <div className={className}>{children}</div>
      </div>
    </div>
  );
}

/**
 * The photograph each page carries, in one place.
 *
 * Different per page on purpose: going from Browse to Suggested should
 * feel like turning a page of the same publication rather than
 * reloading one.
 *
 * Requests is the exception, and deliberately: Zalman asked on
 * 2026-12-01 for it to carry the same frame as the profile, so the two
 * pages a member lives on read as one place rather than two.
 */
export const MASTHEAD_PHOTOS = {
  browse: "/photos/p6-beis-medrash.jpg",
  /*
    Requests and the profile share a frame at Zalman's ask, so the two
    pages a member lives on read as one place.

    They had the open gemara, and it had to go: the photograph is
    generated, and at band height its Hebrew is big enough to read and
    does not say anything. The beis medrash is the one frame with no
    legible text in it at all, and he suggested it himself. It means
    three pages carry it, which is a fair trade for not printing
    nonsense across the top of them.
  */
  requests: "/photos/p6-beis-medrash.jpg",
  profile: "/photos/p6-beis-medrash.jpg",
  /* The page for one accepted chavrusa. A tefillin bag beside an open
     gemara: the only unused frame left, and the one that still reads at
     band height. */
  match: "/photos/p7-tefillin-bag.jpg",
  auth: "/photos/p2-seforim-shelf.jpg",
  /* Contact sits next to the auth pages in a member's path — someone
     locked out reaches it from the login screen — so it carries the
     same shelf, and the page reads as part of the same publication. */
  contact: "/photos/p2-seforim-shelf.jpg",
} as const;
