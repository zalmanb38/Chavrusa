"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Link, useRouter } from "@/i18n/navigation";
import { createClient } from "@/lib/supabase/client";
import ErrorNote from "@/components/ErrorNote";

const inputClass =
  "rounded-xl border border-border bg-transparent px-3.5 py-2.5 text-sm focus:border-primary focus:ring-2 focus:ring-primary/30 focus:outline-none";

/**
 * A member deleting their own account.
 *
 * Deliberately hard to trigger by accident: nothing happens on the first
 * click except opening the explanation, and the final button stays
 * disabled until the member has typed their own account email exactly.
 * The server checks the same thing again, so this is a courtesy to the
 * person, not the rule.
 *
 * Rendered by the profile page only while ACCOUNT_SELF_DELETE_ENABLED is
 * on; with it off nobody sees this card at all.
 */
export default function DeleteAccountCard({
  email,
  supportEmail,
}: {
  email: string;
  supportEmail: string;
}) {
  const t = useTranslations("DeleteAccount");
  const router = useRouter();

  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const matches = typed.trim().toLowerCase() === email.trim().toLowerCase();

  function close() {
    setOpen(false);
    setTyped("");
    setError(null);
  }

  async function handleDelete(e: React.FormEvent) {
    e.preventDefault();
    if (!matches || busy) return;
    setError(null);
    setBusy(true);

    let res: Response | null = null;
    try {
      res = await fetch("/api/account/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmEmail: typed.trim() }),
      });
    } catch {
      res = null;
    }

    if (res?.ok) {
      // The login no longer exists; this clears the browser's copy of the
      // session. Its own failure changes nothing, the account is gone.
      try {
        await createClient().auth.signOut();
      } catch {
        /* nothing left to sign out of */
      }
      router.push("/");
      router.refresh();
      return;
    }

    setBusy(false);
    const code = res ? ((await res.json().catch(() => null)) as { error?: string } | null)?.error : null;
    if (code === "confirmation_mismatch") setError(t("errorMismatch"));
    else if (code === "needs_review" || code === "contact_support") {
      setError(t("errorNeedsReview", { email: supportEmail }));
    } else setError(t("errorGeneric"));
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted">{t("intro")}</p>

      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="self-start text-sm text-slate-600 underline underline-offset-4 hover:text-brass"
        >
          {t("open")}
        </button>
      ) : (
        <form onSubmit={handleDelete} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5 text-sm">
            <h3 className="font-semibold">{t("removedHeading")}</h3>
            <ul className="list-disc ps-5">
              <li>{t("removed1")}</li>
              <li>{t("removed2")}</li>
              <li>{t("removed3")}</li>
            </ul>
          </div>

          <div className="flex flex-col gap-1.5 text-sm">
            <h3 className="font-semibold">{t("keptHeading")}</h3>
            <p>
              {t.rich("kept", {
                privacy: (chunks) => (
                  <Link href="/privacy" target="_blank" rel="noopener" className="underline underline-offset-4">
                    {chunks}
                  </Link>
                ),
              })}
            </p>
          </div>

          <label className="flex flex-col gap-1.5 text-sm">
            <span>
              {t.rich("confirmLabel", {
                email: () => <bdi dir="ltr" className="font-semibold">{email}</bdi>,
              })}
            </span>
            <input
              type="email"
              dir="ltr"
              autoComplete="off"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              className={inputClass}
            />
          </label>

          {error && <ErrorNote>{error}</ErrorNote>}

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={!matches || busy}
              className="rounded-sm bg-clay px-4 py-2 text-sm font-semibold text-white disabled:opacity-40"
            >
              {t("confirm")}
            </button>
            <button
              type="button"
              onClick={close}
              disabled={busy}
              className="text-sm text-muted underline underline-offset-4 hover:text-foreground"
            >
              {t("cancel")}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
