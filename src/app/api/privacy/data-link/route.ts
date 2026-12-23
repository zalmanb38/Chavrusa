import { NextResponse } from "next/server";
import { learningStorageState } from "@/lib/learning-center/server";

/**
 * Whether the signed-in member's "Your learning data" link should be shown on
 * the (cached) privacy page. Same rule as YourDataLink: hidden only when the
 * learning tables do not exist. Never cached; answers nothing about anyone.
 */
export const dynamic = "force-dynamic";

export async function GET() {
  const state = await learningStorageState();
  return NextResponse.json({ show: state !== "absent" }, { headers: { "Cache-Control": "private, no-store, max-age=0" } });
}
