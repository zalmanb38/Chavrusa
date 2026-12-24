"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useRouter, Link } from "@/i18n/navigation";
import { createClient } from "@/lib/supabase/client";
import ErrorNote from "@/components/ErrorNote";

const buttonClass =
  "rounded-sm border border-border px-3 py-1.5 text-[13px] font-medium hover:bg-foreground/5 disabled:opacity-50";

const primaryClass =
  "rounded-sm bg-primary px-3.5 py-1.5 text-[13px] font-semibold text-primary-foreground hover:bg-slate-600 disabled:opacity-50";

export default function AdminUserActions({
  profileId,
  email,
  isActive,
  isSuspended,
  isVerified,
  isAdminUser,
  isSelf,
  emailConfirmed,
}: {
  profileId: string;
  /** The sign-in address, named in the delete confirmation. */
  email: string;
  isActive: boolean;
  isSuspended: boolean;
  isVerified: boolean;
  isAdminUser: boolean;
  /** The account the admin is signed in as — never deletable from here. */
  isSelf: boolean;
  emailConfirmed: boolean;
}) {
  const t = useTranslations("Admin");
  const router = useRouter();

  const [loading, setLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  async function update(action: string, patch: Record<string, boolean>) {
    setLoading(action);
    setError(null);
    setSent(false);

    const supabase = createClient();
    const { error: updateError } = await supabase
      .from("profiles")
      .update(patch)
      .eq("id", profileId);

    setLoading(null);

    if (updateError) {
      setError(updateError.message);
      return;
    }
    router.refresh();
  }

  /**
   * The account-level actions all go through one server route: they
   * reach auth.users, which no browser session can touch.
   */
  async function accountAction(action: string) {
    setLoading(action);
    setError(null);
    setSent(false);

    const response = await fetch("/api/admin/user", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: profileId, action }),
    }).catch(() => null);

    setLoading(null);

    if (!response?.ok) {
      setError(action === "delete" ? t("deleteFailed") : t("actionFailed"));
      return;
    }

    if (action === "delete") {
      router.push("/admin/users");
      router.refresh();
      return;
    }

    if (action === "resend_confirmation") {
      setSent(true);
    }
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-3">
      <h2 className="text-[13px] font-medium tracking-[0.1em] text-muted uppercase">
        {t("actionsTitle")}
      </h2>

      {isAdminUser && (
        <p className="text-xs text-muted">{t("adminUserNotice")}</p>
      )}

      <div className="flex flex-wrap gap-2">
        <Link
          href={`/admin/profiles/${profileId}/edit`}
          className={primaryClass}
        >
          {t("editProfile")}
        </Link>

        <button
          type="button"
          onClick={() => update("active", { is_active: !isActive })}
          disabled={loading !== null}
          className={buttonClass}
        >
          {isActive ? t("deactivateProfile") : t("reactivateProfile")}
        </button>

        <button
          type="button"
          onClick={() => update("verified", { phone_verified: !isVerified })}
          disabled={loading !== null}
          className={buttonClass}
        >
          {isVerified ? t("unverifyProfile") : t("verifyProfile")}
        </button>

        <button
          type="button"
          onClick={() => update("suspended", { suspended: !isSuspended })}
          disabled={loading !== null || isAdminUser}
          className={
            isSuspended
              ? buttonClass
              : `${buttonClass} border-clay/40 text-clay-text hover:bg-clay/5`
          }
        >
          {isSuspended ? t("unsuspendUser") : t("suspendUser")}
        </button>
      </div>

      {/* Only for an account still waiting on its sign-up link: once the
          address is confirmed, neither button has anything to do. */}
      {!emailConfirmed && (
        <div className="flex flex-col gap-2 border-t border-border pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => accountAction("confirm_email")}
              disabled={loading !== null}
              className={buttonClass}
            >
              {t("confirmEmail")}
            </button>
            <button
              type="button"
              onClick={() => accountAction("resend_confirmation")}
              disabled={loading !== null}
              className={buttonClass}
            >
              {t("resendConfirmation")}
            </button>
            {sent && <span className="text-sm text-accent">{t("sentNote")}</span>}
          </div>
          <p className="text-xs text-muted">{t("confirmEmailHint")}</p>
        </div>
      )}

      {/* Behind a disclosure: the warning is the longest paragraph on the
          page and the action is the rarest one on it. */}
      <details className="flex flex-col gap-2 border-t border-border pt-3">
        <summary className="w-fit cursor-pointer text-xs text-clay underline select-none">
          {t("deleteAccount")}
        </summary>
        <div className="mt-2 flex flex-col gap-2">
        {confirmingDelete ? (
          <div className="flex flex-col gap-2">
            <ErrorNote size="xs">
              {t("deleteConfirmQuestion", { email })}
            </ErrorNote>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => accountAction("delete")}
                disabled={loading !== null}
                className="rounded-sm bg-clay px-3.5 py-1.5 text-sm font-semibold text-ivory disabled:opacity-50"
              >
                {t("deleteConfirmButton")}
              </button>
              <button
                type="button"
                onClick={() => setConfirmingDelete(false)}
                className="rounded-sm px-3.5 py-1.5 text-sm text-muted"
              >
                {t("cancelButton")}
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmingDelete(true)}
            disabled={loading !== null || isAdminUser || isSelf}
            className="w-fit rounded-sm border border-clay/40 px-3 py-1 text-[13px] text-clay disabled:opacity-50"
          >
            {t("deleteAccount")}
          </button>
        )}
        <p className="text-xs text-muted">{t("deleteHint")}</p>
        </div>
      </details>

      {error && <ErrorNote>{error}</ErrorNote>}
    </div>
  );
}
