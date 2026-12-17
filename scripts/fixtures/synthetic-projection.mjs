// Deterministic synthetic Library projections for tests and benchmarks. Test data only: never part of src/content.
// Includes the awkward cases: duplicate resource ids, equal editorial orders, standalone resources, associations to
// unknown works, several associations, every format, and duplicate work ids.

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const CATEGORIES = ["Chumash", "Neviim", "Kesuvim", "Mishnah", "Gemara", "Halacha", "Chabad Chassidus", "Mussar", "Kabbalah", "Tanya"];
const FORMATS = ["text", "text", "text", "audio", "video", "catalogue", "mixed", "media"];

export function syntheticProjection(resourceCount, workCount = Math.max(40, Math.round(resourceCount / 9)), seed = 7) {
  const rand = rng(seed);
  const works = [];
  for (let i = 0; i < workCount; i++) {
    works.push({ id: `w${i}`, order: Math.floor(rand() * workCount * 0.8), category: CATEGORIES[Math.floor(rand() * CATEGORIES.length)], hebrewTitle: `ספר ${i}` });
  }
  works.push({ id: "w0", order: 3, category: "Halacha" }); // duplicate work id: the later entry wins in the lookup
  const resources = [];
  for (let i = 0; i < resourceCount; i++) {
    const n = rand() < 0.15 ? 0 : rand() < 0.75 ? 1 : 2 + Math.floor(rand() * 3);
    const associations = [];
    for (let j = 0; j < n; j++) {
      const unknown = rand() < 0.03;
      associations.push({ workId: unknown ? `missing${j}` : `w${Math.floor(rand() * workCount)}`, relationship: "work_landing" });
    }
    resources.push({
      id: `r${Math.floor(rand() * resourceCount * 0.98)}`, // collisions create duplicate ids
      order: Math.floor(rand() * resourceCount * 0.5), // collisions create equal orders
      format: FORMATS[Math.floor(rand() * FORMATS.length)],
      associations,
    });
  }
  return { schema: "chavrusa-library-projection-1", works, resources };
}
