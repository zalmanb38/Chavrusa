import SuspensionGate from "@/components/SuspensionGate";

/**
 * Every signed-in area lives in this route group, so a new member page is
 * behind the suspension screen by default. The group does not appear in any
 * URL. Public pages sit outside it and are built once for everyone.
 */
export default function MemberLayout({ children }: { children: React.ReactNode }) {
  return <SuspensionGate>{children}</SuspensionGate>;
}
