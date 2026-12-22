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
  background?: string;
  questions?: string[];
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

const MODES = [
  { value: "find", key: "modeFind" },
  { value: "plan", key: "modePlan" },
  { value: "explain", key: "modeExplain" },
  { value: "review", key: "modeReview" },
  { value: "seder", key: "modeSeder" },
  { value: "chazarah", key: "modeChazarah" },
] as const;
const LEVELS = [
  { value: "beginner", key: "levelBeginner" },
  { value: "intermediate", key: "levelIntermediate" },
  { value: "advanced", key: "levelAdvanced" },
] as const;

const pill =
  "flex cursor-pointer items-center rounded-full border border-border px-4 py-2 text-sm transition-colors has-[:checked]:border-primary has-[:checked]:bg-primary has-[:checked]:text-primary-foreground has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary/40";

function Choice<T extends string>({
  legend, name, options, value, onChange, t,
}: {
  legend: string;
  name: string;
  options: readonly { value: T; key: string }[];
  value: T;
  onChange: (v: T) => void;
  t: (key: string) => string;
}) {
  return (
    <fieldset className="flex w-full flex-col gap-2">
      <legend className="mb-1 font-medium">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <label key={o.value} className={pill}>
            <input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} className="sr-only" />
            {t(o.key)}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

const button = "rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50";

interface Choice {
  key: string;
  workId: string;
  reference: string | null;
  title: string;
}
interface Initial {
  workId?: string;
  reference?: string;
  mode?: (typeof MODES)[number]["value"];
}

export default function AiChavrusa({
  memberId,
  consented,
  choices = [],
  initial = {},
  demo = false,
}: {
  memberId: string;
  consented: boolean;
  choices?: Choice[];
  initial?: Initial;
  /** Offline demo provider: nothing leaves the site, so the consent text says so. */
  demo?: boolean;
}) {
  const t = useTranslations("AiChavrusa");
  const locale = useLocale();
  const [agreed, setAgreed] = useState(consented);
  const [question, setQuestion] = useState("");
  const [mode, setMode] = useState<(typeof MODES)[number]["value"]>(initial.mode ?? "find");
  const [level, setLevel] = useState<(typeof LEVELS)[number]["value"]>("beginner");
  const [reference, setReference] = useState(initial.reference ?? "");
  const [workId, setWorkId] = useState<string | undefined>(initial.workId);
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
        body: JSON.stringify({ question, locale, mode, level, ...(workId || reference.trim() ? { scope: { ...(workId ? { workId } : {}), ...(reference.trim() ? { reference: reference.trim() } : {}) } } : {}) }),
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
        <p>{t(demo ? "consentSendDemo" : "consentSend")}</p>
        <p>{t("consentStore")}</p>
        <button type="button" disabled={busy} onClick={() => setConsent(true)} className={button}>
          {t("consentAgree")}
        </button>
        {failure && <p role="alert">{failure}</p>}
      </section>
    );
  }

  return (
    <section className="mt-6 flex flex-col gap-5 text-sm">
      <p>{t("intro")}</p>
      <form onSubmit={ask} className="royal-card flex flex-col items-start gap-5 p-5">
        {choices.length > 0 && (
          <div className="flex w-full flex-col gap-2">
            <label htmlFor="ai-shelf" className="font-medium">{t("shelfLabel")}</label>
            <select
              id="ai-shelf"
              value={choices.find((c) => c.workId === workId && (c.reference ?? "") === reference)?.key ?? ""}
              onChange={(e) => {
                const c = choices.find((x) => x.key === e.target.value);
                // Replace only text the picker itself filled in, never the member's own words.
                const prefilled = !question.trim() || choices.some((x) => x.title === question);
                setWorkId(c?.workId);
                setReference(c?.reference ?? "");
                if (prefilled) setQuestion(c?.title ?? "");
              }}
              className="w-full rounded-lg border border-border bg-transparent p-2.5 focus:border-primary focus:ring-2 focus:ring-primary/30 focus:outline-none sm:max-w-md"
            >
              <option value="">{t("shelfNone")}</option>
              {choices.map((c) => (
                <option key={c.key} value={c.key}>{c.title}</option>
              ))}
            </select>
          </div>
        )}
        <Choice legend={t("modeLabel")} name="ai-mode" options={MODES} value={mode} onChange={setMode} t={t} />
        <Choice legend={t("levelLabel")} name="ai-level" options={LEVELS} value={level} onChange={setLevel} t={t} />
        <div className="flex w-full flex-col gap-2">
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
        </div>
        <div className="flex w-full flex-col gap-2">
          <label htmlFor="ai-reference" className="font-medium">{t("referenceLabel")}</label>
          <input
            id="ai-reference"
            type="text"
            maxLength={60}
            dir="auto"
            value={reference}
            onChange={(e) => setReference(e.target.value)}
            placeholder={t("referencePlaceholder")}
            className="w-full rounded-lg border border-border bg-transparent p-2.5 focus:border-primary focus:ring-2 focus:ring-primary/30 focus:outline-none sm:max-w-xs"
          />
        </div>
        <button type="submit" disabled={busy || !question.trim()} className={button}>
          {busy ? t("asking") : t("ask")}
        </button>
      </form>

      <div aria-live="polite">
        {failure && <p role="alert">{failure}</p>}
        {reply?.status === "ok" && (
          <div className="royal-card flex flex-col gap-4 p-5">
            <section>
              <h2 className="font-semibold">{t("answerTitle")}</h2>
              <p dir="auto" className="mt-2 whitespace-pre-line">{reply.answer}</p>
            </section>
            {reply.questions && reply.questions.length > 0 && (
              <section>
                <h2 className="font-semibold">{t("questionsTitle")}</h2>
                <ol dir="auto" className="mt-2 ms-5 flex list-decimal flex-col gap-1">
                  {reply.questions.map((q) => (
                    <li key={q}>{q}</li>
                  ))}
                </ol>
              </section>
            )}
            {reply.background && (
              <section className="border-s-2 border-dashed border-border ps-3">
                <h2 className="font-semibold">{t("backgroundTitle")}</h2>
                <p dir="auto" className="mt-1 whitespace-pre-line">{reply.background}</p>
              </section>
            )}
            <section>
              <h2 className="font-semibold">{t("sources")}</h2>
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
            </section>
            <p className="border-t border-border pt-3 text-xs">{t("reminder")}</p>
          </div>
        )}
      </div>

      <button type="button" disabled={busy} onClick={() => setConsent(false)} className="self-start text-xs text-primary underline">
        {t("withdraw")}
      </button>
    </section>
  );
}
