/**
 * Rule-based scoring for contact-form messages, so the admin queue can
 * say "this looks like a sales pitch" without anyone having to read it
 * first.
 *
 * Deliberately a pure function over a message the site already stored,
 * not a column written at submit time: the rules can be corrected later
 * and every message, old ones included, is judged by the current list.
 * Nothing here hides or deletes anything — a wrongly flagged enquiry is
 * far more costly than a sales pitch that has to be clicked away, so the
 * score only ever adds a badge, and the human decision stays where it is.
 */

export interface SpamSignals {
  score: number;
  likelySpam: boolean;
}

/** Two signals, not one: any single rule here has honest false positives. */
const THRESHOLD = 2;

/**
 * Cold outreach sells a service. A person looking for a chavrusa, or
 * reporting a problem with the site, has no reason to reach for any of
 * this vocabulary.
 */
const PITCH_PHRASES = [
  "i can help",
  "we can help",
  "happy to write it up",
  "happy to share",
  "send it across",
  "no obligation",
  "free of charge",
  "free trial",
  "let me know if interested",
  "are you interested",
  "quick call",
  "hop on a call",
  "book a call",
  "our team",
  "our agency",
  "web design",
  "website design",
  "redesign your",
  "seo",
  "search engine",
  "google ranking",
  "rank higher",
  "more traffic",
  "increase traffic",
  "boost your",
  "grow your",
  "leads",
  "conversion",
  "digital marketing",
  "social media management",
  "app development",
  "developers available",
  "outsourcing",
  "portfolio of our work",
  "at a reasonable price",
  "affordable price",
  "best regards",
];

/**
 * The pitch's usual shape: name a gap on your site, then offer to close
 * it. Matching the pair rather than either half keeps an actual bug
 * report ("the booking link doesn't work") out of it.
 */
const GAP_WORDS = [
  "your site",
  "your website",
  "your page",
  "your platform",
  "potential partners",
  "potential users",
  "potential customers",
  "visitors",
];

const OFFER_WORDS = [
  "i can",
  "we can",
  "i could",
  "we could",
  "i'd be happy",
  "i would be happy",
  "we offer",
  "i offer",
  "let me",
];

/**
 * A Gmail address written with dots scattered through it — the
 * dot-insensitivity trick, used to spin one mailbox into many throwaway
 * addresses. Nobody types their own address that way.
 */
function hasDotTrickAddress(email: string): boolean {
  const local = email.split("@")[0] ?? "";
  const domain = (email.split("@")[1] ?? "").toLowerCase();
  if (!domain.startsWith("gmail.") && !domain.startsWith("googlemail.")) {
    return false;
  }

  const dots = (local.match(/\./g) ?? []).length;
  if (dots < 3) return false;

  // Three dots in a long address can be a real name. Single letters
  // between them cannot.
  const pieces = local.split(".");
  const singles = pieces.filter((p) => p.length === 1).length;
  return singles >= 2 || dots >= 5;
}

function countLinks(message: string): number {
  return (message.match(/https?:\/\/|www\.|\b[a-z0-9-]+\.(com|net|io|co|biz|info|xyz|ru|cn)\b/gi) ?? [])
    .length;
}

/**
 * `userId` is the sender's account, when they were signed in. On its own
 * it means nothing — most genuine enquiries come from people without an
 * account yet — so it only ever adds to a score that already has a real
 * signal in it.
 */
export function scoreMessage({
  message,
  email,
  topic,
  userId,
}: {
  message: string;
  email: string;
  topic?: string | null;
  userId?: string | null;
}): SpamSignals {
  const text = message.toLowerCase();
  let score = 0;

  const phraseHits = PITCH_PHRASES.filter((p) => text.includes(p)).length;
  if (phraseHits >= 1) score += 1;
  if (phraseHits >= 3) score += 1;

  const gap = GAP_WORDS.some((w) => text.includes(w));
  const offer = OFFER_WORDS.some((w) => text.includes(w));
  if (gap && offer) score += 2;

  if (hasDotTrickAddress(email)) score += 2;

  const links = countLinks(message);
  if (links >= 1) score += 1;
  if (links >= 3) score += 1;

  // A pitch is written once and pasted everywhere, so it runs long.
  if (message.length > 900) score += 1;

  if (score > 0 && !userId) score += 1;

  // A safety report is the one message that must never be waved away,
  // and it can legitimately carry links and read urgently.
  if (topic === "safety") score = 0;

  return { score, likelySpam: score >= THRESHOLD };
}
