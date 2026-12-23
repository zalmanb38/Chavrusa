"use client";

import { useLocale, useTranslations } from "next-intl";
import {
  frequencyMessageKey,
  levelMessageKey,
  timeOfDayMessageKey,
  type Frequency,
  type Level,
  type TimeOfDay,
} from "@/lib/profile-options";
import { topicLabels, topicNameHe } from "@/lib/topic-names";
import {
  FIT_DIMENSIONS,
  type FitCell,
  type FitValue,
} from "@/lib/suggestions";

const dimensionLabelKey: Record<(typeof FIT_DIMENSIONS)[number], string> = {
  subject: "dimSubject",
  level: "dimLevel",
  when: "dimWhen",
  language: "dimLanguage",
  place: "dimPlace",
};

/**
 * The columns the strip draws.
 *
 * Level is scored and still shown in the fuller view, but it is not a
 * column: most people leave it blank, so on a row of five it was most
 * often an empty box taking a fifth of the width — and an empty box is
 * read as a missing answer rather than as "they didn't say".
 */
const STRIP_DIMENSIONS = FIT_DIMENSIONS.filter(
  (dimension) => dimension !== "level",
);

/**
 * Why these two line up, as a table rather than a sentence.
 *
 * Four columns, always the same four in the same order, so a reader
 * learns the shape once and then reads down it. A column the two have in
 * common is a tinted block under a gold rule; one they do not is left
 * plain and grey.
 *
 * The blocks are the whole signal: no label above them saying how many
 * are filled, and no marks to decode. Three tinted boxes out of four is
 * already a count, and it is one the reader takes in without reading.
 */
export default function FitStrip({
  cells,
  leadTopic,
  compact = false,
}: {
  cells: FitCell[];
  /** The subject whose section this row is in; shown first. */
  leadTopic?: string;
  /**
   * Three suggestions across instead of one, so the four columns become
   * four items on a wrapping line. The signal is unchanged — a gold rule
   * over what the two of you share, a grey one over what you don't, and
   * the count still readable without reading the values — but a column
   * the two have nothing in common in now shrinks to its label and a
   * dash instead of holding a quarter of the width open.
   */
  compact?: boolean;
}) {
  const t = useTranslations("Suggested");
  const tProfile = useTranslations("Profile");
  const tLanguages = useTranslations("Languages");
  const locale = useLocale();

  const formatValue = (value: FitValue): string => {
    switch (value.kind) {
      case "topic":
        return topicLabels([value.topic], "", locale)[0] ?? topicNameHe(value.topic);
      case "topicOther":
        return value.text || topicNameHe("other");
      case "level":
        return tProfile(levelMessageKey[value.level as Level]);
      case "frequency":
        return tProfile(frequencyMessageKey[value.frequency as Frequency]);
      case "timeOfDay":
        return tProfile(timeOfDayMessageKey[value.timeOfDay as TimeOfDay]);
      case "sessionLength":
        return tProfile("sessionLengthValue", { minutes: value.minutes });
      case "place":
        return value.text;
      case "remote":
        return t("placeRemote");
      default:
        return "";
    }
  };

  /**
   * The language cell says two different things — what the two of them
   * would talk in, and what the text itself is in — so it is built rather
   * than joined. Running "Speaks English · Speaks Hebrew · Studies in…"
   * through the generic path made the widest column on the page out of
   * the least surprising fact on it.
   */
  const formatLanguageCell = (values: FitValue[]): string => {
    const spoken = values
      .filter((v) => v.kind === "language")
      .map((v) => tLanguages((v as { code: string }).code));
    const text = values
      .filter((v) => v.kind === "studyLanguage")
      .map((v) => tLanguages((v as { code: string }).code));
    const parts: string[] = [];
    if (spoken.length > 0) {
      parts.push(tProfile("speaksValue", { languages: spoken.join(", ") }));
    }
    if (text.length > 0) {
      parts.push(tProfile("studiesInValue", { languages: text.join(", ") }));
    }
    return parts.join(" · ");
  };

  const byDimension = new Map(cells.map((cell) => [cell.dimension, cell]));

  if (compact) {
    const shared = (dimension: (typeof FIT_DIMENSIONS)[number]) => {
      const cell = byDimension.get(dimension);
      return cell?.shared ? cell.values : [];
    };
    const subjects = [...shared("subject")]
      .sort((a, b) => Number(b.kind === "topic" && b.topic === leadTopic) - Number(a.kind === "topic" && a.topic === leadTopic))
      .map(formatValue);
    const languages = (kind: "language" | "studyLanguage") =>
      shared("language").filter((v) => v.kind === kind).map((v) => tLanguages((v as { code: string }).code)).join(", ");
    const rows = [
      { label: t("dimSubject"), value: subjects.join(", ") },
      { label: t("dimWhen"), value: shared("when").map(formatValue).join(" · ") },
      { label: tProfile("languagesShort"), value: languages("language") },
      { label: tProfile("studyLanguages"), value: languages("studyLanguage") },
      // The town is already beside the name; only "remote" adds something here.
      { label: t("dimPlace"), value: shared("place").some((v) => v.kind === "remote") ? t("placeRemote") : "" },
    ].filter((row) => row.value);
    // Every row here already passed the "shared" test above, so the
    // whole box is the answer to "why this fits" — framed as one, rather
    // than left to read as a plain fact sheet.
    return (
      <dl className="flex flex-col gap-1 border-s-2 border-brass bg-brass-tint/20 px-3 py-2">
        {rows.map((row) => (
          <div key={row.label} className="flex flex-wrap items-baseline gap-x-2">
            <dt className="text-[12px] tracking-[0.12em] text-brass-deep uppercase">{row.label}</dt>
            <dd className="text-[14px] leading-snug font-medium">{row.value}</dd>
          </div>
        ))}
      </dl>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <dl
        className={
          compact
            ? "flex flex-wrap gap-x-2 gap-y-1.5"
            : "grid grid-cols-2 gap-x-3 gap-y-2 sm:grid-cols-4"
        }
      >
        {STRIP_DIMENSIONS.map((dimension) => {
          const cell = byDimension.get(dimension);
          const shared = Boolean(cell?.shared && cell.values.length > 0);
          const text = !shared
            ? "—"
            : dimension === "language"
              ? formatLanguageCell(cell!.values)
              : dimension === "subject"
                ? // The section's own subject leads, then the rest. Under
                  // a "Gemara" heading, a cell starting "Chumash" reads
                  // like the wrong row. A subject already carries a
                  // middot between its two names, so these are joined
                  // with a comma rather than a second one.
                  [...cell!.values]
                    .sort(
                      (a, b) =>
                        Number(b.kind === "topic" && b.topic === leadTopic) -
                        Number(a.kind === "topic" && a.topic === leadTopic),
                    )
                    .map(formatValue)
                    .join(", ")
                : cell!.values.map(formatValue).join(" · ");
          return (
            <div
              key={dimension}
              className={`flex flex-col gap-0.5 border-t-2 ${
                compact ? "px-1.5 pt-1 pb-1.5" : "px-2 pt-1.5 pb-2"
              } ${
                shared
                  ? "border-brass bg-neutral-100"
                  : "border-neutral-300 bg-transparent"
              }`}
            >
              <dt className="text-[13px] tracking-[0.14em] text-muted uppercase">
                {t(dimensionLabelKey[dimension])}
              </dt>
              <dd
                className={`${compact ? "text-[13px]" : "text-[13.5px]"} leading-snug ${
                  shared ? "font-medium text-foreground" : "text-neutral-400"
                }`}
              >
                {text}
                {!shared && (
                  <span className="sr-only">{t("notShared")}</span>
                )}
              </dd>
            </div>
          );
        })}
      </dl>
    </div>
  );
}
