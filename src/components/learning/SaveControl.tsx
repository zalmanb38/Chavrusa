"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export interface SaveLabels {
  save: string;
  saved: string;
  saveAria: string;
  savedAria: string;
  bookmark: string;
  bookmarked: string;
  signIn: string;
  failed: string;
  shelfFull: string;
}

const BOOKMARK_PATH = "M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1z";

function Icon({ filled }: { filled: boolean }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-[18px] w-[18px] shrink-0" fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
      <path d={BOOKMARK_PATH} />
    </svg>
  );
}

/**
 * Save a Library item to My Shelf. One control for every place the Library offers it:
 *   bar   - labelled pill (icon-only when signed out) beside the breadcrumb, on the light page, never in the banner
 *   row   - an icon button on a resource row (on white)
 * Signed-out visitors get a link to sign in and come back to the same page.
 * Nothing about the member is rendered into the page: the saved state arrives
 * as a prop from a request-time read, and the Library stays public.
 */
export default function SaveControl({
  itemKey,
  initialSaved,
  signedIn,
  signInHref,
  title,
  labels,
  variant,
  kind = "item",
}: {
  itemKey: string;
  initialSaved: boolean;
  signedIn: boolean;
  signInHref: string;
  title: string;
  labels: SaveLabels;
  variant: "bar" | "row";
  kind?: "item" | "bookmark";
}) {
  const [saved, setSaved] = useState(initialSaved);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const router = useRouter();

  // The Library moves between places without remounting this control, so follow the server whenever it describes a
  // different item or a different saved state. Adjusted during render (not by remounting) so keyboard focus stays put.
  const [from, setFrom] = useState({ itemKey, initialSaved });
  if (from.itemKey !== itemKey || from.initialSaved !== initialSaved) {
    setFrom({ itemKey, initialSaved });
    setSaved(initialSaved);
    setMessage("");
  }

  const text = kind === "bookmark" ? (saved ? labels.bookmarked : labels.bookmark) : saved ? labels.saved : labels.save;
  const circle = `inline-flex h-11 w-11 items-center justify-center rounded-full border transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f] ${
    saved ? "border-[#c48f2a] bg-[#0e2445] text-[#e8cd8a]" : "border-[#d9dee6] bg-white text-[#0e2445] hover:border-[#c48f2a]"
  }`;
  // "bar" sits on the light page below the header (never inside the blue banner): a labelled pill once signed in,
  // and the same compact icon as a row for a signed-out visitor, who gets no standalone sign-in banner.
  const pill = `inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-[14.5px] font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f] ${
    saved ? "border-[#c48f2a] bg-[#0e2445] text-[#e8cd8a]" : "border-[#d9dee6] bg-white text-[#0e2445] hover:border-[#c48f2a]"
  }`;
  const iconOnly = variant === "row" || !signedIn;
  const look = iconOnly ? circle : pill;
  const aria = iconOnly ? (kind === "bookmark" ? text : (saved ? labels.savedAria : labels.saveAria).replace("{title}", title)) : undefined;

  if (!signedIn) {
    return (
      <a href={signInHref} className={look} aria-label={aria ?? undefined} title={labels.signIn}>
        <Icon filled={false} />
        <span className="sr-only">{labels.signIn}</span>
      </a>
    );
  }

  async function toggle() {
    if (busy) return;
    setBusy(true);
    setMessage("");
    const next = !saved;
    setSaved(next);
    try {
      const res = next
        ? await fetch("/api/learning/shelf", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: itemKey }) })
        : await fetch(`/api/learning/shelf?key=${encodeURIComponent(itemKey)}`, { method: "DELETE" });
      if (!res.ok) {
        setSaved(!next);
        const body = await res.json().catch(() => null);
        setMessage(body?.error === "shelf_full" ? labels.shelfFull : labels.failed);
      } else {
        // Drop cached copies of this and other pages that still carry the old saved state.
        router.refresh();
      }
    } catch {
      setSaved(!next);
      setMessage(labels.failed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="inline-flex flex-col items-center">
      <button type="button" onClick={toggle} aria-pressed={saved} aria-label={aria} title={iconOnly ? text : undefined} aria-disabled={busy} className={look}>
        <Icon filled={saved} />
        {iconOnly ? <span className="sr-only">{text}</span> : <span>{text}</span>}
      </button>
      <span role="status" aria-live="polite" className={message ? "mt-1 max-w-56 text-center text-[13px] text-[#8a3b12]" : "sr-only"}>
        {message}
      </span>
    </span>
  );
}
