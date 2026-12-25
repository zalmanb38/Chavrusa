// The closed vocabulary for private learning compatibility. One place, shared by the form, the validator and the scorer.
// Mefaresh slugs are plain lowercase ids, one per Mefaresh across all works; the Library's meforshim.json uses the same ids.

export interface DimSpec { own: readonly string[]; wants: readonly string[]; multi: boolean }
export const DIMS: Record<string, DimSpec> = {
  role: { own: ["read_aloud", "listen", "explain", "ask", "take_turns", "flexible"], wants: ["same", "complement", "any"], multi: true },
  pace: { own: ["slow", "moderate", "fast", "flexible"], wants: ["same", "slower", "faster", "any"], multi: false },
  depth: { own: ["girsa", "pshat", "detailed", "iyun", "practical", "flexible"], wants: ["same", "deeper", "lighter", "any"], multi: true },
  atmosphere: { own: ["focused", "mostly_learning", "balanced", "friendship", "flexible"], wants: ["same", "any"], multi: false },
  method: { own: ["translate", "discuss", "qa", "structured", "related", "review", "prepare", "scratch"], wants: ["same", "any"], multi: true },
  goals: { own: ["cover", "deeper", "retain", "consistency"], wants: ["same", "any"], multi: true },
  experience: { own: [], wants: ["similar", "more", "less", "any"], multi: false },
};
export const DIM_KEYS = Object.keys(DIMS);
export const SKILLS = ["text", "language", "iyun", "retain"] as const;

export interface SectionSpec { approach: readonly string[]; sources: readonly string[] }
/** Subject sections. A subject without one uses only the general answers. */
export const SECTIONS: Record<string, SectionSpec> = {
  gemara: {
    approach: ["daf_yomi", "amud_yomi", "girsa", "pshat", "iyun", "halacha_lemaaseh", "review", "flexible"],
    sources: ["main_only", "rashi", "tosfos", "rif", "rosh", "ramban", "rashba", "ritva", "ran", "meiri", "maharsha", "maharam", "pnei_yehoshua", "tzlach", "rae", "other_rishonim", "other_acharonim", "halachic_sources"],
  },
  chumash: {
    approach: ["pshat", "iyun", "review", "flexible"],
    sources: ["main_only", "rashi", "ramban", "ibn_ezra", "rashbam", "sforno", "ohr_hachaim", "kli_yakar", "onkelos", "midrash", "chassidic", "other_meforshim"],
  },
  mishnah: { approach: ["girsa", "pshat", "review", "flexible"], sources: ["main_only", "bartenura", "rambam_mishnah", "tosfos_yom_tov", "tiferes_yisrael", "other_meforshim"] },
  chassidus: {
    approach: ["girsa", "basic", "biurim", "iyun", "compare", "original_sources", "avodah", "related_maamarim"],
    sources: ["main_only", "other_meforshim"],
  },
  rambam: {
    approach: ["one_perek", "three_perakim", "iyun", "practical"],
    sources: ["main_only", "kesef_mishneh", "maggid_mishneh", "lechem_mishneh", "mishneh_lamelech", "raavad", "other_meforshim"],
  },
  halacha: {
    approach: ["practical", "underlying_sources", "flexible"],
    sources: ["main_only", "beis_yosef", "magen_avraham", "taz", "shach", "mishnah_berurah", "shulchan_aruch_harav", "other_meforshim"],
  },
};
const SECTION_OF: Record<string, string> = {
  gemara: "gemara", dafYomi: "gemara", chumash: "chumash", parsha: "chumash", chitas: "chumash", novi: "chumash", mishnah: "mishnah",
  tanya: "chassidus", chassidus: "chassidus", maamorim: "chassidus", sichos: "chassidus", rambam: "rambam", rambamYomi: "rambam",
  halacha: "halacha", smicha: "halacha",
};
/** The section a profile subject belongs to; subjects without one keep their own key (general answers only). */
export const sectionOf = (topic: string): string => SECTION_OF[topic] ?? topic;
