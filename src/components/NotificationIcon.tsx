/** Small stroke icons for the notification rows and the bell; decorative, so always aria-hidden. */
export default function NotificationIcon({
  kind,
  className,
}: {
  kind: "bell" | "request" | "message" | "session" | "upcoming";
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
      {kind === "bell" && (
        <>
          <path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15L6 16Z" />
          <path d="M10 20.5a2 2 0 0 0 4 0" />
        </>
      )}
      {kind === "request" && (
        <>
          <circle cx="9" cy="8" r="3.2" />
          <path d="M3.5 19c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5" />
          <path d="M18 8v5M15.5 10.5h5" />
        </>
      )}
      {kind === "message" && <path d="M4 5.5h16v10.5H9.5L5.5 19.5V16H4V5.5Z" />}
      {(kind === "session" || kind === "upcoming") && (
        <>
          <rect x="4" y="5.5" width="16" height="14" rx="1.5" />
          <path d="M4 10h16M8.5 3.5v4M15.5 3.5v4" />
          {kind === "session" && <path d="M12 12.8v2.7l1.8 1" />}
        </>
      )}
    </svg>
  );
}
