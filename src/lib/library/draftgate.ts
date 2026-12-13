// Draft gate. Wording or destinations that the owner has not approved yet can be previewed locally and nowhere else:
// the flag must be set AND the build must not be a production build, so a production deployment never shows them.

export function draftEnabled(flag: string | undefined, env: { NODE_ENV?: string } = process.env): boolean {
  return flag === "1" && env.NODE_ENV !== "production";
}
