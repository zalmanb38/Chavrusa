import { NextResponse } from "next/server";
import { validateProgramPrefs } from "@/lib/learning-center/programs";
import { learningApi, noStore, readJson, rpcFailure } from "@/lib/learning-center/server";

// Which Today's Learning programs the member sees. Same shape as /api/learning/settings: the only write path is a
// database function that re-checks the gate, the member's standing and every value.
export async function PUT(request: Request) {
  const ctx = await learningApi(request, true);
  if (!ctx.ok) return ctx.response;
  const body = await readJson(request);
  if (!body) return NextResponse.json({ error: "bad_request" }, { status: 400, headers: noStore });
  const parsed = validateProgramPrefs(body);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400, headers: noStore });
  const { error } = await ctx.supabase.rpc("learning_programs_save", { p_hidden: parsed.value.hidden, p_visible: parsed.value.visible });
  if (error) return rpcFailure("programs save", error);
  return NextResponse.json({ ok: true }, { headers: noStore });
}
