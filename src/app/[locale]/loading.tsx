/**
 * Shown while a page's data loads. Text-free on purpose (no new copy):
 * a masthead-height band and three card-shaped blocks in the Royal
 * vocabulary. Purely visual, so it is hidden from assistive technology;
 * the page that replaces it announces itself.
 */
export default function Loading() {
  return (
    <div aria-hidden="true" className="animate-pulse">
      <div className="h-[150px] w-full bg-surface sm:h-[176px]" />
      <div className="mx-auto grid w-full max-w-[1240px] gap-5 px-6 py-8 sm:px-11 xl:grid-cols-2">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="royal-card h-[170px]" />
        ))}
      </div>
    </div>
  );
}
