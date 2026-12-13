import { NextResponse } from "next/server";
import { validateSettings } from "@/lib/learning-center/settings";
import { learningApi, noStore, readJson } from "@/lib/learning-center/server";

export async function PUT(request: Request) {
  const ctx = await learningApi(request, true);
  if (!ctx.ok) return ctx.response;
  const body = await readJson(request);
  if (!body) return NextResponse.json({ error: "bad_request" }, { status: 400, headers: noStore });
  const parsed = validateSettings(body);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400, headers: noStore });
  const { error } = await ctx.supabase
    .from("learning_settings")
    .upsert({ id: ctx.user.id, ...parsed.value }, { onConflict: "id" });
  if (error) {
    console.error("learning settings save failed", error.message);
    return NextResponse.json({ error: "failed" }, { status: 500, headers: noStore });
  }
  return NextResponse.json({ ok: true }, { headers: noStore });
}
