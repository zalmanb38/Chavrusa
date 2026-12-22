"use client";

import { useEffect } from "react";

/** Marks the request named in the URL hash (#request-<id>). Client-side navigation does not apply :target, so do it here. */
export default function RequestHighlight() {
  useEffect(() => {
    const mark = () => {
      document.querySelectorAll("li.request-target").forEach((el) => el.classList.remove("request-target"));
      const id = decodeURIComponent(window.location.hash.slice(1));
      if (!id.startsWith("request-")) return;
      const el = document.getElementById(id);
      if (el) {
        el.classList.add("request-target");
        el.scrollIntoView({ block: "center" });
      }
    };
    mark();
    window.addEventListener("hashchange", mark);
    return () => window.removeEventListener("hashchange", mark);
  }, []);
  return null;
}
