import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import ImageSlot from "@/components/ImageSlot";
import MessageScreen from "@/components/MessageScreen";

// Reached both by an unmatched URL — via the [...rest] catch-all, which
// exists so that a mistyped address lands here rather than on Next's
// unstyled English default — and by an explicit notFound(). The admin
// routes use the latter deliberately, so that a signed-in non-admin can't
// tell a forbidden page from one that doesn't exist.
export default async function NotFound() {
  const t = await getTranslations("ErrorPages");

  return (
    <MessageScreen
      eyebrow="404"
      title={t("notFoundTitle")}
      body={t("notFoundBody")}
      actions={
        <Link
          href="/"
          className="rounded-sm bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground"
        >
          {t("backHome")}
        </Link>
      }
    >
      <ImageSlot
        direction="A well-worn siddur"
        src="/photos/p8-worn-siddur.jpg"
        alt=""
        height={168}
        className="mb-8 max-w-[22rem]"
      />
    </MessageScreen>
  );
}
