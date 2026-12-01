/**
 * The panel every page in the sign-in flow puts its form in: log in, sign
 * up, reset your password, set a new password.
 *
 * Before this, the pages were three different shapes. Log in and sign up
 * were a bare form on the paper ground; "Reset your password" and "Set a
 * new password" put their form in a panel. Someone moving from log in to
 * the reset mail and back crossed two layouts to do one thing, which is
 * the kind of seam that reads as two different sites rather than two
 * steps of one.
 *
 * The title is not in here. It belongs to the page's PageMasthead, which
 * prints it over the photograph these pages share — so the panel holds
 * the form and nothing else, and the four pages line up on the same
 * 420px column the masthead uses.
 */
export default function AuthCard({
  intro,
  children,
  footer,
}: {
  /** Already translated: the one line above the form, where there is one. */
  intro?: string;
  /** The form, or whatever has replaced it once the form is done with. */
  children: React.ReactNode;
  /** The line under the panel — "Back to log in", "Sign up", and the like. */
  footer?: React.ReactNode;
}) {
  return (
    <div className="mx-auto flex w-full max-w-[420px] flex-col gap-5 px-6 pt-8 pb-12 sm:pt-10 sm:pb-16">
      <section className="flex flex-col gap-6 border border-border bg-surface px-6 py-6">
        {intro && <p className="-mb-1 text-sm text-muted">{intro}</p>}
        {children}
      </section>

      {footer && <p className="text-center text-sm text-muted">{footer}</p>}
    </div>
  );
}
