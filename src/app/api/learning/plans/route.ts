import { NextResponse } from "next/server";
import { resolveKey } from "@/lib/learning-center/item-key";
import { PLAN_STATUSES, validatePlanInput, type PlanStatus } from "@/lib/learning-center/plan";
import { learningPlansEnabled } from "@/lib/learning-center/flag";
import { isUuid, learningApi, libraryProjection, noStore, readJson, rpcFailure } from "@/lib/learning-center/server";

/**
 * My Plans writes. They run as the member and go through the database functions of migration 0089 (the gate, the member's
 * standing, validation, the one-active-plan rule and the caps are enforced there). This route adds what the database cannot
 * know: that every task points at something in the Library catalogue today. Nothing here is saved without the member's own
 * request: there is no automatic or background write.
 */

async function save(request: Request, id: string | null) {
  if (!learningPlansEnabled()) return NextResponse.json({ error: "not_found" }, { status: 404, headers: noStore });
  const ctx = await learningApi(request, true);
  if (!ctx.ok) return ctx.response;
  const body = await readJson(request);
  if (!body) return NextResponse.json({ error: "bad_request" }, { status: 400, headers: noStore });
  if (id === null && body.id !== undefined) return NextResponse.json({ error: "bad_request" }, { status: 400, headers: noStore });
  const planId = id === null ? null : isUuid(body.id) ? (body.id as string) : "";
  if (planId === "") return NextResponse.json({ error: "bad_request" }, { status: 400, headers: noStore });
  const checked = validatePlanInput(body.plan);
  if (!checked.ok) return NextResponse.json({ error: checked.error }, { status: 400, headers: noStore });
  const projection = libraryProjection();
  if (!projection || checked.value.items.some((it) => !resolveKey(it.key, projection))) {
    return NextResponse.json({ error: "unavailable" }, { status: 404, headers: noStore });
  }
  const { data, error } = await ctx.supabase.rpc("learning_plan_save", { p_id: planId, p_plan: checked.value });
  if (error) return rpcFailure("plan save", error);
  return NextResponse.json({ ok: true, id: data }, { headers: noStore });
}

export const POST = (request: Request) => save(request, null);
export const PUT = (request: Request) => save(request, "update");

/** Pause, resume or archive a plan ({ id, status }), or tick a task ({ item, done }). */
export async function PATCH(request: Request) {
  if (!learningPlansEnabled()) return NextResponse.json({ error: "not_found" }, { status: 404, headers: noStore });
  const ctx = await learningApi(request, true);
  if (!ctx.ok) return ctx.response;
  const body = await readJson(request);
  if (!body) return NextResponse.json({ error: "bad_request" }, { status: 400, headers: noStore });
  if (isUuid(body.item) && typeof body.done === "boolean") {
    const { data, error } = await ctx.supabase.rpc("learning_plan_set_done", { p_item: body.item, p_done: body.done });
    if (error) return rpcFailure("plan task", error);
    return data === true ? NextResponse.json({ ok: true }, { headers: noStore }) : NextResponse.json({ error: "not_found" }, { status: 404, headers: noStore });
  }
  if (isUuid(body.id) && typeof body.status === "string" && (PLAN_STATUSES as readonly string[]).includes(body.status)) {
    const { data, error } = await ctx.supabase.rpc("learning_plan_set_status", { p_id: body.id, p_status: body.status as PlanStatus });
    if (error) return rpcFailure("plan status", error);
    return data === true ? NextResponse.json({ ok: true }, { headers: noStore }) : NextResponse.json({ error: "not_found" }, { status: 404, headers: noStore });
  }
  return NextResponse.json({ error: "bad_request" }, { status: 400, headers: noStore });
}

/** Delete one of the member's own plans (row-level security limits it to theirs); its tasks go with it. */
export async function DELETE(request: Request) {
  if (!learningPlansEnabled()) return NextResponse.json({ error: "not_found" }, { status: 404, headers: noStore });
  const ctx = await learningApi(request, true);
  if (!ctx.ok) return ctx.response;
  const id = new URL(request.url).searchParams.get("id");
  if (!isUuid(id)) return NextResponse.json({ error: "bad_request" }, { status: 400, headers: noStore });
  const { error } = await ctx.supabase.from("learning_plans").delete().eq("id", id).eq("user_id", ctx.user.id);
  if (error) return rpcFailure("plan delete", error);
  return NextResponse.json({ ok: true }, { headers: noStore });
}
