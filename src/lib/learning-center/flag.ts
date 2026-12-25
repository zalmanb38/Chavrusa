// The My Learning Center switch.
//
// Off unless the server environment says LEARNING_CENTER=1. Production
// activation is therefore a deliberate, separately approved environment
// change made after migration 0064 has been applied, never a side effect
// of merging code. Unlike the Library release switch this one is allowed in
// production, because it is the owner's release mechanism for a feature that
// touches member data.

export function learningCenterEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return env.LEARNING_CENTER === "1";
}

/**
 * My Plans (personal learning plans) switch. Needs the Learning Center on AND LEARNING_PLANS=1, so the planner appears only
 * after migration 0089 has been applied and the owner has chosen to turn it on. With it off there is no tab, the pages answer
 * "not found" and the write routes refuse; the rest of My Learning is unchanged.
 */
export function learningPlansEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return learningCenterEnabled(env) && env.LEARNING_PLANS === "1";
}
