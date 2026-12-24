/** The admin pages share the site's heading face and gold rule, so the area reads as part of Chavrusa Link. */
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <div className="contents [&_h1]:font-serif [&_h1]:text-[var(--heading)] [&_h2]:font-serif [&_nav]:border-b-[#c48f2a]">{children}</div>;
}
