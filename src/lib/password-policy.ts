/**
 * The one password rule for sign-up and reset-password: at least 8
 * characters, with a letter and a number. The letter test is Unicode-aware
 * (a site read in Hebrew and French has letters outside a-z). Supabase Auth
 * enforces the same rule on its side; this runs first so the rejection
 * arrives while someone is still looking at the field.
 */
export const PASSWORD_MIN_LENGTH = 8;

export type PasswordProblem = "tooShort" | "needsLetterAndDigit";

export function passwordProblem(password: string): PasswordProblem | null {
  if ([...password].length < PASSWORD_MIN_LENGTH) return "tooShort";
  if (!/\p{L}/u.test(password) || !/[0-9]/.test(password)) {
    return "needsLetterAndDigit";
  }
  return null;
}
