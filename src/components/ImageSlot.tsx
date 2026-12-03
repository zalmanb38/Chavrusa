import Image from "next/image";

/**
 * A reserved photograph slot, standing in until real photography exists.
 *
 * The handoff's art direction is firm and unusually specific — "objects
 * and texts only: seforim, a shtender, a bookshelf, handwriting. No
 * faces, no stock-photo handshakes, no illustrations of people" — so the
 * direction is carried here in the placeholder rather than living only in
 * a document. Whoever fills these in shouldn't have to go looking for it.
 *
 * Every image is meant to print through a newsprint dot screen so it sits
 * *into* the paper rather than on top of it; `halftone` applies that once
 * a real image is passed.
 */
export default function ImageSlot({
  direction,
  height,
  src,
  alt,
  className,
  priority = false,
  blur = false,
}: {
  /** Art direction for this slot, shown while empty. */
  direction: string;
  /** Slot height in px, per the design. */
  height: number;
  src?: string;
  alt?: string;
  className?: string;
  /** Set on the homepage hero, which is the page's largest paint. */
  priority?: boolean;
  /**
   * Blur a photograph whose Hebrew lettering is generated, so that
   * nothing in it resolves into letters.
   *
   * Not a style choice, and the same treatment #83 put on the homepage
   * hero. Some of these files show an open sefer whose header is real
   * — p4-two-seforim reads "מאימתי פרק ראשון ברכות" — while the columns
   * under it are shapes with no tzuras hadaf around them. At any size
   * worth looking at, that is legible enough to notice and wrong enough
   * to be worth noticing. Blurred, the picture still says "an open
   * sefer", which is all it was ever doing, and stops claiming to be a
   * daf anyone could follow.
   *
   * Take it off a slot only when a real photograph replaces that file,
   * never because the picture looks soft.
   */
  blur?: boolean;
}) {
  if (src) {
    return (
      // next/image rather than a bare <img>: these files are 250-675KB
      // each as shot, and serving them unresized would cost more than the
      // rest of the page put together. fill + sizes lets it pick a width
      // per breakpoint and re-encode to AVIF/WebP.
      <div
        style={{ height }}
        className={`relative w-full overflow-hidden ${className ?? ""}`}
      >
        <Image
          src={src}
          alt={alt ?? ""}
          fill
          sizes="(max-width: 640px) 100vw, (max-width: 1240px) 50vw, 620px"
          /* scale-105 with the blur because a blur samples past its
             own edges and would otherwise feather the frame. */
          className={`halftone object-cover${blur ? " scale-105 blur-[3px]" : ""}`}
          priority={priority}
        />
      </div>
    );
  }

  return (
    <div
      style={{ height }}
      className={`flex w-full flex-col justify-end gap-1 border border-dashed border-neutral-400 bg-surface p-4 ${className ?? ""}`}
      aria-hidden
    >
      <span className="text-[11px] tracking-[0.14em] text-muted uppercase">
        Photograph
      </span>
      <span className="text-sm text-muted italic">{direction}</span>
    </div>
  );
}
