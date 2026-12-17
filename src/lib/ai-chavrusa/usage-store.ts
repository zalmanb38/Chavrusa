// Supabase-backed usage store. Calls the SECURITY DEFINER functions in
// docs/ai-chavrusa/ai_chavrusa_proposed.sql (service role only). Until that
// SQL is applied every call errors, and an error means "unavailable": the
// feature fails closed instead of running without a spending cap.

import type { SupabaseClient } from "@supabase/supabase-js";
import type { ReserveResult, UsageStore } from "./answer";

const REASONS = new Set(["member_hourly", "member_daily", "monthly_cap", "no_consent"]);

export function supabaseUsageStore(admin: SupabaseClient): UsageStore {
  return {
    async reserve(args): Promise<ReserveResult> {
      const { data, error } = await admin.rpc("ai_chavrusa_reserve", {
        p_member: args.memberId,
        p_estimate_micros: args.estimateMicros,
        p_hourly: args.hourly,
        p_daily: args.daily,
        p_month_cap_micros: args.monthlyCapMicros,
      });
      if (error || !data || typeof data !== "object") return { ok: false, reason: "unavailable" };
      const row = data as { id?: unknown; denied?: unknown };
      if (typeof row.id === "string") return { ok: true, id: row.id };
      if (typeof row.denied === "string" && REASONS.has(row.denied)) {
        return { ok: false, reason: row.denied as "member_hourly" };
      }
      return { ok: false, reason: "unavailable" };
    },
    async settle(args) {
      await admin.rpc("ai_chavrusa_settle", {
        p_id: args.id,
        p_input_tokens: args.inputTokens,
        p_output_tokens: args.outputTokens,
        p_cost_micros: args.costMicros,
        p_outcome: args.outcome,
      });
    },
  };
}
