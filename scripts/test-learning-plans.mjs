// Run with node --test scripts/test-learning-plans.mjs.
//
// LC-PLAN-01: the pure plan rules (validation, deterministic schedule, next task, progress, reorder), four-locale copy, and static
// checks that the planner stays off until switched on and while its table is missing. The database side (RLS, bounds, export,
// deletion) is scripts/test-learning-plans-db.mjs.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { loadLearning } from "./learning-ts.mjs";

const plan = loadLearning("plan");
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const good = { title: "Chumash", subject: "chumash", level: "beginner", language: "en", format: "mixed", sessionsPerWeek: 3, minutesPerSession: 20, goal: "", startDate: "2027-01-03", items: [{ key: "work:W0001" }] };

test("a valid plan passes and is normalised", () => {
  const r = plan.validatePlanInput({ ...good, title: "  Chumash  " });
  assert.equal(r.ok, true);
  assert.equal(r.value.title, "Chumash");
  assert.equal(r.value.status, "active");
});

test("bounds are enforced", () => {
  const bad = (patch, code) => assert.deepEqual(plan.validatePlanInput({ ...good, ...patch }), { ok: false, error: code });
  bad({ title: "" }, "bad_title");
  bad({ title: "x".repeat(81) }, "bad_title");
  bad({ sessionsPerWeek: 0 }, "bad_cadence");
  bad({ sessionsPerWeek: 15 }, "bad_cadence");
  bad({ minutesPerSession: 4 }, "bad_cadence");
  bad({ minutesPerSession: 241 }, "bad_cadence");
  bad({ minutesPerSession: 20.5 }, "bad_cadence");
  bad({ startDate: "2027-02-30" }, "bad_date");
  bad({ startDate: "2019-01-01" }, "bad_date");
  bad({ status: "deleted" }, "bad_status");
  bad({ items: [{ key: "../etc" }] }, "bad_key");
  bad({ items: [{ key: "work:W0001", note: "x".repeat(501) }] }, "bad_note");
  bad({ items: "nope" }, "bad_items");
  bad({ items: Array.from({ length: 61 }, (_, i) => ({ key: `work:W${String(i + 1).padStart(4, "0")}` })) }, "plan_full");
  bad({ level: "expert" }, "bad_request");
  bad({ goal: "x".repeat(201) }, "bad_request");
  assert.equal(plan.validatePlanInput(null).ok, false);
});

test("the schedule is deterministic and spreads sessions over the week", () => {
  assert.deepEqual(plan.scheduleDates("2027-01-03", 3, 6), ["2027-01-03", "2027-01-05", "2027-01-07", "2027-01-10", "2027-01-12", "2027-01-14"]);
  assert.deepEqual(plan.scheduleDates("2027-01-03", 1, 3), ["2027-01-03", "2027-01-10", "2027-01-17"]);
  assert.deepEqual(plan.scheduleDates("2027-01-03", 7, 8).slice(6), ["2027-01-08", "2027-01-10"]); // the 9th is Shabbos
  assert.deepEqual(plan.scheduleDates("2027-01-03", 3, 0), []);
  assert.deepEqual(plan.scheduleDates("2027-01-03", 3, 4), plan.scheduleDates("2027-01-03", 3, 4));
});

test("next task, progress, weeks and reorder", () => {
  const p = { start_date: "2027-01-03", sessions_per_week: 2 };
  const items = [3, 1, 2, 0].map((position) => ({ id: `i${position}`, plan_id: "p", position, item_key: `work:W000${position + 1}`, note: "", done_at: position < 2 ? "2027-01-04T00:00:00Z" : null }));
  const tasks = plan.planTasks(p, items);
  assert.deepEqual(tasks.map((t) => t.id), ["i0", "i1", "i2", "i3"]);
  assert.deepEqual(tasks.map((t) => t.week), [1, 1, 2, 2]);
  assert.equal(plan.nextTask(tasks).id, "i2");
  assert.deepEqual(plan.planProgress(tasks), { done: 2, total: 4, percent: 50 });
  assert.equal(plan.groupByWeek(tasks).length, 2);
  assert.equal(plan.nextTask(tasks.map((t) => ({ ...t, done_at: "x" }))), null);
  assert.deepEqual(plan.planProgress([]), { done: 0, total: 0, percent: 0 });
  assert.deepEqual(plan.moveItem([1, 2, 3], 0, 1), [2, 1, 3]);
  assert.deepEqual(plan.moveItem([1, 2, 3], 0, -1), [1, 2, 3]);
  assert.deepEqual(plan.moveItem([1, 2, 3], 2, 1), [1, 2, 3]);
  assert.equal(plan.weeklyMinutes({ sessions_per_week: 3, minutes_per_session: 20 }), 60);
});

test("every Plans string exists in all four locales with the same placeholders", () => {
  const en = JSON.parse(read("messages/en.json"));
  const keys = Object.keys(en.Plans);
  assert.ok(keys.length > 60);
  for (const loc of ["he", "fr", "es"]) {
    const m = JSON.parse(read(`messages/${loc}.json`));
    assert.deepEqual(Object.keys(m.Plans), keys, loc);
    assert.ok(m.Learning.tabPlans, loc);
    for (const k of keys) {
      const ph = (s) => (s.match(/\{(\w+)/g) ?? []).sort().join();
      assert.equal(ph(m.Plans[k]), ph(en.Plans[k]), `${loc}.${k}`);
    }
  }
});

test("the planner is off until switched on, and hidden while its table is missing", () => {
  const flag = read("src/lib/learning-center/flag.ts");
  assert.match(flag, /LEARNING_PLANS/);
  const route = read("src/app/api/learning/plans/route.ts");
  assert.match(route, /learningPlansEnabled\(\)/);
  assert.ok(read("src/app/api/learning/plans/search/route.ts").includes("learningPlansEnabled()"));
  const guard = read("src/lib/learning-center/plan-page.ts");
  assert.match(guard, /learningPlansEnabled\(\)\) notFound/);
  assert.match(guard, /state === "absent"\) notFound/);
  assert.match(read("src/components/learning/LearningHeader.tsx"), /learningPlansEnabled\(\)/);
  for (const p of ["page", "new/page", "[id]/page", "[id]/edit/page"]) {
    const f = `src/app/[locale]/(member)/learning/plans/${p}.tsx`;
    assert.ok(existsSync(new URL(`../${f}`, import.meta.url)), f);
    assert.match(read(f), /requirePlans\(/, f);
  }
});

test("the migration is additive and writes only through checked functions", () => {
  const sql = read("supabase/migrations/0089_learning_plans.sql");
  assert.doesNotMatch(sql, /grant\s+(insert|update)/i);
  assert.match(sql, /enable row level security/i);
  assert.match(sql, /security definer/i);
});

test("every translation key the My Plans pages use exists", () => {
  const en = JSON.parse(read("messages/en.json")).Plans;
  const files = ["src/lib/learning-center/plan-page.ts", "src/components/learning/PlanBuilder.tsx", "src/components/learning/PlanProgress.tsx",
    ...["page", "new/page", "[id]/page", "[id]/edit/page"].map((p) => `src/app/[locale]/(member)/learning/plans/${p}.tsx`)];
  const used = new Set();
  for (const f of files) for (const m of read(f).matchAll(/\b(?:t|tp)\("([A-Za-z]+)"/g)) used.add(m[1]);
  assert.ok(used.size > 40);
  assert.deepEqual([...used].filter((k) => !(k in en)), []);
});

test("sessions are never dated on Shabbos or Yom Tov", () => {
  // 7 a week from Sunday 3 January 2027: Shabbos the 9th is skipped, and the week's extra session shares a day.
  const week = plan.scheduleDates("2027-01-03", 7, 7);
  assert.equal(week.includes("2027-01-09"), false);
  assert.equal(week.at(-1), "2027-01-08");
  // Pesach 5787 begins Thursday 22 April 2027: in the diaspora the 22nd and 23rd are Yom Tov, in Israel only the 22nd.
  const diaspora = plan.scheduleDates("2027-04-22", 7, 7);
  const israel = plan.scheduleDates("2027-04-22", 7, 7, true);
  for (const d of ["2027-04-22", "2027-04-23", "2027-04-24", "2027-04-28"]) assert.equal(diaspora.includes(d), false, d);
  assert.equal(israel.includes("2027-04-22"), false);
  assert.equal(israel.includes("2027-04-23"), true);
  // A plan that starts on Shabbos begins the next permitted day.
  assert.equal(plan.scheduleDates("2027-01-09", 1, 1)[0], "2027-01-10");
});
