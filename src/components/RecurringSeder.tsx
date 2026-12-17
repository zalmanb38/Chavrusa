"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { createClient } from "@/lib/supabase/client";
import ErrorNote from "@/components/ErrorNote";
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

const ymdIn = (d: Date, zone: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);

/**
 * The connection's weekly seder: one regular time, repeating. Anyone in the
 * connection can set it, skip or move a single week, pause it, or end it.
 * The database enforces who may do what (migration 0063); this only asks.
 * Times are shown in the viewer's own zone; the series itself is anchored
 * to the zone it was created in, so a clock change in either zone shows up
 * as a one-hour difference for the week it happens.
 */
export default function RecurringSeder({
  connectRequestId,
  series,
  exceptions,
}: {
  connectRequestId: string;
  series: SederSeriesRow | null;
  exceptions: SederExceptionRow[];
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

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const ok = await call("recurring_seder_save", {
      p_request: connectRequestId,
      p_zone: series?.zone ?? zone,
      p_weekday: weekday,
      p_start_local: time,
      p_minutes: minutes,
      p_starts_on: ymdIn(now, series?.zone ?? zone),
    });
    if (ok) setEditing(false);
  }

  const inputCls =
    "rounded-lg border border-border bg-transparent px-2.5 py-1.5 text-sm focus:border-primary focus:ring-2 focus:ring-primary/30 focus:outline-none";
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
        <button type="submit" disabled={busy} className="rounded-lg bg-primary px-3.5 py-1.5 text-xs font-medium text-white disabled:opacity-50">
          {t("recurringSave")}
        </button>
        {series && (
          <button type="button" onClick={() => setEditing(false)} className={linkBtn}>{tc("cancel")}</button>
        )}
      </div>
    </form>
  );

  let body: React.ReactNode;
  if (!series || editing) {
    body = (
      <>
        {!series && <p className="py-1 text-[13.5px] text-muted">{t("recurringIntro")}</p>}
        {form}
      </>
    );
  } else {
    const skips = new Set(exceptions.filter((x) => x.kind === "skip").map((x) => x.local_date));
    const moved: Record<string, string> = {};
    for (const x of exceptions) if (x.kind === "move" && x.moved_start_at) moved[x.local_date] = x.moved_start_at;
    const base: SederSeries = {
      zone: series.zone, weekday: series.weekday, startLocal: series.start_local.slice(0, 5),
      minutes: series.minutes, startsOn: series.starts_on, pausedUntil: series.paused_until, moved,
    };
    const todayLocal = ymdIn(now, series.zone);
    const list = occurrences(base, todayLocal, 5);
    const first = list[0];
    const paused = series.paused_until && series.paused_until > todayLocal;

    body = (
      <>
        <p className="py-1 text-[14px]">
          {dayName(series.weekday)} · {when(first?.startUtc ?? now.toISOString()).split(", ").pop()} · {series.minutes} {t("recurringMinutes")}
        </p>
        {paused && (
          <p className="text-[13px] text-muted">{t("recurringPausedUntil", { date: series.paused_until ?? "" })}</p>
        )}
        <ul className="flex flex-col">
          {list.map((o) => {
            const isSkipped = skips.has(o.localDate);
            const shift = first ? localShiftFor(o, first, zone) : 0;
            return (
              <li key={o.localDate} className="flex flex-col gap-1 border-b border-border py-2">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className={`text-[14px] ${isSkipped ? "text-muted line-through" : ""}`}>{when(o.startUtc)}</span>
                  {isSkipped && <span className="text-xs text-muted">{t("recurringSkipped")}</span>}
                  {o.status === "moved" && !isSkipped && <span className="text-xs text-brass-deep">{t("recurringMoved")}</span>}
                  {shift !== 0 && !isSkipped && <span className="text-xs text-muted">{t("recurringShifted")}</span>}
                </div>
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
                      <button type="button" disabled={busy} className={linkBtn}
                        onClick={() => { setMoving(moving === o.localDate ? null : o.localDate); setMoveTo(""); }}>
                        {t("recurringMove")}
                      </button>
                      {o.status === "moved" && (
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
                    <button type="submit" disabled={busy || !moveTo} className={linkBtn}>{t("recurringMove")}</button>
                  </form>
                )}
              </li>
            );
          })}
        </ul>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-2">
          <button type="button" className={linkBtn} onClick={() => setEditing(true)}>{t("recurringChange")}</button>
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
