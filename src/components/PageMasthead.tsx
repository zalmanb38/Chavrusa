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
}: {
  /** Photograph for this page. Each page has its own. */
  src: string;
  children: React.ReactNode;
  className?: string;
  /**
   * The column the page itself uses, so the title inside the band lines
   * up with the content below it.
   */
  width?: "wide" | "reading" | "profile" | "form" | "formWithRail";
  priority?: boolean;
}) {
  const column = {
    wide: "max-w-[1240px] px-6 sm:px-11",
    reading: "max-w-[940px] px-6 sm:px-8",
    profile: "max-w-[1060px] px-6 sm:px-8",
    form: "max-w-[420px] px-6",
    // Sign-up: a 420px form with a rail beside it on wide screens. The
    // title lines up with the form, not with the pair, so this is the
    // grid's own width and the band's text starts at its left edge.
    formWithRail: "max-w-[420px] px-6 lg:max-w-[880px]",
  }[width];

  return (
    <div className="relative isolate border-b border-brass/50 bg-surface">
      {/* aria-hidden and an empty alt: the photograph is atmosphere, and
          a screen reader announcing "a shelf of seforim" in front of the
          page title would be noise before the only thing up here that
          carries meaning. */}
      <div aria-hidden className="absolute inset-0 -z-10 overflow-hidden">
        <Image
          src={src}
          alt=""
          fill
          // Full-bleed at every width, so the browser should pick on the
          // viewport rather than on a column width.
          sizes="100vw"
          priority={priority}
          className="object-cover object-center opacity-[0.55] saturate-[0.45] contrast-[0.95]"
        />
        {/* Paper over the photograph: nearly solid where the text starts
            and thinning towards the far edge, which is the half of a
            wide screen that is empty on these pages anyway. Mirrored
            under RTL so Hebrew gets the same clean side to start on. */}
        <div className="absolute inset-0 bg-[linear-gradient(to_right,color-mix(in_srgb,var(--color-bg)_92%,transparent)_0%,color-mix(in_srgb,var(--color-bg)_78%,transparent)_45%,color-mix(in_srgb,var(--color-bg)_46%,transparent)_100%)] rtl:bg-[linear-gradient(to_left,color-mix(in_srgb,var(--color-bg)_92%,transparent)_0%,color-mix(in_srgb,var(--color-bg)_78%,transparent)_45%,color-mix(in_srgb,var(--color-bg)_46%,transparent)_100%)]" />
      </div>

      <div
        className={`mx-auto flex min-h-[150px] w-full flex-col justify-end pt-10 pb-6 sm:min-h-[176px] ${column}`}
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
  suggested: "/photos/p2-seforim-shelf.jpg",
  requests: "/photos/p1-gemara-shtender.jpg",
  profile: "/photos/p1-gemara-shtender.jpg",
  /* The page for one accepted chavrusa. A tefillin bag beside an open
     gemara: the only unused frame left, and the one that still reads at
     band height. */
  match: "/photos/p7-tefillin-bag.jpg",
  auth: "/photos/p5-chumash-ribbon.jpg",
} as const;
