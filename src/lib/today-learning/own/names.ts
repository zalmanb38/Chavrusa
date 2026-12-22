// Names shown on the panel: months and the weekly parshiyot, as Ashkenazi transliteration and Hebrew without vowel
// points. Written out here (not read from a calendar package); checked against Hebcal's output in
// scripts/test-own-provider.mjs.
import { ADAR_I, ADAR_II, AV, CHESHVAN, ELUL, IYYAR, KISLEV, NISAN, SHVAT, SIVAN, TAMUZ, TEVET, TISHREI } from "./hebrew-calendar";

export interface Pair { latin: string; hebrew: string }

/** The 54 parshiyot in Torah order; index 0 is Bereshis and 53 is Vezos Haberakhah. */
export const PARSHIYOT: readonly Pair[] = ([
  ["Bereshis", "בראשית"], ["Noach", "נח"], ["Lech-Lecha", "לך־לך"], ["Vayera", "וירא"], ["Chayei Sara", "חיי שרה"], ["Toldos", "תולדות"], ["Vayetzei", "ויצא"],
  ["Vayishlach", "וישלח"], ["Vayeshev", "וישב"], ["Miketz", "מקץ"], ["Vayigash", "ויגש"], ["Vayechi", "ויחי"], ["Shemos", "שמות"], ["Vaera", "וארא"], ["Bo", "בא"],
  ["Beshalach", "בשלח"], ["Yisro", "יתרו"], ["Mishpatim", "משפטים"], ["Terumah", "תרומה"], ["Tetzaveh", "תצוה"], ["Ki Sisa", "כי תשא"], ["Vayakhel", "ויקהל"],
  ["Pekudei", "פקודי"], ["Vayikra", "ויקרא"], ["Tzav", "צו"], ["Shmini", "שמיני"], ["Tazria", "תזריע"], ["Metzora", "מצרע"], ["Achrei Mos", "אחרי מות"],
  ["Kedoshim", "קדשים"], ["Emor", "אמור"], ["Behar", "בהר"], ["Bechukosai", "בחקתי"], ["Bamidbar", "במדבר"], ["Nasso", "נשא"], ["Beha’aloscha", "בהעלתך"],
  ["Sh'lach", "שלח־לך"], ["Korach", "קורח"], ["Chukas", "חוקת"], ["Balak", "בלק"], ["Pinchas", "פינחס"], ["Matos", "מטות"], ["Masei", "מסעי"], ["Devarim", "דברים"],
  ["Vaeschanan", "ואתחנן"], ["Eikev", "עקב"], ["Re'eh", "ראה"], ["Shoftim", "שופטים"], ["Ki Seitzei", "כי־תצא"], ["Ki Savo", "כי־תבוא"], ["Nitzavim", "נצבים"],
  ["Vayeilech", "וילך"], ["Ha'azinu", "האזינו"], ["Vezos Haberakhah", "וזאת הברכה"],
] as const).map(([latin, hebrew]) => ({ latin, hebrew }));

/** The month name for a month number in a year (month 12 is Adar in a plain year and Adar I in a leap year). */
export function monthName(month: number, leap: boolean): Pair {
  switch (month) {
    case NISAN: return { latin: "Nisan", hebrew: "ניסן" };
    case IYYAR: return { latin: "Iyyar", hebrew: "אייר" };
    case SIVAN: return { latin: "Sivan", hebrew: "סיון" };
    case TAMUZ: return { latin: "Tamuz", hebrew: "תמוז" };
    case AV: return { latin: "Av", hebrew: "אב" };
    case ELUL: return { latin: "Elul", hebrew: "אלול" };
    case TISHREI: return { latin: "Tishrei", hebrew: "תשרי" };
    case CHESHVAN: return { latin: "Cheshvan", hebrew: "חשון" };
    case KISLEV: return { latin: "Kislev", hebrew: "כסלו" };
    case TEVET: return { latin: "Teves", hebrew: "טבת" };
    case SHVAT: return { latin: "Sh'vat", hebrew: "שבט" };
    case ADAR_I: return leap ? { latin: "Adar I", hebrew: "אדר א׳" } : { latin: "Adar", hebrew: "אדר" };
    case ADAR_II: return { latin: "Adar II", hebrew: "אדר ב׳" };
    default: throw new RangeError(`bad month ${month}`);
  }
}

export function ordinal(n: number): string {
  const v = n % 100;
  if (v >= 11 && v <= 13) return `${n}th`;
  return `${n}${n % 10 === 1 ? "st" : n % 10 === 2 ? "nd" : n % 10 === 3 ? "rd" : "th"}`;
}

/** Arukh HaShulchan Yomi: the four sections of the Arukh HaShulchan, by the name Sefaria uses. */
export const AHSY_SECTION_NAMES: Record<string, Pair> = {
  "Orach Chaim": { latin: "Orach Chaim", hebrew: "אורח חיים" },
  "Yoreh De'ah": { latin: "Yoreh De’ah", hebrew: "יורה דעה" },
  "Even HaEzer": { latin: "Even HaEzer", hebrew: "אבן העזר" },
  "Choshen Mishpat": { latin: "Choshen Mishpat", hebrew: "חושן משפט" },
};

/** 929: the 39 books by the name Sefaria uses (also the link), in Ashkenazi transliteration and Hebrew without vowel points. */
export const TANAKH_NAMES: Record<string, Pair> = Object.fromEntries(
  ([
    ["Genesis", "Bereshis", "בראשית"], ["Exodus", "Shemos", "שמות"], ["Leviticus", "Vayikra", "ויקרא"], ["Numbers", "Bamidbar", "במדבר"], ["Deuteronomy", "Devarim", "דברים"],
    ["Joshua", "Yehoshua", "יהושע"], ["Judges", "Shoftim", "שופטים"], ["I Samuel", "Shmuel I", "שמואל א"], ["II Samuel", "Shmuel II", "שמואל ב"],
    ["I Kings", "Melachim I", "מלכים א"], ["II Kings", "Melachim II", "מלכים ב"], ["Isaiah", "Yeshayahu", "ישעיהו"], ["Jeremiah", "Yirmiyahu", "ירמיהו"],
    ["Ezekiel", "Yechezkel", "יחזקאל"], ["Hosea", "Hoshea", "הושע"], ["Joel", "Yoel", "יואל"], ["Amos", "Amos", "עמוס"], ["Obadiah", "Ovadiah", "עובדיה"],
    ["Jonah", "Yonah", "יונה"], ["Micah", "Michah", "מיכה"], ["Nachum", "Nachum", "נחום"], ["Habakkuk", "Chavakuk", "חבקוק"], ["Zephaniah", "Tzefaniah", "צפניה"],
    ["Haggai", "Chagai", "חגי"], ["Zechariah", "Zecharyah", "זכריה"], ["Malachi", "Malachi", "מלאכי"], ["Psalms", "Tehillim", "תהילים"], ["Proverbs", "Mishlei", "משלי"],
    ["Job", "Iyov", "איוב"], ["Song of Songs", "Shir Hashirim", "שיר השירים"], ["Ruth", "Rus", "רות"], ["Lamentations", "Eichah", "איכה"], ["Ecclesiastes", "Koheles", "קהלת"],
    ["Esther", "Esther", "אסתר"], ["Daniel", "Daniel", "דניאל"], ["Ezra", "Ezra", "עזרא"], ["Nehemiah", "Nechemiah", "נחמיה"],
    ["I Chronicles", "Divrei Hayamim I", "דברי הימים א"], ["II Chronicles", "Divrei Hayamim II", "דברי הימים ב"],
  ] as const).map(([key, latin, hebrew]) => [key, { latin, hebrew }]),
);
