import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { calendarProvider } from "@/lib/today-learning/provider";
import type { ProgramLinks } from "@/lib/today-learning/links";
import {
  PROGRAM_STATUS,
  chabadDailyStudyUrl,
  type Named,
  type TodaySchedule,
} from "@/lib/today-learning/schedule";

type Props = { schedule: TodaySchedule; locale: string; changeHref: string; links: ProgramLinks };
type T = (key: string, values?: Record<string, string | number>) => string;

/** A name in the page's language: Hebrew alone on the Hebrew site, otherwise the transliteration with the Hebrew beside it. */
function NameLine({ name, locale }: { name: Named; locale: string }) {
  if (locale === "he") return <span lang="he" className="font-semibold text-[#1b2430]">{name.hebrew}</span>;
  return (
    <>
      <bdi className="font-semibold text-[#1b2430]">{name.latin}</bdi>
      {name.hebrew ? <span lang="he" dir="rtl" className="ml-3 inline-block align-baseline font-serif text-[15px] text-[#55657c]">{name.hebrew}</span> : null}
    </>
  );
}

const OPEN_CLASS = "inline-flex min-h-11 items-center text-[14.5px] font-semibold text-[#1c4b8f] underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f]";

function Row({ label, children, href, openLabel }: { label: string; children: React.ReactNode; href?: string | null; openLabel?: string }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 border-t border-[#e1e5ec] py-1 first:border-t-0 sm:py-1.5">
      <div className="min-w-0 flex-1">
        <dt className="text-[12.5px] font-semibold uppercase tracking-[0.06em] text-[#7a5713]">{label}</dt>
        <dd className="text-[15px] leading-snug text-[#1b2430]">{children}</dd>
      </div>
      {href && openLabel ? (
        <a href={href} target="_blank" rel="noopener noreferrer" className={OPEN_CLASS}>{openLabel}<span className="sr-only"> ↗</span></a>
      ) : null}
    </div>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-[#e1e5ec] bg-white px-3.5 pb-0.5 pt-2">
      <h3 className="font-serif text-[18px] font-bold text-[#0e2445]">{title}</h3>
      <dl className="mt-0.5">{children}</dl>
    </section>
  );
}

/** Numbers as the page's language writes them: Hebrew letters on the Hebrew site (no geresh marks, as Chabad.org prints references), digits elsewhere. */
function makeNum(he: boolean) {
  const one = (n: number) => (he ? calendarProvider.numerals(n) : String(n));
  /** "16-18" and "1-21, 22-33" keep their shape; every number inside is converted and every range uses an en dash. */
  const text = (s: string) => s.replace(/\d+/g, (d) => one(Number(d))).replace(/(?<=[^\s,])-(?=[^\s,])/g, "–");
  return { one, text };
}

/** Today's Learning for one civil date. The schedule is computed by the page (server side) and handed in as plain data. */
export default async function TodayLearning({ schedule: s, locale, changeHref, links }: Props) {
  const tx = (await getTranslations("TodayLearning")) as unknown as T;
  const tt = await getTranslations("Topics");
  const tLearn = await getTranslations("Learning");
  const he = locale === "he";
  const n = makeNum(he);
  const openLabel = tLearn("open");
  // Every assignment row has an Open link: the exact verified page when the Library has one, otherwise the publisher's Daily Study page for the day.
  const pub = chabadDailyStudyUrl(s.civil);

  const civilNoon = new Date(Date.UTC(s.civil.y, s.civil.m - 1, s.civil.d, 12));
  const dateText = new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(civilNoon);
  const hebrewText = he ? s.hebrewDate.text.hebrew : locale === "en" ? s.hebrewDate.text.latin : `${s.hebrewDate.day} ${s.hebrewDate.month.latin} ${s.hebrewDate.year}`;
  const where = s.location === "israel" ? tLearn("locIsrael") : tLearn("locDiaspora");
  const sh = s.seferHamitzvos;

  const chapterText = (c: string) => (/^\d+$/.test(c) ? tx("chapterOne", { n: n.text(c) }) : tx("chapterMany", { n: n.text(c) }));
  const psalms = (r: TodaySchedule["tehillimMonthly"]) => {
    if (r.fromVerse !== undefined && r.toVerse !== undefined) return tx("psalmVerses", { psalm: n.one(r.from), from: n.one(r.fromVerse), to: n.one(r.toVerse) });
    return r.from === r.to ? tx("psalmOne", { n: n.one(r.from) }) : tx("psalms", { from: n.one(r.from), to: n.one(r.to) });
  };

  // Consecutive mitzvos of one kind read as one list; the publisher's order is kept.
  const sefer: ({ kind: "text"; text: string } | { kind: "positive" | "negative"; list: string })[] = [];
  for (const it of sh.items) {
    const last = sefer[sefer.length - 1];
    if (it.kind === "text") sefer.push(it);
    else if (last && last.kind === it.kind) last.list += `, ${n.one(it.n)}`;
    else sefer.push({ kind: it.kind, list: n.one(it.n) });
  }

  return (
    <section aria-labelledby="today-h" className="rounded-2xl border border-[rgba(196,143,42,.42)] bg-white p-3.5 shadow-[0_6px_18px_rgba(14,36,69,.07)] sm:p-4">
      <div className="flex flex-wrap items-start justify-between gap-x-4">
        <div>
          <h2 id="today-h" className="font-serif text-[22px] leading-tight text-[#0e2445] sm:text-2xl">{tx("title")}</h2>
          <p className="text-[14.5px] text-[#55657c]">
            <time dateTime={`${s.civil.y}-${String(s.civil.m).padStart(2, "0")}-${String(s.civil.d).padStart(2, "0")}`}>{dateText}</time>
            <span aria-hidden="true"> · </span>
            <span lang={he ? "he" : undefined}>{hebrewText}</span>
          </p>
        </div>
        <p className="text-[14px] text-[#55657c]">
          {where}
          <span aria-hidden="true"> · </span>
          <Link href={changeHref} className="inline-flex min-h-11 items-center font-semibold text-[#1c4b8f] underline underline-offset-2">{tLearn("tabSettings")}</Link>
        </p>
      </div>

      <div className="mt-1 grid items-start gap-2 lg:grid-cols-3">
        <Group title={tt("chitas")}>
          <Row label={tt("chumash")} href={pub} openLabel={openLabel}>
            {s.chumash.yomTovToday || s.chumash.basis === "unverified" ? (
              <span className="text-[#6b4c10]">{tx("yomTovChumash")}</span>
            ) : (
              <>
                <NameLine name={s.chumash.parsha} locale={locale} />
                <span className="text-[#55657c]">, {tx("portion", { n: n.one(s.chumash.portion) })}</span>
              </>
            )}
          </Row>
          <Row label={tx("tehillimMonthly")} href={links.tehillimMonthly ?? pub} openLabel={openLabel}>{psalms(s.tehillimMonthly)}</Row>
          {PROGRAM_STATUS.tehillimWeekly === "verified" ? <Row label={tx("tehillimWeekly")} href={links.tehillimWeekly ?? pub} openLabel={openLabel}>{psalms(s.tehillimWeekly)}</Row> : null}
          <Row label={tt("tanya")} href={links.tanya ?? pub} openLabel={openLabel}>
            <NameLine name={s.tanya.book} locale={locale} />
            {s.tanya.chapter !== null ? <span className="text-[#55657c]">, {tx("chapterOne", { n: n.one(s.tanya.chapter) })}</span> : null}
          </Row>
          {PROGRAM_STATUS.hayomYom === "verified" ? (
            <Row label={tx("hayomYom")} href={pub} openLabel={openLabel}>
              <span lang={he ? "he" : undefined}>{he ? n.one(s.hayomYom.day) : s.hayomYom.day} {he ? s.hayomYom.month.hebrew : s.hayomYom.month.latin}</span>
            </Row>
          ) : null}
        </Group>

        <Group title={tt("rambam")}>
          <Row label={tx("rambam1")} href={pub} openLabel={openLabel}>
            <NameLine name={s.rambam1.book} locale={locale} />
            <span className="text-[#55657c]">, {chapterText(s.rambam1.chapter)}</span>
          </Row>
          <Row label={tx("rambam3")} href={pub} openLabel={openLabel}>
            {s.rambam3.map((r, i) => (
              <span key={i} className="block">
                <NameLine name={r.book} locale={locale} />
                <span className="text-[#55657c]">, {chapterText(r.chapter)}</span>
              </span>
            ))}
          </Row>
          <Row label={tx("seferHamitzvos")} href={pub} openLabel={openLabel}>
            <span className="text-[#55657c]">{tx("dayOfCycle", { n: sh.day })}</span>
            {sefer.map((g, i) => (
              <span key={i} className="block">
                {g.kind === "text" ? <bdi>{g.text}</bdi> : tx(g.kind === "positive" ? "positive" : "negative", { list: g.list })}
              </span>
            ))}
          </Row>
        </Group>

        <Group title={tx("talmud")}>
          <Row label={tt("dafYomi")} href={links.dafYomi ?? s.dafYomi.url} openLabel={openLabel}>
            <NameLine name={s.dafYomi.tractate} locale={locale} />
            <span className="text-[#55657c]"> {n.one(s.dafYomi.daf)}</span>
          </Row>
          <Row label={tx("mishnahYomi")} href={links.mishnahYomi ?? s.mishnahYomiUrl} openLabel={openLabel}>
            {s.mishnahYomi.map((m, i) => (
              <span key={i} className="block">
                <NameLine name={m.tractate} locale={locale} />
                <span className="text-[#55657c]"> {he ? `${n.one(m.chapter)}:${n.one(m.mishnah)}` : `${m.chapter}:${m.mishnah}`}</span>
              </span>
            ))}
          </Row>
        </Group>
      </div>
      <p className="mt-2 text-[13px] leading-snug text-[#55657c]">{tx("footnote")}</p>
    </section>
  );
}
