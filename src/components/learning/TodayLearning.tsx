import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import {
  chabadDailyStudyUrl,
  type LearningLocation,
  type Named,
  PROGRAM_STATUS,
  type TodaySchedule,
} from "@/lib/today-learning/schedule";

type Props = { schedule: TodaySchedule; locale: string; changeHref: string };
type T = (key: string, values?: Record<string, string | number>) => string;

/** A name in the page's language: Hebrew alone on the Hebrew site, otherwise the transliteration with the Hebrew beneath. */
function NameLine({ name, locale, strong = true }: { name: Named; locale: string; strong?: boolean }) {
  if (locale === "he") return <span lang="he" className={strong ? "font-semibold text-[#1b2430]" : "text-[#55657c]"}>{name.hebrew}</span>;
  return (
    <>
      <bdi className={strong ? "font-semibold text-[#1b2430]" : ""}>{name.latin}</bdi>
      {name.hebrew ? <span lang="he" dir="rtl" className="ml-1.5 font-serif text-[15px] text-[#55657c]">{name.hebrew}</span> : null}
    </>
  );
}

function chapterText(tx: T, chapter: string): string {
  return /^\d+$/.test(chapter) ? tx("chapterOne", { n: chapter }) : tx("chapterMany", { n: chapter });
}

function Row({ label, children, href, openLabel }: { label: string; children: React.ReactNode; href?: string; openLabel?: string }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 border-t border-[#e8ebf1] py-2 first:border-t-0">
      <div className="min-w-0 flex-1">
        <dt className="text-[13px] font-semibold uppercase tracking-[0.12em] text-[#7a5713]">{label}</dt>
        <dd className="mt-0.5 text-[15.5px] leading-snug text-[#1b2430]">{children}</dd>
      </div>
      {href && openLabel ? (
        <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center text-[14.5px] font-semibold text-[#1c4b8f] underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f]">
          {openLabel}<span className="sr-only"> ↗</span>
        </a>
      ) : null}
    </div>
  );
}

function Group({ title, link, children }: { title: string; link?: { href: string; label: string }; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-[#e1e5ec] bg-white px-4 pb-1 pt-3">
      <h3 className="font-serif text-[19px] font-bold text-[#0e2445]">{title}</h3>
      <dl className="mt-1">{children}</dl>
      {link ? (
        <p className="border-t border-[#e8ebf1] py-1">
          <a href={link.href} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center text-[14.5px] font-semibold text-[#1c4b8f] underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c4b8f]">
            {link.label}<span className="sr-only"> ↗</span>
          </a>
        </p>
      ) : null}
    </section>
  );
}

function psalms(tx: T, r: TodaySchedule["tehillimMonthly"]): string {
  if (r.fromVerse !== undefined && r.toVerse !== undefined) return tx("psalmVerses", { psalm: r.from, from: r.fromVerse, to: r.toVerse });
  return tx("psalms", { from: r.from, to: r.to });
}

/** Today's Learning for one civil date. The schedule is computed by the page (server side) and handed in as plain data. */
export default async function TodayLearning({ schedule: s, locale, changeHref }: Props) {
  const tx = (await getTranslations("TodayLearning")) as unknown as T;
  const tt = await getTranslations("Topics");
  const tLearn = await getTranslations("Learning");
  const he = locale === "he";
  const chabad = chabadDailyStudyUrl(s.civil);
  const chabadLink = { href: chabad, label: tx("openChabad") };

  const civilNoon = new Date(Date.UTC(s.civil.y, s.civil.m - 1, s.civil.d, 12));
  const dateText = new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(civilNoon);
  const hebrewText = he ? s.hebrewDate.text.hebrew : locale === "en" ? s.hebrewDate.text.latin : `${s.hebrewDate.day} ${s.hebrewDate.month.latin} ${s.hebrewDate.year}`;
  const where = s.location === ("israel" satisfies LearningLocation) ? tLearn("locIsrael") : tLearn("locDiaspora");
  const sh = s.seferHamitzvos;
  // Consecutive mitzvos of one kind read as one list; the publisher's order is kept.
  const sefer: ({ kind: "text"; text: string } | { kind: "positive" | "negative"; list: string })[] = [];
  for (const it of sh.items) {
    const last = sefer[sefer.length - 1];
    if (it.kind === "text") sefer.push(it);
    else if (last && last.kind === it.kind) last.list += `, ${it.n}`;
    else sefer.push({ kind: it.kind, list: String(it.n) });
  }

  return (
    <section aria-labelledby="today-h" className="rounded-2xl border border-[rgba(196,143,42,.42)] bg-white p-4 shadow-[0_6px_18px_rgba(14,36,69,.07)] sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <div>
          <h2 id="today-h" className="font-serif text-2xl text-[#0e2445]">{tx("title")}</h2>
          <p className="text-[15px] text-[#55657c]">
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

      <div className="mt-3 grid gap-3 lg:grid-cols-3">
        <Group title={tt("chitas")} link={chabadLink}>
          <Row label={tt("chumash")}>
            {s.chumash.yomTovToday || s.chumash.basis === "unverified" ? (
              <span className="text-[#6b4c10]">{tx("yomTovChumash")}</span>
            ) : (
              <>
                <NameLine name={s.chumash.parsha} locale={locale} />
                <span className="text-[#55657c]">, {tx("portion", { n: s.chumash.portion })}</span>
              </>
            )}
          </Row>
          <Row label={tx("tehillimMonthly")}>{psalms(tx, s.tehillimMonthly)}</Row>
          {PROGRAM_STATUS.tehillimWeekly === "verified" ? <Row label={tx("tehillimWeekly")}>{psalms(tx, s.tehillimWeekly)}</Row> : null}
          <Row label={tt("tanya")}>
            <NameLine name={s.tanya.book} locale={locale} />
            {s.tanya.chapter !== null ? <span className="text-[#55657c]">, {tx("chapterOne", { n: s.tanya.chapter })}</span> : null}
          </Row>
          {PROGRAM_STATUS.hayomYom === "verified" ? (
            <Row label={tx("hayomYom")}>
              <span lang={he ? "he" : undefined}>{s.hayomYom.day} {he ? s.hayomYom.month.hebrew : s.hayomYom.month.latin}</span>
            </Row>
          ) : null}
        </Group>

        <Group title={tt("rambam")} link={chabadLink}>
          <Row label={tx("rambam1")}>
            <NameLine name={s.rambam1.book} locale={locale} />
            <span className="text-[#55657c]">, {chapterText(tx, s.rambam1.chapter)}</span>
          </Row>
          <Row label={tx("rambam3")}>
            {s.rambam3.map((r, i) => (
              <span key={i} className="block">
                <NameLine name={r.book} locale={locale} />
                <span className="text-[#55657c]">, {chapterText(tx, r.chapter)}</span>
              </span>
            ))}
          </Row>
          <Row label={tx("seferHamitzvos")}>
            <span className="text-[#55657c]">{tx("dayOfCycle", { n: sh.day })}</span>
            {sefer.map((g, i) => (
              <span key={i} className="block">
                {g.kind === "text" ? <bdi>{g.text}</bdi> : tx(g.kind === "positive" ? "positive" : "negative", { list: g.list })}
              </span>
            ))}
          </Row>
        </Group>

        <Group title={tx("talmud")}>
          <Row label={tt("dafYomi")} href={s.dafYomi.url} openLabel={tLearn("open")}>
            <NameLine name={s.dafYomi.tractate} locale={locale} />
            <span className="text-[#55657c]"> {s.dafYomi.daf}</span>
          </Row>
          <Row label={tx("mishnahYomi")} href={s.mishnahYomiUrl} openLabel={tLearn("open")}>
            {s.mishnahYomi.map((m, i) => (
              <span key={i} className="block">
                <NameLine name={m.tractate} locale={locale} />
                <span className="text-[#55657c]"> {m.chapter}:{m.mishnah}</span>
              </span>
            ))}
          </Row>
        </Group>
      </div>
      <p className="mt-3 text-[13.5px] text-[#55657c]">{tx("footnote")}</p>
    </section>
  );
}
