// Switches for private learning compatibility. Both default OFF; production activation is a separate owner decision after migration 0090.
/** The preferences page, its API and the ranking. Needs LEARNING_COMPAT=1 in the server environment. */
export const compatEnabled = (env: Record<string, string | undefined> = process.env): boolean => env.LEARNING_COMPAT === "1";
/** The two optional "learning fit" labels on Suggested cards. Off until the owner approves the wording (LEARNING_COMPAT_BADGES=1). */
export const compatBadgesEnabled = (env: Record<string, string | undefined> = process.env): boolean => compatEnabled(env) && env.LEARNING_COMPAT_BADGES === "1";
