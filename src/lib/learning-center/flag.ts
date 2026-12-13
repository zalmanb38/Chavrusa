// The My Learning Center switch.
//
// Off unless the server environment says LEARNING_CENTER=1. Production
// activation is therefore a deliberate, separately approved environment
// change made after migration 0054 has been applied, never a side effect
// of merging code. Unlike the Library release switch this one is allowed in
// production, because it is the owner's release mechanism for a feature that
// touches member data.

export function learningCenterEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return env.LEARNING_CENTER === "1";
}
