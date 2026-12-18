"use client";

import { useEffect } from "react";

/**
 * Sections are collapsed <details> (progressive disclosure). A link such as #sec-commentary must still land on something visible,
 * so the section named by the address opens, on arrival and whenever the address changes, and is then scrolled into view.
 */
export default function OpenOnHash() {
  useEffect(() => {
    const open = () => {
      const id = decodeURIComponent(window.location.hash.slice(1));
      if (!id) return;
      const el = document.getElementById(id);
      if (!el) return;
      for (let n: HTMLElement | null = el; n; n = n.parentElement) if (n instanceof HTMLDetailsElement) n.open = true;
      el.scrollIntoView();
    };
    open();
    window.addEventListener("hashchange", open);
    return () => window.removeEventListener("hashchange", open);
  }, []);
  return null;
}
