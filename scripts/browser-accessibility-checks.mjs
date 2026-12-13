// Scripted accessibility checks on the library pages (synthetic data; private projection hidden for the run).
// No dependency: landmarks, headings, names, labels, keyboard focus visibility, contrast, language/direction, reflow.
import {openSession} from "./browser-harness.mjs";
const REAL = process.argv[2] === "--private-catalogue"; // run the same checks on the real private catalogue (local only)
const s = await openSession({projection: REAL ? "keep" : "hide", ...(REAL ? {port: 3116, debugPort: 9336} : {})});
if (!s) { console.log("SKIP: no Edge or Chrome found"); process.exit(0); }
const results = [];
const check = (name, ok, detail) => { results.push(ok); console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? " :: " + detail : ""}`); };
const probe = `(() => {
  const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1 && e.checkVisibility({checkVisibilityCSS: true}); };
  const disabled = (e) => !!e.closest("[aria-disabled=true],[disabled],fieldset:disabled");
  const name = (e) => (e.getAttribute("aria-label") || e.getAttribute("aria-labelledby") && [...e.getAttribute("aria-labelledby").split(" ")].map(i => document.getElementById(i)?.textContent || "").join(" ") || e.innerText || e.textContent || e.getAttribute("title") || "").trim();
  const h = [...document.querySelectorAll("h1,h2,h3,h4")].filter(vis).map(e => +e.tagName[1]);
  const skips = h.filter((v, i) => i > 0 && v > h[i - 1] + 1);
  const unnamed = [...document.querySelectorAll("a,button,summary,[role=button]")].filter(vis).filter(e => !name(e)).map(e => e.outerHTML.slice(0, 80));
  const unlabeled = [...document.querySelectorAll("input:not([type=hidden]),select,textarea")].filter(vis).filter(e => !(e.labels && e.labels.length) && !e.getAttribute("aria-label") && !e.getAttribute("aria-labelledby")).map(e => e.outerHTML.slice(0, 80));
  const noAlt = [...document.querySelectorAll("img")].filter(e => e.getAttribute("alt") === null).length;
  const parse = (c) => { const m = c.match(/rgba?\\(([^)]+)\\)/); if (!m) return null; const p = m[1].split(",").map(Number); return {r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1}; };
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
  const bgOf = (e) => { let n = e; while (n) { const cs = getComputedStyle(n); if (cs.backgroundImage !== "none") return "image"; const c = parse(cs.backgroundColor); if (c && c.a > 0.99) return c; n = n.parentElement; } return {r: 255, g: 255, b: 255, a: 1}; };
  const low = [], images = new Set();
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let n; const seen = new Set();
  while ((n = w.nextNode())) {
    const e = n.parentElement; if (!e || seen.has(e) || !n.nodeValue.trim() || !vis(e) || disabled(e) || /^(SCRIPT|STYLE|NOSCRIPT)$/.test(e.tagName)) continue; seen.add(e);
    const cs = getComputedStyle(e); const fg = parse(cs.color); const bg = bgOf(e);
    if (bg === "image") { images.add(e.tagName + "." + String(e.className).slice(0, 40)); e.setAttribute("data-imgbg", "1"); continue; }
    if (!fg) continue;
    const L1 = lum(fg) , L2 = lum(bg), ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
    const size = parseFloat(cs.fontSize), bold = +cs.fontWeight >= 700;
    const need = size >= 24 || (size >= 18.66 && bold) ? 3 : 4.5;
    if (ratio < need && +cs.opacity > 0.99) low.push(e.tagName + " '" + n.nodeValue.trim().slice(0, 28) + "' " + ratio.toFixed(2) + " < " + need);
  }
  return JSON.stringify({lang: document.documentElement.lang, dir: document.documentElement.dir, h1: document.querySelectorAll("h1").length,
    main: document.querySelectorAll("main").length, nav: document.querySelectorAll("nav").length, skips, unnamed, unlabeled, noAlt, low: low.slice(0, 8), lowCount: low.length, imageBg: [...images].slice(0, 5),
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth});
})()`;
// Text over a patterned (image) background: hide the text, photograph the background under each text box, and compare the
// text colour with the worst (lightest and darkest) background pixel found there.
const imageContrast = async (s) => {
  await s.eval("window.scrollTo(0,0)");
  const items = JSON.parse(await s.eval(`JSON.stringify([...document.querySelectorAll(\"[data-imgbg]\")].filter((e) => e.getBoundingClientRect().top >= 0 && e.getBoundingClientRect().bottom <= innerHeight && e.getBoundingClientRect().width > 1).slice(0, 30).map((e) => { const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return {t: (e.textContent || \"\").trim().slice(0, 24), x: r.x, y: r.y, w: r.width, h: r.height, c: cs.color, size: parseFloat(cs.fontSize), bold: +cs.fontWeight >= 700}; }))`));
  if (!items.length) return {tested: 0, low: []};
  await s.eval("(() => { for (const e of document.querySelectorAll(\"[data-imgbg]\")) { e.style.setProperty(\"color\", \"transparent\", \"important\"); e.style.setProperty(\"text-shadow\", \"none\", \"important\"); } })()");
  await new Promise((r) => setTimeout(r, 150));
  const shot = await s.send("Page.captureScreenshot", {format: "png"});
  const out = await s.eval(`(async () => {
    const items = ${JSON.stringify(items)};
    const bmp = await createImageBitmap(await (await fetch("data:image/png;base64,${shot.result.data}")).blob());
    const cv = new OffscreenCanvas(bmp.width, bmp.height), cx = cv.getContext("2d"); cx.drawImage(bmp, 0, 0);
    const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    const L = (r, g, b) => 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    const low = [];
    for (const it of items) {
      const m = it.c.match(/rgba?\\(([^)]+)\\)/); if (!m) continue; const p = m[1].split(",").map(Number); const lf = L(p[0], p[1], p[2]);
      const d = cx.getImageData(Math.max(0, Math.floor(it.x)), Math.max(0, Math.floor(it.y)), Math.max(1, Math.ceil(it.w)), Math.max(1, Math.ceil(it.h))).data;
      let lo = 9, hi = -9;
      for (let i = 0; i < d.length; i += 4) { const l = L(d[i], d[i + 1], d[i + 2]); if (l < lo) lo = l; if (l > hi) hi = l; }
      const worst = Math.min((Math.max(lf, lo) + 0.05) / (Math.min(lf, lo) + 0.05), (Math.max(lf, hi) + 0.05) / (Math.min(lf, hi) + 0.05));
      const need = it.size >= 24 || (it.size >= 18.66 && it.bold) ? 3 : 4.5;
      if (worst < need) low.push(it.t + " " + worst.toFixed(2) + " < " + need);
    }
    return JSON.stringify({tested: items.length, low});
  })()`);
  return JSON.parse(out);
};
const touchProbe = `(() => { const bad = []; for (const e of document.querySelectorAll("main a, main button, main input, main select")) { const r = e.getBoundingClientRect(); if (r.width < 2 || !e.checkVisibility({checkVisibilityCSS: true}) || e.closest("p, li > p") ) continue; if (r.width < 24 || r.height < 24) bad.push((e.textContent || e.getAttribute("aria-label") || e.tagName).trim().slice(0, 20) + " " + Math.round(r.width) + "x" + Math.round(r.height)); } return JSON.stringify(bad.slice(0, 8)); })()`;
const focusProbe = `(async () => {
  const bad = []; const els = [...document.querySelectorAll("main a, main button, main input, main select, main summary, header a, header button")].filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== "hidden"; }).slice(0, 40);
  for (const e of els) { e.focus({focusVisible: true}); const cs = getComputedStyle(e); const ring = cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth) >= 2 || cs.boxShadow !== "none"; if (document.activeElement !== e) continue; if (!ring) bad.push(e.tagName + " " + (e.innerText || e.getAttribute("aria-label") || "").trim().slice(0, 24)); }
  return JSON.stringify({tested: els.length, bad});
})()`;
const realPages = [["/en/library", "library home"], ["/he/library", "library home (he)"], ["/fr/library", "library home (fr)"], ["/es/library", "library home (es)"], ["/en/library/resources", "resources browse"], ["/en/library/resources?format=audio", "resources, Listen"], ["/he/library/resources?format=text", "resources, Read (he)"], ["/en/library/resources?scope=standalone", "resources, standalone"], ["/he/library/resources?scope=standalone&format=audio", "resources, standalone Listen (he)"], ["/fr/library/resources?scope=standalone", "resources, standalone (fr)"], ["/es/library/resources?scope=standalone", "resources, standalone (es)"], ["/en/library/W0041-talmud-bavli-berachos?ref=2a", "work, daf reference"], ["/he/library/W0040-mishnah-berachos?ref=1:1", "work with Mefarshim (he)"], ["/en/library/W0040-mishnah-berachos?ref=1:1", "work with Mefarshim"], ["/fr/library/W0040-mishnah-berachos?ref=1:1", "work with Mefarshim (fr)"], ["/es/library/W0040-mishnah-berachos?ref=1:1", "work with Mefarshim (es)"],
  ["/en/library/subject/tanach", "Tanach: Chumash entries"], ["/he/library/subject/tanach", "Tanach: Chumash entries (he)"], ["/fr/library/subject/tanach", "Tanach: Chumash entries (fr)"], ["/es/library/subject/tanach", "Tanach: Chumash entries (es)"],
  ["/en/library/W0001-bereishis", "Chumash with Parshiyos index"], ["/he/library/W0001-bereishis?parsha=noach", "Parsha view, empty (he)"], ["/en/library/W0001-bereishis?parsha=bereishis", "Parsha view with a resource"], ["/fr/library/W0005-devarim?parsha=vezos-haberachah", "last Parsha (fr)"],
  ["/en/library/resources?format=other", "resources, Other formats"], ["/es/library/resources?page=2", "resources, page 2 (es)"], ["/en/library?q=shmuel", "grouped search results"], ["/he/library?q=שמואל", "grouped search results (he)"]];
const pages = REAL ? realPages : [["/en/library", "library home"], ["/en/library/S-W8-synthetic-mishnah?ref=1:1", "work with Mefarshim"], ["/en/library/S-W1-talmud-bavli-berachos?ref=2a", "work, daf reference"], ["/en/library/pathway/S-P1", "pathway"], ["/he/library", "library home (he)"], ["/he/library/pathway/S-P1", "pathway (he)"]];
try {
  for (const [w, h] of [[1280, 900], [390, 844], [320, 800]]) {
    await s.resize(w, h);
    for (const [path, label] of pages) {
      await s.goto(path);
      await s.waitFor("document.querySelector('main') && document.body.innerText.length > 200", 120000);
      await new Promise((r) => setTimeout(r, 700));
      const o = JSON.parse(await s.eval(probe));
      const he = path.startsWith("/he"); const lc = path.slice(1, 3);
      const tag = `${w}px ${label}`;
      check(`${tag}: language and direction set (${o.lang}, ${o.dir})`, o.lang.startsWith(lc) && o.dir === (he ? "rtl" : "ltr"));
      check(`${tag}: one h1, one main landmark, no skipped heading levels`, o.h1 === 1 && o.main === 1 && o.skips.length === 0, JSON.stringify([o.h1, o.main, o.skips]));
      check(`${tag}: every link, button and field has a name`, o.unnamed.length === 0 && o.unlabeled.length === 0 && o.noAlt === 0, JSON.stringify([o.unnamed, o.unlabeled, o.noAlt]));
      check(`${tag}: text contrast meets WCAG AA where the background is a flat colour`, o.lowCount === 0, JSON.stringify(o.low) + (o.imageBg.length ? " (image backgrounds not measured: " + o.imageBg.join(", ") + ")" : ""));
      const ic = await imageContrast(s);
      check(`${tag}: text over the patterned background meets WCAG AA against its lightest and darkest pixels (${ic.tested} text boxes)`, ic.low.length === 0, JSON.stringify(ic.low));
      await s.goto(path);
      await s.waitFor("document.querySelector(\"main\") && document.body.innerText.length > 200", 120000);
      const tt = JSON.parse(await s.eval(touchProbe));
      check(`${tag}: no library control smaller than 24x24 CSS px (WCAG 2.2 minimum; the shared site header and footer are outside the library and reported separately)`, tt.length === 0, JSON.stringify(tt));
      check(`${tag}: no horizontal scrolling (reflow)`, o.overflow <= 0, String(o.overflow));
      const f = JSON.parse(await s.eval(focusProbe));
      check(`${tag}: keyboard focus is visible on ${f.tested} controls`, f.bad.length === 0, JSON.stringify(f.bad));
    }
  }
} catch (e) { results.push(false); console.error("FAIL: " + e.message); }
finally { await s.close(); if (results.includes(false) || !results.length) process.exitCode = 1; }
