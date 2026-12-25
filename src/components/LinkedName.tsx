/** A line of text with one name inside it linked to that organisation's site. */
export default function LinkedName({ text, link }: { text: string; link?: { label: string; href: string } }) {
  const at = link ? text.indexOf(link.label) : -1;
  if (!link || at < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, at)}
      <a href={link.href} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-brass">
        {link.label}
      </a>
      {text.slice(at + link.label.length)}
    </>
  );
}
