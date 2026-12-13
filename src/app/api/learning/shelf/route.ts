import { NextResponse } from "next/server";
import { resolveKey } from "@/lib/learning-center/item-key";
import { cleanNote, parseStatus } from "@/lib/learning-center/shelf";
import { KEY_PATTERN } from "@/lib/learning-center/item-key";
import { isUuid, learningApi, libraryProjection, noStore, readJson } from "@/lib/learning-center/server";

/**
 * My Shelf writes. They run as the member, so row-level security (0054) is the
 * statement of who may do what; this route adds what the database cannot
 * know: that a key points at something in the Library catalogue today.
 */

export async function POST(request: Request) {
  const ctx = await learningApi(request, true);
  if (!ctx.ok) return ctx.response;
  const body = await readJson(request);
  if (!body) return NextResponse.json({ error: "bad_request" }, { status: 400, headers: noStore });
  const projection = libraryProjection();
  const key = typeof body.key === "string" ? body.key : "";
  if (!projection || !resolveKey(key, projection)) {
    return NextResponse.json({ error: "unavailable" }, { status: 404, headers: noStore });
  }
  const { error } = await ctx.supabase
    .from("shelf_items")
    .upsert({ user_id: ctx.user.id, item_key: key }, { onConflict: "user_id,item_key", ignoreDuplicates: true });
  if (error) {
    if (error.message.includes("shelf_full")) return NextResponse.json({ error: "shelf_full" }, { status: 409, headers: noStore });
    console.error("shelf insert failed", error.message);
    return NextResponse.json({ error: "failed" }, { status: 500, headers: noStore });
  }
  return NextResponse.json({ ok: true, saved: true }, { headers: noStore });
}

export async function PATCH(request: Request) {
  const ctx = await learningApi(request, true);
  if (!ctx.ok) return ctx.response;
  const body = await readJson(request);
  if (!body) return NextResponse.json({ error: "bad_request" }, { status: 400, headers: noStore });
  const id = isUuid(body.id) ? body.id : "";
  const patch: { status?: string; note?: string } = {};
  if ("status" in body) {
    const s = parseStatus(body.status);
    if (!s) return NextResponse.json({ error: "bad_status" }, { status: 400, headers: noStore });
    patch.status = s;
  }
  if ("note" in body) {
    const n = cleanNote(body.note);
    if (n === null) return NextResponse.json({ error: "note_too_long" }, { status: 400, headers: noStore });
    patch.note = n;
  }
  if (!id || Object.keys(patch).length === 0) {
    return NextResponse.json({ error: "bad_request" }, { status: 400, headers: noStore });
  }
  const { data, error } = await ctx.supabase
    .from("shelf_items")
    .update(patch)
    .eq("id", id)
    .eq("user_id", ctx.user.id)
    .select("id")
    .maybeSingle();
  if (error) {
    console.error("shelf update failed", error.message);
    return NextResponse.json({ error: "failed" }, { status: 500, headers: noStore });
  }
  if (!data) return NextResponse.json({ error: "not_found" }, { status: 404, headers: noStore });
  return NextResponse.json({ ok: true }, { headers: noStore });
}

export async function DELETE(request: Request) {
  const ctx = await learningApi(request, true);
  if (!ctx.ok) return ctx.response;
  const url = new URL(request.url);
  const id = url.searchParams.get("id");
  const key = url.searchParams.get("key");
  if ((id && !isUuid(id)) || (key && !KEY_PATTERN.test(key)) || (!id && !key)) return NextResponse.json({ error: "bad_request" }, { status: 400, headers: noStore });
  let q = ctx.supabase.from("shelf_items").delete().eq("user_id", ctx.user.id);
  q = id ? q.eq("id", id) : q.eq("item_key", key as string);
  const { error } = await q;
  if (error) {
    console.error("shelf delete failed", error.message);
    return NextResponse.json({ error: "failed" }, { status: 500, headers: noStore });
  }
  return NextResponse.json({ ok: true, saved: false }, { headers: noStore });
}
