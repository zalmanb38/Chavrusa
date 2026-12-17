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
