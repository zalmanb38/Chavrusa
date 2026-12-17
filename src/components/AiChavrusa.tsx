"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { createClient } from "@/lib/supabase/client";

interface Citation {
  id: string;
  title: string;
  hebrewTitle: string | null;
  href: string;
  provider: string | null;
  referenceLabel: string | null;
}

interface Reply {
  status?: string;
  reason?: string;
  answer?: string;
  citations?: Citation[];
}

/** API codes to message keys. Anything unknown reads as "unavailable". */
const MESSAGE_FOR: Record<string, string> = {
  psak: "psak",
  self_harm: "selfHarm",
  too_long: "tooLong",
  empty: "empty",
  no_sources: "noSources",
  member_hourly: "hourly",
  member_daily: "daily",
  monthly_cap: "monthly",
};

const button = "rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white disabled:opacity-50";

export default function AiChavrusa({ memberId, consented }: { memberId: string; consented: boolean }) {
  const t = useTranslations("AiChavrusa");
  const locale = useLocale();
  const [agreed, setAgreed] = useState(consented);
  const [question, setQuestion] = useState("");
  const [reply, setReply] = useState<Reply | null>(null);
  const [busy, setBusy] = useState(false);

  async function setConsent(on: boolean) {
    setBusy(true);
    const table = createClient().from("ai_chavrusa_consent");
    const { error } = on
      ? await table.insert({ member_id: memberId })
      : await table.delete().eq("member_id", memberId);
    setBusy(false);
    // 23505: already agreed in another tab.
    if (error && error.code !== "23505") return setReply({ status: "error" });
    setReply(null);
    setAgreed(on);
  }

  async function ask(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setReply(null);
    try {
      const res = await fetch("/api/ai-chavrusa", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ question, locale }),
      });
      const data = (await res.json()) as Reply;
      if (data.reason === "no_consent") setAgreed(false);
      else setReply(data);
    } catch {
      setReply({ status: "error" });
    } finally {
      setBusy(false);
    }
  }

  const failure = reply && reply.status !== "ok"
    ? t(MESSAGE_FOR[reply.reason ?? reply.status ?? ""] ?? "unavailable")
    : null;

  if (!agreed) {
    return (
      <section className="mt-6 flex flex-col items-start gap-3 text-sm">
        <h2 className="text-lg font-semibold">{t("consentTitle")}</h2>
        <p>{t("consentSend")}</p>
        <p>{t("consentStore")}</p>
        <button type="button" disabled={busy} onClick={() => setConsent(true)} className={button}>
          {t("consentAgree")}
        </button>
        {failure && <p role="alert">{failure}</p>}
      </section>
    );
  }

  return (
    <section className="mt-6 flex flex-col gap-4 text-sm">
      <p>{t("intro")}</p>
      <form onSubmit={ask} className="flex flex-col items-start gap-2">
        <label htmlFor="ai-question" className="font-medium">{t("questionLabel")}</label>
        <textarea
          id="ai-question"
          required
          maxLength={600}
          rows={3}
          dir="auto"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder={t("placeholder")}
          className="w-full rounded-lg border border-border bg-transparent p-2.5 focus:border-primary focus:ring-2 focus:ring-primary/30 focus:outline-none"
        />
        <button type="submit" disabled={busy || !question.trim()} className={button}>
          {busy ? t("asking") : t("ask")}
        </button>
      </form>

      <div aria-live="polite">
        {failure && <p role="alert">{failure}</p>}
        {reply?.status === "ok" && (
          <>
            <p dir="auto" className="whitespace-pre-line">{reply.answer}</p>
            <h2 className="mt-4 font-semibold">{t("sources")}</h2>
            <ul className="mt-2 flex flex-col gap-1">
              {(reply.citations ?? []).map((c) => {
                const label = [c.title, c.referenceLabel, c.provider].filter(Boolean).join(" · ");
                return (
                  <li key={c.id}>
                    [{c.id}]{" "}
                    {c.href.startsWith("/") ? (
                      <Link href={c.href} className="text-primary underline">{label}</Link>
                    ) : c.href.startsWith("https://") ? (
                      <a href={c.href} target="_blank" rel="noopener noreferrer" className="text-primary underline">{label}</a>
                    ) : (
                      label
                    )}
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>

      <button type="button" disabled={busy} onClick={() => setConsent(false)} className="self-start text-xs text-primary underline">
        {t("withdraw")}
      </button>
    </section>
  );
}
