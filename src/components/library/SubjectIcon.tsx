// Decorative outline icons for the subject arches (aria-hidden; the subject name carries the meaning). Neutral,
// learning-related shapes only.

const PATH: Record<string, string> = {
  Tanach: "M5 4h11a3 3 0 013 3v13H8a3 3 0 01-3-3zM9 8h7M9 12h7",
  Mishnah: "M5 5h14v14H5zM9 9h6M9 13h6",
  Gemara: "M4 6c3-2 6-2 8 0 2-2 5-2 8 0v12c-3-2-6-2-8 0-2-2-5-2-8 0zM12 6v12",
  "Chabad Chassidus": "M12 3c1.800 2.200 3 3.500 3 5a3 3 0 01-6 0c0-1.500 1.200-2.800 3-5zM8 12h8v9H8zM12 12v9",
  Halacha: "M6 4h9l4 4v12H6zM9 12h7M9 16h7",
  Rambam: "M12 4a8 8 0 100 16 8 8 0 000-16zM12 8v4l3 2",
  "Mussar and Hashkafa": "M12 4v15M7 20h10M4 8h16M4 8l-2.500 6h5zM20 8l-2.500 6h5z",
  Midrash: "M6 3h12v18l-6-4-6 4z",
  Kabbalah: "M12 3.500a2 2 0 100 4 2 2 0 000-4zM6 16.500a2 2 0 100 4 2 2 0 000-4zM18 16.500a2 2 0 100 4 2 2 0 000-4zM12 7.500v4M12 11.500l-5 5M12 11.500l5 5",
  Chassidus: "M12 21s-7-4.500-7-10a4 4 0 017-2.500A4 4 0 0119 11c0 5.500-7 10-7 10z",
};

export default function SubjectIcon({ category, className = "h-7 w-7" }: { category: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d={PATH[category] ?? PATH.Tanach} />
    </svg>
  );
}
