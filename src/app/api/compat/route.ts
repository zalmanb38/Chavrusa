import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { compatEnabled } from "@/lib/compat/flag";
import { validateAnswers } from "@/lib/compat/validate";
import { noStore, readJson, sameOrigin } from "@/lib/learning-center/server";

/** A member's own private learning-style answers. Own row only (row-level security); writes go through the database function. */
async function ctx(request: Request, mutating: boolean) {
  if (!compatEnabled()) return { error: NextResponse.json({ error: "not_found" }, { status: 404, headers: noStore }) };
  if (mutating && !sameOrigin(request)) return { error: NextResponse.json({ error: "forbidden" }, { status: 403, headers: noStore }) };
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: NextResponse.json({ error: "unauthenticated" }, { status: 401, headers: noStore }) };
  return { supabase, user };
}
const failed = (error: { code?: string }) => {
  const status = error.code === "54000" ? 429 : error.code === "42501" ? 403 : 500;
  return NextResponse.json({ error: status === 429 ? "too_fast" : status === 403 ? "not_allowed" : "failed" }, { status, headers: noStore });
};

export async function GET(request: Request) {
  const c = await ctx(request, false);
  if ("error" in c) return c.error;
  const { data, error } = await c.supabase.from("learning_compat").select("answers").eq("member_id", c.user.id).maybeSingle();
  if (error) return failed(error);
  const checked = data ? validateAnswers(data.answers) : null;
  return NextResponse.json({ answers: checked && checked.ok ? checked.value : null }, { headers: noStore });
}

export async function PUT(request: Request) {
  const c = await ctx(request, true);
  if ("error" in c) return c.error;
  const body = await readJson(request);
  const checked = body ? validateAnswers(body.answers) : null;
  if (!checked || !checked.ok) return NextResponse.json({ error: "bad_request" }, { status: 400, headers: noStore });
  const { error } = await c.supabase.rpc("learning_compat_save", { p_answers: checked.value });
  if (error) return failed(error);
  return NextResponse.json({ ok: true }, { headers: noStore });
}

export async function DELETE(request: Request) {
  const c = await ctx(request, true);
  if ("error" in c) return c.error;
  const { error } = await c.supabase.rpc("learning_compat_clear");
  if (error) return failed(error);
  return NextResponse.json({ ok: true }, { headers: noStore });
}
