import { NextResponse } from "next/server";
import { resolveKey } from "@/lib/learning-center/item-key";
import { cleanNote, parseStatus } from "@/lib/learning-center/shelf";
import { KEY_PATTERN } from "@/lib/learning-center/item-key";
import { isUuid, learningApi, libraryProjection, noStore, readJson, rpcFailure } from "@/lib/learning-center/server";

/**
 * My Shelf writes. They run as the member and go through the database functions of migration 0064 (the gate, the
 * member's standing, validation and the cap are enforced there); this route adds what the database cannot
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
  // The only write path: a database function that re-checks the gate, the member's standing, the key shape and the cap.
  // Saving the same item again is a no-op (idempotent).
  const { error } = await ctx.supabase.rpc("learning_shelf_add", { p_key: key });
  if (error) return rpcFailure("shelf add", error);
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
  const { data, error } = await ctx.supabase.rpc("learning_shelf_update", { p_id: id, p_status: patch.status ?? null, p_note: patch.note ?? null });
  if (error) return rpcFailure("shelf update", error);
  if (data !== true) return NextResponse.json({ error: "not_found" }, { status: 404, headers: noStore });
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
  if (error) return rpcFailure("shelf delete", error);
  return NextResponse.json({ ok: true, saved: false }, { headers: noStore });
}
