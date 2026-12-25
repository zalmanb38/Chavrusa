import { NextResponse } from "next/server";
import { loadLibrary } from "@/lib/library/data";
import { searchWorks } from "@/lib/library/search";
import { learningPlansEnabled } from "@/lib/learning-center/flag";
import { learningApi, noStore } from "@/lib/learning-center/server";

/**
 * Picker for the plan builder: Library works matching a search, or the resources of one work. Read-only, member-only and
 * limited to what the Library already holds (nothing is invented or scraped). Every answer is private and uncached.
 */

const MAX = 12;
const WORK_ID = /^W[0-9]{4,8}$/;

export async function GET(request: Request) {
  if (!learningPlansEnabled()) return NextResponse.json({ error: "not_found" }, { status: 404, headers: noStore });
  const ctx = await learningApi(request, false);
  if (!ctx.ok) return ctx.response;
  const lib = loadLibrary();
  if (!lib) return NextResponse.json({ works: [], resources: [] }, { headers: noStore });
  const url = new URL(request.url);
  const workId = url.searchParams.get("work");
  if (workId) {
    if (!WORK_ID.test(workId)) return NextResponse.json({ error: "bad_request" }, { status: 400, headers: noStore });
    const resources = lib.projection.resources
      .filter((r) => r.associations.some((a) => a.workId === workId))
      .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id))
      .slice(0, 30)
      .map((r) => ({ key: `resource:${r.id}`, title: r.title, provider: r.provider, format: r.format, language: r.language }));
    return NextResponse.json({ works: [], resources }, { headers: noStore });
  }
  const q = (url.searchParams.get("q") ?? "").trim().slice(0, 80);
  if (q.length < 2) return NextResponse.json({ works: [], resources: [] }, { headers: noStore });
  const works = searchWorks(lib.index, q).slice(0, MAX).map((w) => ({ key: `work:${w.id}`, id: w.id, title: w.title, hebrew: w.hebrewTitle, category: w.category }));
  return NextResponse.json({ works, resources: [] }, { headers: noStore });
}
