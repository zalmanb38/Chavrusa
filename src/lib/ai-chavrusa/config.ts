// AI Learning Chavrusa configuration. Everything is OFF unless every
// requirement is met; a missing or invalid value means "disabled", never a
// default that could spend money.
//
//   AI_CHAVRUSA_ENABLED        must be exactly "true"
//   AI_CHAVRUSA_PROVIDER       "anthropic" (default), "mock" (tests only) or "demo"
//                              (offline canned answers, no network, needs the allow-list)
//   ANTHROPIC_API_KEY          required for "anthropic"
//   AI_CHAVRUSA_MODEL          model id, required for "anthropic"
//   AI_CHAVRUSA_MONTHLY_CAP_USD  monthly cap, required, > 0; never above HARD_CEILING_USD ($20)
//   AI_CHAVRUSA_PRICE_IN_PER_MTOK / _OUT_PER_MTOK  USD per million tokens,
//                              required; used to reserve and settle cost
//   AI_CHAVRUSA_MEMBER_HOURLY / _DAILY  per-member request limits
//   AI_CHAVRUSA_MAX_OUTPUT_TOKENS       default 1200 (thinking tokens count)
//   AI_CHAVRUSA_ALLOWED_MEMBER_IDS  optional comma-separated member ids; when set, ONLY those
//                              members can see or use the feature (private evaluation)
//   AI_CHAVRUSA_EFFORT                  low (default) | medium | high

/** Absolute monthly ceiling in USD, set in code: the env cap can lower it, never raise it. Raising needs an approved code change. */
export const HARD_CEILING_USD = 20;

export type EnvLike = Record<string, string | undefined>;

export interface AiConfig {
  provider: "anthropic" | "mock" | "demo";
  apiKey: string | null;
  model: string;
  monthlyCapMicros: number;
  priceInMicrosPerMtok: number;
  priceOutMicrosPerMtok: number;
  memberHourly: number;
  memberDaily: number;
  maxOutputTokens: number;
  effort: "low" | "medium" | "high";
  maxQuestionChars: number;
  /** Private-evaluation allow-list; null means every consenting member. */
  allowedMemberIds: ReadonlySet<string> | null;
}

export type Availability =
  | { enabled: true; config: AiConfig }
  | { enabled: false; reason: string };

function positive(value: string | undefined): number | null {
  if (!value || !/^\d+(\.\d+)?$/.test(value.trim())) return null;
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function wholePositive(value: string | undefined, fallback: number): number {
  const n = positive(value);
  return n !== null && Number.isInteger(n) ? n : fallback;
}

/** A set variable that names no valid id yields an empty set: nobody is allowed (fails closed). */
function parseAllowList(value: string | undefined): ReadonlySet<string> | null {
  if (value === undefined || value.trim() === "") return null;
  return new Set(
    value
      .split(",")
      .map((v) => v.trim().toLowerCase())
      .filter((v) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v)),
  );
}

/** True when the member may use the feature under the (optional) allow-list. */
export function memberAllowed(config: AiConfig, memberId: string | null | undefined): boolean {
  if (!config.allowedMemberIds) return true;
  return Boolean(memberId) && config.allowedMemberIds.has(String(memberId).toLowerCase());
}

export function availability(env: EnvLike): Availability {
  if (env.AI_CHAVRUSA_ENABLED !== "true") return { enabled: false, reason: "flag_off" };

  const provider = env.AI_CHAVRUSA_PROVIDER === "mock" ? "mock" : env.AI_CHAVRUSA_PROVIDER === "demo" ? "demo" : "anthropic";
  if (provider === "mock" && env.NODE_ENV === "production") {
    return { enabled: false, reason: "mock_in_production" };
  }
  // The offline demo is for the owner-only pilot: it never runs for all members.
  const allowed = parseAllowList(env.AI_CHAVRUSA_ALLOWED_MEMBER_IDS);
  if (provider === "demo" && (!allowed || allowed.size === 0)) return { enabled: false, reason: "demo_needs_allow_list" };
  const apiKey = env.ANTHROPIC_API_KEY?.trim() || null;
  if (provider === "anthropic" && !apiKey) return { enabled: false, reason: "no_key" };
  const model = env.AI_CHAVRUSA_MODEL?.trim() || (provider === "mock" || provider === "demo" ? provider : "");
  if (!model) return { enabled: false, reason: "no_model" };

  const capUsd = positive(env.AI_CHAVRUSA_MONTHLY_CAP_USD);
  if (capUsd === null) return { enabled: false, reason: "no_cap" };
  const priceIn = positive(env.AI_CHAVRUSA_PRICE_IN_PER_MTOK);
  const priceOut = positive(env.AI_CHAVRUSA_PRICE_OUT_PER_MTOK);
  if (priceIn === null || priceOut === null) return { enabled: false, reason: "no_price" };

  return {
    enabled: true,
    config: {
      provider,
      apiKey,
      model,
      monthlyCapMicros: Math.round(Math.min(capUsd, HARD_CEILING_USD) * 1_000_000),
      priceInMicrosPerMtok: Math.round(priceIn * 1_000_000),
      priceOutMicrosPerMtok: Math.round(priceOut * 1_000_000),
      memberHourly: wholePositive(env.AI_CHAVRUSA_MEMBER_HOURLY, 10),
      memberDaily: wholePositive(env.AI_CHAVRUSA_MEMBER_DAILY, 30),
      maxOutputTokens: Math.min(wholePositive(env.AI_CHAVRUSA_MAX_OUTPUT_TOKENS, 1200), 2500),
      effort: env.AI_CHAVRUSA_EFFORT === "medium" || env.AI_CHAVRUSA_EFFORT === "high" ? env.AI_CHAVRUSA_EFFORT : "low",
      maxQuestionChars: 600,
      allowedMemberIds: parseAllowList(env.AI_CHAVRUSA_ALLOWED_MEMBER_IDS),
    },
  };
}

/**
 * No tokenizer produces more tokens than the text has UTF-8 bytes, so this holds
 * for Hebrew with nikud as well as English. The ledger never records more than
 * was reserved, so a low guess here would undercount spending. The constant
 * covers the message framing the provider adds.
 */
export function inputTokenBound(text: string): number {
  return new TextEncoder().encode(text).length + 100;
}

/** Upper bound of one call's cost in micro-USD, reserved before the call. */
export function worstCaseMicros(config: AiConfig, inputTokenBound: number): number {
  return Math.ceil(
    (inputTokenBound * config.priceInMicrosPerMtok + config.maxOutputTokens * config.priceOutMicrosPerMtok) /
      1_000_000,
  );
}

export function actualMicros(config: AiConfig, inputTokens: number, outputTokens: number): number {
  return Math.ceil(
    (inputTokens * config.priceInMicrosPerMtok + outputTokens * config.priceOutMicrosPerMtok) / 1_000_000,
  );
}
