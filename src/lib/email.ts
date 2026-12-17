import { SUPPORT_EMAIL } from "@/lib/site";

/**
 * What a failed send tells us about whether anything left the building.
 *  - "refused": the provider definitely did not send it and never will
 *    (a 4xx rejection, bad configuration). Final.
 *  - "deferred": definitely not sent, and safe to try again later (no key
 *    yet, rate limited).
 *  - "ambiguous": we cannot tell (network error, timeout, 5xx): the
 *    provider may have accepted it, so a person decides, never a resend.
 */
export type Dispatch = "refused" | "deferred" | "ambiguous";

export interface SendEmailResult {
  sent: boolean;
  reason?: string;
  /** Present when `sent` is false. */
  dispatch?: Dispatch;
}

/**
 * Sends through Resend's HTTP API. Server-only — the key must never reach
 * the browser.
 *
 * Never throws: every caller here is sending a notification alongside an
 * action that has already succeeded, so a delivery failure must not turn
 * into a failed action. Callers log the reason instead.
 */
export async function sendEmail({
  to,
  subject,
  text,
  html,
  replyTo,
  headers,
  idempotencyKey,
  timeoutMs,
}: {
  to: string;
  subject: string;
  /** Always required: some clients show this instead of the HTML. */
  text: string;
  html?: string;
  replyTo?: string;
  /**
   * Extra headers, for the one thing that cannot be said in the body:
   * List-Unsubscribe, which is what gives a mail client its own built-in
   * unsubscribe button. Never set on account email — see
   * src/lib/unsubscribe.ts for why.
   */
  headers?: Record<string, string>;
  /**
   * Resend's Idempotency-Key: the same key within 24h returns the first
   * result instead of sending again. Optional; only the welcome email
   * sets it today.
   */
  idempotencyKey?: string;
  /** Abort the request after this long. Default: no limit (unchanged). */
  timeoutMs?: number;
}): Promise<SendEmailResult> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return { sent: false, reason: "no_api_key", dispatch: "deferred" };

  const from = process.env.CONTACT_FROM_EMAIL ?? `noreply@chavrusalink.com`;

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      ...(timeoutMs ? { signal: AbortSignal.timeout(timeoutMs) } : {}),
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
      },
      body: JSON.stringify({
        from: `Chavrusa Link <${from}>`,
        to: [to],
        reply_to: replyTo ?? SUPPORT_EMAIL,
        subject,
        text,
        ...(html ? { html } : {}),
        ...(headers && Object.keys(headers).length > 0 ? { headers } : {}),
      }),
    });

    if (res.ok) return { sent: true };

    // Resend explains rejections in the body — a bare status makes a
    // wrong from-address look identical to a bad key.
    const detail = await res.text().catch(() => "");
    return {
      sent: false,
      reason: `resend_${res.status}${detail ? `: ${detail.slice(0, 300)}` : ""}`,
      dispatch: res.status === 429 ? "deferred" : res.status < 500 ? "refused" : "ambiguous",
    };
  } catch (err) {
    return {
      sent: false,
      reason: err instanceof Error ? err.message : "network_error",
      // A timeout or dropped connection may have come after the provider
      // accepted the message.
      dispatch: "ambiguous",
    };
  }
}
