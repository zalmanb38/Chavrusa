"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { createClient } from "@/lib/supabase/client";

export default function LogoutButton({
  className = "library-logout text-[14.5px] hover:text-slate-600 hover:underline focus-visible:text-slate-600 focus-visible:underline active:text-slate-600 active:underline",
}: {
  // The menu renders Log Out as one of its chips, so it needs the chip's
  // styling; the wide nav keeps the quiet default.
  className?: string;
}) {
  const t = useTranslations("Nav");
  const router = useRouter();

  async function handleLogout() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/");
    router.refresh();
  }

  return (
    <button
      type="button"
      onClick={handleLogout}
      className={`${className ?? ""} whitespace-nowrap`}
    >
      {t("logout")}
    </button>
  );
}
