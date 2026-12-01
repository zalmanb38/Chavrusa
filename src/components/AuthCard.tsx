/**
 * The shell every page in the sign-in flow sits in: log in, sign up, reset
 * your password, set a new password.
 *
 * Before this, the four pages were three different shapes. Log in and sign
 * up were a bare form on the paper ground; "Reset your password" and "Set a
 * new password" put their form in a tinted panel but left the title outside
 * it. Someone moving from log in to the reset mail and back crossed two
 * layouts to do one thing, which is the kind of seam that reads as two
 * different sites rather than two steps.
 *
 * One panel, with the title inside it, so the whole step is one object on
 * the page. The brass rule above the title is the design's own device for
 * marking the start of something — the same rule the section bands use —
 * rather than a new ornament invented for these pages.
 *
 * On a wide screen the panel is centred in the space between the nav and
 * the footer. A 420px form pinned to the top of a 1440x900 window leaves
 * roughly 450px of blank paper underneath it, which reads as a page that
 * failed to finish loading. On a phone it stays at the top: centring there
 * fights the keyboard, which takes half the viewport the moment a field is
 * focused.
 */
export default function AuthCard({
  title,
  intro,
  children,
  footer,
}: {
  /** Already translated by the caller, which holds the message namespace. */
  title: string;
  /** Already translated: the one line under the title, where there is one. */
  intro?: string;
  /** The form, or whatever has replaced it once the form is done with. */
  children: React.ReactNode;
  /** The line under the panel — "Back to log in", "Sign up", and the like. */
  footer?: React.ReactNode;
}) {
  return (
    <div className="mx-auto flex w-full max-w-[420px] flex-col justify-center gap-5 px-6 py-10 sm:min-h-[calc(100svh-10rem)]">
      <section className="flex flex-col gap-6 border border-border bg-surface px-6 py-7">
        <div className="flex flex-col gap-2">
          {/* Brass, at rule weight: the design uses gold for rules and
              ornament, never as a fill behind copy. */}
          <span className="h-px w-10 bg-brass" aria-hidden="true" />
          <h1 className="text-[1.75rem] font-semibold sm:text-[28px]">{title}</h1>
          {intro && <p className="text-sm text-muted">{intro}</p>}
        </div>

        {children}
      </section>

      {footer && <p className="text-center text-sm text-muted">{footer}</p>}
    </div>
  );
}
