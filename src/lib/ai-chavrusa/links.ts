// The contract other screens (My Learning, Today's Learning, the Library) use to
// open the AI Chavrusa with context already filled in. Pure: no network, no secrets.
// A link carries only a catalogue work id, a short reference and a mode; the
// page re-validates every part, so a hand-edited link can never reach further.

import { MODES, parseMode, type Mode } from "./guardrails";

export interface AiLinkContext {
  workId?: string;
  reference?: string;
  mode?: Mode;
}

const WORK_ID = /^W[0-9]{4,8}$/;
const MAX_REF = 60;

/** Path (no locale) to the AI Chavrusa with the given context. */
export function aiChavrusaHref(ctx: AiLinkContext = {}): string {
  const q = new URLSearchParams();
  if (ctx.workId && WORK_ID.test(ctx.workId)) q.set("work", ctx.workId);
  if (ctx.reference) q.set("ref", ctx.reference.slice(0, MAX_REF));
  if (ctx.mode && (MODES as readonly string[]).includes(ctx.mode)) q.set("mode", ctx.mode);
  const s = q.toString();
  return s ? `/ai-chavrusa?${s}` : "/ai-chavrusa";
}

/** Read and validate the context from page search params. Anything odd is dropped. */
export function parseAiLink(params: Record<string, string | string[] | undefined>): AiLinkContext {
  const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);
  const work = one(params.work);
  const ref = one(params.ref)?.replace(/[<>\u0000-\u001f]/g, " ").trim().slice(0, MAX_REF);
  const mode = one(params.mode);
  return {
    workId: work && WORK_ID.test(work) ? work : undefined,
    reference: ref || undefined,
    mode: mode ? parseMode(mode) : undefined,
  };
}
