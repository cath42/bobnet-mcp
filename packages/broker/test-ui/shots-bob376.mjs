// Efficiency (BOB-376), in a real browser on a fake broker with the clock held: screenshots of the page in its states and of
// the links to it, and the checks: under the Worker's own content policy no page or console error, no sideways scroll, nothing
// cut off and no words over words at 360, 390, 768, 1024 and 1440 px, 44 px taps at 390 and 768, and Back to the place he left.
//   node test-ui/shots-bob376.mjs            writes test-ui/shots/BOB-376/*.webp, then checks
//   node test-ui/shots-bob376.mjs --check    no shots
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { pageCsp } from "../src/csp.ts";

const here = dirname(fileURLToPath(import.meta.url)), pub = join(here, "../public"), out = join(here, "shots/BOB-376");
const only = process.argv.includes("--check");
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };
const server = createServer(async (req, res) => {
  const path = new URL(req.url, "http://x").pathname;
  // The Worker's own policy: an inline style it blocks is missing here too.
  res.setHeader("content-security-policy", pageCsp(req.headers.host));
  if (path === "/favicon.ico") return void res.writeHead(204).end();
  try {
    const body = await readFile(join(pub, path === "/" ? "index.html" : path));
    res.writeHead(200, { "content-type": types[extname(path || ".html")] ?? "text/html" }).end(body);
  } catch {
    res.writeHead(404).end();
  }
}).listen(0);
const base = `http://localhost:${server.address().port}/`;
/** Thursday 24 December 2026, 11:00 here (BOB-381). */
const NOW = new Date(2026, 11, 24, 11, 0).getTime();

/** Runs in the page: a broker whose `efficiency` is in `state`: "" as the design's sample, wide (names, rows and shares), none (no fixes), no-runs, no-review, reading, failed, older (doesn't know the read). */
function fakeBroker(state) {
  const M = 1e6, now = Date.now(), iso = (min) => new Date(now - min * 60_000).toISOString();
  const wide = state === "wide";
  const projects = [["helix", "Helix", "HLX"], ["bobnet", "BobNet", "BOB"], ...(wide ? [["field", "Fieldnotes and maps of the north", "FLD"]] : [])].map(([key, name, prefix]) => ({ key, name, prefix, draft_prefix: null, lead: null, po: null, repos: [] }));
  const zero = () => ({ runs: 0, built: 0, fixes: 0, blockers: 0, majors: 0, sent_back: 0, fix_sessions: 0 });
  /** [project, role, model, effort, runs, all tokens in M, of them on fixes, blockers, majors, sent back, fix sessions] */
  const O = "claude-opus-5-5", S = "claude-sonnet-5-5";
  let set = [
    ["bobnet", "builder", O, "high", 38, 96, 11.2, 3, 14, 5, 9], ["bobnet", "builder", S, "medium", 44, 74, 21.4, 11, 37, 16, 24], ["bobnet", "builder", S, "high", 21, 41, 6.1, 3, 11, 4, 7],
    ["bobnet", "designer", O, "high", 17, 31, 2.2, 0, 5, 2, 3], ["bobnet", "architect", O, "high", 14, 24, 1.3, 0, 3, 1, 2], ["bobnet", "designer", S, "medium", 6, 7, 1.9, 1, 4, 2, 3],
  ];
  if (wide) set = [...set.map((x, i) => [["bobnet", "helix"][i % 2], ...x.slice(1)]),
    ["field", "full-stack-engineer-for-the-import-and-the-export", "claude-opus-5-5-preview-long-context-20261101", "xhigh", 1204, 48_250, 9120.4, 131, 1248, 402, 377],
    ["field", "Donaudampfschifffahrtsgesellschaftskapitän", "some-other-vendor/a-model-with-a-long-name-v12", "max", 3, 0.9, 0.9, 1, 2, 0, 1],
    ["helix", "qa", null, null, 9, 12, 0, 0, 0, 0, 0], ["helix", "product owner", "claude-haiku-5-5", "low", 10, 0.04, 0.0001, 0, 1, 0, 1], ["bobnet", "lead", "claude-fable-5-2", "high", 2, 0, 0, 0, 0, 0, 0],
    ...["marvin", "howard", "rosa", "nils", "bea", "finn", "vera", "tess", "piet", "ada"].map((r, i) => [i % 2 ? "helix" : "field", r, i % 3 ? O : S, ["low", "medium", "high", "xhigh"][i % 4], 4 + i * 3, 20 + i * 11, i * 1.3, i % 3, i, i % 4, i % 5]),
    // Nothing came back: over enough runs, one role in two projects, and too few to say (BOB-393).
    ...[["helix", "scout", 31, 22], ["bobnet", "scout", 12, 9.5], ["field", "translator-of-the-reports-for-the-northern-offices", 18, 156.5], ["helix", "librarian", 25, 14], ["bobnet", "accountant", 11, 3], ["bobnet", "guest", 1, 0], ["field", "guest", 2, 1.1], ["helix", "clerk", 4, 0.8]].map(([p, role, runs, all]) => [p, role, O, "high", runs, all, 0, 0, 0, 0, 0])];
  if (state === "none") set = set.map((x) => [...x.slice(0, 6), 0, 0, 0, 0, 0]);
  if (state.startsWith("no-")) set = [];
  const add = (t, [, , , , runs, all, fixes, b, m, s, f]) => Object.assign(t, { runs: t.runs + runs, built: t.built + (all - fixes) * M, fixes: t.fixes + fixes * M, blockers: t.blockers + b, majors: t.majors + m, sent_back: t.sent_back + s, fix_sessions: t.fix_sessions + f });
  const by = (of) => { const rows = new Map(); for (const x of set) { const k = JSON.stringify(of(x)); rows.set(k, add(rows.get(k) ?? { ...of(x), ...zero() }, x)); } return [...rows.values()].sort((a, b) => b.built + b.fixes - a.built - a.fixes); };
  const reply = { since: iso(30 * 1440), reviews: state === "no-review" ? 0 : 41, total: set.reduce(add, zero()), by_role: by(([project, role]) => ({ project, role })), by_model: by((x) => ({ model: x[2] })), by_effort: by((x) => ({ effort: x[3] })), by_setup: by(([project, role, model, effort]) => ({ project, role, model, effort })),
    unattributed: state === "none" || state === "no-review" ? { blockers: 0, majors: 0, sent_back: 0, fixes: 0 } : wide ? { blockers: 112, majors: 1406, sent_back: 233, fixes: 3204 * M } : { blockers: 1, majors: 6, sent_back: 2, fixes: 3.2 * M } };
  const answer = (op) => {
    switch (op.op) {
      case "projects": return { projects };
      case "overview": return { projects: [] };
      case "waits": return { waits: [], answered: [] };
      case "status": return { at: iso(0), since: op.since, projects: [] };
      case "project": return { sessions: [], other_runs: [] };
      case "efficiency": return op.days !== 30 || state === "failed" || state === "older" ? null : reply;
      default: return null;
    }
  };
  window.WebSocket = class extends EventTarget {
    static OPEN = 1;
    readyState = 1;
    constructor() {
      super();
      setTimeout(() => this.frame({ t: "welcome", v: 1, identity: { kind: "owner", email: "owner@example.com" } }));
    }
    frame(f) { this.dispatchEvent(Object.assign(new Event("message"), { data: JSON.stringify(f) })); }
    send(data) {
      const f = JSON.parse(data);
      if (f.t === "dashboard") setTimeout(() => this.frame({ t: "ok", rid: f.rid, result: { now: iso(0), peers: [], laptops: [{ laptop: "mbp-1", at: iso(0), snapshot: { supervisor: { started_at: iso(900), concurrency: 3, active: 0, queued: 0 }, workers: [], pending: [], usage: [], decided: [] } }], boards: [], traffic: [] } }));
      if (f.t !== "board_op" || (state === "reading" && f.op.op === "efficiency")) return;
      const result = answer(f.op), error = state === "older" ? { code: "bad_frame", message: "Invalid input" } : { code: "unavailable", message: "The board can't be reached." };
      setTimeout(() => this.frame(result ? { t: "ok", rid: f.rid, result } : { t: "error", rid: f.rid, ...error }), 10);
    }
    close() {}
  };
}

let bad = 0;
const fail = (...x) => { bad++; console.log("FAIL", ...x); };
const browser = await chromium.launch(), press = await browser.newPage();
/** A kept shot is WebP: the repo carries it for good. */
async function save(target, name, opts = {}) {
  const src = `data:image/png;base64,${(await target.screenshot(opts)).toString("base64")}`;
  const url = await press.evaluate(async (s) => { const i = new Image(); i.src = s; await i.decode(); const c = Object.assign(document.createElement("canvas"), { width: i.width, height: i.height }); c.getContext("2d").drawImage(i, 0, 0); return c.toDataURL("image/webp", 0.82); }, src);
  await writeFile(join(out, `${name}.webp`), Buffer.from(url.split(",")[1], "base64"));
}
/** Every link and button of the part looked at, 44 px to a finger at its middle. */
const small = (at) => [...document.querySelectorAll(`${at} :is(a, button, [role=button])`)].flatMap((el) => {
  el.scrollIntoView({ block: "center", behavior: "instant" });
  const r = el.getClientRects()[0], x = r.left + r.width / 2, y = r.top + r.height / 2, hit = (dy) => el.contains(document.elementFromPoint(x, y + dy));
  return hit(0) && (r.height >= 43.5 || (hit(-20) && hit(20))) ? [] : [`${el.className || el.tagName} "${el.textContent.slice(0, 40)}" ${Math.round(r.width)}×${Math.round(r.height)}`];
});
/** What stands past its own cell or card, which cut it off or ran it into the next. */
const out_ = () => [...document.querySelectorAll("#view :is(.ef th, .ef td, .ef-l button, .ef-l li, .ef-say, .ef-un, .ef-top, .ef-notes, .ef-s, .pg-h, .empty-card, .banner)")].flatMap((box) => {
  const edge = box.getBoundingClientRect().right, r = document.createRange();
  r.selectNodeContents(box);
  return [...r.getClientRects()].some((q) => q.right > edge + 1) || box.scrollWidth > box.clientWidth + 1 ? [`${box.className || box.tagName} "${box.textContent.slice(0, 40)}"`] : [];
});
/** Words over words, by the lines the text itself takes. */
const over = () => {
  const lines = [], walk = document.createTreeWalker(document.getElementById("view"), NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) { if (!n.data.trim()) continue; const r = document.createRange(); r.selectNodeContents(n); const cut = n.parentElement.closest(".ef-lu")?.getBoundingClientRect().bottom ?? Infinity; for (const q of r.getClientRects()) if (q.width && q.top < cut - 2) lines.push([n.data.trim().slice(0, 30), q]); }
  return lines.flatMap(([a, p], i) => lines.slice(i + 1).filter(([, q]) => p.left < q.right - 1 && q.left < p.right - 1 && p.top + 4 < q.bottom && q.top + 4 < p.bottom).map(([b]) => `${a} over ${b}`));
};
if (!only) await mkdir(out, { recursive: true });
const WIDTHS = { 360: 800, 390: 844, 768: 1024, 1024: 768, 1440: 900 };
/** [name, state, address] */
const SCREENS = [
  ["efficiency", "", "#efficiency"], ["efficiency-model", "", "#efficiency/model"], ["efficiency-effort", "", "#efficiency/effort"], ["efficiency-all", "", "#efficiency/all"],
  ["wide", "wide", "#efficiency"], ["wide-model", "wide", "#efficiency/model"], ["wide-effort", "wide", "#efficiency/effort"], ["wide-all", "wide", "#efficiency/all"],
  ["wide-open", "wide", "#efficiency"], ["wide-all-open", "wide", "#efficiency/all"],
  ["no-fixes", "none", "#efficiency"], ["no-runs", "no-runs", "#efficiency"], ["no-review", "no-review", "#efficiency"], ["reading", "reading", "#efficiency"], ["failed", "failed", "#efficiency"], ["older-broker", "older", "#efficiency"],
  ["from-overview", "", "#overview"], ["from-agents", "", "#agents"],
];
const open = async (w, height, state, hash, scheme = "light") => {
  const width = Number(w), page = await browser.newPage({ viewport: { width, height }, hasTouch: width < 1200, isMobile: width < 1200, deviceScaleFactor: width === 390 ? 2 : 1, colorScheme: scheme });
  page.on("pageerror", (e) => fail("page error", state, hash, w, e.message));
  page.on("console", (m) => m.type() === "error" && fail("console", state, hash, w, m.text().slice(0, 160)));
  await page.clock.setFixedTime(NOW);
  await page.addInitScript(fakeBroker, state);
  await page.goto(base + hash);
  await page.waitForFunction((reading) => document.getElementById("conn").dataset.state === "live" && (reading || !/reading (what|who|the board)/i.test(document.getElementById("view").textContent)), state === "reading", { timeout: 8000 }).catch(() => fail("still reading", state, hash, w));
  await page.waitForTimeout(700);
  const past = await page.evaluate((n) => document.documentElement.scrollWidth - n, width);
  if (past > 0) fail("sideways scroll", state, hash, w, past);
  return page;
};
for (const [w, height] of Object.entries(WIDTHS)) {
  for (const [name, state, hash] of SCREENS) {
    const page = await open(w, height, state, hash), link = name.startsWith("from-");
    if (name.endsWith("-open")) { for (const id of ["quiet", "few"]) await page.locator(`[data-line="${id}"] button`).click(); if (await page.locator(".ef-l ul").count() !== 2) fail("the two lines don't open", name, w); }
    for (const [what, f] of [["cut off", out_], ["words over words", over]]) { const x = await page.evaluate(f); if (x.length) fail(what, name, w, x.slice(0, 6).join("; ")); }
    if (Number(w) <= 760) { const x = await page.evaluate(() => [...document.querySelectorAll(".ef tbody tr")].filter((r) => new Set([".ef-r b", ".ef-n b", ".ef-c b"].map((s) => Math.round(r.querySelector(s).getBoundingClientRect().left))).size > 1).length); if (x) fail("a card's left edge", name, w, x); }
    if (!only && (w === "390" || w === "1440" || (w === "768" && /^(efficiency|wide-all)$/.test(name)))) {
      await page.evaluate(() => { document.querySelector("header").style.position = "static"; });
      await save(page, `${name}-${w}`, { fullPage: true });
    }
    if (w === "390" || w === "768") for (const x of await page.evaluate(small, link ? "#view :is(.h-row, .p-top)" : "#view")) fail("tap", name, w, x);
    await page.close();
  }
  if (!only && (w === "390" || w === "1440")) for (const [name, state, hash] of SCREENS.filter(([n]) => n === "efficiency" || n === "efficiency-all")) {
    const page = await open(w, height, state, hash, "dark");
    await page.evaluate(() => { document.querySelector("header").style.position = "static"; });
    await save(page, `${name}-${w}-dark`, { fullPage: true });
    await page.close();
  }
}
// From the Overview by a finger, a split picked far down stays where he is, and Back is the Overview again, not the split before.
const page = await open(390, 844, "wide", "#overview");
await page.locator(".ov-agents .h-link").tap();
await page.locator(".ef-s button", { hasText: "All three" }).tap();
await page.waitForTimeout(300);
const at = await page.evaluate(() => [location.hash, document.querySelectorAll(".ef tbody tr").length]);
if (at[0] !== "#efficiency/all" || at[1] < 15) fail("a split picked", at.join(" "));
await page.goBack();
await page.waitForTimeout(500);
if (await page.evaluate(() => location.hash) !== "#overview") fail("Back", await page.evaluate(() => location.hash));
await browser.close();
server.close();
console.log(bad ? `${bad} problems` : `OK: ${SCREENS.length} states of Efficiency and the ways to it at ${Object.keys(WIDTHS).join(", ")} px`);
process.exitCode = bad ? 1 : 0;
