import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireMayInteract } from "@/lib/age-confirmation";
import { availability, memberAllowed } from "@/lib/ai-chavrusa/config";
import { answerQuestion } from "@/lib/ai-chavrusa/answer";
import { anthropicProvider, demoProvider, mockProvider } from "@/lib/ai-chavrusa/provider";
import { supabaseUsageStore } from "@/lib/ai-chavrusa/usage-store";
import { loadLibrary } from "@/lib/library/data";

export const dynamic = "force-dynamic";

/**
 * AI Learning Chavrusa. OFF unless AI_CHAVRUSA_ENABLED=true and key, model,
 * monthly cap and prices are all configured: while off this route answers
 * 404 before it reads the session, the body or the library, and no provider
 * object is built. The question and answer are never stored.
 */
export async function POST(request: Request) {
  const gate = availability(process.env);
  if (!gate.enabled) return NextResponse.json({ error: "not_found" }, { status: 404 });

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  // Private evaluation allow-list: everyone else gets the same 404 as when off.
  if (!memberAllowed(gate.config, user.id)) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const blocked = await requireMayInteract(supabase, user.id);
  if (blocked) return blocked;

  const lib = loadLibrary();
  if (!lib) return NextResponse.json({ error: "not_found" }, { status: 404 });

  // Small bodies only: a question is at most 600 characters.
  const raw = await request.text().catch(() => "");
  if (raw.length > 4000) return NextResponse.json({ error: "bad_request" }, { status: 400 });
  const payload = (() => {
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  })() as { question?: unknown; locale?: unknown; mode?: unknown; level?: unknown; scope?: { workId?: unknown; reference?: unknown } | null } | null;
  if (!payload) return NextResponse.json({ error: "bad_request" }, { status: 400 });

  const { config } = gate;
  const provider =
    config.provider === "mock"
      ? mockProvider(() => JSON.stringify({ answer: "Mock answer.", citations: ["S1"] }))
      : config.provider === "demo"
        ? demoProvider()
        : anthropicProvider({ apiKey: config.apiKey!, model: config.model });

  const result = await answerQuestion({
    memberId: user.id,
    question: payload.question,
    locale: typeof payload.locale === "string" ? payload.locale : "en",
    config,
    projection: lib.projection,
    index: lib.index,
    provider,
    mode: payload.mode,
    level: payload.level,
    scope: payload.scope && typeof payload.scope === "object" ? payload.scope : null,
    usage: supabaseUsageStore(createAdminClient()),
  });

  const status =
    result.status === "limited"
      ? result.reason === "no_consent" ? 403 : result.reason === "unavailable" ? 503 : 429
      : result.status === "error" ? 502 : 200;
  return NextResponse.json(result, { status, headers: { "cache-control": "no-store" } });
}
