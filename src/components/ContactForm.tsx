"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import ErrorNote from "@/components/ErrorNote";
import RequiredMark from "@/components/RequiredMark";

const TOPICS = ["general", "safety", "technical", "feedback"] as const;

const fieldClass =
  "rounded-xl border border-border bg-transparent px-3.5 py-2.5 text-sm focus:border-primary focus:ring-2 focus:ring-primary/30 focus:outline-none";

export default function ContactForm() {
  const t = useTranslations("Contact");
  // The legend sentence the profile form already uses, in all four
  // languages — borrowed rather than re-worded, so the two forms say the
  // same thing about the same asterisk.
  const tProfile = useTranslations("Profile");

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [topic, setTopic] = useState<(typeof TOPICS)[number]>("general");
  const [message, setMessage] = useState("");
  const [website, setWebsite] = useState(""); // honeypot

  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSending(true);

    const res = await fetch("/api/contact", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, email, topic, message, website }),
    });
    const data = await res.json().catch(() => ({}));
    setSending(false);

    if (!res.ok) {
      setError(
        res.status === 429
          ? t("rateLimited")
          : data.error === "invalid_input"
            ? t("invalidInput")
            : t("sendError"),
      );
      return;
    }

    setSent(true);
  }

  // One line under a brass rule, the way the other pages say a short
  // thing — not a tinted box the size of the form it replaced.
  if (sent) {
    return (
      <div className="py-1">
        <p className="font-medium">{t("successTitle")}</p>
        <p className="mt-0.5 text-sm text-muted">{t("successBody")}</p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="form-roles flex flex-col gap-3.5">
      {/* Said once, at the top, the same way the profile form says it. */}
      <p className="text-sm text-muted">
        {/* An asterisk is a neutral character, so at the head of a Hebrew
            line it would be laid out as if it belonged to the Latin run
            and jump to the far end. bdi isolates it. */}
        <bdi aria-hidden="true" className="text-clay">
          *
        </bdi>{" "}
        {tProfile("requiredLegend")}
      </p>

      {/* Name and email are both short and both about the sender: one row
          on anything wider than a phone, so the message field — the part
          that actually takes thought — starts above the fold. */}
      <div className="grid gap-3.5 sm:grid-cols-2">
        <label className="flex flex-col gap-1.5 text-sm">
          <span>
            <RequiredMark /> {t("nameLabel")}
          </span>
          <input
            type="text"
            required
            maxLength={200}
            autoComplete="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className={fieldClass}
          />
        </label>

        <label className="flex flex-col gap-1.5 text-sm">
          <span>
            <RequiredMark /> {t("emailLabel")}
          </span>
          <input
            type="email"
            required
            maxLength={320}
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={fieldClass}
          />
        </label>
      </div>

      {/* Kept, and kept named "topic": the admin inbox files messages by
          it and the spam badge reads it. */}
      <label className="flex flex-col gap-1.5 text-sm sm:max-w-xs">
        {t("topicLabel")}
        <select
          value={topic}
          onChange={(e) => setTopic(e.target.value as (typeof TOPICS)[number])}
          className={fieldClass}
        >
          {TOPICS.map((key) => (
            <option key={key} value={key}>
              {t(`topic_${key}`)}
            </option>
          ))}
        </select>
      </label>

      <label className="flex flex-col gap-1.5 text-sm">
        <span>
          <RequiredMark /> {t("messageLabel")}
        </span>
        <textarea
          required
          rows={5}
          maxLength={5000}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          className={fieldClass}
        />
      </label>

      {/* Honeypot: hidden from people, tempting to bots that fill every
          input they find. Submissions carrying it are silently discarded.
          aria-hidden + tabIndex keep it away from screen readers and the
          keyboard, so it never traps a real user. */}
      <div aria-hidden="true" className="hidden">
        <label>
          Website
          <input
            type="text"
            tabIndex={-1}
            autoComplete="off"
            value={website}
            onChange={(e) => setWebsite(e.target.value)}
          />
        </label>
      </div>

      {error && <ErrorNote>{error}</ErrorNote>}

      <button
        type="submit"
        disabled={sending}
        className="w-fit rounded-sm bg-primary px-6 py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-50"
      >
        {sending ? t("sending") : t("submit")}
      </button>
    </form>
  );
}
