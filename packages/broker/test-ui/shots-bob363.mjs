// BOB-363's restyle, step by step, in a real browser on a made-up board at the real one's lengths (bob363-world.mjs): each
// step's screenshots, and the checks every step is done by (design/BOB-363/spec.md, 2.8, "Each step is done when" 2). They go
// over every address: those below and each one a link on them leads to. No sideways scroll at 360, 390 and 768 px, no page or
// console error, nothing the Worker's own content policy refuses, 44 px taps at 390 and 768, contrast by WCAG AA in light and dark.
//   node test-ui/shots-bob363.mjs              writes the shots, then checks. The repo keeps each at 390, light and dark, and at
//                                              1440 light (test-ui/shots/BOB-363/); its other widths go to bob363-shots in the
//                                              system's temporary folder, to be looked at and not committed
//   node test-ui/shots-bob363.mjs --check      no shots
//   node test-ui/shots-bob363.mjs --only needs the shots whose name has "needs", and no checks
//   node test-ui/shots-bob363.mjs --check --at v2~3   the same checks on the page as it was at a commit
//   node test-ui/shots-bob363.mjs --check --older     writes what it finds of taps and contrast to bob363-older.json
// A tap or a contrast in bob363-older.json was there before step 1: it is counted, not failed. A step that mends one takes it out
// (--older writes the list anew); step 9 leaves it empty. A next step adds its screens to SHOTS.
import { execFileSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { cspFor } from "../src/csp.ts";
import { LENGTHS, NOW, world } from "./bob363-world.mjs";

const here = dirname(fileURLToPath(import.meta.url)), pub = join(here, "../public"), out = join(here, "shots/BOB-363"), rest = join(tmpdir(), "bob363-shots"), olderFile = join(here, "bob363-older.json");
const arg = (name) => { const i = process.argv.indexOf(name); return i < 0 ? null : process.argv[i + 1] ?? ""; };
const check = process.argv.includes("--check"), list = process.argv.includes("--older"), only = arg("--only"), commit = arg("--at");

// ---------- the page as the Worker serves it ----------

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
const kept = new Map();
/** A file of the page, from the work tree or from `--at`'s commit; read once. */
function fileAt(path) {
  if (!kept.has(path)) kept.set(path, commit ? execFileSync("git", ["show", `${commit}:./public/${path}`], { cwd: join(here, ".."), maxBuffer: 1 << 28, stdio: ["ignore", "pipe", "ignore"] }) : readFile(join(pub, path)));
  return kept.get(path);
}
const server = createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, "http://x").pathname), name = path === "/" ? "index.html" : path.slice(1);
  try {
    // A viewer's address has no extension, as Workers' assets serve it.
    const body = await Promise.resolve().then(() => fileAt(name)).catch(() => fileAt(`${name}.html`));
    res.writeHead(200, { "content-type": TYPES[extname(name)] ?? "text/html", "content-security-policy": cspFor(path, req.headers.host) }).end(body);
  } catch {
    res.writeHead(404).end();
  }
}).listen(0);
const base = `http://localhost:${server.address().port}/`;

/** Runs in the page: its WebSocket, answered by the broker in Node. `__mute`: it stands and nothing comes; `__off`: none opens. */
function socket() {
  window.WebSocket = class extends EventTarget {
    static OPEN = 1;
    readyState = 1;
    constructor() {
      super();
      window.__ws = this;
      if (!window.__off) setTimeout(() => this.frame({ t: "welcome", v: 1, identity: { kind: "owner", email: "owner@example.com" } }));
    }
    frame(f) { this.dispatchEvent(Object.assign(new Event("message"), { data: JSON.stringify(f) })); }
    send(data) {
      if (window.__mute || window.__off) return;
      void window.__ask(data).then((answer) => answer && this.frame(answer));
    }
    close() {}
  };
}

// ---------- what is looked at ----------

const KEY = "helix", FEATURE = "#feature/helix/HLX-57";
/** Every screen, by its address; what their links lead to is found from them. */
const ADDRESSES = [
  "#overview", "#agents", "#agent/Marvin@ubu1", "#agent/Rosa@ubu1", "#agent/Finn@mini-1", "#agent/Nils@ubu1", "#efficiency", "#needs", "#needs/Q-12", "#needs/Q-8?project=helix", "#usage", `#usage/${KEY}`, "#laptops",
  ...["progress", "roadmap", "roadmap/edit", "features", "triage", "triage/edit"].map((t) => `#project/${KEY}/${t}`), "#project/fieldnotes/progress", "#project/fieldnotes/roadmap", FEATURE, "#feature/helix/HLX-38", "#feature/helix/HLX-61",
  "#library/toolshed", ...["overview", "architecture", "data", "decisions", "usecases", "ux", "glossary"].map((s) => `#library/toolshed/${s}`), "#library/helix",
];
const STATES = ["nothing", "reading", "failed", "again", "cut", "mute"];
/** The screens whose states are gone through; the rest have no read of their own. */
const STATED = ["#overview", "#agents", "#agent/Marvin@ubu1", "#efficiency", "#needs", `#usage/${KEY}`, "#laptops", ...["progress", "roadmap", "features", "triage"].map((t) => `#project/${KEY}/${t}`), FEATURE, "#library/toolshed"];
const tap = (sel) => async (page) => { await page.locator(sel).first().click(); await page.waitForTimeout(350); };
/** Everything of the first ask open: its text, its edits, its context with the block, its form with the options. */
const openAsk = async (page) => { await tap('[data-ref="Q-12"] .l-t')(page); await tap('[data-ref="Q-12"] .edits summary')(page); await tap('[data-ref="Q-12"] .ctx-row button')(page); await tap('[data-ref="Q-12"] .answer-btn')(page); await page.waitForTimeout(300); };
const capture = async (page) => { await tap("#capture-open")(page); await page.locator("#cap-text").fill("The legend covers the chart on a phone"); await tap("#capture button[type=submit], #capture button.primary")(page); await page.waitForTimeout(300); };
/** Step 1's shots: name, address, state, what is done first, and the part of it that is kept when not the page. Four widths, light and dark. */
const SHOTS = [
  ["1-overview", "#overview"], ["1-needs", "#needs"], ["1-needs-open", "#needs", "", openAsk, '[data-ref="Q-12"]'], ["1-needs-permission", "#needs", "", tap('[data-ref="r_1"] .answer-btn'), '[data-ref="r_1"]'],
  ["1-progress", `#project/${KEY}/progress`], ["1-agent", "#agent/Marvin@ubu1"], ["1-triage", `#project/${KEY}/triage`], ["1-feature-top", FEATURE, "", null, "screen"], ["1-laptops", "#laptops"], ["1-library", "#library/toolshed", "", null, "screen"],
  ["1-laptops-cut", "#laptops", "cut"], ["1-laptops-no-answer", "#laptops", "mute", null, "screen"],
  // n2: the grid by how many there are, and after Show all; n4: Next over two lines.
  ...["two", "four", "five"].map((n) => [`1-problems-${n}`, "#overview", n, null, ".ov-prob"]), ["1-problems-all", "#overview", "", tap(".ov-prob .ov-all"), ".ov-prob"], ["1-next", "#overview", "", null, ".pj .pj-n"],
  ["1-capture-refused", "#overview", "", capture, "screen"],
  ...[["overview", "#overview"], ["needs", "#needs"], ["progress", `#project/${KEY}/progress`], ["triage", `#project/${KEY}/triage`]].flatMap(([name, hash]) => ["nothing", "reading", "failed", "again", "cut"].map((s) => [`1-${name}-${s}`, hash, s, null, "screen"])),
];
const SIZE = { 360: 800, 390: 844, 768: 1024, 1024: 768, 1440: 900 };

// ---------- opening one ----------

const older = new Set(commit || list ? [] : JSON.parse(await readFile(olderFile, "utf8").catch(() => "[]")).map((x) => x.what));
const found = new Map();
let bad = 0;
const fail = (...x) => { bad++; console.log("FAIL", ...x); };
const browser = await chromium.launch(), press = await browser.newPage();

async function open(hash, state, width, scheme = "light") {
  const touch = width < 1200, page = await browser.newPage({ viewport: { width, height: SIZE[width] }, hasTouch: touch, isMobile: touch, deviceScaleFactor: 1, colorScheme: scheme });
  const broker = world(["again", "cut", "mute"].includes(state) ? "" : state), say = () => `${page.url().split("/").slice(3).join("/")} ${state} ${width}`;
  page.on("pageerror", (e) => fail("page error", say(), e.message));
  // What the content policy refuses is a console error too. The data model's vendored viewer asks for its web font in its own
  // frame, and is refused it: as in shots-bob341.mjs and e2e-bob212.mjs, nothing of the page's.
  page.on("console", (m) => m.type() === "error" && !/^Loading the stylesheet 'https:\/\/fonts\.googleapis\.com/.test(m.text()) && fail("console error", say(), m.text()));
  await page.clock.setFixedTime(NOW);
  await page.exposeFunction("__ask", (data) => broker.ask(JSON.parse(data)));
  await page.addInitScript(socket);
  await page.goto(base + hash);
  await drawn(page, state, say);
  if (state === "again") { broker.fail(); await page.evaluate(() => { for (const project of ["helix", "toolshed"]) window.__ws.frame({ t: "board_changed", project, seq: 2, refs: [] }); }); await page.clock.setFixedTime(NOW + 60_000); await page.waitForTimeout(1600); }
  if (state === "cut") await page.evaluate(() => { window.__off = true; window.__ws.dispatchEvent(new Event("close")); });
  if (state === "mute") await page.evaluate(() => { window.__mute = true; });
  if (state === "cut" || state === "mute") { await page.clock.setFixedTime(NOW + 20 * 60_000); await page.waitForTimeout(1500); }
  return page;
}
/** Its reads have come and are drawn: no redraw is on its way. */
async function drawn(page, state, say) {
  if (state !== "reading" && state !== "failed") await page.waitForFunction(() => document.getElementById("view").childElementCount && !/Reading (the|its|what|who|usage)\b/.test(document.getElementById("view").innerText), null, { timeout: 8000 }).catch(() => fail("still reading", say()));
  // A viewer in its frame has its own bar once it has drawn.
  if (/#library\/\w+\/(architecture|data)/.test(page.url()) && !state) await page.locator(".vf-act select").first().waitFor({ timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(state === "failed" ? 900 : 400);
}

/** Runs jobs a few at a time: one after another the whole takes half an hour. */
async function each(jobs, job) {
  const left = [...jobs];
  await Promise.all(Array.from({ length: 6 }, async () => { while (left.length) await job(...left.shift()); }));
}

// ---------- the checks, run in the page ----------

/** How an element is named in what is found: its own class or tag in its nearest named place, whatever its words. */
const NAMING = () => {
  const own = (e) => `${e.tagName.toLowerCase()}${typeof e.className === "string" && e.className.trim() ? `.${e.className.trim().split(/\s+/).join(".")}` : ""}`;
  window.__name = (e) => { const up = e.parentElement?.closest("[class]"); return `${up ? `${own(up)} ` : ""}${own(e)}`; };
};
/** What can be tapped and isn't 44 px to a finger: it, or what it grows by, must be hit 21 px above and below its middle. In running text a link keeps the text's line. */
const small = () => [...document.querySelectorAll("header a, header button, #view :is(a, button, summary, select, input, textarea, [role=button]), dialog[open] :is(a, button, select, input)")].flatMap((el) => {
  if (!el.getClientRects().length || el.disabled || el.closest("p, .doc, .sum") || /^(radio|checkbox)$/.test(el.type)) return [];
  el.scrollIntoView({ block: "center", behavior: "instant" });
  const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
  const hit = (dy) => { const t = document.elementFromPoint(x, y + dy); return !!t && (el.contains(t) || (t.contains(el) && !!t.closest("a, button, label"))); };
  return r.height >= 43.5 || (hit(-21) && hit(21)) ? [] : [[window.__name(el), `"${el.textContent.trim().slice(0, 30)}" ${Math.round(r.width)}×${Math.round(r.height)}`]];
});
/** Words under WCAG AA on what is behind them: 4.5, or 3 when large. */
const faint = () => {
  const g = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d", { willReadFrequently: true }), said = new Map();
  const rgba = (c) => { g.clearRect(0, 0, 1, 1); g.fillStyle = c; g.fillRect(0, 0, 1, 1); const d = g.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const over = (a, b) => [0, 1, 2].map((i) => a[i] * a[3] + b[i] * (1 - a[3]));
  const lum = (c) => { const [r, gr, b] = c.map((v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * gr + 0.0722 * b; };
  const behind = (el) => { const stack = []; for (let n = el; n; n = n.parentElement) { const c = rgba(getComputedStyle(n).backgroundColor); if (c[3]) stack.push(c); if (c[3] === 1) break; } return stack.reduceRight((under, c) => over(c, under), [255, 255, 255]); };
  for (const el of document.querySelectorAll("header *, #view *, dialog[open] *")) {
    if (!el.getClientRects().length || ![...el.childNodes].some((n) => n.nodeType === 3 && n.data.trim()) || el.closest(".vh, [disabled], [aria-disabled=true], [hidden]")) continue;
    const cs = getComputedStyle(el), svg = el instanceof SVGElement, bg = behind(el);
    let see = 1; for (let n = el; n; n = n.parentElement) see *= Number(getComputedStyle(n).opacity);
    if (!see || cs.visibility === "hidden") continue;
    const c = rgba(svg ? cs.fill : cs.color), [hi, lo] = [lum(over([c[0], c[1], c[2], c[3] * see], bg)), lum(bg)].sort((a, b) => b - a), k = (hi + 0.05) / (lo + 0.05), px = parseFloat(cs.fontSize);
    if (k < (px >= 24 || (px >= 18.66 && cs.fontWeight >= 700) ? 3 : 4.5) - 0.005) { const name = svg ? `svg text.${el.getAttribute("class") ?? ""}` : window.__name(el), had = said.get(name); if (!had || k < had[0]) said.set(name, [k, el.textContent.trim().slice(0, 30)]); }
  }
  return [...said].map(([name, [k, words]]) => [name, `${k.toFixed(2)} "${words}"`]);
};
/** One found: a failure, unless it is older than the restyle. */
function note(kind, name, what, where) {
  // A state in a class or a place in a list isn't another thing to mend.
  const id = `${kind}: ${name}`;
  if (found.has(id)) return void found.get(id).screens.add(where.split(" ")[0].replace(/^(#[^/]+(\/[^/]+)?).*/, "$1"));
  found.set(id, { what: id, example: what, screens: new Set([where.split(" ")[0].replace(/^(#[^/]+(\/[^/]+)?).*/, "$1")]) });
  if (!older.has(id) && !commit && !list) fail(kind, where, name, what);
}
async function look(page, where, width, scheme) {
  await page.evaluate(NAMING);
  if (width <= 768) {
    const wide = await page.evaluate((w) => document.documentElement.scrollWidth - w, width);
    if (wide > 0) fail("sideways scroll", where, `${wide} px`, await page.evaluate((w) => [...document.querySelectorAll("header *, #view *")].filter((e) => e.getBoundingClientRect().right > w + 1).slice(0, 4).map((e) => window.__name(e)).join(" | "), width));
  }
  if (scheme === "light" && (width === 390 || width === 768)) for (const [name, what] of await page.evaluate(small)) note("tap", name, what, where);
  if (width === 390 || width === 1440) for (const [name, what] of await page.evaluate(faint)) note(`contrast, ${scheme}`, name, what, where);
}

// ---------- the shots ----------

/** What the repo keeps: nine steps of every width would be 100 MB in git for good. */
const KEPT = /-(390|390-dark|1440)$/;
/** A kept shot is WebP: the repo carries it for good. */
async function save(target, name, opts = {}) {
  const src = `data:image/png;base64,${(await target.screenshot(opts)).toString("base64")}`;
  const url = await press.evaluate(async (s) => { const i = new Image(); i.src = s; await i.decode(); const c = Object.assign(document.createElement("canvas"), { width: i.width, height: i.height }); c.getContext("2d").drawImage(i, 0, 0); return c.toDataURL("image/webp", 0.4); }, src);
  await writeFile(join(KEPT.test(name) ? out : rest, `${name}.webp`), Buffer.from(url.split(",")[1], "base64"));
}
if (!check) {
  for (const dir of [out, rest]) await mkdir(dir, { recursive: true });
  const jobs = SHOTS.filter(([name]) => !only || name.includes(only)).flatMap((shot) => [390, 768, 1024, 1440].flatMap((width) => ["light", "dark"].map((scheme) => [shot, width, scheme])));
  await each(jobs, async ([name, hash, state = "", first = null, part = null], width, scheme) => {
    const page = await open(hash, state, width, scheme), file = `${name}-${width}${scheme === "dark" ? "-dark" : ""}`;
    if (first) await first(page);
    // The header would lie over a tall part, and the pointer shade what it was left on.
    if (part !== "screen") await page.evaluate(() => { document.querySelector("header").style.position = "static"; scrollTo(0, 0); });
    await page.mouse.move(0, 0);
    const target = part && part !== "screen" ? page.locator(part).first() : page;
    await save(target, file, part ? {} : { fullPage: true });
    await page.close();
  });
}

// ---------- every address ----------

if (!only) {
  let addresses = 0;
  // A day of Usage is one screen, whichever day; so is a feature that is done, a run's agent, a decision.
  const like = (h) => h.replace(/\/\d{4}-\d\d-\d\d.*/, "/day").replace(/(#feature\/\w+\/)HLX-(1\d\d|[23]\d)$/, "$1done").replace(/\?project=\w+$/, "?");
  await each([[390, "light"], [390, "dark"], [360, "light"], [768, "light"], [1440, "light"], [1440, "dark"]], async (width, scheme) => {
    const page = await open("#overview", "", width, scheme), seen = new Set(), todo = [...ADDRESSES];
    while (todo.length) {
      const hash = todo.shift(), id = like(hash);
      if (seen.has(id)) continue;
      seen.add(id);
      await page.evaluate((x) => { location.hash = x; }, hash);
      await drawn(page, "", () => `${hash} ${width}`);
      await look(page, `${hash} ${width}`, width, scheme);
      todo.push(...await page.$$eval("#view a[href^='#'], header a[href^='#']", (l) => l.map((a) => a.getAttribute("href")).filter((x) => x.length > 1)));
    }
    addresses = Math.max(addresses, seen.size);
    await page.close();
  });
  const at = [[390, "light"], [360, "light"], [768, "light"]];
  await each(STATES.flatMap((state) => STATED.flatMap((hash) => [...at, [1440, "dark"]].map((x) => [state, hash, ...x]))), async (state, hash, width, scheme) => {
    const page = await open(hash, state, width, scheme);
    await look(page, `${hash} ${state} ${width}`, width, scheme);
    await page.close();
  });
  // What opens on a tap.
  await each(SHOTS.filter((x) => x[3]).flatMap((shot) => [...at, [390, "dark"]].map((x) => [shot, ...x])), async ([name, hash, state = "", first], width, scheme) => {
    const page = await open(hash, state, width, scheme);
    await first(page);
    await look(page, `${name} ${width}`, width, scheme);
    await page.close();
  });
  const all = [...found.values()].map((x) => ({ ...x, screens: [...x.screens].sort() })).sort((a, b) => a.what.localeCompare(b.what));
  if (list) await writeFile(olderFile, `${JSON.stringify(all, null, 1)}\n`);
  const count = (kind) => all.filter((x) => x.what.startsWith(kind)).length, gone = [...older].filter((x) => !found.has(x));
  console.log(`${addresses} addresses, ${STATED.length} screens in ${STATES.length} states; lengths ${JSON.stringify(LENGTHS)}`);
  console.log(`taps under 44 px: ${count("tap")}, contrasts under AA: ${count("contrast")}${commit || list ? "" : `; ${all.filter((x) => older.has(x.what)).length} of them older than step 1`}`);
  if (commit) for (const x of all) console.log(x.what);
  if (gone.length) console.log(`in bob363-older.json and no longer found: ${gone.join("; ")}`);
}
await browser.close();
server.close();
if (!check) console.log(`the widths the repo does not keep: ${rest}`);
console.log(bad ? `${bad} problems` : "OK");
process.exitCode = bad ? 1 : 0;
