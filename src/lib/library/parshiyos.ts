// The 54 individual Parshiyos of the five Chumashim, in canonical Torah order. Navigation subdivisions of a Chumash, never
// Sefarim: they add nothing to the work count. Ranges are chapter:verse start and end, taken from Sefaria's published Parasha
// structure of each book; the same ranges appear on the publisher indexes. Double-portion Shabbosos in the calendar do not
// merge entries here: every portion stays separate.
// Pure and import-free, so the tests can load it.

export interface Parsha {
  workId: string;
  slug: string;
  latin: string;
  hebrew: string;
  from: [number, number];
  to: [number, number];
}

export const PARSHIYOS: readonly Parsha[] = [
  {
    "workId": "W0001",
    "slug": "bereishis",
    "latin": "Bereishis",
    "hebrew": "בראשית",
    "from": [
      1,
      1
    ],
    "to": [
      6,
      8
    ]
  },
  {
    "workId": "W0001",
    "slug": "noach",
    "latin": "Noach",
    "hebrew": "נח",
    "from": [
      6,
      9
    ],
    "to": [
      11,
      32
    ]
  },
  {
    "workId": "W0001",
    "slug": "lech-lecha",
    "latin": "Lech Lecha",
    "hebrew": "לך לך",
    "from": [
      12,
      1
    ],
    "to": [
      17,
      27
    ]
  },
  {
    "workId": "W0001",
    "slug": "vayeira",
    "latin": "Vayeira",
    "hebrew": "וירא",
    "from": [
      18,
      1
    ],
    "to": [
      22,
      24
    ]
  },
  {
    "workId": "W0001",
    "slug": "chayei-sarah",
    "latin": "Chayei Sarah",
    "hebrew": "חיי שרה",
    "from": [
      23,
      1
    ],
    "to": [
      25,
      18
    ]
  },
  {
    "workId": "W0001",
    "slug": "toldos",
    "latin": "Toldos",
    "hebrew": "תולדות",
    "from": [
      25,
      19
    ],
    "to": [
      28,
      9
    ]
  },
  {
    "workId": "W0001",
    "slug": "vayeitzei",
    "latin": "Vayeitzei",
    "hebrew": "ויצא",
    "from": [
      28,
      10
    ],
    "to": [
      32,
      3
    ]
  },
  {
    "workId": "W0001",
    "slug": "vayishlach",
    "latin": "Vayishlach",
    "hebrew": "וישלח",
    "from": [
      32,
      4
    ],
    "to": [
      36,
      43
    ]
  },
  {
    "workId": "W0001",
    "slug": "vayeishev",
    "latin": "Vayeishev",
    "hebrew": "וישב",
    "from": [
      37,
      1
    ],
    "to": [
      40,
      23
    ]
  },
  {
    "workId": "W0001",
    "slug": "mikeitz",
    "latin": "Mikeitz",
    "hebrew": "מקץ",
    "from": [
      41,
      1
    ],
    "to": [
      44,
      17
    ]
  },
  {
    "workId": "W0001",
    "slug": "vayigash",
    "latin": "Vayigash",
    "hebrew": "ויגש",
    "from": [
      44,
      18
    ],
    "to": [
      47,
      27
    ]
  },
  {
    "workId": "W0001",
    "slug": "vayechi",
    "latin": "Vayechi",
    "hebrew": "ויחי",
    "from": [
      47,
      28
    ],
    "to": [
      50,
      26
    ]
  },
  {
    "workId": "W0002",
    "slug": "shemos",
    "latin": "Shemos",
    "hebrew": "שמות",
    "from": [
      1,
      1
    ],
    "to": [
      6,
      1
    ]
  },
  {
    "workId": "W0002",
    "slug": "vaeira",
    "latin": "Va’eira",
    "hebrew": "וארא",
    "from": [
      6,
      2
    ],
    "to": [
      9,
      35
    ]
  },
  {
    "workId": "W0002",
    "slug": "bo",
    "latin": "Bo",
    "hebrew": "בא",
    "from": [
      10,
      1
    ],
    "to": [
      13,
      16
    ]
  },
  {
    "workId": "W0002",
    "slug": "beshalach",
    "latin": "Beshalach",
    "hebrew": "בשלח",
    "from": [
      13,
      17
    ],
    "to": [
      17,
      16
    ]
  },
  {
    "workId": "W0002",
    "slug": "yisro",
    "latin": "Yisro",
    "hebrew": "יתרו",
    "from": [
      18,
      1
    ],
    "to": [
      20,
      23
    ]
  },
  {
    "workId": "W0002",
    "slug": "mishpatim",
    "latin": "Mishpatim",
    "hebrew": "משפטים",
    "from": [
      21,
      1
    ],
    "to": [
      24,
      18
    ]
  },
  {
    "workId": "W0002",
    "slug": "terumah",
    "latin": "Terumah",
    "hebrew": "תרומה",
    "from": [
      25,
      1
    ],
    "to": [
      27,
      19
    ]
  },
  {
    "workId": "W0002",
    "slug": "tetzaveh",
    "latin": "Tetzaveh",
    "hebrew": "תצוה",
    "from": [
      27,
      20
    ],
    "to": [
      30,
      10
    ]
  },
  {
    "workId": "W0002",
    "slug": "ki-sisa",
    "latin": "Ki Sisa",
    "hebrew": "כי תשא",
    "from": [
      30,
      11
    ],
    "to": [
      34,
      35
    ]
  },
  {
    "workId": "W0002",
    "slug": "vayakhel",
    "latin": "Vayakhel",
    "hebrew": "ויקהל",
    "from": [
      35,
      1
    ],
    "to": [
      38,
      20
    ]
  },
  {
    "workId": "W0002",
    "slug": "pekudei",
    "latin": "Pekudei",
    "hebrew": "פקודי",
    "from": [
      38,
      21
    ],
    "to": [
      40,
      38
    ]
  },
  {
    "workId": "W0003",
    "slug": "vayikra",
    "latin": "Vayikra",
    "hebrew": "ויקרא",
    "from": [
      1,
      1
    ],
    "to": [
      5,
      26
    ]
  },
  {
    "workId": "W0003",
    "slug": "tzav",
    "latin": "Tzav",
    "hebrew": "צו",
    "from": [
      6,
      1
    ],
    "to": [
      8,
      36
    ]
  },
  {
    "workId": "W0003",
    "slug": "shemini",
    "latin": "Shemini",
    "hebrew": "שמיני",
    "from": [
      9,
      1
    ],
    "to": [
      11,
      47
    ]
  },
  {
    "workId": "W0003",
    "slug": "tazria",
    "latin": "Tazria",
    "hebrew": "תזריע",
    "from": [
      12,
      1
    ],
    "to": [
      13,
      59
    ]
  },
  {
    "workId": "W0003",
    "slug": "metzora",
    "latin": "Metzora",
    "hebrew": "מצורע",
    "from": [
      14,
      1
    ],
    "to": [
      15,
      33
    ]
  },
  {
    "workId": "W0003",
    "slug": "acharei-mos",
    "latin": "Acharei Mos",
    "hebrew": "אחרי מות",
    "from": [
      16,
      1
    ],
    "to": [
      18,
      30
    ]
  },
  {
    "workId": "W0003",
    "slug": "kedoshim",
    "latin": "Kedoshim",
    "hebrew": "קדושים",
    "from": [
      19,
      1
    ],
    "to": [
      20,
      27
    ]
  },
  {
    "workId": "W0003",
    "slug": "emor",
    "latin": "Emor",
    "hebrew": "אמור",
    "from": [
      21,
      1
    ],
    "to": [
      24,
      23
    ]
  },
  {
    "workId": "W0003",
    "slug": "behar",
    "latin": "Behar",
    "hebrew": "בהר",
    "from": [
      25,
      1
    ],
    "to": [
      26,
      2
    ]
  },
  {
    "workId": "W0003",
    "slug": "bechukosai",
    "latin": "Bechukosai",
    "hebrew": "בחוקותי",
    "from": [
      26,
      3
    ],
    "to": [
      27,
      34
    ]
  },
  {
    "workId": "W0004",
    "slug": "bamidbar",
    "latin": "Bamidbar",
    "hebrew": "במדבר",
    "from": [
      1,
      1
    ],
    "to": [
      4,
      20
    ]
  },
  {
    "workId": "W0004",
    "slug": "naso",
    "latin": "Naso",
    "hebrew": "נשא",
    "from": [
      4,
      21
    ],
    "to": [
      7,
      89
    ]
  },
  {
    "workId": "W0004",
    "slug": "behaaloscha",
    "latin": "Beha’aloscha",
    "hebrew": "בהעלותך",
    "from": [
      8,
      1
    ],
    "to": [
      12,
      16
    ]
  },
  {
    "workId": "W0004",
    "slug": "shelach",
    "latin": "Shelach",
    "hebrew": "שלח",
    "from": [
      13,
      1
    ],
    "to": [
      15,
      41
    ]
  },
  {
    "workId": "W0004",
    "slug": "korach",
    "latin": "Korach",
    "hebrew": "קרח",
    "from": [
      16,
      1
    ],
    "to": [
      18,
      32
    ]
  },
  {
    "workId": "W0004",
    "slug": "chukas",
    "latin": "Chukas",
    "hebrew": "חקת",
    "from": [
      19,
      1
    ],
    "to": [
      22,
      1
    ]
  },
  {
    "workId": "W0004",
    "slug": "balak",
    "latin": "Balak",
    "hebrew": "בלק",
    "from": [
      22,
      2
    ],
    "to": [
      25,
      9
    ]
  },
  {
    "workId": "W0004",
    "slug": "pinchas",
    "latin": "Pinchas",
    "hebrew": "פינחס",
    "from": [
      25,
      10
    ],
    "to": [
      30,
      1
    ]
  },
  {
    "workId": "W0004",
    "slug": "matos",
    "latin": "Matos",
    "hebrew": "מטות",
    "from": [
      30,
      2
    ],
    "to": [
      32,
      42
    ]
  },
  {
    "workId": "W0004",
    "slug": "masei",
    "latin": "Masei",
    "hebrew": "מסעי",
    "from": [
      33,
      1
    ],
    "to": [
      36,
      13
    ]
  },
  {
    "workId": "W0005",
    "slug": "devarim",
    "latin": "Devarim",
    "hebrew": "דברים",
    "from": [
      1,
      1
    ],
    "to": [
      3,
      22
    ]
  },
  {
    "workId": "W0005",
    "slug": "vaeschanan",
    "latin": "Va’eschanan",
    "hebrew": "ואתחנן",
    "from": [
      3,
      23
    ],
    "to": [
      7,
      11
    ]
  },
  {
    "workId": "W0005",
    "slug": "eikev",
    "latin": "Eikev",
    "hebrew": "עקב",
    "from": [
      7,
      12
    ],
    "to": [
      11,
      25
    ]
  },
  {
    "workId": "W0005",
    "slug": "reeh",
    "latin": "Re’eh",
    "hebrew": "ראה",
    "from": [
      11,
      26
    ],
    "to": [
      16,
      17
    ]
  },
  {
    "workId": "W0005",
    "slug": "shoftim",
    "latin": "Shoftim",
    "hebrew": "שפטים",
    "from": [
      16,
      18
    ],
    "to": [
      21,
      9
    ]
  },
  {
    "workId": "W0005",
    "slug": "ki-seitzei",
    "latin": "Ki Seitzei",
    "hebrew": "כי תצא",
    "from": [
      21,
      10
    ],
    "to": [
      25,
      19
    ]
  },
  {
    "workId": "W0005",
    "slug": "ki-savo",
    "latin": "Ki Savo",
    "hebrew": "כי תבוא",
    "from": [
      26,
      1
    ],
    "to": [
      29,
      8
    ]
  },
  {
    "workId": "W0005",
    "slug": "nitzavim",
    "latin": "Nitzavim",
    "hebrew": "נצבים",
    "from": [
      29,
      9
    ],
    "to": [
      30,
      20
    ]
  },
  {
    "workId": "W0005",
    "slug": "vayeilech",
    "latin": "Vayeilech",
    "hebrew": "וילך",
    "from": [
      31,
      1
    ],
    "to": [
      31,
      30
    ]
  },
  {
    "workId": "W0005",
    "slug": "haazinu",
    "latin": "Ha’azinu",
    "hebrew": "האזינו",
    "from": [
      32,
      1
    ],
    "to": [
      32,
      52
    ]
  },
  {
    "workId": "W0005",
    "slug": "vezos-haberachah",
    "latin": "Vezos Haberachah",
    "hebrew": "וזאת הברכה",
    "from": [
      33,
      1
    ],
    "to": [
      34,
      12
    ]
  }
] as unknown as readonly Parsha[];

export function parshiyosOf(workId: string): Parsha[] {
  return PARSHIYOS.filter((p) => p.workId === workId);
}

export function findParsha(workId: string, slug: string | undefined): Parsha | null {
  return (slug && PARSHIYOS.find((p) => p.workId === workId && p.slug === slug)) || null;
}

/** "1:1–6:8" style label (chapter:verse, digits only: no wording to translate). */
export function parshaRange(p: Parsha): string {
  return `${p.from[0]}:${p.from[1]}–${p.to[0]}:${p.to[1]}`;
}

type NumericScope = { scheme: "numeric"; from: number[]; to: number[] };

/**
 * Whether a structured chapter(:verse) scope lies entirely inside this Parsha's range. A chapter-only scope spans the whole
 * chapter, so a chapter that crosses a Parsha border (Bereishis 6: verses 1-8 are Bereishis, 9 onward Noach) belongs to
 * neither Parsha rather than being claimed as coverage of both. Anything else never matches.
 */
export function scopeWithinParsha(scope: unknown, p: Parsha): boolean {
  const s = scope as NumericScope | undefined;
  if (!s || s.scheme !== "numeric" || !Array.isArray(s.from) || !Array.isArray(s.to) || s.from.length === 0 || s.to.length === 0) return false;
  const lo = (s.from[0] ?? 0) * 1000 + (s.from[1] ?? 1);
  const hi = (s.to[0] ?? 0) * 1000 + (s.to[1] ?? 999);
  const ps = p.from[0] * 1000 + p.from[1];
  const pe = p.to[0] * 1000 + p.to[1];
  return lo >= ps && hi <= pe;
}
