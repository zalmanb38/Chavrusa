// One question in, one grounded answer (or a coded refusal) out. Order matters
// for cost and privacy: screen -> retrieve -> reserve budget -> provider call
// -> validate. A question that is refused or has no sources never reaches the
// provider. Nothing here stores the question or the answer.

import { actualMicros, worstCaseMicros, type AiConfig } from "./config";
import { cleanQuestion, screenQuestion, SYSTEM_PROMPT } from "./guardrails";
import type { AiProvider } from "./provider";
import { retrieveSources, sourcesBlock, type Source } from "./retrieval";
import type { Index } from "../library/search";
import type { Projection } from "../library/types";

export type ReserveResult =
  | { ok: true; id: string }
  | { ok: false; reason: "member_hourly" | "member_daily" | "monthly_cap" | "no_consent" | "unavailable" };

export interface UsageStore {
  reserve(args: {
    memberId: string;
    estimateMicros: number;
    hourly: number;
    daily: number;
    monthlyCapMicros: number;
  }): Promise<ReserveResult>;
  settle(args: { id: string; inputTokens: number; outputTokens: number; costMicros: number; outcome: string }): Promise<void>;
}

export type AnswerResult =
  | { status: "ok"; answer: string; citations: Source[] }
  | { status: "refused"; reason: "psak" | "self_harm" | "empty" | "too_long" }
  | { status: "no_sources" }
  | { status: "limited"; reason: "member_hourly" | "member_daily" | "monthly_cap" | "no_consent" | "unavailable" }
  | { status: "error" };

const LOCALES = new Set(["en", "he", "fr", "es"]);

export async function answerQuestion(args: {
  memberId: string;
  question: unknown;
  locale: string;
  config: AiConfig;
  projection: Projection;
  index: Index;
  provider: AiProvider;
  usage: UsageStore;
}): Promise<AnswerResult> {
  const { config } = args;
  const screen = screenQuestion(args.question, config.maxQuestionChars);
  if (screen !== "ok") return { status: "refused", reason: screen };

  const question = cleanQuestion(args.question as string, config.maxQuestionChars);
  const sources = retrieveSources(args.projection, args.index, question);
  if (sources.length === 0) return { status: "no_sources" };

  const locale = LOCALES.has(args.locale) ? args.locale : "en";
  const user = `Language code: ${locale}\nSOURCES (id | kind | title | hebrew title | category | provider | format | reference):\n${sourcesBlock(sources)}\n\n<question>${question}</question>`;

  const inputBound = Math.ceil((SYSTEM_PROMPT.length + user.length) / 2);
  const estimateMicros = worstCaseMicros(config, inputBound);
  const reservation = await args.usage.reserve({
    memberId: args.memberId,
    estimateMicros,
    hourly: config.memberHourly,
    daily: config.memberDaily,
    monthlyCapMicros: config.monthlyCapMicros,
  });
  if (!reservation.ok) return { status: "limited", reason: reservation.reason };

  let result;
  try {
    result = await args.provider.complete({ system: SYSTEM_PROMPT, user, maxOutputTokens: config.maxOutputTokens, effort: config.effort });
  } catch {
    // A failed or timed-out call may still have been billed: keep the reservation.
    await args.usage.settle({ id: reservation.id, inputTokens: 0, outputTokens: 0, costMicros: estimateMicros, outcome: "provider_error" }).catch(() => {});
    return { status: "error" };
  }

  const cost = Math.min(actualMicros(config, result.inputTokens, result.outputTokens), estimateMicros);
  const parsed = parseAnswer(result.text, sources);
  await args.usage
    .settle({
      id: reservation.id,
      inputTokens: result.inputTokens,
      outputTokens: result.outputTokens,
      costMicros: cost,
      outcome: parsed ? "answered" : "rejected",
    })
    .catch(() => {});
  return parsed ?? { status: "no_sources" };
}

/** Accept only a JSON answer whose every citation is a retrieved source. */
export function parseAnswer(text: string, sources: readonly Source[]): { status: "ok"; answer: string; citations: Source[] } | null {
  const body = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  let data: unknown;
  try {
    data = JSON.parse(body);
  } catch {
    return null;
  }
  if (!data || typeof data !== "object") return null;
  const { answer, citations } = data as { answer?: unknown; citations?: unknown };
  if (typeof answer !== "string" || !Array.isArray(citations)) return null;

  const byId = new Map(sources.map((s) => [s.id, s]));
  const cited: Source[] = [];
  for (const id of citations) {
    const source = typeof id === "string" ? byId.get(id) : undefined;
    if (!source) return null; // an invented citation voids the whole answer
    if (!cited.includes(source)) cited.push(source);
  }
  if (cited.length === 0) return null;

  const clean = answer
    .replace(/https?:\/\/\S+|www\.\S+/gi, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 2000);
  if (!clean) return null;
  return { status: "ok", answer: clean, citations: cited };
}
