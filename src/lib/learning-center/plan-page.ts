// Shared by the My Plans pages: the translated labels and the task views, built on the server.
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import type { BuilderTask, PickOption, PlanBuilderLabels } from "@/components/learning/PlanBuilder";
import type { PlanProgressLabels, ViewTask } from "@/components/learning/PlanProgress";
import { TOPIC_KEYS } from "@/lib/profile-options";
import { learningPlansEnabled } from "./flag";
import { describeKey } from "./plan-display";
import { PLAN_FORMATS, PLAN_LEVELS, planTasks, type PlanItemRow, type PlanRow } from "./plan";
import { libraryProjection, loadPlans, loadSettings, loadShelf } from "./server";
import { requireMember } from "./page";

/** The page guard: feature off or table missing is a 404, so the site works before the migration. */
export async function requirePlans(locale: string, path: string) {
  if (!learningPlansEnabled()) notFound();
  const { supabase, user } = await requireMember(locale, path);
  const data = await loadPlans(supabase, user.id);
  if (data.state === "absent") notFound();
  // The member’s calendar (Israel or diaspora) decides which days are Yom Tov, so sessions never land on one.
  const israel = (await loadSettings(supabase, user.id)).location === "israel";
  return { supabase, user, plans: data.plans, items: data.items, israel };
}

export async function builderLabels(): Promise<PlanBuilderLabels> {
  const t = await getTranslations("Plans");
  const topics = await getTranslations("Topics");
  const learning = await getTranslations("Learning");
  const subjects: Record<string, string> = {};
  for (const k of TOPIC_KEYS) subjects[k] = topics(k);
  return {
    title: t("fTitle"), subject: t("subject"), subjectAny: t("subjectAny"), level: t("level"), language: t("language"), format: t("format"), sessions: t("sessions"), minutes: t("minutes"),
    goal: t("goal"), goalHint: t("goalHint"), start: t("start"),
    levels: { beginner: t("levelBeginner"), intermediate: t("levelIntermediate"), advanced: t("levelAdvanced") },
    formats: { mixed: t("formatMixed"), read: t("formatRead"), listen: t("formatListen"), watch: t("formatWatch") },
    subjects, tasks: t("tasks"), tasksHint: t("tasksHint"), searchLabel: t("searchLabel"), searchPlaceholder: t("searchPlaceholder"), fromShelf: t("fromShelf"), add: t("add"), added: t("added"),
    resources: t("resources"), noResults: t("noResults"), searching: t("searching"), unavailable: t("unavailable"), moveUp: t("moveUp"), moveDown: t("moveDown"), remove: t("remove"),
    noTasksYet: t("noTasksYet"), needTask: t("needTask"), needTitle: t("needTitle"), needDate: t("needDate"), review: t("review"), back: t("back"), save: t("save"), saving: t("saving"),
    reviewTitle: t("reviewTitle"), reviewHint: t("reviewHint"), pausedNote: t("pausedNote"), schedule: t("schedule"), weekN: t("week", { n: "{n}" }),
    failed: t("failed"), tooMany: t("tooMany"), full: t("full"), cancel: t("cancel"),
    note: learning("noteLabel"), notePlaceholder: learning("notePlaceholder"),
  };
}

export async function progressLabels(): Promise<PlanProgressLabels> {
  const t = await getTranslations("Plans");
  return {
    week: t("week", { n: "{n}" }), markDone: t("markDone"), markUndone: t("markUndone"), open: t("open"), unavailable: t("unavailable"), failed: t("failed"),
    progress: t("progress", { done: "{done}", total: "{total}" }), allDone: t("allDone"), nextUp: t("nextUp"), resume: t("resume"), noTasks: t("noTasks"), pause: t("pause"),
    resumePlan: t("resumePlan"), archive: t("archive"), restore: t("restore"), edit: t("edit"), delete: t("delete"), deleteConfirm: t("deleteConfirm"), due: t("due", { date: "{date}" }),
  };
}

export const formatDay = (locale: string, iso: string) => new Intl.DateTimeFormat(locale, { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${iso}T12:00:00Z`));

export function viewTasks(plan: PlanRow, items: PlanItemRow[], locale: string, israel = false): { tasks: ViewTask[]; dateText: Record<string, string> } {
  const projection = libraryProjection();
  const dateText: Record<string, string> = {};
  const tasks = planTasks(plan, items, israel).map((t): ViewTask => {
    const v = describeKey(t.item_key, projection, locale);
    dateText[t.id] = formatDay(locale, t.date);
    return { id: t.id, week: t.week, date: t.date, done: t.done_at !== null, note: t.note, available: v.available, title: v.latin || v.hebrew || "", hebrew: v.hebrew, detail: v.detail, href: v.href, external: v.external };
  });
  return { tasks, dateText };
}

export function builderTasks(items: PlanItemRow[], locale: string): BuilderTask[] {
  const projection = libraryProjection();
  return [...items].sort((a, b) => a.position - b.position).map((it) => {
    const v = describeKey(it.item_key, projection, locale);
    return { id: it.id, key: it.item_key, note: it.note || undefined, title: v.latin || v.hebrew || "", hebrew: v.hebrew, detail: v.detail, available: v.available };
  });
}

export async function shelfOptions(supabase: Parameters<typeof loadShelf>[0], userId: string, locale: string): Promise<PickOption[]> {
  const projection = libraryProjection();
  const rows = await loadShelf(supabase, userId);
  const out: PickOption[] = [];
  for (const r of rows) {
    const v = describeKey(r.item_key, projection, locale);
    if (v.available && r.kind !== "ref") out.push({ key: r.item_key, title: v.latin || v.hebrew || "", hebrew: v.hebrew, detail: v.detail });
  }
  return out.slice(0, 100);
}

export { PLAN_FORMATS, PLAN_LEVELS };
