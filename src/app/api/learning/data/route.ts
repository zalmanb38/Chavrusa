import { NextResponse } from "next/server";
import { learningApi, noStore } from "@/lib/learning-center/server";

/** Delete everything the Learning Center holds for this member. Nothing else is touched. */
export async function DELETE(request: Request) {
  const ctx = await learningApi(request, true);
  if (!ctx.ok) return ctx.response;
  const shelf = await ctx.supabase.from("shelf_items").delete().eq("user_id", ctx.user.id);
  const settings = await ctx.supabase.from("learning_settings").delete().eq("id", ctx.user.id);
  if (shelf.error || settings.error) {
    console.error("learning data delete failed", shelf.error?.message, settings.error?.message);
    return NextResponse.json({ error: "failed" }, { status: 500, headers: noStore });
  }
  return NextResponse.json({ ok: true }, { headers: noStore });
}
