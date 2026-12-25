// Screenshots of BOB-359's prototype, and its checks: page errors, sideways scroll, every link, Back, tap sizes.
//   node design/BOB-359/tools/shots.mjs            only the states of BOB-374 to 376 (16 on, WebP), then every check
//   node design/BOB-359/tools/shots.mjs --all      also takes 00 to 15 again. The repo's are what Casper approved (Q-35, Q-38): don't commit new ones.
import { readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url)), out = join(here, "../shots");
const { chromium } = await import(join(here, "../../../packages/broker/node_modules/playwright-core/index.mjs"));
const all = process.argv.includes("--all"), pub = join(here, "../prototype");
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };
const server = createServer(async (q, r) => { const p = new URL(q.url, "http://x").pathname; try { const b = await readFile(join(pub, p === "/" ? "index.html" : p)); r.writeHead(200, { "content-type": types[extname(p) || ".html"] ?? "text/plain" }).end(b); } catch { r.writeHead(404).end(); } }).listen(0);
const base = `http://localhost:${server.address().port}/`;
const W = { 390: [390, 844, true], 1024: [1024, 768, true], 1440: [1440, 900, false] };
const D = { agent: "page", problems: "on", week: "hot", helix: "now", agents: "known" };
const shots = [
  ["01-overview-problems", "#overview", {}, [390, 1024, 1440], true], ["02-overview-no-problems", "#overview", { problems: "off", week: "fine" }, [390, 1024, 1440], true],
  ["03-agent-page", "#agent/luigi", {}, [390, 1024, 1440], true], ["04-agent-in-place", "#overview/luigi", { agent: "row", problems: "off" }, [390, 1024, 1440], true],
  ["05-efficiency", "#efficiency", {}, [390, 1024, 1440], true], ["06-efficiency-all-three", "#efficiency/all", {}, [390, 1440]],
  ["07-agent-waits-on-you", "#agent/howard", {}, [390, 1440]], ["08-agent-over-spend", "#agent/marvin", {}, [390, 1440]], ["09-needs-you-old-ask", "#needs", {}, [390, 1440]],
];
const b = await chromium.launch(); let bad = 0; const fail = (...x) => { bad++; console.log("FAIL", ...x); };
async function open(w, sw, scheme = "light") {
  const c = await b.newContext({ viewport: { width: W[w][0], height: W[w][1] }, hasTouch: W[w][2], isMobile: W[w][2], deviceScaleFactor: 2, colorScheme: scheme });
  await c.addInitScript((s) => { if (!localStorage.getItem("bob359")) localStorage.setItem("bob359", s); }, JSON.stringify({ ...D, ...sw }));
  const p = await c.newPage(); p.on("pageerror", (e) => fail("page error", e.message)); p.on("console", (m) => ["error", "warning"].includes(m.type()) && fail("console", m.text())); p.on("response", (r) => r.status() >= 400 && fail(r.status(), r.url()));
  return p;
}
const wide = (p) => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
for (const [name, hash, sw, widths, dark] of shots) for (const w of widths) for (const s of dark && w !== 1024 ? ["light", "dark"] : ["light"]) {
  const p = await open(w, sw, s); await p.goto(base + hash); await p.waitForTimeout(250);
  if ((await wide(p)) > 0) fail(name, w, "wider than the screen by", await wide(p));
  // The whole page, so the bars that stick to the screen go where they'd be at the top and the end; 00 shows them in place.
  await p.addStyleTag({ content: "header { position: static !important } #proto { position: relative !important; bottom: auto !important; margin-top: 8px } body { padding-bottom: 10px !important }" });
  if (all) await p.screenshot({ path: join(out, `${name}-${w}${s === "dark" ? "-dark" : ""}.png`), fullPage: true }); await p.context().close();
}
// The states of BOB-374 to 376: what each part says word for word, what it must not say, and a small picture of that part alone.
let press; const small = async (loc, path) => { const png = await loc.screenshot(); press ??= await b.newPage(); const url = await press.evaluate(async (src) => { const i = new Image(); i.src = src; await i.decode(); const c = Object.assign(document.createElement("canvas"), { width: i.width, height: i.height }); c.getContext("2d").drawImage(i, 0, 0); return c.toDataURL("image/webp", .6); }, `data:image/png;base64,${png.toString("base64")}`); await writeFile(path, Buffer.from(url.split(",")[1], "base64")); };
const NEW = [
  ["16-week-first-12-hours", "#overview", { week: "early" }, ".wk", ["This week Too early to say a forecast comes after the week’s first 12 hours", "6% used", "4% of the week gone", "read 4 min ago"], /hot|pace|lands|runs out/],
  ["17-week-no-reading", "#overview", { week: "none" }, ".wk", ["This week No reading yet it comes with the next run on a laptop"], /%|read \d/],
  ["18-week-used-up", "#overview", { week: "used" }, ".wk", ["This week Used up until Sat 09:00", "100% used", "73% of the week gone"], /runs out/],
  ["19-problems-held", "#overview", { problems: "held" }, ".o-prob", ["Nothing has started on BOB-204 since Q-10 was answered", "Nobody is on HLX-52’s build B", "TSH-9 is in progress, but nobody is on it"], /needs/],
  ["20-agents-not-known", "#overview", { agents: "unknown" }, ".o-agents", ["Nils Harbor · lead", "idle, waits for a message", "Ada Fieldnotes · design", "Piet Helix · design"], /stalled|times the usual|growing|not known/],
  ["21-agent-new-no-usual", "#agent/ada", {}, ".pg", ["+47k in 7 min, too early to say if it grows fast", "0.3M no usual to compare with yet", "No design session by a designer has closed in Fieldnotes in the last 30 days."], /twice|Usual:/],
  ["22-agent-usual-under-5", "#agent/piet", {}, ".pg", ["2.4M too few sessions to compare with", "usual 1.0M", "Usual: the middle of only 3 design sessions by a reviewer. It takes 5 to compare."], /twice|times/],
  ["23-agent-idle-lead", "#agent/nils", {}, ".pg", ["idle, waits for a message", "Tokens this run 2.6M no usual outside a session"], /stalled|working|twice|Usual:/],
  ["24-efficiency-no-builder-named", "#efficiency", {}, ".pg", ["about 16% of tokens", "about 44.1M of 273M", "9 more findings with no builder named: 1 blocker, 6 majors and 2 tasks sent back. Fixing them took about 3.2M. They are in no row, nor in the 16%.", "“About”, because a run’s tokens are split evenly over the tasks it took on."], /\$/],
];
for (const [name, hash, sw, part, says, not] of NEW) for (const w of [390, 1024, 1440]) for (const s of ["light", "dark"]) {
  const p = await open(w, sw, s); await p.goto(base + hash); await p.waitForTimeout(200); const el = p.locator(part), t = (await el.innerText()).replace(/\s+/g, " ");
  for (const x of says) if (!t.includes(x)) fail(name, w, "doesn't say", x, "in", t); if (not.test(t)) fail(name, w, "says", t.match(not)[0]);
  if ((await wide(p)) > 0) fail(name, w, "sideways scroll");
  if (s === "light" && w !== 1024) { await p.addStyleTag({ content: "#proto, header { display: none }" }); await small(part === ".o-agents" ? el.locator(".box") : el, join(out, `${name}-${w}.webp`)); }
  await p.context().close();
}
// Helix's row in each state of the brief, and what the row says and draws.
const HELIX = [["10-helix-now-build-c", "now", "Now build C, last planned. More may be added.", "done done done done done now grow"], ["11-helix-more-planned", "ahead", "Now build B, then 2 more planned. More may be added.", "done done done now plan plan grow"],
  ["12-helix-final-plan", "final", "Now build C, the last one. The plan is final.", "done done done done done now final"], ["13-helix-no-plan", "none", "Now build C. No plan recorded.", "done done done done done now"],
  ["14-helix-long-track", "long", "Now build C, then 3 more planned. More may be added.", "done done done done done done done now plan plan plan grow"], ["15-helix-no-feature-open", "idle", "No feature open", ""]];
for (const [name, helix, say, want] of HELIX) for (const w of [390, 1024, 1440]) for (const s of w === 1024 ? ["light"] : ["light", "dark"]) {
  const p = await open(w, { helix }, s); await p.goto(base + "#overview"); await p.waitForTimeout(150); const row = p.locator("#pj-helix"), t = (await row.innerText()).replace(/\s+/g, " ");
  for (const x of ["R13", "16 of 27", "59%", say]) if (!t.includes(x)) fail(name, w, "doesn't say", x, "in", t);
  const got = (await row.locator(".ss li").evaluateAll((l) => l.map((x) => x.dataset.st))).join(" "); if (got !== want) fail(name, w, "draws", got);
  if ((await wide(p)) > 0) fail(name, w, "sideways scroll");
  for (const x of await row.locator(".ss-n").evaluateAll((l) => l.filter((n) => n.scrollWidth > n.parentElement.clientWidth + 1).map((n) => n.textContent))) fail(name, w, "name wider than its cell", x);
  if (all && w !== 1024) { await p.addStyleTag({ content: "#proto, header { visibility: hidden }" }); const r = await row.boundingBox(), y = await p.evaluate(() => scrollY); await p.screenshot({ path: join(out, `${name}-${w}${s === "dark" ? "-dark" : ""}.png`), fullPage: true, clip: { x: Math.max(0, r.x - 12), y: r.y + y - 38, width: Math.min(W[w][0], r.width + 24), height: r.height + 48 } }); }
  await p.context().close();
}
// Casper's six sessions and the end stay on one line, down to a 360 px phone; a release of 60 features and one of 200 still fit.
for (const vw of [360, 375, 390, 1024, 1440]) { const p = await open(vw === 1024 || vw === 1440 ? vw : 390, {}); await p.setViewportSize({ width: vw, height: 800 }); await p.goto(base + "#overview"); await p.waitForTimeout(100);
  const rows = await p.locator("#pj-helix .ss li").evaluateAll((l) => new Set(l.map((x) => Math.round(x.getBoundingClientRect().top))).size); if (rows !== 1) fail(vw, "the six sessions take", rows, "lines");
  if ((await wide(p)) > 0) fail(vw, "sideways scroll");
  for (const n of [60, 200]) if (await p.evaluate((n) => { const r = document.querySelector("#pj-helix .rt"), i = r.querySelector("i"); r.classList.add("many"); while (r.querySelectorAll("i").length < n) r.prepend(i.cloneNode()); return r.scrollWidth > r.clientWidth; }, n)) fail(vw, n, "features don't fit");
  await p.context().close(); }
// The bare link: Helix's whole row is on the first screen, clear of the header and the prototype's bar.
for (const w of [390, 1440]) { const p = await open(w, {}); await p.goto(base); await p.waitForTimeout(200); const v = await p.evaluate(() => { const r = document.querySelector("#pj-helix").getBoundingClientRect(); return [r.top - document.querySelector("header").getBoundingClientRect().bottom, document.querySelector("#proto").getBoundingClientRect().top - r.bottom]; }); if (v.some((x) => x < 0)) fail(w, "Helix's row isn't whole on the first screen", ...v); if (all) await p.screenshot({ path: join(out, `00-first-screen-${w}.png`) }); await p.context().close(); }
// Every link from every screen lands on a screen that knows it; at 390 none scrolls sideways and taps are 44 px on the Overview, an agent and Efficiency.
let links = 0;
for (const agent of ["page", "row"]) {
  const p = await open(390, { agent }), seen = new Set(), todo = ["#overview", "#agent/nils", "#agent/ada", "#agent/piet", "#feature/HLX-52", "#feature/TSH-9"];
  while (todo.length) { const h = todo.pop(); if (seen.has(h)) continue; seen.add(h); links++;
    await p.goto(base + h); await p.waitForTimeout(30);
    if (await p.getByText("This address isn’t in the sample.").count()) fail("no screen for", h);
    if ((await wide(p)) > 0) fail("sideways scroll", h, await wide(p));
    if (/^#(overview|agent|efficiency)/.test(h)) for (const s of await p.$$eval("#view a", (as) => as.filter((a) => a.tabIndex >= 0 && !a.closest("dd, .pg-h p")).map((a) => [a.className || a.textContent.trim(), Math.round(a.getBoundingClientRect().height)]).filter(([, x]) => x < 44))) fail("tap under 44 px", h, ...s);
    todo.push(...(await p.$$eval("a[href^='#']", (as) => as.map((a) => a.getAttribute("href"))))); }
  await p.context().close();
}
// Criterion 6 by tapping, and Back.
for (const w of [390, 1440]) {
  const p = await open(w, {}); const at = () => p.evaluate(() => location.hash);
  for (const [sel, want] of [[".pj h3 a", "#project/helix"], [".pj-r", "#roadmap/helix"], [".of-t", "#feature/HLX-57"], [".pj-n", "#feature/HLX-61"], [".nd", "#ask/P-31"], [".foot", "#needs"], [".wk", "#usage"], [".h-link", "#efficiency"], [".pb a", "#agent/luigi"], ["#row-marvin .ag", "#agent/marvin"]]) {
    await p.goto(base + "#overview"); await p.waitForTimeout(80); await p.locator(sel).first().scrollIntoViewIfNeeded(); // Where the page was as it was tapped (the tap itself may scroll first, to clear the header).
    await p.evaluate(() => addEventListener("click", () => { window.tapY = scrollY; }, { capture: true, once: true }));
    await p.locator(sel).first().click(); await p.waitForTimeout(60); const y = await p.evaluate(() => window.tapY); if ((await at()) !== want) fail(w, sel, "went to", await at()); if (await p.evaluate(() => scrollY)) fail(w, want, "didn't start at its top");
    await p.goBack(); await p.waitForTimeout(80); if ((await at()) !== "#overview") fail(w, "Back from", want, "went to", await at());
    const y2 = await p.evaluate(() => scrollY); if (Math.abs(y2 - y) > 2) fail(w, "Back lost its place", want, y, y2);
  }
  // The other way: the row opens, the switch flips it to the page and back, Back closes it.
  await p.goto(base + "#overview"); await p.click('[data-k="agent"][data-v="row"]'); await p.click("#row-marvin .ag"); await p.waitForTimeout(250);
  if ((await at()) !== "#overview/marvin" || !(await p.locator("#row-marvin .lc svg").count())) fail(w, "the row didn't open");
  await p.click('[data-k="agent"][data-v="page"]'); await p.waitForTimeout(80); if ((await at()) !== "#agent/marvin") fail(w, "switch to page", await at());
  await p.click('[data-k="agent"][data-v="row"]'); await p.waitForTimeout(80); if ((await at()) !== "#overview/marvin") fail(w, "switch to row", await at());
  await p.goBack(); await p.waitForTimeout(80); if ((await at()) !== "#overview") fail(w, "Back didn't close the row", await at());
  const text = await p.innerText("#view"); if (/26 d|darker blue|5-hour|5 h limit|\$/.test(text)) fail(w, "the Overview shows what it shouldn't"); if (/CI/.test(await (async () => { if (w === 390) await p.click(".pt-open"); await p.click('[data-k="problems"][data-v="off"]'); return p.innerText("#view"); })())) fail(w, "CI shown with no problem");
  await p.context().close();
}
console.log(`${links} addresses, ${bad} failures`); await b.close(); server.close(); process.exit(bad ? 1 : 0);
