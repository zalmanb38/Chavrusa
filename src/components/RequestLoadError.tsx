"use client";

import { useRouter } from "@/i18n/navigation";
import { useTranslations } from "next-intl";

export default function RequestLoadError({ message }: { message: string }) {
  const router = useRouter();
  const t = useTranslations("ErrorPages");
  return (
    <div role="status" className="flex flex-wrap items-center gap-3 py-2">
      <span>{message}</span>
      <button type="button" className="underline" onClick={() => router.refresh()}>
        {t("tryAgain")}
      </button>
    </div>
  );
}
