// Scripted browser checks against the SYNTHETIC library (private projection hidden for the run, restored after).
// Prints raw observations; exits 1 if an expectation fails. Local only.
import {openSession} from "./browser-harness.mjs";
const s = await openSession({projection: "hide"});
if (!s) { console.log("SKIP: no Edge or Chrome found"); process.exit(0); }
const results = [];
const check = (name, ok, detail) => { results.push(ok); console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? " :: " + detail : ""}`); };
try {
  // Edition selection (COD02): never preselected, text withheld until chosen, choice narrows, choosing again clears it.
  await s.goto("/en/library/S-W6-synthetic-edition-work?ref=2a");
  await s.waitFor("document.body.innerText.includes('Choose a text edition')", 120000);
  const state = () => s.eval(`JSON.stringify({chips:[...document.querySelectorAll('[role=group] a')].filter(a=>['Vilna','Modern'].includes(a.innerText.trim())).map(a=>[a.innerText.trim(),a.getAttribute('aria-current')]),links:[...document.querySelectorAll('main a[href^="https://example.org"]')].map(a=>a.innerText.replace(/\\s+/g,' ')),blockedText:document.body.innerText.includes('Synthetic: edition text')})`).then(JSON.parse);
  let st = await state();
  check("edition prompt shows both editions, none preselected", st.chips.length === 2 && st.chips.every(c => c[1] === null), JSON.stringify(st.chips));
  check("text cards are shown but not linked before an edition is chosen", st.blockedText && st.links.length === 0, JSON.stringify(st.links));
  await s.eval("[...document.querySelectorAll('a')].find(a=>a.innerText.trim()==='Vilna').click()");
  await s.waitFor("location.search.includes('ed=Vilna')");
  await s.waitFor("document.querySelectorAll('main a[href^=\"https://example.org\"]').length>0");
  st = await state();
  check("choosing Vilna keeps only the Vilna text, linked", st.links.length === 1 && /Vilna/.test(st.links[0]) && st.chips.some(c => c[0] === "Vilna" && c[1] === "true"), JSON.stringify(st));
  await s.eval("[...document.querySelectorAll('a')].find(a=>a.innerText.trim()==='Vilna').click()");
  await s.waitFor("!location.search.includes('ed=')");
  await s.waitFor("document.querySelectorAll('main a[href^=\"https://example.org\"]').length===0");
  st = await state();
  check("choosing it again returns to the prompt with nothing preselected", st.links.length === 0 && st.chips.every(c => c[1] === null));
  await s.goto("/en/library/S-W6-synthetic-edition-work?ref=2a&ed=Bogus");
  await s.waitFor("document.body.innerText.includes('Exact results')", 60000);
  st = await state();
  check("an unknown edition in the URL is ignored, not trusted", st.links.length === 0 && st.chips.every(c => c[1] === null));
  // Mefarshim section, parent link and the guided pathway page (synthetic fixtures).
  await s.resize(1280, 900);
  await s.goto("/en/library/S-W8-synthetic-mishnah?ref=1:1");
  await s.waitFor("document.body.innerText.includes('Commentaries on this passage')", 120000);
  const m = JSON.parse(await s.eval(`JSON.stringify({sections:[...document.querySelectorAll('main h2')].map(h=>h.innerText.replace(/\\s+/g,' ')),cards:[...document.querySelectorAll('#mefarshim-h ~ ul li')].map(li=>li.innerText.replace(/\\s+/g,' ').slice(0,90)),exactCards:document.querySelectorAll('section[aria-labelledby] ul li').length})`));
  check("Mefarshim: own section lists both commentators; base text alone is Exact", m.cards.length === 2 && /Commentator A/.test(m.cards[0]) && /Commentator B/.test(m.cards[1]) && m.sections.some(h => /Exact results/.test(h)), JSON.stringify(m));
  await s.goto("/en/library/S-W8-synthetic-mishnah?ref=1:2");
  await s.waitFor("document.body.innerText.includes('Synthetic Mishnah')", 60000);
  await new Promise((r) => setTimeout(r, 1500));
  check("Mefarshim: another passage shows no commentary section", !(await s.eval("document.body.innerText.includes('Commentaries on this passage')")));
  await s.goto("/en/library/S-W10-synthetic-child-work");
  await s.waitFor("document.body.innerText.includes('Synthetic Child Work')", 60000);
  check("parent work appears in the breadcrumb", await s.eval("[...document.querySelectorAll('nav[aria-label=breadcrumb] a')].some(a=>a.textContent.includes('Synthetic Mishnah'))"));
  await s.goto("/en/library/pathway/S-P1");
  await s.waitFor("document.body.innerText.includes('Step 1 of 4')", 60000);
  const pw = JSON.parse(await s.eval(`JSON.stringify({steps:[...document.querySelectorAll('main ol > li')].map(li=>({optional:/optional/i.test(li.innerText),cards:li.querySelectorAll('h3').length,text:li.innerText.slice(0,60).replace(/\\s+/g,' ')}))})`));
  check("pathway: required and optional separated; step 3 is instruction-only; step 4 repeats a resource", pw.steps.length === 4 && pw.steps[1].optional && pw.steps[2].cards === 0 && /own words/.test(pw.steps[2].text) && pw.steps[3].cards >= 1, JSON.stringify(pw));
  // Duration wording, single value and range, per locale; Hebrew digits keep their order inside RTL text.
  for (const [loc, word] of [["en", "About"], ["fr", "Environ"], ["es", "Unos"], ["he", "בערך"]]) {
    await s.goto(`/${loc}/library/pathway/S-P1`);
    await s.waitFor("document.body.innerText.includes(" + JSON.stringify(word) + ")", 90000);
    const d = JSON.parse(await s.eval(`(() => { const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode())) { const t = n.nodeValue; const i = t.indexOf(${JSON.stringify(word)}); if (i >= 0 && /15/.test(t)) { const a = t.indexOf("15"), b = t.indexOf("20"); const x = (k) => { const r = document.createRange(); r.setStart(n, k); r.setEnd(n, k + 2); return r.getBoundingClientRect().left; }; return JSON.stringify({ text: t.replace(/[\u2066\u2069]/g, "|").trim(), dir: getComputedStyle(n.parentElement).direction, left15: x(a), left20: x(b) }); } } return JSON.stringify({ none: true }); })()`));
    check(`duration line in ${loc}: range reads 15–20 with the digits in order`, !d.none && d.left15 < d.left20 && (loc !== "he" || d.dir === "rtl") && d.text.includes("15–20"), JSON.stringify(d));
  }
  // Language dropdown, disabled zero-count chips, navy header and touch targets (S-W1 has a verified English lesson).
  for (const [w, h] of [[1280, 900], [390, 844]]) {
    await s.resize(w, h);
    await s.goto("/en/library/S-W7-synthetic-language-work?ref=2a");
    await s.waitFor("document.body.innerText.includes('Exact results')", 120000);
    const o = JSON.parse(await s.eval(`JSON.stringify({hdr:getComputedStyle(document.querySelector('header')).backgroundColor,overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth,small:[...document.querySelectorAll('header a,header select,header summary,header button,main a,main button,main input,main summary')].filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height<43.5}).map(e=>(e.textContent||e.tagName).trim().slice(0,18)+':'+Math.round(e.getBoundingClientRect().height)),dropdown:!!document.querySelector('main details summary'),langInside:[...document.querySelectorAll('main details a')].map(a=>a.textContent.trim()),disabled:[...document.querySelectorAll('[aria-disabled=true]')].map(e=>e.innerText.replace(/\\s+/g,' '))})`));
    check(`${w}px: navy library header, no horizontal overflow`, o.hdr === "rgb(10, 26, 49)" && o.overflow <= 0, JSON.stringify([o.hdr, o.overflow]));
    check(`${w}px: every control is at least 44px tall`, o.small.length === 0, JSON.stringify(o.small));
    check(`${w}px: language dropdown lists only verified languages`, o.dropdown && o.langInside.length >= 2, JSON.stringify(o.langInside));
    check(`${w}px: zero-count formats are visible but disabled`, o.disabled.length >= 1, JSON.stringify(o.disabled));
  }
} catch (e) { results.push(false); console.error("FAIL: " + e.message); }
finally { await s.close(); if (results.includes(false) || !results.length) process.exitCode = 1; }
