import { getTranslations } from "next-intl/server";
import ContactForm from "@/components/ContactForm";
import YourDataCard from "@/components/learning/YourDataCard";
import MessageScreen from "@/components/MessageScreen";
import { learningStorageState } from "@/lib/learning-center/server";
import { getRequestAuth } from "@/lib/supabase/request-auth";

/**
 * Wraps every member area. A suspended account is shown the suspension
 * screen in place of the page, so it cannot keep using the app by
 * navigating straight to a URL. Public pages (home, library, legal) are
 * built once for everyone and do not read the session; they hold nothing
 * a suspended member may not see. The database refuses a suspended
 * member's writes regardless of what any page renders.
 */
export default async function SuspensionGate({ children }: { children: React.ReactNode }) {
  const { supabase, user } = await getRequestAuth();
  let suspended = false;
  if (user) {
    const { data: profile } = await supabase.from("profiles").select("suspended").eq("id", user.id).maybeSingle();
    suspended = profile?.suspended ?? false;
  }
  if (!suspended) return <>{children}</>;

  const t = await getTranslations("Common");
  const tContact = await getTranslations("Contact");
  // A suspended member can still take or erase their own saved learning data.
  // Skipped where the learning tables do not exist, so no dead controls show.
  const showData = (await learningStorageState()) !== "absent";

  return (
    <>
      <MessageScreen
        title={t("suspendedTitle")}
        body={t("suspendedBody")}
        actions={
          <a
            href="#suspended-contact"
            className="rounded-sm bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground"
          >
            {t("suspendedContact")}
          </a>
        }
      />
      {/* Suspension replaces every member page, so the two things a
          suspended member is still owed sit on this screen: a way to reach
          support, and their own data. Neither gives access to anything else. */}
      <div className="mx-auto grid w-full max-w-2xl gap-10 px-4 pb-16">
        <section id="suspended-contact" aria-labelledby="suspended-contact-h" className="scroll-mt-24">
          <h2 id="suspended-contact-h" className="mb-4 text-[1.375rem] font-semibold">
            {tContact("title")}
          </h2>
          <ContactForm />
        </section>
        {showData && <YourDataCard headingId="suspended-data-h" />}
      </div>
    </>
  );
}
