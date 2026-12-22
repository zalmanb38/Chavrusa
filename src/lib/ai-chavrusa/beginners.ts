// Guidance for a member who does not name a sefer: which works to put before
// the model, in an order that follows the interests, time and goals they
// mention. These are openings, not a limit on what the AI may recommend: a
// member who names any sefer or topic goes through the normal catalogue search.
//
// The words are matched in memory for this one request and never stored.

import { normalizeTitle } from "../library/search";

type Interest = "chassidus" | "character" | "practical" | "mishnah" | "gemara" | "chumash" | "short";

export interface Starter {
  workId: string;
  /** Interests this work answers well. */
  fits: readonly Interest[];
  /** Background for the model on who the work may suit. Never shown to members or returned by the API. */
  note: string;
}

/**
 * In default order. The first four are Zalman's approved general
 * recommendations (22 Dec 2026); Tanya, Mishnah and introductory Gemara were
 * added at his request. Change only with his approval.
 */
export const STARTERS: readonly Starter[] = [
  { workId: "W0001", fits: ["chumash"], note: "Chumash, the beginning of the Torah itself. Suits someone who wants the foundation, likes narrative, or wants to follow the weekly parsha." },
  { workId: "W0104", fits: ["character", "mishnah", "short"], note: "Mishnah of short sayings on character and conduct. Suits someone who wants brief pieces to discuss, with little background needed." },
  { workId: "W0179", fits: ["practical"], note: "A concise work on daily Jewish practice. Suits someone who wants to become familiar with practical topics; questions about what to do in practice still go to their rabbi." },
  { workId: "W0177", fits: ["short", "chassidus"], note: "A short entry for each day of the year. Suits someone with only a few minutes, or who wants a daily taste of Chassidus." },
  { workId: "W0140", fits: ["chassidus"], note: "The foundational work of Chabad Chassidus, on inner life and serving Hashem. Suits someone drawn to the soul, purpose or personal growth; best begun with an introduction or guided lessons, slowly, ideally with a teacher or chavrusa." },
  { workId: "W0040", fits: ["mishnah", "short"], note: "The opening masechta of the Mishnah, about Shema, tefillah and brachos. Suits someone who wants the structure of the Oral Torah in small units, and is a good step before Gemara." },
  { workId: "W0041", fits: ["gemara"], note: "The opening masechta of the Talmud Bavli. Suits someone who enjoys analysis and discussion; more demanding, so best begun with a guided shiur or an experienced chavrusa and only a few lines at a time." },
];

const words = (s: string) => s.split(" ");

const INTEREST_WORDS: Record<Interest, ReadonlySet<string>> = {
  chassidus: new Set(words("chassidus chasidus chassidut chasidut hasidut hassidut chassidic hasidic soul spiritual spirituality spiritually meaning meaningful inner purpose חסידות נשמה רוחניות רוחני משמעות hassidout âme spiritualité spirituel sens jasidut alma espiritualidad espiritual sentido")),
  character: new Set(words("character ethics ethical middos middot midos midot values kindness growth grow relationships מידות מוסר ערכים éthique caractère valeurs ética carácter valores")),
  practical: new Set(words("halacha halachah halakha halachos halachot practical practice practices mitzvos mitzvot mitzvah laws הלכה הלכות מעשי מצוות מצווה pratique pratiques mitsvot halajá práctica práctico")),
  mishnah: new Set(words("mishnah mishna mishnayos mishnayot משנה משניות michna mishná")),
  gemara: new Set(words("gemara gemora gemarah talmud analysis analytical logic גמרא תלמוד עיון guemara analyse guemará análisis")),
  chumash: new Set(words("chumash parsha parshah parashah bible tanach tanakh story stories חומש פרשה פרשת השבוע תנך סיפורים סיפור houmach paracha histoire histoires jumash parashá historias historia")),
  short: new Set(words("minutes minute short brief quick busy time דקות קצר זמן עסוק עסוקה minutos poco tiempo corto ocupado court temps peu occupé")),
};

/** Words that do not say which sefer or topic is meant (normalized form, en/he/fr/es). */
const GENERIC = new Set([
  ...words("a an the of in on for to and but so if is are was what where how when which who why do does did i my me with about find learn study explain help torah learning learner learned studying begin beginning beginner beginners start starting started new newcomer first next step steps should can could would want like love need please am im ive id be been ever never before no not dont doesnt any some something anything background experience know knowledge nothing little bit at all from scratch jewish judaism yiddishkeit good best right way place basic basics sefer seforim sefarim book books text texts chavrusa partner together us we you your it this that have has had only just there suggest recommend tell show give somewhere today day daily every week weekly per each sure unsure idea ideas interested interest interests really more into read reading hebrew aramaic life completely totally very much"),
  ...words("איך כיצד מה איפה היכן מאיפה מהיכן אני אנחנו רוצה רוצים להתחיל מתחיל מתחילים מתחילה התחלה ללמוד לימוד תורה התורה חדש חדשה בלימוד לי של את עם אין רקע ידע ספר ספרים כדאי אפשר צריך הכי טוב מומלץ חברותא לא יודע יודעת בטוח בטוחה מתעניין מתעניינת אבל רק ביום יש"),
  ...words("à en et mais pour comment par où ou commencer débuter debuter débutant débutante étudier etudier apprendre étude etude le les l de du des d un une je j ne n pas sais veux voudrais souhaite suis nouveau nouvelle dois devrais puis quoi quel quelle livre livres sans aucune connaissance connaissances tora intéresse intéressé m seulement jour ai la"),
  ...words("y pero para cómo como por dónde donde empezar empiezo comenzar comienzo principiante estudiar estudio aprender el los las del yo quiero quisiera soy nuevo nueva debo debería puedo qué que cuál cual libro libros sin conocimientos torá no sé interesa me solo al día tengo"),
]);

/** The member says they are beginning, unsure, or asks to be guided. */
const SEEKS_GUIDANCE =
  /\b(begin\w*|start\w*|beginner\w*|new to|no (background|idea)|not sure|unsure|don'?t know (what|where|how)|recommend\w*|suggest\w*|what should (i|we) (learn|study)|interested in|commencer|d[eé]but\w*|par où|ne sais pas|empezar|empiezo|comenzar|comienzo|principiante|no s[eé])\b|להתחיל|מתחיל|התחלה|לא יודע|לא בטוח|ממליץ|מומלץ/i;

const tokens = (question: string) => normalizeTitle(question.replace(/[-–—]/g, " ")).split(" ").filter(Boolean);
/** The word itself, and a Hebrew word without one attached prefix letter (בחסידות, המשנה). */
const forms = (word: string) => (/^[בהולמש][א-ת]{3,}$/.test(word) ? [word, word.slice(1)] : [word]);
const interestOf = (word: string) =>
  (Object.keys(INTEREST_WORDS) as Interest[]).filter((k) => forms(word).some((f) => INTEREST_WORDS[k].has(f)));

/** True for words that only describe the learner or a broad area, so a title match on them would mislead. */
export function saysNoSefer(phrase: string): boolean {
  const all = tokens(phrase);
  return all.length > 0 && all.every((w) => forms(w).some((f) => GENERIC.has(f)) || /^\d+$/.test(w) || interestOf(w).length > 0);
}

export function seeksGuidance(question: string): boolean {
  return SEEKS_GUIDANCE.test(question.normalize("NFKC").replace(/[\u2018\u2019]/g, "'"));
}

/** The starting works, best fit for what the member mentioned first; the default order breaks ties. */
export function startersFor(question: string): Starter[] {
  const mentioned = tokens(question).flatMap(interestOf);
  const score = (s: Starter) => {
    // A stated subject counts for more than how much time they have.
    const subjects = new Set(mentioned.filter((i) => i !== "short" && s.fits.includes(i)));
    return subjects.size * 2 + (mentioned.includes("short") && s.fits.includes("short") ? 1 : 0);
  };
  return STARTERS.map((s, i) => ({ s, i, n: score(s) }))
    .sort((a, b) => b.n - a.n || a.i - b.i)
    .map((x) => x.s);
}
