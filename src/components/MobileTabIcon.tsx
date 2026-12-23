/** Small stroke icons for the mobile tab bar; decorative, so always aria-hidden — each tab already has a visible text label. */
export default function MobileTabIcon({
  kind,
  className,
}: {
  kind: "home" | "browse" | "requests" | "learning" | "profile" | "login";
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      stroke="currentColor"
    >
      {kind === "home" && <path d="M4 11.5 12 4.5l8 7V20h-5.5v-6h-5v6H4V11.5Z" />}
      {kind === "browse" && (
        <>
          <circle cx="10.5" cy="10.5" r="6.5" />
          <path d="M19.5 19.5 15.2 15.2" />
        </>
      )}
      {kind === "requests" && (
        <>
          <circle cx="9" cy="8" r="3.2" />
          <path d="M3.5 19c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5" />
          <path d="M18 8v5M15.5 10.5h5" />
        </>
      )}
      {kind === "learning" && (
        <path d="M4 5.5c2-1 5-1 8 .5 3-1.5 6-1.5 8-.5v13c-2-1-5-1-8 .5-3-1.5-6-1.5-8-.5v-13ZM12 6v13" />
      )}
      {kind === "profile" && (
        <>
          <circle cx="12" cy="8" r="3.5" />
          <path d="M5 19.5c.8-3.6 3.5-5.5 7-5.5s6.2 1.9 7 5.5" />
        </>
      )}
      {kind === "login" && (
        <>
          <path d="M9 5h9.5v14H9" />
          <path d="M3.5 12h11M11 8.5l3.5 3.5-3.5 3.5" />
        </>
      )}
    </svg>
  );
}
