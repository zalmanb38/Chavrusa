import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import ResultCard from "@/components/library/ResultCard";
import { Link } from "@/i18n/navigation";
import { libraryCopy, libraryMetaCopy } from "@/lib/library/copy";
import { loadLibrary } from "@/lib/library/data";
import { minutesValue } from "@/lib/library/duration";
import type { Classified } from "@/lib/library/classify";
import { safeDecode } from "@/lib/library/view";
import { pageMetadata } from "@/lib/seo";

type Props = { params: Promise<{ locale: string; id: string }> };

function find(id: string) {
  const lib = loadLibrary();
  const pathway = lib?.projection.pathways?.find((p) => p.id === safeDecode(id));
  return lib && pathway ? { lib, pathway } : null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, id } = await params;
  const found = find(id);
  if (!found) return {};
  const m = libraryMetaCopy(locale);
  const name = locale === "he" && found.pathway.hebrewTitle ? found.pathway.hebrewTitle : found.pathway.title;
  return pageMetadata({ locale, path: `/library/pathway/${found.pathway.id}`, title: name, description: m("libraryDescription") });
}

export default async function PathwayPage({ params }: Props) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const found = find(id);
  if (!found) notFound();
  const { lib, pathway } = found;
  const t = libraryCopy(locale);
  const byId = new Map(lib.projection.resources.map((r) => [r.id, r]));
  const card = (rid: string): Classified | null => {
    const resource = byId.get(rid);
    return resource && resource.associations[0] ? { resource, relevance: "related", association: resource.associations[0] } : null;
  };
  // Complete or absent: a pathway whose required resource is missing is never shown.
  // A missing optional resource is simply left out.
  const steps = pathway.steps.map((s) => ({ ...s, req: s.required.map(card), opt: s.optional.map(card).filter((c): c is Classified => c !== null) }));
  if (steps.some((s) => s.req.some((c) => c === null))) notFound();
  const mins = minutesValue(pathway.minutes, locale);

  return (
    <div className="library-parchment pb-16">
      <section className="library-pattern px-5 pb-12 pt-8 text-white">
        <div className="mx-auto max-w-4xl">
          <Link href="/library" className="inline-flex min-h-11 items-center text-[14px] text-slate-300 underline-offset-2 hover:underline">
            {t("crumbLib")}
          </Link>
          <p className="mt-2 text-[13px] font-semibold uppercase tracking-[0.2em] text-[#e8cd8a]">{t("pathwaysH")}</p>
          <h1 className="mt-2 font-serif text-4xl sm:text-6xl" dir="auto">
            {locale === "he" && pathway.hebrewTitle ? pathway.hebrewTitle : pathway.title}
          </h1>
          <p className="mt-3 text-slate-200">{t("pathwayLede")}</p>
          {pathway.level || mins ? (
            <p className="mt-3 text-[14.5px] text-[#e8cd8a]">
              {pathway.level ? <bdi>{pathway.level}</bdi> : null}
              {pathway.level && mins ? " · " : null}
              {mins ? t("pathMinutes", { n: mins }) : null}
            </p>
          ) : null}
        </div>
      </section>
      <div className="mx-auto max-w-4xl px-5">
        {pathway.objective || pathway.prerequisites?.length || pathway.coverageLimit ? (
          <dl className="mt-8 grid gap-4 rounded-2xl border border-[rgba(196,143,42,.42)] bg-white p-5 text-[15px] text-slate-700">
            {pathway.objective ? (
              <div>
                <dt className="font-semibold text-[#0e2445]">{t("pathObjective")}</dt>
                <dd><bdi>{pathway.objective}</bdi></dd>
              </div>
            ) : null}
            {pathway.prerequisites?.length ? (
              <div>
                <dt className="font-semibold text-[#0e2445]">{t("pathPrereq")}</dt>
                <dd>
                  <ul className="list-disc ps-5">
                    {pathway.prerequisites.map((x) => (
                      <li key={x}><bdi>{x}</bdi></li>
                    ))}
                  </ul>
                </dd>
              </div>
            ) : null}
            {pathway.coverageLimit ? (
              <div>
                <dt className="font-semibold text-[#0e2445]">{t("pathCoverage")}</dt>
                <dd><bdi>{pathway.coverageLimit}</bdi></dd>
              </div>
            ) : null}
          </dl>
        ) : null}
        <ol className="mt-8 grid gap-6">
          {steps.map((s, i) => (
            <li key={i}>
              <h2 className="mb-1 text-[14px] font-semibold text-[#0e2445]">{t("pathwayStep", { n: i + 1, total: steps.length })}</h2>
              {s.activity ? <p className="mb-2 text-[16px] text-slate-800"><bdi>{s.activity}</bdi></p> : null}
              {s.req.length > 0 ? (
                <ul className="grid gap-3">
                  {s.req.map((c) => (c ? <ResultCard key={c.resource.id} item={c} t={t} showBadge={false} /> : null))}
                </ul>
              ) : null}
              {s.opt.length > 0 ? (
                <div className="mt-3">
                  <h3 className="mb-1 text-[13.5px] font-semibold uppercase tracking-wide text-slate-600">{t("pathOptional")}</h3>
                  <ul className="grid gap-3">
                    {s.opt.map((c) => (
                      <ResultCard key={c.resource.id} item={c} t={t} showBadge={false} />
                    ))}
                  </ul>
                </div>
              ) : null}
            </li>
          ))}
        </ol>
        <p className="mt-12 border-t border-[rgba(196,143,42,.42)] pt-5 text-[14px] text-slate-600">{t("disc")}</p>
      </div>
    </div>
  );
}
