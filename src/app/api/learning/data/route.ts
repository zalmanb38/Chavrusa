import { NextResponse } from "next/server";
import { isMissingStorage, learningApi, noStore, rpcFailure } from "@/lib/learning-center/server";

/**
 * Delete everything the Learning Center holds for this member. Nothing else is touched.
 * One database function deletes the shelf and the settings in a single transaction: both go or neither does.
 * A member's right to erase their data does not depend on the feature being switched on.
 */
export async function DELETE(request: Request) {
  const ctx = await learningApi(request, true, { ownerRights: true });
  if (!ctx.ok) return ctx.response;
  const { error } = await ctx.supabase.rpc("learning_delete_all");
  if (error) return rpcFailure("delete all", error);
  // Also the member's private learning-style answers (migration 0090), by their own row-level delete. Absent table: nothing to delete.
  const compat = await ctx.supabase.from("learning_compat").delete().eq("member_id", ctx.user.id);
  if (compat.error && !isMissingStorage(compat.error)) return rpcFailure("delete learning style", compat.error);
  return NextResponse.json({ ok: true }, { headers: noStore });
}
