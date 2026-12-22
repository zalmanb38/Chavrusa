// Browser-native print / Save as PDF. No HTML interpolation, remote fonts,
// external renderer, account identifiers or persistent object URLs.
export type Labels = {
  heading: string; empty: string; note: string; status: string;
  saved: string; learning: string; done: string;
};
type Entry = {
  key: string; title: string | null; place: string | null;
  status: "saved" | "learning" | "done"; note: string;
};

export function renderRecord(doc: Document, shelf: Entry[], labels: Labels, locale: string, exportedAt: string) {
  doc.documentElement.lang = locale;
  doc.documentElement.dir = locale === "he" ? "rtl" : "ltr";
  doc.title = labels.heading;
  const style = doc.createElement("style");
  style.textContent = `
    @page { margin: 18mm }
    body { color: #102846; font: 12pt/1.55 sans-serif; overflow-wrap: anywhere }
    header { color: #153563; font: bold 17pt Georgia, serif; letter-spacing: .04em }
    time { color: #465672; font-size: 10pt }
    h1 { font: bold 23pt Georgia, serif; border-bottom: 2pt solid #aa812a }
    h2 { font-size: 15pt; margin: 18pt 0 3pt }
    h1,h2,h3 { break-after: avoid }
    h3 { font-size: 11pt; color: #465672; margin-bottom: 0 }
    p { margin: 3pt 0; white-space: pre-wrap; unicode-bidi: plaintext; orphans: 2; widows: 2 }
  `;
  doc.head.append(style);
  function line(tag: string, text: string) {
    const node = doc.createElement(tag);
    node.dir = "auto";
    node.textContent = text.replace(/[\u202a-\u202e\u2066-\u2069]/g, "");
    doc.body.append(node);
  }
  line("header", "Chavrusa Link");
  line("time", new Intl.DateTimeFormat(locale, { dateStyle: "long" }).format(new Date(exportedAt)));
  line("h1", labels.heading);
  if (!shelf.length) line("p", labels.empty);
  for (const item of shelf) {
    line("h2", item.title?.trim() || item.key);
    if (item.place) line("p", item.place);
    else if (item.title && item.key.startsWith("ref:")) line("p", item.key);
    line("p", labels.status + " · " + labels[item.status]);
    if (item.note) {
      line("h3", labels.note);
      line("p", item.note);
    }
  }
}

const FRAME_ID = "learning-record-print";

export async function printRecord(labels: Labels, locale: string) {
  const response = await fetch("/api/learning/export", {
    cache: "no-store", credentials: "same-origin", redirect: "error", mode: "same-origin",
  });
  if (!response.ok) throw new Error("export failed");
  const data = await response.json();
  if (data.format !== "chavrusa-learning-export-1" || !Array.isArray(data.shelf)) throw new Error("export failed");
  // The frame stays until printing ends: print() returns at once on phones and some browsers, and removing the
  // frame then would print a blank page. A later print removes any frame an earlier one left behind.
  document.getElementById(FRAME_ID)?.remove();
  const frame = document.createElement("iframe");
  frame.id = FRAME_ID;
  frame.style.cssText = "position:fixed;left:-10000px;top:0;width:800px;height:1000px;border:0";
  frame.tabIndex = -1;
  frame.setAttribute("aria-hidden", "true");
  frame.setAttribute("sandbox", "allow-same-origin allow-modals");
  document.body.append(frame);
  try {
    const win = frame.contentWindow;
    if (!win) throw new Error("print failed");
    renderRecord(win.document, data.shelf, labels, locale, data.exportedAt);
    await win.document.fonts.ready;
    win.addEventListener("afterprint", () => frame.remove(), { once: true });
    win.focus();
    win.print();
  } catch (error) {
    frame.remove();
    throw error;
  }
}
