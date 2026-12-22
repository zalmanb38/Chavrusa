// One question in, one grounded answer (or a coded refusal) out. Order matters
// for cost and privacy: screen -> retrieve -> reserve budget -> provider call
// -> validate. A question that is refused or has no sources never reaches the
// provider. Nothing here stores the question or the answer.

import { actualMicros, inputTokenBound, worstCaseMicros, type AiConfig } from "./config";
import { cleanQuestion, generalStart, modeInstructions, parseLevel, parseMode, screenQuestion, SYSTEM_PROMPT, type Level, type Mode } from "./guardrails";
import { STARTERS } from "./beginners";
import type { AiProvider } from "./provider";
import { offersStarters, retrieveSources, sourcesBlock, type Scope, type Source } from "./retrieval";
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

/** `answer` and `citations` come from the sources; `background` and `questions` are AI-written and uncited. */
export interface OkAnswer {
  status: "ok";
  answer: string;
  background?: string;
  questions?: string[];
  citations: Source[];
  mode: Mode;
  level: Level;
}

export type AnswerResult =
  | OkAnswer
  | { status: "refused"; reason: "psak" | "self_harm" | "empty" | "too_long" }
  | { status: "no_sources" }
  | { status: "limited"; reason: "member_hourly" | "member_daily" | "monthly_cap" | "no_consent" | "unavailable" }
  | { status: "error" };

const QUESTION_MODES: ReadonlySet<string> = new Set(["review", "chazarah", "seder"]);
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
  mode?: unknown;
  level?: unknown;
  /** Optional sefer and free-text reference (chapter, daf) the member is on. */
  scope?: { workId?: unknown; reference?: unknown } | null;
}): Promise<AnswerResult> {
  const { config } = args;
  const screen = screenQuestion(args.question, config.maxQuestionChars);
  if (screen !== "ok") return { status: "refused", reason: screen };

  const question = cleanQuestion(args.question as string, config.maxQuestionChars);
  const mode = parseMode(args.mode);
  const level = parseLevel(args.level);
  const reference =
    typeof args.scope?.reference === "string" ? cleanQuestion(args.scope.reference, 60).replace(/[<>]/g, "") : "";
  const scope: Scope = { workId: typeof args.scope?.workId === "string" ? args.scope.workId : undefined, reference };
  const sources = retrieveSources(args.projection, args.index, question, scope, args.locale);
  if (sources.length === 0) return { status: "no_sources" };

  const locale = LOCALES.has(args.locale) ? args.locale : "en";
  const user = `Language code: ${locale}\n${modeInstructions(mode, level)}\n${offersStarters(args.index, question, scope) ? `${generalStart(starterNotes(sources))}\n` : ""}${reference ? `<reference>${reference}</reference>\n` : ""}SOURCES (id | kind | title | hebrew title | category | provider | format | reference | language | role):\n${sourcesBlock(sources)}\n\n<question>${question}</question>`;

  const inputBound = inputTokenBound(SYSTEM_PROMPT + user);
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
  const parsed = parseAnswer(result.text, sources, mode, level);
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

/** The fit note for each starting work, keyed by the source id the model cites. */
function starterNotes(sources: readonly Source[]): { id: string; note: string }[] {
  return sources.flatMap((s) => {
    const starter = s.kind === "work" ? STARTERS.find((x) => s.href.startsWith(`/library/${x.workId}-`)) : undefined;
    return starter ? [{ id: s.id, note: starter.note }] : [];
  });
}

/** Accept only a JSON answer whose every citation is a retrieved source. */
export function parseAnswer(text: string, sources: readonly Source[], mode: Mode = "find", level: Level = "beginner"): OkAnswer | null {
  const body = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  let data: unknown;
  try {
    data = JSON.parse(body);
  } catch {
    return null;
  }
  if (!data || typeof data !== "object") return null;
  const { answer, citations, background, questions } = data as { answer?: unknown; citations?: unknown; background?: unknown; questions?: unknown };
  if (typeof answer !== "string" || !Array.isArray(citations)) return null;

  const byId = new Map(sources.map((s) => [s.id, s]));
  const cited: Source[] = [];
  for (const id of citations) {
    const source = typeof id === "string" ? byId.get(id) : undefined;
    if (!source) return null; // an invented citation voids the whole answer
    if (!cited.includes(source)) cited.push(source);
  }
  if (cited.length === 0) return null;

  const scrub = (text: string, max: number) =>
    text.replace(/https?:\/\/\S+|www\.\S+/gi, "").replace(/\s+/g, " ").trim().slice(0, max);
  const clean = scrub(answer, 2000);
  if (!clean) return null;
  const out: OkAnswer = { status: "ok", answer: clean, citations: cited, mode, level };
  const bg = typeof background === "string" && mode !== "find" ? scrub(background, 600) : "";
  if (bg) out.background = bg;
  if (Array.isArray(questions) && QUESTION_MODES.has(mode)) {
    const qs = questions.filter((q): q is string => typeof q === "string").map((q) => scrub(q, 240)).filter(Boolean).slice(0, 6);
    if (qs.length) out.questions = qs;
  }
  // A review or chazarah request that returned no questions did not do its job.
  if ((mode === "review" || mode === "chazarah") && !out.questions) return null;
  return out;
}
