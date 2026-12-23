// Marks every Learning Center page so the navy-and-gold header treatment from
// the Torah Library applies here too. The pages guard themselves (flag, sign-in).
import SuspensionGate from "@/components/SuspensionGate";

export default function LearningLayout({ children }: { children: React.ReactNode }) {
  return (
    <SuspensionGate>
      <div data-library>{children}</div>
    </SuspensionGate>
  );
}
