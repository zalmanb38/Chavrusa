import SuspensionGate from "@/components/SuspensionGate";

export default function Layout({ children }: { children: React.ReactNode }) {
  return <SuspensionGate>{children}</SuspensionGate>;
}
