import { NextResponse } from "next/server";
import { validateSettings } from "@/lib/learning-center/settings";
import { learningApi, noStore, readJson, rpcFailure } from "@/lib/learning-center/server";

export async function PUT(request: Request) {
  const ctx = await learningApi(request, true);
  if (!ctx.ok) return ctx.response;
  const body = await readJson(request);
  if (!body) return NextResponse.json({ error: "bad_request" }, { status: 400, headers: noStore });
  const parsed = validateSettings(body);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400, headers: noStore });
  // The only write path: a database function that re-checks the gate, the member's standing and every value.
  const { error } = await ctx.supabase.rpc("learning_settings_save", {
    p_timezone: parsed.value.timezone,
    p_location: parsed.value.location,
    p_week_starts_on: parsed.value.week_starts_on,
  });
  if (error) return rpcFailure("settings save", error);
  return NextResponse.json({ ok: true }, { headers: noStore });
}
