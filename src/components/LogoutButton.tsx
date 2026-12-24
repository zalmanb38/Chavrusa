"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { refreshSessionCounts } from "@/lib/session-refresh";

export default function LogoutButton({
  className = "library-logout text-[14.5px] hover:text-slate-600 hover:underline focus-visible:text-slate-600 focus-visible:underline active:text-slate-600 active:underline",
}: {
  // The menu renders Log Out as one of its chips, so it needs the chip's
  // styling; the wide nav keeps the quiet default.
  className?: string;
}) {
  const t = useTranslations("Nav");
  const tAuth = useTranslations("Auth");
  const locale = useLocale();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  async function handleLogout() {
    if (pending) return;
    setPending(true);
    setFailed(false);
    try {
      const { error } = await createClient().auth.signOut();
      if (error) throw error;
    } catch {
      // Still signed in: say so and let the member try again.
      setPending(false);
      setFailed(true);
      return;
    }
    // Make the header signed-out straight away (it is client state, and the address may not change when the
    // member is already on a public page), then load the public home page from scratch. A full load drops
    // every cached member page, so Back and Refresh cannot show signed-in content.
    refreshSessionCounts();
    window.location.assign(`/${locale}`);
  }

  return (
    <>
      <button
        type="button"
        onClick={handleLogout}
        disabled={pending}
        aria-busy={pending}
        className={`${className ?? ""} whitespace-nowrap ${pending ? "cursor-wait opacity-60" : ""}`}
      >
        {t("logout")}
      </button>
      {failed ? (
        <span role="alert" className="text-xs text-clay">
          {tAuth("genericError")}
        </span>
      ) : null}
    </>
  );
}
