import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { attributionStart, fromOwnPage, smallJson } from "@/lib/attribution/server";
import { knownTag } from "@/lib/attribution/tags";

export const dynamic = "force-dynamic";

/** Adds one to this month's total for an advertisement. Reads no session and stores nothing about the visitor. */
export async function POST(request: Request) {
  if (!attributionStart()) return new NextResponse(null, { status: 404 });
  const body = fromOwnPage(request) ? await smallJson(request) : null;
  if (body?.source) {
    try {
      const tag = knownTag(body);
      const { error } = await createAdminClient().rpc("attribution_add_visit", {
        p_source: tag.source,
        p_medium: tag.medium,
        p_content: tag.content,
      });
      if (error) console.error("attribution: visit not counted", error.code);
    } catch {
      console.error("attribution: visit not counted");
    }
  }
  // The same answer either way, so a script learns nothing about what was counted.
  return new NextResponse(null, { status: 204 });
}
