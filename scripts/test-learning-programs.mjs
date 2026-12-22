import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_PROGRAM_PREFS, OPT_IN_KEYS, PROGRAM_KEYS, isProgramOn, toggledPrefs, programPrefsFromRow, shownPrograms, validateProgramPrefs } from "../src/lib/learning-center/programs.ts";

test("valid choices are accepted and put in canonical order", () => {
  const r = validateProgramPrefs({ hidden: ["rambam3", "chumash"], visible: true });
  assert.deepEqual(r, { ok: true, value: { hidden: ["chumash", "rambam3"], visible: true } });
  assert.deepEqual(validateProgramPrefs({ hidden: [], visible: false }), { ok: true, value: { hidden: [], visible: false } });
});

test("unknown keys, duplicates, wrong types and missing fields are rejected", () => {
  for (const bad of [null, {}, { hidden: [], visible: "yes" }, { hidden: "tanya", visible: true }, { hidden: ["nope"], visible: true }, { hidden: ["tanya", "tanya"], visible: true }, { hidden: [1], visible: true }, { hidden: [...PROGRAM_KEYS, "tanya"], visible: true }]) {
    assert.equal(validateProgramPrefs(bad).ok, false, JSON.stringify(bad));
  }
});

test("a missing or damaged row means the defaults, never an accidental hide", () => {
  assert.deepEqual(programPrefsFromRow(null), DEFAULT_PROGRAM_PREFS);
  assert.deepEqual(programPrefsFromRow({ hidden_programs: ["bogus"], today_visible: true }), DEFAULT_PROGRAM_PREFS);
  assert.deepEqual(programPrefsFromRow({ hidden_programs: ["tanya"], today_visible: false }), { hidden: ["tanya"], visible: false });
});

test("gated programs never show; a program that becomes verified shows unless the member hid it", () => {
  const status = Object.fromEntries(PROGRAM_KEYS.map((k) => [k, "verified"]));
  status.tehillimWeekly = "gated";
  const shown = shownPrograms({ hidden: ["tanya"], visible: true }, status);
  assert.equal(shown.has("tehillimWeekly"), false);
  assert.equal(shown.has("tanya"), false);
  assert.equal(shown.has("rambam1"), true);
  status.tehillimWeekly = "verified"; // verified later: nobody's earlier choices change
  assert.equal(shownPrograms({ hidden: ["tanya"], visible: true }, status).has("tehillimWeekly"), true);
  assert.equal(shownPrograms({ hidden: ["tanya", "tehillimWeekly"], visible: true }, status).has("tehillimWeekly"), false);
});

test("the program keys match PROGRAM_STATUS and the migration", async () => {
  const { readFileSync } = await import("node:fs");
  const sched = readFileSync(new URL("../src/lib/today-learning/schedule.ts", import.meta.url), "utf8");
  // The first ten keys are in 0076; the four added later are in 0081 (both widen/define private.learning_program_keys_ok).
  const mig = readFileSync(new URL("../supabase/migrations/0076_learning_program_choices.sql", import.meta.url), "utf8") + readFileSync(new URL("../supabase/migrations/0081_learning_programs_more_keys.sql", import.meta.url), "utf8");
  for (const k of PROGRAM_KEYS) {
    assert.match(sched, new RegExp(`\\b${k}: "(verified|gated)"`), `${k} in PROGRAM_STATUS`);
    assert.ok(mig.includes(`'${k}'`), `${k} in the migration`);
  }
  assert.equal((sched.match(/: "(verified|gated)"/g) ?? []).length, PROGRAM_KEYS.length);
});

test("the four newer programs are off by default and on only when the member switches them on", () => {
  const status = Object.fromEntries(PROGRAM_KEYS.map((k) => [k, "verified"]));
  const byDefault = shownPrograms(DEFAULT_PROGRAM_PREFS, status);
  for (const k of OPT_IN_KEYS) assert.equal(byDefault.has(k), false, `${k} off by default`);
  assert.equal(byDefault.size, PROGRAM_KEYS.length - OPT_IN_KEYS.length, "the default panel is exactly what it was");
  const on = toggledPrefs(DEFAULT_PROGRAM_PREFS, "nine29");
  assert.deepEqual(on.hidden, ["nine29"]);
  assert.equal(isProgramOn(on, "nine29"), true);
  assert.equal(shownPrograms(on, status).has("nine29"), true);
  assert.deepEqual(toggledPrefs(on, "nine29").hidden, [], "switching off again restores the default");
  // Existing members' stored choices (only the original keys) behave exactly as before.
  assert.equal(shownPrograms({ hidden: ["tanya"], visible: true }, status).has("tanya"), false);
  assert.equal(shownPrograms({ hidden: ["tanya"], visible: true }, status).has("dafYomi"), true);
  // Gated still wins over a member's switch-on.
  assert.equal(shownPrograms(on, { ...status, nine29: "gated" }).has("nine29"), false);
});
