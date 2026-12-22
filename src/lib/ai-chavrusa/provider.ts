// Provider boundary. The only code that can reach a paid API. It is built
// only after the flag, key, model, cap and prices have all been validated
// (see config.ts), and tests use the mock, which never touches the network.

export interface ProviderRequest {
  system: string;
  user: string;
  maxOutputTokens: number;
  /** Thinking depth: low keeps cost down and is enough for pointing to sources. */
  effort?: "low" | "medium" | "high";
}

export interface ProviderResult {
  text: string;
  inputTokens: number;
  outputTokens: number;
}

export interface AiProvider {
  complete(request: ProviderRequest): Promise<ProviderResult>;
}

export class ProviderError extends Error {
  constructor(public readonly kind: "http" | "timeout" | "shape", message: string) {
    super(message);
  }
}

export function mockProvider(
  handler: (request: ProviderRequest) => string | ProviderResult,
): AiProvider & { calls: ProviderRequest[] } {
  const calls: ProviderRequest[] = [];
  return {
    calls,
    async complete(request) {
      calls.push(request);
      const out = handler(request);
      if (typeof out !== "string") return out;
      return { text: out, inputTokens: Math.ceil((request.system.length + request.user.length) / 3), outputTokens: Math.ceil(out.length / 3) };
    },
  };
}

type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body: string; signal: AbortSignal }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

export function anthropicProvider(options: {
  apiKey: string;
  model: string;
  fetchImpl?: FetchLike;
  timeoutMs?: number;
}): AiProvider {
  const doFetch: FetchLike = options.fetchImpl ?? ((url, init) => fetch(url, init));
  return {
    async complete(request) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 20_000);
      try {
        const res = await doFetch("https://api.anthropic.com/v1/messages", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-api-key": options.apiKey,
            "anthropic-version": "2023-06-01",
          },
          body: JSON.stringify({
            model: options.model,
            max_tokens: request.maxOutputTokens,
            system: request.system,
            output_config: { effort: request.effort ?? "low" },
            messages: [{ role: "user", content: request.user }],
          }),
          signal: controller.signal,
        });
        if (!res.ok) throw new ProviderError("http", `provider status ${res.status}`);
        const body = (await res.json()) as {
          content?: { type?: string; text?: string }[];
          usage?: { input_tokens?: number; output_tokens?: number };
        };
        const text = (body.content ?? []).filter((c) => c.type === "text").map((c) => c.text ?? "").join("");
        const inputTokens = body.usage?.input_tokens;
        const outputTokens = body.usage?.output_tokens;
        if (!text || typeof inputTokens !== "number" || typeof outputTokens !== "number") {
          throw new ProviderError("shape", "unexpected provider response");
        }
        return { text, inputTokens, outputTokens };
      } catch (error) {
        if (error instanceof ProviderError) throw error;
        if (error instanceof Error && error.name === "AbortError") throw new ProviderError("timeout", "provider timeout");
        throw new ProviderError("http", "provider unreachable");
      } finally {
        clearTimeout(timer);
      }
    },
  };
}

const DEMO: Record<string, { tag: string; start: string; then: string; bg: string; qs: string[] }> = {
  en: { tag: "[Demo: no AI was used]", start: "Start with", then: "then", bg: "General background placeholder (demo).", qs: ["What is the main question this section raises?", "How would you explain it to your chavrusa in one sentence?", "Which source would you open next, and why?"] },
  he: { tag: "[דמו: לא נעשה שימוש בבינה מלאכותית]", start: "התחילו מ", then: "ואחר כך", bg: "רקע כללי לדוגמה (דמו).", qs: ["מהי השאלה המרכזית של קטע זה?", "איך הייתם מסבירים אותו לחברותא במשפט אחד?", "איזה מקור הייתם פותחים אחר כך, ולמה?"] },
  fr: { tag: "[Démo : aucune IA utilisée]", start: "Commencez par", then: "puis", bg: "Contexte général fictif (démo).", qs: ["Quelle est la question centrale de ce passage ?", "Comment l'expliqueriez-vous à votre chavrusa en une phrase ?", "Quelle source ouvririez-vous ensuite, et pourquoi ?"] },
  es: { tag: "[Demo: no se usó IA]", start: "Empieza con", then: "luego", bg: "Contexto general de ejemplo (demo).", qs: ["¿Cuál es la pregunta central de este pasaje?", "¿Cómo se lo explicarías a tu chavrusa en una frase?", "¿Qué fuente abrirías después, y por qué?"] },
};

/**
 * Offline stand-in for the model, for the owner-only pilot. Makes no network
 * call and costs nothing: it builds a structured answer from the SOURCES block
 * of the request so the whole screen, ledger and citation path can be reviewed.
 */
export function demoProvider(): AiProvider {
  return {
    async complete(request) {
      const ids = [...request.user.matchAll(/^(S\d+) \| /gm)].map((m) => m[1]);
      const lang = /Language code: (\w+)/.exec(request.user)?.[1] ?? "en";
      const mode = /MODE (\w+)/.exec(request.user)?.[1] ?? "find";
      const d = DEMO[lang] ?? DEMO.en;
      // A beginner's choices are different sefarim; otherwise a sefer and its first resource.
      const works = [...request.user.matchAll(/^(S\d+) \| work \| /gm)].map((m) => m[1]);
      const cite = /^GENERAL START:/m.test(request.user) ? works.slice(0, 3) : ids.slice(0, 2);
      const answer = `${d.tag} ${d.start} ${cite[0]}${cite[1] ? ` ${d.then} ${cite[1]}` : ""}.`;
      const out: Record<string, unknown> = { answer, citations: cite };
      if (mode !== "find") out.background = d.bg;
      if (mode === "review" || mode === "chazarah" || mode === "seder") out.questions = d.qs;
      const text = JSON.stringify(out);
      return { text, inputTokens: Math.ceil((request.system.length + request.user.length) / 3), outputTokens: Math.ceil(text.length / 3) };
    },
  };
}
