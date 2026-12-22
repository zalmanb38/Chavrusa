import { knownSource, tagFromSearch, type AdTag } from "@/lib/attribution/tags";

// What the browser remembers, all of it readable by the person and none of it about them:
//   cl_ad      (this tab)      the advertisement's label and when it stops being used, 24 hours later.
//   cl_ad_done (this tab)      "1" once this tab's new account has been counted.
//   cl_ad_wait (this browser)  the source and the same 24-hour limit, written when an email sign-up is waiting for its
//                              confirmation link, which opens in another tab. Erased as soon as it is counted.
// Past its limit a note is never used, and the next page opened on the site erases it. No cookie, no id, no list of pages.
const AD = "cl_ad";
const DONE = "cl_ad_done";
const WAIT = "cl_ad_wait";
const DAY = 24 * 60 * 60 * 1000;

type Note = Partial<AdTag> & { source: string; until: number };

const post = (path: string, body: unknown) =>
  fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), keepalive: true });

/** The note under `key`, or null. One that is out of date or unreadable is erased. */
function read(store: Storage, key: string): Note | null {
  const raw = store.getItem(key);
  if (raw === null) return null;
  try {
    const note = JSON.parse(raw) as Partial<Note> | null;
    if (note && typeof note.source === "string" && typeof note.until === "number" && note.until > Date.now() && note.until <= Date.now() + DAY)
      return { ...note, source: knownSource(note.source), until: note.until };
  } catch {}
  store.removeItem(key);
  return null;
}

/** Runs on every page: erases notes past their 24 hours. Sends nothing. */
export function eraseExpired(): void {
  try {
    read(sessionStorage, AD);
    read(localStorage, WAIT);
  } catch {
    // Storage is blocked, so there is nothing to erase.
  }
}

/** Counts an arrival through an advertising link, once per tab for each advertisement. Any other address sends nothing. */
export function countVisit(): void {
  try {
    const tag = tagFromSearch(window.location.search);
    if (!tag || navigator.webdriver) return;
    const last = read(sessionStorage, AD);
    if (last && last.source === tag.source && last.medium === tag.medium && last.content === tag.content) return; // a reload
    // Without storage a reload could not be told from a new visit, so nothing is counted: setItem throws first.
    sessionStorage.setItem(AD, JSON.stringify({ ...tag, until: Date.now() + DAY }));
    void post("/api/attribution/visit", tag).catch(() => undefined);
  } catch {
    // Storage is blocked. The page works the same; this visit is simply not counted.
  }
}

/** Called when an email sign-up has been sent its confirmation link. Does nothing without an advertisement. */
export function keepSourceForConfirmation(): void {
  try {
    const note = read(sessionStorage, AD);
    if (note) localStorage.setItem(WAIT, JSON.stringify({ source: note.source, until: Date.now() + DAY }));
  } catch {
    // Not kept: the registration will count as "direct".
  }
}

let asking = false;

/** Adds a new member's finished registration to the totals. The server and database make sure it happens once. */
export async function countRegistration(): Promise<void> {
  if (asking) return;
  asking = true;
  try {
    if (sessionStorage.getItem(DONE)) return;
    const source = (read(sessionStorage, AD) ?? read(localStorage, WAIT))?.source ?? null;
    const response = await post("/api/attribution/registration", { source });
    if (!response.ok) return;
    const { done } = (await response.json()) as { done?: boolean };
    if (!done) return; // not finished yet (18+ confirmation): the next page asks again
    sessionStorage.setItem(DONE, "1");
    localStorage.removeItem(WAIT);
  } catch {
    // Never in the way of the page.
  } finally {
    asking = false;
  }
}

/** So a second account made in the same tab is counted too. */
export function forgetCountedAccount(): void {
  try {
    sessionStorage.removeItem(DONE);
  } catch {}
}
