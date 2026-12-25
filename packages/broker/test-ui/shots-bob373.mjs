// The project rows and the session track (BOB-373), in a real browser on a fake broker: screenshots on the Overview and on
// Progress, and the checks of its criterion 4 — no sideways scroll at 360, 390, 768, 1024 and 1440 px, 44 px taps at 390.
//   node test-ui/shots-bob373.mjs            writes test-ui/shots/BOB-373/*.webp, then checks
//   node test-ui/shots-bob373.mjs --check    no shots
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { pageCsp } from "../src/csp.ts";

const here = dirname(fileURLToPath(import.meta.url)), pub = join(here, "../public"), out = join(here, "shots/BOB-373");
const only = process.argv.includes("--check");
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };
const server = createServer(async (req, res) => {
  const path = new URL(req.url, "http://x").pathname;
  try {
    const body = await readFile(join(pub, path === "/" ? "index.html" : path));
    // The Worker's own content policy: what it refuses is broken here too.
    res.writeHead(200, { "content-type": types[extname(path || ".html")] ?? "text/html", "content-security-policy": pageCsp(req.headers.host) }).end(body);
  } catch {
    res.writeHead(404).end();
  }
}).listen(0);
const base = `http://localhost:${server.address().port}/`;

/** Runs in the page: a broker whose Helix is in `state`; the other projects are the other cases. */
function fakeBroker(state) {
  const now = Date.now(), iso = (min) => new Date(now - min * 60_000).toISOString();
  const projects = [["helix", "Helix", "HLX"], ["bobnet", "BobNet", "BOB"], ["toolshed", "Toolshed", "TSH"], ["harbor", "Harbor", "HBR"], ["fieldnotes", "Fieldnotes", "FLD"], ["atlas", "Atlas", "ATL"]]
    .map(([key, name, prefix]) => ({ key, name, prefix, draft_prefix: null, lead: "Piet@ubu1", po: null, repos: [], library: null }));
  const release = (ref, title, done, total) => ({ ref, title: `${ref} ${title}`, goal: null, status: "open", ord: 1, spec_url: null, closed_at: null, closed_by: null, features: { done, total }, backlog: { items: 0, bugs: 0, oldest: null } });
  const feat = (ref, title, rel, over = {}) => ({ ref, kind: "feature", type: "increment", status: "In Progress", title, parent: null, release: rel, ord: 1, labels: [], progress: { checked: 0, total: 5 }, tasks: { done: 0, total: 0 }, own: { checked: 0, total: 5 }, done_at: null, open_since: iso(300), archived_at: null, ...over });
  // "design 1, build A*, build B-": done, * going on, - planned.
  const track = (f, line, plan) => ({ feature: f.ref, title: f.title, sessions: line.split(", ").filter(Boolean).map((x) => { const [, kind, label, m] = /^(\w+) ([^*]*?)([*-]?)$/.exec(x); return { kind, label, state: m === "*" ? "current" : m === "-" ? "planned" : "done", started_at: m === "-" ? null : iso(200), ended_at: m ? null : iso(100) }; }), plan: plan ? { final: plan === "final", by: "Piet", at: iso(300) } : null });
  const f57 = feat("HLX-57", "Import a year of history in one go", "R13");
  const past = "design 1, build A, review A, build B, review B";
  const HELIX = {
    now: [16, 27, track(f57, `${past}, build C*`, "more")], ahead: [16, 27, track(f57, "design 1, build A, review A, build B*, review B-, build C-", "more")],
    final: [16, 27, track(f57, `${past}, build C*`, "final")], none: [16, 27, track(f57, `${past}, build C*`, null)],
    long: [16, 27, track(f57, `${past}, build C, review C, fixes C, build D, review D, build E*, review E-, build F-, review F-`, "more")],
    between: [16, 27, track(f57, `${past}, build C-`, "more")], idle: [16, 27, null], many: [131, 200, track(f57, `${past}, build C*`, "more")],
  }[state];
  const f359 = feat("BOB-359", "Overview at a glance: usage, project progress and questions, each a click from its detail, on a phone taken out for ten seconds and on a desk all day", "R10"), f363 = feat("BOB-363", "One look, and a shorter menu", "R10"), f370 = feat("BOB-370", "A project’s page answers within a quarter of a second, however long its board has grown and whoever is reading it at the same time", "R10"), f381 = feat("BOB-381", "Tests that hold their clock", null), f190 = feat("BOB-190", "Lands wait for a quiet laptop", "R4");
  const t14 = feat("TSH-14", "Sign in without a password", "1.2");
  const row = (key, o) => ({ project: projects.find((p) => p.key === key), release: null, release_number: 1, done_unclosed: [], open: [], tracks: [], next_ready: null, waits_on_you: null, backlog: { items: 0, bugs: 0, oldest: null }, no_release: null, ci: [], ...o });
  const ready = (ref, title, rel) => feat(ref, title, rel, { status: "Ready", open_since: null });
  const rows = [
    row("helix", { release: release("R13", "One model for every report", HELIX[0], HELIX[1]), open: HELIX[2] && state !== "between" ? [f57] : [], tracks: HELIX[2] ? [HELIX[2]] : [], next_ready: ready("HLX-61", "Compare two periods side by side", "R13") }),
    // As BobNet was on 25 December 2026: two open in R10 and one of R4, three sessions of one feature at once, no plan.
    row("bobnet", { release: release("R10", "Overview, reshaped", 1, 6), done_unclosed: [{ ref: "R3", title: "R3 Boards in BobNet" }], open: [f190, f359, f363, f370, f381], tracks: [track(f190, "design A, build A, review A", null), track(f359, "design prototype, design verdict, design prototype-2, design approve-nav, build A*, build B*, review A*", null), track(f363, "", null), track(f370, "build A*", "more"), track(f381, "build A*", null)], next_ready: ready("BOB-400", "In no release at all", null) }),
    row("toolshed", { release: release("1.2", "Lend to a neighbour", 1, 5), open: [t14], tracks: [track(t14, "design 1*, build A-", "final")], next_ready: ready("TSH-15", "Remind who has what", "1.2") }),
    row("harbor", { release: release("3.0", "Berths on a map", 6, 6), next_ready: ready("HBR-31", "Tell the harbour master by radio, by mail or by a call, whichever they answered last time, and say on the map which it was", "3.1") }),
    row("fieldnotes", { release: release("0.4", "Works offline", 0, 3), next_ready: ready("FLD-21", "Keep the last month on the phone", "0.4") }),
    row("atlas", {}),
  ];
  const wait = (project, ref, over) => ({ project, ref, kind: "question", text: `${ref}?`, feature: null, since: iso(180), blocking: true, holds: { items: [], sessions: [], releases: [] }, waiting_sessions: [], asked_by: "Piet@ubu1", recommended: null, context: null, needed_before: null, edits: [], ...over });
  const waits = [wait("toolshed", "Q-4", { feature: "TSH-14" }), wait("harbor", "A-7", { kind: "action", holds: { items: [], sessions: [], releases: ["3.1"] } })];
  const answer = (op) => {
    const o = rows.find((r) => r.project.key === op.project);
    switch (op.op) {
      case "projects": return { projects };
      case "overview": return { projects: o ? [o] : rows };
      case "waits": return { waits, answered: [] };
      case "status": return { at: iso(0), since: op.since, projects: [] };
      case "list": return op.of === "features" ? { items: o.open, cursor: null } : { items: [], releases: [], cursor: null };
      case "project": return { project: o.project, release: o.release, done_unclosed: o.done_unclosed, waits: [], tracks: o.tracks, lands: [], ci: [], sessions: [], other_runs: [], usage: {}, more: {}, backlog: { ready: [], sessions_estimate: null, no_criteria: [], triage: { count: 0, oldest: null }, release: null, thin: false } };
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
      if (f.t === "dashboard") setTimeout(() => this.frame({ t: "ok", rid: f.rid, result: { now: iso(0), peers: [], laptops: [], boards: [], traffic: [] } }));
      if (f.t !== "board_op") return;
      const result = answer(f.op);
      setTimeout(() => this.frame(result ? { t: "ok", rid: f.rid, result } : { t: "error", rid: f.rid, code: "unavailable", message: "The board can't be reached." }), 10);
    }
    close() {}
  };
}

let bad = 0;
const fail = (...x) => { bad++; console.log("FAIL", ...x); };
const browser = await chromium.launch(), press = await browser.newPage();
/** A kept shot is WebP: the repo carries it for good. */
async function save(target, name) {
  const src = `data:image/png;base64,${(await target.screenshot()).toString("base64")}`;
  const url = await press.evaluate(async (s) => { const i = new Image(); i.src = s; await i.decode(); const c = Object.assign(document.createElement("canvas"), { width: i.width, height: i.height }); c.getContext("2d").drawImage(i, 0, 0); return c.toDataURL("image/webp", 0.82); }, src);
  await writeFile(join(out, `${name}.webp`), Buffer.from(url.split(",")[1], "base64"));
}
/** Every link of the drawing: 44 px to a finger at its middle. A project's name is its whole row's link: tapped on the row's figures, or its box when it has none; an open feature's is its whole panel's. */
const small = () => [...document.querySelectorAll(".pj a, .prel a")].flatMap((el) => {
  el.scrollIntoView({ block: "center", behavior: "instant" });
  const r = (el.closest("h3") ? el.closest(".pj").querySelector(".rl, p.pj-0") : el.closest(".of") ?? el).getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
  const hit = (dy) => el.contains(document.elementFromPoint(x, y + dy));
  return hit(0) && (r.height >= 43.5 || (hit(-20) && hit(20))) ? [] : [`${el.className || el.parentElement.tagName} "${el.textContent.slice(0, 40)}" ${Math.round(r.width)}×${Math.round(r.height)}`];
});
/** The first panel's point stands under its block, and every stop has its mark inside the panel. */
const drawn = () => [...document.querySelectorAll(".of.at")].flatMap((of) => {
  const r = of.getBoundingClientRect(), point = getComputedStyle(of, "::before"), x = r.left + 1 + parseFloat(point.left) + 6;
  const b = of.parentElement.querySelector(".rt i.open").getBoundingClientRect();
  const off = Math.abs(x - (b.left + b.width / 2)), wide = [...of.querySelectorAll(".ss li")].filter((li) => li.getBoundingClientRect().right > r.right + 0.5).length;
  return off > Math.max(4, b.width / 2) || wide ? [`${of.dataset.feature}: the point is ${off.toFixed(1)} px off its block, ${wide} stops outside`] : [];
});
/** On the Overview's row a title stands on two lines at most, its number on the first; a feature's on Progress stands whole. */
const titles = () => [...document.querySelectorAll(".of-t, .pj-n")].flatMap((a) => {
  const x = a.querySelector(".of-x, .pj-x"), n = a.querySelector(".of-n"), line = parseFloat(getComputedStyle(x).lineHeight) || 1.4 * parseFloat(getComputedStyle(x).fontSize), lines = Math.round(x.getBoundingClientRect().height / line);
  const said = [];
  if (a.closest(".pj") ? lines > 2 : x.scrollHeight > x.clientHeight + 1) said.push(`${lines} lines`);
  if (n && Math.abs(n.getBoundingClientRect().top + n.getBoundingClientRect().height / 2 - x.getBoundingClientRect().top - line / 2) > 4) said.push("its number isn't at the first line");
  return said.map((s) => `${a.textContent.slice(0, 30)}: ${s}`);
});
if (!only) await mkdir(out, { recursive: true });
const STATES = ["now", "ahead", "final", "none", "long", "between", "idle", "many"], WIDTHS = { 360: 800, 390: 844, 768: 1024, 1024: 768, 1440: 900 };
for (const [w, height] of Object.entries(WIDTHS)) {
  for (const state of STATES) {
    for (const [where, hash] of [["overview", "#overview"], ["progress", "#project/helix/progress"], ...(state === "now" ? [["progress-bobnet", "#project/bobnet/progress"], ["progress-harbor", "#project/harbor/progress"]] : [])]) {
      const width = Number(w), page = await browser.newPage({ viewport: { width, height }, hasTouch: width < 1200, isMobile: width < 1200, deviceScaleFactor: width === 390 ? 2 : 1, colorScheme: "light" });
      page.on("pageerror", (e) => fail("page error", where, state, w, e.message));
      page.on("console", (e) => e.type() === "error" && fail("console error", where, state, w, e.text()));
      await page.addInitScript(fakeBroker, state);
      await page.goto(base + hash);
      await page.waitForSelector(where === "overview" ? ".pj" : ".prel :is(.rl, .pj-0)", { timeout: 5000 }).catch(() => fail("not drawn", where, state, w));
      await page.waitForTimeout(500);
      const wide = await page.evaluate((n) => document.documentElement.scrollWidth - n, width);
      if (wide > 0) fail("sideways scroll", where, state, w, wide);
      // Scrolled, nothing of a row is drawn over the header that stays.
      if (await page.evaluate(() => { document.querySelector(".pj-r, .of")?.scrollIntoView({ block: "start", behavior: "instant" }); window.scrollBy(0, -20); const b = document.querySelector("header").getBoundingClientRect(); return [0.1, 0.3, 0.5, 0.7].some((f) => document.elementFromPoint(b.width * f, b.bottom - 8)?.closest("#view")); })) fail("over the header", where, state, w);
      for (const x of await page.evaluate(drawn)) fail("drawing", where, state, w, x);
      for (const x of await page.evaluate(titles)) fail("title", where, state, w, x);
      if (w === "390") for (const x of await page.evaluate(small)) fail("tap", where, state, x);
      if (!only && (w === "390" || w === "1440")) {
        await page.evaluate(() => { document.querySelector("header").style.position = "static"; });
        if (where === "overview" && state === "now") {
          await save(page.locator(".ov-proj"), `rows-${w}`);
          await page.emulateMedia({ colorScheme: "dark" });
          await save(page.locator(".ov-proj"), `rows-${w}-dark`);
        } else if (where === "overview") await save(page.locator('.pj[data-project="helix"]'), `helix-${state}-${w}`);
        else if (state === "now") await save(page.locator(".prel"), `${where}-${w}`);
      }
      await page.close();
    }
  }
}
await browser.close();
server.close();
console.log(bad ? `${bad} problems` : `OK: ${STATES.length} states on the Overview and Progress at ${Object.keys(WIDTHS).join(", ")} px`);
process.exitCode = bad ? 1 : 0;
