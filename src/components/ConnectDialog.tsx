"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocale, useTranslations } from "next-intl";
import type { TopicKey } from "@/lib/profile-options";
import { topicName } from "@/lib/topic-names";
import {
  MAX_CONNECT_SUBJECTS,
  cleanSelection,
  type OfferedSubjects,
} from "@/lib/connect-subjects";
import ErrorNote from "@/components/ErrorNote";

/**
 * "What would you like to learn with {name}?" — the step between pressing
 * Connect Request and the request being sent.
 *
 * A native <dialog> opened with showModal(): the page behind is inert,
 * Tab stays inside, Escape closes it, and it sits in the top layer so it
 * works from inside the profile dialog too (it is portalled to <body>,
 * and keys are stopped here so the profile dialog's own Escape and Tab
 * handlers do not also act on them).
 *
 * Nothing is chosen until the member chooses, except a subject handed in
 * from a subject-specific Suggested card. "No specific subject" and the
 * subjects exclude each other. Only the list scrolls: the heading and the
 * buttons stay in view on a short screen however many subjects there are.
 */
export default function ConnectDialog({
  recipientName,
  offered,
  preselect,
  sending,
  error,
  stale,
  onSend,
  onCancel,
}: {
  recipientName: string;
  offered: OfferedSubjects;
  /** A subject to tick on opening; ignored if it is not on offer. */
  preselect: TopicKey | null;
  sending: boolean;
  /** A message from a failed attempt, other than stale subjects. */
  error: string | null;
  /** The recipient's subjects changed under the dialog. */
  stale: boolean;
  /** An empty list is the "No specific subject" request. */
  onSend: (topics: TopicKey[]) => void;
  onCancel: () => void;
}) {
  const t = useTranslations("ConnectDialog");
  const tCommon = useTranslations("Common");
  const locale = useLocale();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const questionId = useId();
  const sharedId = useId();
  const othersId = useId();
  const hintId = useId();

  // Isolated, so a Latin name followed by Hebrew punctuation keeps its own
  // direction instead of the sentence pulling the full stop to its front.
  const name = `\u2068${recipientName}\u2069`;

  const all = [...offered.shared, ...offered.others];
  const [chosen, setSelected] = useState<Set<TopicKey>>(
    () => new Set(preselect && all.includes(preselect) ? [preselect] : []),
  );
  const [noSubject, setNoSubject] = useState(false);
  // What is ticked, limited to what is still on offer: the list can
  // change under an open dialog (stale subjects, after a refresh), and a
  // tick the member can no longer see must not be sent.
  const selected = new Set(cleanSelection(chosen, offered));

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    if (!dialog.open) dialog.showModal();
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  const atLimit = selected.size >= MAX_CONNECT_SUBJECTS;
  const hasChoice = noSubject || selected.size > 0;

  function toggle(topic: TopicKey) {
    setNoSubject(false);
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(topic)) next.delete(topic);
      else if (next.size < MAX_CONNECT_SUBJECTS) next.add(topic);
      return next;
    });
  }

  function toggleNoSubject() {
    if (noSubject) {
      setNoSubject(false);
      return;
    }
    setNoSubject(true);
    setSelected(new Set());
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!hasChoice || sending) return;
    onSend(noSubject ? [] : cleanSelection(selected, offered));
  }

  function renderRow(topic: TopicKey) {
    const checked = selected.has(topic);
    return (
      <li key={topic}>
        <label className="flex min-h-11 cursor-pointer items-center gap-3 border-b border-border py-2 text-[17px]">
          <input
            type="checkbox"
            checked={checked}
            disabled={!checked && atLimit}
            onChange={() => toggle(topic)}
            className="size-5 shrink-0 accent-primary"
          />
          <span>{topicName(topic, locale)}</span>
        </label>
      </li>
    );
  }

  const heading =
    "mb-1 mt-4 border-s-[3px] ps-2.5 text-[12.5px] tracking-[0.08em] uppercase rtl:text-sm rtl:tracking-normal rtl:normal-case";

  const dialog = (
    <dialog
      ref={dialogRef}
      aria-labelledby={questionId}
      onCancel={(event) => {
        event.preventDefault();
        if (!sending) onCancel();
      }}
      onClick={(event) => {
        event.stopPropagation();
        // A click on the backdrop lands on the dialog element itself.
        if (event.target === dialogRef.current && !sending) onCancel();
      }}
      onKeyDown={(event) => event.stopPropagation()}
      className="m-auto w-[calc(100%-1.5rem)] max-w-[520px] border border-border bg-ivory p-0 text-foreground backdrop:bg-[#1b2430]/60"
    >
      <form
        onSubmit={submit}
        className="flex max-h-[calc(100dvh-1.5rem)] flex-col gap-3 p-5 sm:p-7"
      >
        <div>
          <h2 className="text-2xl font-semibold">{t("title")}</h2>
          <p id={questionId} className="mt-1 text-muted">
            {t("question", { name })}
          </p>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {offered.shared.length > 0 && (
            <>
              <h3 id={sharedId} className={`${heading} border-brass text-brass-deep`}>
                {t("sharedHeading")}
              </h3>
              <ul aria-labelledby={sharedId}>{offered.shared.map(renderRow)}</ul>
            </>
          )}
          {offered.others.length > 0 && (
            <>
              <h3 id={othersId} className={`${heading} border-border text-muted`}>
                {offered.shared.length > 0
                  ? t("othersHeading", { name })
                  : t("onlyHeading", { name })}
              </h3>
              <ul aria-labelledby={othersId}>{offered.others.map(renderRow)}</ul>
            </>
          )}

          <label className="mt-3 flex min-h-11 cursor-pointer items-center gap-3 border-y border-border py-2 text-[17px]">
            <input
              type="checkbox"
              checked={noSubject}
              onChange={toggleNoSubject}
              className="size-5 shrink-0 accent-primary"
            />
            <span>{t("noSubject")}</span>
          </label>

          <p id={hintId} className="mt-3 text-[15px] text-muted">
            {t("hint")}
          </p>
          {atLimit && (
            <p role="status" className="mt-2 text-[15px] text-muted">
              {t("limit")}
            </p>
          )}
          {stale && (
            <div className="mt-3">
              <ErrorNote size="xs">{t("stale", { name })}</ErrorNote>
            </div>
          )}
          {error && (
            <div className="mt-3">
              <ErrorNote size="xs">{error}</ErrorNote>
            </div>
          )}
        </div>

        <div className="flex gap-3">
          <button
            type="button"
            onClick={onCancel}
            disabled={sending}
            className="flex-1 rounded-sm border border-border px-4 py-2.5 text-base font-semibold hover:bg-foreground/5 disabled:opacity-50"
          >
            {tCommon("cancel")}
          </button>
          <button
            type="submit"
            disabled={!hasChoice || sending}
            aria-describedby={hintId}
            className="flex-[2] rounded-sm bg-primary px-4 py-2.5 text-base font-semibold text-primary-foreground disabled:opacity-40"
          >
            {t("send")}
          </button>
        </div>
      </form>
    </dialog>
  );

  return createPortal(dialog, document.body);
}
