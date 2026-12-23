"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { onDeepLink } from "@/lib/native/bridge";

/**
 * Invisible. In the native app, opens the page named by a tapped link or
 * notification (only our own allow-listed sections, see lib/native/deep-links.ts).
 * In a normal browser it does nothing.
 */
export default function NativeAppEvents() {
  const router = useRouter();
  useEffect(() => onDeepLink((path) => router.push(path)), [router]);
  return null;
}
