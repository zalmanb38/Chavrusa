/**
 * The column every page in the sign-in flow puts its form in: log in,
 * reset your password, set a new password.
 *
 * Before this, the pages were three different shapes. Log in was a bare
 * form on the paper ground; "Reset your password" and "Set a new password"
 * put their form in a tinted panel but left the title outside it. Someone
 * moving from log in to the reset mail and back crossed two layouts to do
 * one thing, which is the kind of seam that reads as two different sites
 * rather than two steps of one.
 *
 * There is deliberately no panel around the form. The first version of
 * this gave all three the bordered panel the password pages used to have,
 * which unified them with each other and left them not matching sign-up,
 * whose own shell had landed the same afternoon with the form on bare
 * paper. Sign-up had it right twice over: the design system is "whitespace
 * and hairlines instead of boxes and borders", and the masthead above
 * already bounds the form with its brass rule. A second box inside that is
 * a box the page does not need.
 *
 * So what is shared here is the column, not a container: the same 420px
 * the PageMasthead above it uses, the same rhythm above and below, and one
 * place to change it. The title is not in here either — it belongs to the
 * masthead, which prints it over the photograph these pages share.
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
  /** The line under it — "Back to log in", "Sign up", and the like. */
  footer?: React.ReactNode;
}) {
  return (
    <div className="mx-auto flex w-full max-w-[420px] flex-col gap-5 px-6 pt-8 pb-12 sm:pt-10 sm:pb-16">
      <div className="flex flex-col gap-5">
        {intro && <p className="text-sm text-muted">{intro}</p>}
        {children}
      </div>

      {footer && <p className="text-center text-sm text-muted">{footer}</p>}
    </div>
  );
}
