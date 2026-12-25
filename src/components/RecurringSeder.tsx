"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { createClient } from "@/lib/supabase/client";
import ErrorNote from "@/components/ErrorNote";
import SessionShareCalendar from "@/components/SessionShareCalendar";
import { useBrowserTimeZone } from "@/lib/browser-time-zone";
import { localShiftFor, occurrences, type SederSeries } from "@/lib/recurring-seder";
import { localInputMax, localInputMin } from "@/lib/schedule-time";

export interface SederSeriesRow {
  id: string;
  zone: string;
  weekday: number;
  start_local: string; // "HH:mm:ss"
  minutes: number;
  starts_on: string;
  paused_until: string | null;
}
export interface SederExceptionRow {
  local_date: string;
  kind: "skip" | "move";
  moved_start_at: string | null;
}

/** A time one member suggested. Nothing changes until the other accepts it (migration 0079). */
export interface SederSuggestionRow {
  id: string;
  suggested_by: string;
  /** null: the weekly time itself; otherwise that one week. */
  local_date: string | null;
  zone: string | null;
  weekday: number | null;
  start_local: string | null;
  minutes: number | null;
  starts_on: string | null;
  /** One week only; null means back to the usual time. */
  moved_start_at: string | null;
}

const ymdIn = (d: Date, zone: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);

/**
 * The connection's weekly seder: one regular time, repeating. Either member
 * can skip a week, pause it or end it. A new or different time is a suggestion
 * that the other member accepts or turns down; until then the agreed time stays.
 * The database enforces who may do what (migrations 0063 and 0079); this only asks.
 * Times are shown in the viewer's own zone; the series itself is anchored
 * to the zone it was created in, so a clock change in either zone shows up
 * as a one-hour difference for the week it happens.
 */
export default function RecurringSeder({
  connectRequestId,
  series,
  exceptions,
  suggestions,
  currentUserId,
  otherUserName,
}: {
  connectRequestId: string;
  series: SederSeriesRow | null;
  exceptions: SederExceptionRow[];
  /** null before migration 0079: the database then saves a change at once, and the buttons say so. */
  suggestions: SederSuggestionRow[] | null;
  currentUserId: string;
  otherUserName: string;
}) {
  const t = useTranslations("Schedule");
  const tc = useTranslations("Common");
  const locale = useLocale();
  const router = useRouter();
  const browserZone = useBrowserTimeZone();
  const [now] = useState(() => new Date());

  const [editing, setEditing] = useState(false);
  const [weekday, setWeekday] = useState(series?.weekday ?? 1);
  const [time, setTime] = useState(series?.start_local.slice(0, 5) ?? "20:00");
  const [minutes, setMinutes] = useState(series?.minutes ?? 60);
  const [moving, setMoving] = useState<string | null>(null);
  const [moveTo, setMoveTo] = useState("");
  const [pauseUntil, setPauseUntil] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const zone = browserZone ?? series?.zone ?? "UTC";
  const dayName = (w: number) =>
    new Intl.DateTimeFormat(locale, { weekday: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2024, 0, 7 + w)));
  const when = (iso: string) =>
    new Intl.DateTimeFormat(locale, {
      timeZone: zone, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
    }).format(new Date(iso));

  /** The weekly day and time as the viewer meets it, in their own zone. */
  const weekly = (iso: string) =>
    new Intl.DateTimeFormat(locale, { timeZone: zone, weekday: "long", hour: "numeric", minute: "2-digit" }).format(new Date(iso));

  const byAgreement = suggestions !== null;
  const weeklySuggestion = suggestions?.find((s) => s.local_date === null) ?? null;

  function openForm(from: { weekday: number | null; start_local: string | null; minutes: number | null }) {
    setWeekday(from.weekday ?? 1);
    setTime(from.start_local?.slice(0, 5) ?? "20:00");
    setMinutes(from.minutes ?? 60);
    setEditing(true);
  }

  async function answer(id: string, accept: boolean) {
    setBusy(true);
    setFailed(false);
    const { error } = await createClient().rpc("recurring_seder_answer", { p_suggestion: id, p_accept: accept });
    setBusy(false);
    // Already answered, replaced or withdrawn: not a failure, the page just needs to catch up.
    if (error && error.code !== "P0002") setFailed(true);
    else router.refresh();
  }

  async function call(fn: string, args: Record<string, unknown>) {
    setBusy(true);
    setFailed(false);
    const { error } = await createClient().rpc(fn, args);
    setBusy(false);
    if (error) {
      setFailed(true);
      return false;
    }
    router.refresh();
    return true;
  }

  // The form's time is in the zone the seder, or the suggestion being answered, is kept in.
  const formZone = series?.zone ?? weeklySuggestion?.zone ?? zone;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const ok = await call("recurring_seder_save", {
      p_request: connectRequestId,
      p_zone: formZone,
      p_weekday: weekday,
      p_start_local: time,
      p_minutes: minutes,
      p_starts_on: ymdIn(new Date(), formZone),
    });
    if (ok) setEditing(false);
  }

  const inputCls =
    "rounded-lg border border-border bg-transparent px-2.5 py-1.5 text-sm focus:border-primary focus:ring-2 focus:ring-primary/30 focus:outline-none";
  const quietBtn = "w-fit rounded-sm py-1 text-[13.5px] text-muted underline-offset-4 hover:underline disabled:opacity-50";
  const linkBtn = "text-xs text-primary underline disabled:opacity-50";

  const form = (
    <form onSubmit={save} className="flex flex-col items-start gap-2 py-2">
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-xs">
          {t("recurringWeekday")}
          <select value={weekday} onChange={(e) => setWeekday(Number(e.target.value))} className={inputCls}>
            {[0, 1, 2, 3, 4, 5, 6].map((w) => (
              <option key={w} value={w}>{dayName(w)}</option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs">
          {t("recurringTime")}
          <input type="time" required value={time} onChange={(e) => setTime(e.target.value)} className={inputCls} />
        </label>
        <label className="flex flex-col gap-1 text-xs">
          {t("recurringLength")}
          <input
            type="number" required min={15} max={240} step={5} value={minutes}
            onChange={(e) => setMinutes(Number(e.target.value))} className={`${inputCls} w-24`}
          />
        </label>
      </div>
      <div className="flex items-center gap-3">
        <button type="submit" disabled={busy} className="min-h-11 rounded-lg bg-primary px-4 py-1.5 text-[13.5px] font-medium text-primary-foreground disabled:opacity-50">
          {byAgreement ? t("proposeSubmit") : t("recurringSave")}
        </button>
        {(series || weeklySuggestion) && (
          <button type="button" onClick={() => setEditing(false)} className={linkBtn}>{tc("cancel")}</button>
        )}
      </div>
    </form>
  );

  /** One open suggestion: the time, whose turn it is, and what this member can do about it. */
  const suggestionRow = (s: SederSuggestionRow, label: string, startUtc: string | undefined, onOther: () => void) => {
    const mine = s.suggested_by === currentUserId;
    // Nobody can agree to a time the page cannot show, or to one that has passed.
    const passed = !startUtc || (s.local_date !== null && new Date(startUtc) <= now);
    return (
      <div className="my-1 flex flex-col gap-1.5 border-s-2 border-brass ps-3">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span className="text-[14px] font-medium">{label}</span>
          <span className={`text-[13.5px] ${mine ? "text-muted" : "text-brass-deep"}`}>
            {mine ? t("statusWaiting", { name: otherUserName }) : t("statusYourTurn")}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {mine ? (
            <button type="button" disabled={busy} className={quietBtn} onClick={() => answer(s.id, false)}>
              {t("withdraw")}
            </button>
          ) : (
            <>
              <button type="button" disabled={busy || passed} onClick={() => answer(s.id, true)}
                className="min-h-11 rounded-sm bg-primary px-3 py-1 text-[13.5px] font-semibold text-primary-foreground disabled:opacity-50">
                {t("confirm")}
              </button>
              <button type="button" disabled={busy} onClick={onOther}
                className="rounded-sm border border-border px-3 py-1 text-[13.5px] font-medium hover:bg-foreground/5 disabled:opacity-50">
                {t("suggestDifferentTime")}
              </button>
              <button type="button" disabled={busy} className={`${quietBtn} px-2`} onClick={() => answer(s.id, false)}>
                {t("cancel")}
              </button>
            </>
          )}
        </div>
      </div>
    );
  };

  let weeklyRow: React.ReactNode = null;
  if (weeklySuggestion && !editing) {
    const g = weeklySuggestion;
    const next = occurrences(
      { zone: g.zone!, weekday: g.weekday!, startLocal: g.start_local!.slice(0, 5), minutes: g.minutes!, startsOn: g.starts_on! },
      ymdIn(now, g.zone!), 1,
    )[0];
    // Another zone can look the same today and differ after a clock change, so a change of zone is always said.
    const zoneNote = g.zone !== (series?.zone ?? zone) ? ` · ${g.zone!.replaceAll("_", " ")}` : "";
    weeklyRow = suggestionRow(g, `${next ? weekly(next.startUtc) : ""} · ${g.minutes} ${t("recurringMinutes")}${zoneNote}`, next?.startUtc, () => openForm(g));
  }

  let body: React.ReactNode;
  if (!series && weeklyRow) {
    body = weeklyRow;
  } else if (!series || editing) {
    body = (
      <>
        {!series && <p className="py-1 text-[13.5px] text-muted">{t("recurringIntro")}</p>}
        {form}
      </>
    );
  } else {
    const skips = new Set(exceptions.filter((x) => x.kind === "skip").map((x) => x.local_date));
    const moved: Record<string, string> = {};
    // A skipped week keeps the time it was moved to, so it shows (and restores to) that time.
    for (const x of exceptions) if (x.moved_start_at) moved[x.local_date] = x.moved_start_at;
    const base: SederSeries = {
      zone: series.zone, weekday: series.weekday, startLocal: series.start_local.slice(0, 5),
      minutes: series.minutes, startsOn: series.starts_on, pausedUntil: series.paused_until, moved,
    };
    const todayLocal = ymdIn(now, series.zone);
    const list = occurrences(base, todayLocal, 5);
    const first = list[0];
    // A suggestion about a later week is listed too, so there is always somewhere to answer it.
    for (const s of suggestions ?? []) {
      if (!s.local_date || s.local_date < todayLocal || list.some((o) => o.localDate === s.local_date)) continue;
      const o = occurrences({ ...base, pausedUntil: null }, s.local_date, 1)[0];
      if (o?.localDate === s.local_date) list.push(o);
    }
    list.sort((a, b) => a.localDate.localeCompare(b.localDate));
    const usual = occurrences({ ...base, moved: undefined }, todayLocal, 1)[0];
    const paused = series.paused_until && series.paused_until > todayLocal;

    body = (
      <>
        <p className="py-1 text-[14px]">
          {usual ? weekly(usual.startUtc) : dayName(series.weekday)} · {series.minutes} {t("recurringMinutes")}
        </p>
        <SessionShareCalendar
          fileName="chavrusa-weekly-seder"
          slots={list
            .filter((o) => !skips.has(o.localDate) && new Date(o.endUtc) > now)
            .map((o) => ({ uid: `seder-${series.id}-${o.localDate}`, startUtc: o.startUtc, endUtc: o.endUtc }))}
        />
        {weeklyRow}
        {paused && (
          <p className="text-[13px] text-muted">{t("recurringPausedUntil", { date: series.paused_until ?? "" })}</p>
        )}
        <ul className="flex flex-col">
          {list.map((o) => {
            const isSkipped = skips.has(o.localDate);
            const open = suggestions?.find((s) => s.local_date === o.localDate) ?? null;
            const openAt = open && (open.moved_start_at ?? occurrences({ ...base, moved: undefined }, o.localDate, 1)[0]?.startUtc);
            const toggleMove = () => { setMoving(moving === o.localDate ? null : o.localDate); setMoveTo(""); };
            const shift = first ? localShiftFor(o, first, zone) : 0;
            return (
              <li key={o.localDate} className="flex flex-col gap-1 border-b border-border py-2">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className={`text-[14px] ${isSkipped ? "text-muted line-through" : ""}`}>{when(o.startUtc)}</span>
                  {isSkipped && <span className="text-xs text-muted">{t("recurringSkipped")}</span>}
                  {o.status === "moved" && !isSkipped && <span className="text-xs text-brass-deep">{t("recurringMoved")}</span>}
                  {shift !== 0 && !isSkipped && <span className="text-xs text-muted">{t("recurringShifted")}</span>}
                </div>
                {open && suggestionRow(open, openAt ? when(openAt) : "", openAt ?? undefined, toggleMove)}
                <div className="flex flex-wrap items-center gap-3">
                  {isSkipped ? (
                    <button type="button" disabled={busy} className={linkBtn}
                      onClick={() => call("recurring_seder_exception", { p_series: series.id, p_local_date: o.localDate, p_kind: "clear" })}>
                      {t("recurringRestore")}
                    </button>
                  ) : (
                    <>
                      <button type="button" disabled={busy} className={linkBtn}
                        onClick={() => call("recurring_seder_exception", { p_series: series.id, p_local_date: o.localDate, p_kind: "skip" })}>
                        {t("recurringSkip")}
                      </button>
                      {!open && (
                        <button type="button" disabled={busy} className={linkBtn} onClick={toggleMove}>
                          {byAgreement ? t("suggestDifferentTime") : t("recurringMove")}
                        </button>
                      )}
                      {o.status === "moved" && !open && (
                        <button type="button" disabled={busy} className={linkBtn}
                          onClick={() => call("recurring_seder_exception", { p_series: series.id, p_local_date: o.localDate, p_kind: "clear" })}>
                          {t("recurringRestore")}
                        </button>
                      )}
                    </>
                  )}
                </div>
                {moving === o.localDate && (
                  <form
                    className="flex flex-wrap items-end gap-2"
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const at = new Date(moveTo);
                      if (Number.isNaN(at.getTime())) return;
                      if (await call("recurring_seder_exception", {
                        p_series: series.id, p_local_date: o.localDate, p_kind: "move", p_moved: at.toISOString(),
                      })) setMoving(null);
                    }}
                  >
                    <label className="flex flex-col gap-1 text-xs">
                      {t("dateTimeLabel")}
                      <input type="datetime-local" required value={moveTo} min={localInputMin(now)} max={localInputMax(now)}
                        onChange={(e) => setMoveTo(e.target.value)} className={inputCls} />
                    </label>
                    <button type="submit" disabled={busy || !moveTo} className={linkBtn}>
                      {byAgreement ? t("proposeSubmit") : t("recurringMove")}
                    </button>
                  </form>
                )}
              </li>
            );
          })}
        </ul>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-2">
          {!weeklySuggestion && (
            <button type="button" className={linkBtn} onClick={() => openForm(series)}>{t("recurringChange")}</button>
          )}
          {series.paused_until ? (
            <button type="button" disabled={busy} className={linkBtn}
              onClick={() => call("recurring_seder_pause", { p_series: series.id, p_until: null })}>
              {t("recurringResume")}
            </button>
          ) : (
            <span className="flex items-center gap-2">
              <input type="date" aria-label={t("recurringPause")} value={pauseUntil} min={ymdIn(new Date(now.getTime() + 86_400_000), zone)}
                onChange={(e) => setPauseUntil(e.target.value)} className={`${inputCls} py-1 text-xs`} />
              <button type="button" disabled={busy || !pauseUntil} className={linkBtn}
                onClick={() => call("recurring_seder_pause", { p_series: series.id, p_until: pauseUntil })}>
                {t("recurringPause")}
              </button>
            </span>
          )}
          <button type="button" disabled={busy} className="text-xs text-muted underline disabled:opacity-50"
            onClick={() => call("recurring_seder_end", { p_series: series.id })}>
            {t("recurringEnd")}
          </button>
        </div>
      </>
    );
  }

  return (
    <section className="flex flex-col gap-1">
      <div className="flex items-baseline gap-2.5 border-t-2 border-brass pt-3">
        <h2 className="text-[17px] font-semibold">{t("recurringTitle")}</h2>
      </div>
      {body}
      {failed && (
        <ErrorNote size="xs">
          <span role="alert">{t("recurringFailed")}</span>
        </ErrorNote>
      )}
    </section>
  );
}
