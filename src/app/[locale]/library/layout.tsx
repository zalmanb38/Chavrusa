// Marks every library page so the library-specific navy header treatment in
// globals.css applies here and nowhere else.
export default function LibraryLayout({ children }: { children: React.ReactNode }) {
  return <div data-library>{children}</div>;
}
