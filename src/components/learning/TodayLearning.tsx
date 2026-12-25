import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { friendlyTimeZone } from "@/lib/learning-center/zone-name";
import { TodayHiddenBar, TodayPrefs } from "@/components/learning/TodayPrefs";
import { shownPrograms, type ProgramKey, type ProgramPrefs } from "@/lib/learning-center/programs";
import { toHebrewNumeral } from "@/lib/library/reference";
import type { ProgramLinks } from "@/lib/today-learning/links";
import {
  PROGRAM_STATUS,
  chabadDailyStudyUrl,
  chabadHayomYomUrl,
  type Named,
  type TodaySchedule,
} from "@/lib/today-learning/schedule";

type Props = { schedule: TodaySchedule; locale: string; changeHref: string; zone: string | null; links: ProgramLinks; prefs: ProgramPrefs; nav: { prev: string | null; next: string | null; today: string | null } };
type T = (key: string, values?: Record<string, string | number>) => string;

/** A Torah name is shown once, in Hebrew, in every language; the transliteration is kept for screen readers. */
function NameLine({ name, locale }: { name: Named; locale: string }) {
  if (locale === "he") return <span lang="he" className="font-semibold text-[#1b2430]">{name.hebrew}</span>;
  if (!name.hebrew) return <bdi className="font-semibold text-[#1b2430]">{name.latin}</bdi>;
  return (
    <>
      <span lang="he" dir="rtl" className="inline-block align-baseline font-serif text-[18px] font-semibold text-[#1b2430]">{name.hebrew}</span>
      <span className="sr-only"> {name.latin}</span>
    </>
  );
}

/** A 44px chevron button for the previous or next day; the chevron points the way the page reads (flipped in RTL). */
function DayStep({ href, label, dir }: { href: string | null; label: string; dir: "prev" | "next" }) {
  const icon = (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" className="rtl:-scale-x-100">
      <path d={dir === "prev" ? "M10 3 5 8l5 5" : "M6 3l5 5-5 5"} fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
  const base = "inline-flex h-11 w-11 items-center justify-center rounded-full";
  if (!href) return <span aria-hidden="true" className={`${base} text-[#c5cbd6]`}>{icon}</span>;
  return (
    <Link href={href} scroll={false} aria-label={label} title={label} className={`${base} text-[#1c4b8f] hover:bg-[#eef2f8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f]`}>{icon}</Link>
  );
}

/** Hebrew names of the programs, shown beside the label on the non-Hebrew sites (they are Torah terms, not translated copy). */
const HEBREW_LABEL: Partial<Record<ProgramKey, string>> = {
  chumash: "חומש", tehillimMonthly: "תהילים", tehillimWeekly: "תהילים", tanya: "תניא", hayomYom: "היום יום", rambam1: "פרק אחד",
  rambam3: "שלושה פרקים", seferHamitzvos: "ספר המצוות", dafYomi: "דף יומי", mishnahYomi: "משנה יומית",
  dafWeekly: "דף השבוע", yerushalmiYomi: "ירושלמי יומי", arukhHaShulchanYomi: "ערוך השולחן", nine29: "תנ״ך",
};

/** One assignment. The whole row is the link, so there is no separate "Open"; the chevron is only a hint. */
function Row({ label, hebrew, rtl, children, href, openLabel }: { /** The value is a Torah reference in Hebrew: lay it out as one right-to-left run. */ rtl?: boolean; label: string; hebrew?: string; children: React.ReactNode; href?: string | null; openLabel?: string }) {
  const body = (
    <>
      <span className="min-w-0 flex-1">
        <span className="block text-[13px] font-semibold text-[#7a5713]">
          {hebrew ? <><span className="sr-only">{label} </span><span lang="he" dir="rtl" className="font-serif text-[15px]">{hebrew}</span></> : label}
        </span>
        <span dir={rtl ? "rtl" : undefined} className={`block text-[17px] font-semibold leading-snug text-[#1b2430]${rtl ? " w-fit max-w-full" : ""}`}>{children}</span>
      </span>
      {href ? (
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" className="shrink-0 text-[#c48f2a] rtl:-scale-x-100"><path d="M6 3l5 5-5 5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
      ) : null}
    </>
  );
  const cls = "tl-row flex min-h-11 items-center gap-3 rounded-[10px] px-2 py-1.5 -mx-2 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#1c4b8f]";
  return href ? (
    <a href={href} target="_blank" rel="noopener noreferrer" className={cls}>{body}<span className="sr-only"> {openLabel} ↗</span></a>
  ) : (
    <div className={cls}>{body}</div>
  );
}

function Group({ title, children, wide }: { title: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <section className={`tl-col px-4 pb-3 pt-3 sm:px-[18px]${wide ? " tl-col-wide" : ""}`}>
      <h3 className="tl-rule mb-1.5 flex items-center gap-2.5 font-serif text-[16.5px] font-bold text-[#0e2445]">{title}</h3>
      <div className={wide ? "sm:grid sm:grid-cols-2 sm:gap-x-8 lg:grid-cols-3" : undefined}>{children}</div>
    </section>
  );
}

/** A Torah reference, the same way for every program: the Sefer or Masechta prominent, then each part of the place in it, muted, set off by commas. */
function Ref({ name, parts }: { name: React.ReactNode; parts: (string | null | false)[] }) {
  return (
    <>
      {name}
      {parts.filter(Boolean).map((p, i) => (
        <span key={i} lang="he" className="text-[#55657c]">, {p}</span>
      ))}
    </>
  );
}

/** A Hebrew name written out as the prominent part of a reference. */
const Main = ({ children }: { children: React.ReactNode }) => <span lang="he" className="font-semibold text-[#1b2430]">{children}</span>;

/** Numbers as the page's language writes them: Hebrew letters with geresh and gershayim on the Hebrew site (owner, 25 December), digits elsewhere. */
function makeNum(he: boolean) {
  const one = (n: number) => (he ? toHebrewNumeral(n) : String(n));
  /** "16-18" and "1-21, 22-33" keep their shape; every number inside is converted and every range uses an en dash. */
  const text = (s: string) => s.replace(/\d+/g, (d) => one(Number(d))).replace(/(?<=[^\s,])-(?=[^\s,])/g, "–");
  return { one, text };
}

/** Today's Learning for one civil date. The schedule is computed by the page (server side) and handed in as plain data. */
export default async function TodayLearning({ schedule: s, locale, changeHref, zone, links, prefs, nav }: Props) {
  const tx = (await getTranslations("TodayLearning")) as unknown as T;
  const tt = await getTranslations("Topics");
  const tLearn = await getTranslations("Learning");
  const he = locale === "he";
  // Torah references read in Hebrew (words and letters) whatever the page language.
  const rx = (await getTranslations({ locale: "he", namespace: "TodayLearning" })) as unknown as T;
  const rn = makeNum(true);
  const rt = await getTranslations({ locale: "he", namespace: "Topics" });
  const openLabel = tLearn("open");
  // Every assignment row has an Open link: the exact verified page when the Library has one, otherwise the publisher's Daily Study page for the day.
  const pub = chabadDailyStudyUrl(s.civil);

  const civilNoon = new Date(Date.UTC(s.civil.y, s.civil.m - 1, s.civil.d, 12));
  const dateText = new Intl.DateTimeFormat(locale, { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(civilNoon);
  const where = s.location === "israel" ? tLearn("locIsrael") : tLearn("locDiaspora");
  const sh = s.seferHamitzvos;
  const shown = shownPrograms(prefs, PROGRAM_STATUS);
  const show = (k: ProgramKey) => shown.has(k);
  const labels = {
    customize: tx("customize"), hint: tx("customizeHint"), restore: tx("restore"), hide: tx("hideToday"),
    show: tx("showToday"), done: tx("done"), hiddenBar: tx("hiddenBar"), saved: tx("prefsSaved"), failed: tx("prefsFailed"),
  };
  if (!prefs.visible) return <TodayHiddenBar initial={prefs} labels={labels} />;
  const choices: { key: ProgramKey; label: string }[] = [
    { key: "chumash", label: rt("chumash") }, { key: "tehillimMonthly", label: rx("tehillimMonthly") }, { key: "tehillimWeekly", label: rx("tehillimWeekly") },
    { key: "tanya", label: rt("tanya") }, { key: "hayomYom", label: rx("hayomYom") }, { key: "rambam1", label: rx("rambam1") },
    { key: "rambam3", label: rx("rambam3") }, { key: "seferHamitzvos", label: rx("seferHamitzvos") }, { key: "dafYomi", label: rt("dafYomi") },
    { key: "mishnahYomi", label: rx("mishnahYomi") }, { key: "dafWeekly", label: rx("dafWeekly") }, { key: "yerushalmiYomi", label: rx("yerushalmiYomi") },
    { key: "arukhHaShulchanYomi", label: rx("arukhHaShulchanYomi") }, { key: "nine29", label: rx("nine29") },
  ].filter((c) => PROGRAM_STATUS[c.key as ProgramKey] === "verified") as { key: ProgramKey; label: string }[];
  const anyShown = choices.some((c) => show(c.key));
  const showChitas = (["chumash", "tehillimMonthly", "tehillimWeekly", "tanya", "hayomYom"] as ProgramKey[]).some(show);
  const showRambam = (["rambam1", "rambam3", "seferHamitzvos"] as ProgramKey[]).some(show);
  const showTalmud = show("dafYomi") || show("mishnahYomi") || (show("dafWeekly") && !!s.dafWeekly) || (show("yerushalmiYomi") && !!s.yerushalmiYomi);
  const showMore = (show("arukhHaShulchanYomi") && !!s.arukhHaShulchanYomi) || (show("nine29") && !!s.nine29);

  const chapterText = (c: string) => (/^\d+$/.test(c) ? rx("chapterOne", { n: rn.text(c) }) : rx("chapterMany", { n: rn.text(c) }));
  const psalms = (r: TodaySchedule["tehillimMonthly"]) => {
    const text = r.fromVerse !== undefined && r.toVerse !== undefined
      ? rx("psalmVerses", { psalm: rn.one(r.from), from: rn.one(r.fromVerse), to: rn.one(r.toVerse) })
      : r.from === r.to ? rx("psalmOne", { n: rn.one(r.from) }) : rx("psalms", { from: rn.one(r.from), to: rn.one(r.to) });
    // "תהלים" is the Sefer; what follows it is the place.
    const at = text.indexOf(" ");
    return <><Main>{text.slice(0, at)}</Main> <span lang="he" className="text-[#55657c]">{text.slice(at + 1)}</span></>;
  };

  // Consecutive mitzvos of one kind read as one list; the publisher's order is kept.
  const sefer: ({ kind: "text"; text: string } | { kind: "positive" | "negative"; list: string })[] = [];
  for (const it of sh.items) {
    const last = sefer[sefer.length - 1];
    if (it.kind === "text") sefer.push(it);
    else if (last && last.kind === it.kind) last.list += `, ${rn.one(it.n)}`;
    else sefer.push({ kind: it.kind, list: rn.one(it.n) });
  }

  const hebrewLine = he ? s.hebrewDate.text.hebrew : locale === "en" ? s.hebrewDate.text.latin : `${s.hebrewDate.day} ${s.hebrewDate.month.latin} ${s.hebrewDate.year}`;
  const zoneName = zone ? friendlyTimeZone(zone) : null;
  return (
    <section aria-labelledby="today-h" className="rounded-2xl border border-t-[3px] border-[rgba(196,143,42,.42)] border-t-[#c48f2a] bg-white shadow-[0_6px_18px_rgba(14,36,69,.07)]">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5 sm:px-[18px]">
        <h2 id="today-h" className="font-serif text-[21px] font-bold leading-tight text-[#0e2445] sm:text-[22px]">{tx("title")}</h2>
        <p className="flex flex-col border-s-2 border-[#c48f2a] ps-3.5 leading-tight">
          <span className="flex flex-wrap items-baseline gap-x-2">
            {he ? null : <span lang="he" dir="rtl" className="font-serif text-[18px] font-bold text-[#7a5713]">{s.hebrewDate.text.hebrew}</span>}
            {he ? null : <span aria-hidden="true" className="text-[11px] text-[#c48f2a]">✦</span>}
            <span lang={he ? "he" : undefined} className={`font-serif font-semibold text-[#7a5713] ${he ? "text-[18px]" : "text-[15px]"}`}>{hebrewLine}</span>
          </span>
          <time dateTime={`${s.civil.y}-${String(s.civil.m).padStart(2, "0")}-${String(s.civil.d).padStart(2, "0")}`} className="mt-0.5 text-[13px] text-[#55657c]">{dateText}</time>
        </p>
        <span className="flex-1" />
        <nav aria-label={tx("dayNav")} className="flex items-center gap-x-0.5">
          <DayStep href={nav.prev} label={tx("prevDay")} dir="prev" />
          {nav.today ? (
            <Link href={nav.today} scroll={false} className="tl-today inline-flex min-h-11 items-center rounded-full px-4 text-[14px] font-semibold text-[#1c4b8f] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f]">{tx("backToToday")}</Link>
          ) : (
            <span aria-current="date" className="tl-today inline-flex min-h-11 items-center rounded-full px-4 text-[14px] font-semibold text-[#1c4b8f]">{tx("backToToday")}</span>
          )}
          <DayStep href={nav.next} label={tx("nextDay")} dir="next" />
        </nav>
        <TodayPrefs initial={prefs} programs={choices} labels={labels} />
      </div>

      <div className="tl-cols grid border-t border-[#e8dcc0] lg:grid-cols-3">
        {showChitas ? (
        <Group title={rt("chitas")}>
          {show("chumash") ? (<Row label={tt("chumash")} hebrew={he ? undefined : HEBREW_LABEL.chumash} rtl={!(s.chumash.yomTovToday || s.chumash.basis === "unverified")} href={pub} openLabel={openLabel}>
            {s.chumash.yomTovToday || s.chumash.basis === "unverified" ? (
              <span className="text-[#6b4c10]">{tx("yomTovChumash")}</span>
            ) : (
              <>
                <Ref name={<NameLine name={s.chumash.parsha} locale={locale} />} parts={[rx("portion", { n: rn.one(s.chumash.portion) })]} />
              </>
            )}
          </Row>) : null}
          {show("tehillimMonthly") ? (<Row label={tx("tehillimMonthly")} hebrew={he ? undefined : HEBREW_LABEL.tehillimMonthly} rtl href={links.tehillimMonthly ?? pub} openLabel={openLabel}>{psalms(s.tehillimMonthly)}</Row>) : null}
          {show("tehillimWeekly") ? <Row label={tx("tehillimWeekly")} hebrew={he ? undefined : HEBREW_LABEL.tehillimWeekly} rtl href={links.tehillimWeekly ?? pub} openLabel={openLabel}>{psalms(s.tehillimWeekly)}</Row> : null}
          {show("tanya") ? (<Row label={tt("tanya")} hebrew={he ? undefined : HEBREW_LABEL.tanya} rtl href={links.tanya ?? pub} openLabel={openLabel}>
            <Ref name={<NameLine name={s.tanya.book} locale={locale} />} parts={[s.tanya.chapter !== null && rx("chapterOne", { n: rn.one(s.tanya.chapter) })]} />
          </Row>) : null}
          {show("hayomYom") ? (
            <Row label={tx("hayomYom")} hebrew={he ? undefined : HEBREW_LABEL.hayomYom} rtl href={chabadHayomYomUrl(s.civil)} openLabel={openLabel}>
              <Main>{rn.one(s.hayomYom.day)} {s.hayomYom.month.hebrew}</Main>
            </Row>
          ) : null}
        </Group>
        ) : null}

        {showRambam ? (
        <Group title={rt("rambam")}>
          {show("rambam1") ? (<Row label={tx("rambam1Short")} hebrew={he ? undefined : HEBREW_LABEL.rambam1} rtl href={pub} openLabel={openLabel}>
            <Ref name={<NameLine name={s.rambam1.book} locale={locale} />} parts={[chapterText(s.rambam1.chapter)]} />
          </Row>) : null}
          {show("rambam3") ? (<Row label={tx("rambam3Short")} hebrew={he ? undefined : HEBREW_LABEL.rambam3} rtl href={pub} openLabel={openLabel}>
            {s.rambam3.map((r, i) => (
              <span key={i} className="block">
                <Ref name={<NameLine name={r.book} locale={locale} />} parts={[chapterText(r.chapter)]} />
              </span>
            ))}
          </Row>) : null}
          {show("seferHamitzvos") ? (<Row label={tx("seferHamitzvos")} hebrew={he ? undefined : HEBREW_LABEL.seferHamitzvos} rtl href={pub} openLabel={openLabel}>
            <span lang="he" className="block text-[#55657c]">{rx("dayOfCycle", { n: rn.one(sh.day) })}</span>
            {sefer.map((g, i) => (
              <span key={i} className="block">
                {g.kind === "text" ? <bdi>{g.text}</bdi> : <><Main>{rx(g.kind, { list: "" }).trim()}</Main> <span lang="he" className="text-[#55657c]">{g.list}</span></>}
              </span>
            ))}
          </Row>) : null}
        </Group>
        ) : null}

        {showTalmud ? (
        <Group title={rx("talmud")}>
          {show("dafYomi") ? (<Row label={tt("dafYomi")} hebrew={he ? undefined : HEBREW_LABEL.dafYomi} rtl href={links.dafYomi ?? s.dafYomi.url} openLabel={openLabel}>
            <Ref name={<NameLine name={s.dafYomi.tractate} locale={locale} />} parts={[`דף ${rn.one(s.dafYomi.daf)}`]} />
          </Row>) : null}
          {show("mishnahYomi") ? (<Row label={tx("mishnahYomi")} hebrew={he ? undefined : HEBREW_LABEL.mishnahYomi} rtl href={links.mishnahYomi ?? s.mishnahYomiUrl} openLabel={openLabel}>
            {s.mishnahYomi.map((m, i) => (
              <span key={i} className="block">
                <Ref name={<NameLine name={m.tractate} locale={locale} />} parts={[`פרק ${rn.one(m.chapter)}`, `משנה ${rn.one(m.mishnah)}`]} />
              </span>
            ))}
          </Row>) : null}
          {show("dafWeekly") && s.dafWeekly ? (<Row label={tx("dafWeekly")} hebrew={he ? undefined : HEBREW_LABEL.dafWeekly} rtl href={s.dafWeekly.url} openLabel={openLabel}>
            <Ref name={<NameLine name={s.dafWeekly.tractate} locale={locale} />} parts={[`דף ${rn.one(s.dafWeekly.daf)}`]} />
          </Row>) : null}
          {show("yerushalmiYomi") && s.yerushalmiYomi ? (<Row label={tx("yerushalmiYomi")} hebrew={he ? undefined : HEBREW_LABEL.yerushalmiYomi} rtl href={s.yerushalmiYomi.url} openLabel={openLabel}>
            <Ref name={<NameLine name={s.yerushalmiYomi.tractate} locale={locale} />} parts={[`דף ${rn.one(s.yerushalmiYomi.daf)}`]} />
          </Row>) : null}
        </Group>
        ) : null}

        {showMore ? (
        <Group title={rx("moreTitle")} wide>
          {show("arukhHaShulchanYomi") && s.arukhHaShulchanYomi ? (<Row label={tx("arukhHaShulchanYomi")} hebrew={he ? undefined : HEBREW_LABEL.arukhHaShulchanYomi} rtl href={s.arukhHaShulchanYomi.url} openLabel={openLabel}>
            <Ref name={<NameLine name={s.arukhHaShulchanYomi.section} locale={locale} />} parts={[rn.text(s.arukhHaShulchanYomi.ref.replaceAll("-", "–"))]} />
          </Row>) : null}
          {show("nine29") && s.nine29 ? (<Row label={tx("nine29")} hebrew={he ? undefined : HEBREW_LABEL.nine29} rtl href={s.nine29.url} openLabel={openLabel}>
            <Ref name={<NameLine name={s.nine29.book} locale={locale} />} parts={[rx("chapterOne", { n: rn.one(s.nine29.chapter) })]} />
          </Row>) : null}
        </Group>
        ) : null}
      </div>
      {anyShown ? null : <p className="px-4 py-3 text-[14.5px] text-[#55657c]">{tx("noneSelected")}</p>}
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 border-t border-[#e8dcc0] px-4 py-1 text-[12.5px] text-[#55657c] sm:px-[18px]">
        <p>
          {where}
          {zoneName ? <><span aria-hidden="true"> · </span><bdi>{zoneName}</bdi></> : null}
          <span aria-hidden="true"> · </span>
          <Link href={changeHref} className="inline-flex min-h-11 items-center font-semibold text-[#1c4b8f] underline underline-offset-2">{tLearn("tabSettings")}</Link>
        </p>
        <p className="opacity-80"><span aria-hidden="true">🔒 </span>{tx("privateShort")}</p>
      </div>
    </section>
  );
}
