// The menu and a project's page with its four tabs (BOB-372), in a real browser on a fake broker: screenshots, and the
// checks of its criterion 5 — no sideways scroll and no page error at 390, 768, 1024 and 1440 px, 44 px taps at 390.
//   node test-ui/shots-bob372.mjs            writes test-ui/shots/BOB-372/*.webp, then checks
//   node test-ui/shots-bob372.mjs --check    no shots
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { pageCsp } from "../src/csp.ts";

const here = dirname(fileURLToPath(import.meta.url)), pub = join(here, "../public"), out = join(here, "shots/BOB-372");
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

/** Runs in the page: a broker that answers the dashboard and the board's reads. `state`: "", "error" (every read but the projects refused) or "older" (without the fields BOB-362 and BOB-370 added). */
function fakeBroker(state) {
  const now = Date.now(), iso = (min) => new Date(now - min * 60_000).toISOString(), H = 60, DAY = 24 * H;
  const tok = (n) => ({ input: n, output: 0, cache_read: 0, cache_write: 0 });
  const projects = [["helix", "Helix", "HLX", "Piet@ubu1", "Femke@ubu1"], ["bobnet", "BobNet", "BOB", "Mario@mbp-1", "Peach@mbp-1"], ["fieldnotes", "Fieldnotes", "FLD", "Ada@mbp-1", null]]
    .map(([key, name, prefix, lead, po]) => ({ key, name, prefix, draft_prefix: null, lead, po, repos: [`example/${key}`], library: null }));
  const feat = (ref, status, title, over = {}) => ({ ref, kind: "feature", type: "increment", status, title, parent: null, release: "R13", ord: 1, labels: [], progress: { checked: 0, total: 0 }, tasks: { done: 0, total: 0 }, own: { checked: 0, total: 0 }, done_at: null, open_since: null, archived_at: null, ...over });
  const features = [
    ...Array.from({ length: 16 }, (_, i) => feat(`HLX-${20 + i}`, "Done", ["Read a year of statements", "One account, many currencies", "A report on one page", "Search by amount"][i % 4], { done_at: iso((20 - i) * DAY), own: { checked: 6, total: 6 } })),
    feat("HLX-57", "In Progress", "Import a year of history in one go", { open_since: iso(3 * DAY), own: { checked: 3, total: 8 }, tasks: { done: 5, total: 9 } }),
    feat("HLX-61", "Draft", "Compare two periods side by side", { own: { checked: 0, total: 7 } }),
    feat("HLX-62", "Draft", "Print a report on one page, with the figures a reader needs to check it against the bank’s own statement", { own: { checked: 0, total: 5 } }),
    feat("HLX-68", "Draft", "Currency on every amount"),
    feat("HLX-80", "Draft", "Share a report by link", { release: "R14", own: { checked: 0, total: 3 } }),
    feat("HLX-90", "Draft", "Read-only guests", { release: null, ord: null }),
  ];
  const release = (ref, title, status, done, total, over = {}) => ({ ref, title, goal: null, status, ord: Number(ref.slice(1)), spec_url: null, closed_at: null, closed_by: null, features: { done, total }, backlog: { items: 2, bugs: 1, oldest: iso(9 * DAY) }, ...over });
  const releases = [release("R12", "R12 Reports people trust", "closed", 9, 9, { closed_at: iso(20 * DAY) }), release("R13", "R13 One model for every report", "open", 16, 20, { goal: "Every report reads the same figures, so two of them never disagree." }), release("R14", "R14 Sharing", "planned", 0, 1)];
  const item = (n, min, title, over = {}) => ({ ...feat(`HLX-${n}`, "Draft", title), kind: "backlog", type: "task", release: null, created_at: iso(min), casper_words: null, parent_hint: null, blocks_use: false, ...over });
  const items = [item(101, 2 * DAY, "The total is off by a cent on a split payment", { type: "bug", release: "R13", bug_where: "production", casper_words: "The total is one cent off when I split a payment. Look at July." }), item(97, 40 * DAY, "Keyboard shortcuts in the report list"), item(98, 21 * DAY, "Remember the last period picked", { release: "R14", parent_hint: "HLX-61" }), item(99, 12 * DAY, "Clean up the old export job", { type: "chore" }), item(100, 5 * DAY, "How do other tools show a partial month?", { type: "spike" })];
  const ss = (feature, kind, label) => ({ feature, kind, label });
  const run = (id, agent, from, to, m, over = {}) => ({ id, agent, role: agent.toLowerCase(), laptop: "ubu1", model: "opus", effort: "high", started_at: iso(from), ended_at: to === null ? null : iso(to), tokens: tok(m * 1e6), weighted: m * 2e6, calls: 90, outcome: to === null ? null : "done", outcome_reason: null, ...over });
  const session = (kind, label, from, to, close, runs) => ({ session: ss("HLX-57", kind, label), feature_title: "Import a year of history in one go", started_at: iso(from), ended_at: to === null ? null : iso(to), close, tokens: tok(0), weighted: 0, unknown: 0, lost: 0, runs });
  const close = (summary, over = {}) => ({ need: "none", summary, blockers: 0, majors: 0, sent_back: 0, ...over });
  const sessions = [
    session("build", "C", 3 * H, null, null, [run("w_m", "Marvin", 3 * H, null, 0), run("w_h", "Howard", 2 * H, null, 0)]),
    session("review", "B", DAY, DAY - 90, close("Reviewed on phone and desktop. Nothing to send back."), [run("w_r1", "Toad", DAY, DAY - 90, 1.4)]),
    session("build", "B", 2 * DAY, 2 * DAY - 300, close("The importer resumes where it stopped."), [run("w_b1", "Rosa", 2 * DAY, 2 * DAY - 300, 6.2), run("w_b2", "Howard", 2 * DAY, 2 * DAY - 200, 0, { outcome: "lost", outcome_reason: "ubu1 restarted mid-run" })]),
    session("review", "A", 3 * DAY, 3 * DAY - 80, close("The progress bar lies after a pause; a file twice imports twice.", { majors: 3, sent_back: 1 }), [run("w_r2", "Toad", 3 * DAY, 3 * DAY - 80, 1.4)]),
    session("design", "1", 6 * DAY, 6 * DAY - 200, close("Two ways to show a long import; Casper picks.", { need: "answer" }), [run("w_d", "Olga", 6 * DAY, 6 * DAY - 200, 1.4)]),
  ];
  const ci = (name, statuses) => ({ name, runs: statuses.map((status, i) => ({ name, branch: "main", status, sha: "4c1e9a2f00", url: "https://github.com/example/helix/actions/runs/1", started_at: iso(30 + i * 200), ended_at: iso(25 + i * 200), agent: "Howard@ubu1" })) });
  const cis = [ci("Tests", ["failed", "passed", "passed", "failed", "passed", "passed"]), ci("Deploy to staging", ["passed", "passed", "passed", "passed"])];
  const lands = [{ agent: "Rosa", laptop: "ubu1", session: ss("HLX-57", "build", "C"), status: "passed", ended_at: iso(2 * H) }, { agent: "Howard", laptop: "ubu1", session: ss("HLX-57", "build", "C"), status: "failed", ended_at: iso(4 * H) }, { agent: "Femke", laptop: "ubu1", session: null, status: "passed", ended_at: iso(16 * H) }];
  const settled = [{ kind: "runs", entry: { id: "w_b2", agent: "Howard", role: "howard", session: ss("HLX-57", "build", "B"), outcome: "lost", reason: null, ended_at: iso(2 * DAY - 200), laptop: "ubu1" }, settled_at: iso(2 * DAY - 210) }, { kind: "ci", entry: { source: "slot", name: "land", branch: "main", sha: "9be0174aa", url: null, worker: "w_h", session: ss("HLX-57", "build", "C"), ended_at: iso(4 * H) }, settled_at: iso(3 * H) }];
  const health = { ready: [], sessions_estimate: null, no_criteria: [{ ref: "HLX-68", title: "Currency on every amount" }, { ref: "HLX-90", title: "Read-only guests" }], triage: { count: 5, oldest: { ref: "HLX-97", at: iso(40 * DAY) } }, release: { ref: "R13", todo: 4, ready: 0 }, thin: true };
  const wait = (ref, text, over = {}) => ({ project: "helix", ref, kind: "question", text, feature: "HLX-57", since: iso(2 * DAY), blocking: false, holds: { sessions: [], items: [] }, waiting_sessions: [], asked_by: "Piet@ubu1", recommended: null, context: null, needed_before: null, edits: [], ...over });
  const waits = [wait("Q-12", "Should an export keep hidden columns?"), wait("A-9", "Add the bank’s new certificate on ubu1", { kind: "action", blocking: true, since: iso(40), holds: { sessions: [ss("HLX-57", "build", "C")], items: [] } })];
  const older = state === "older";
  const page = (p) => ({ project: p, release: { ...releases[1], number: 2 }, done_unclosed: [], waits: [], ...(older ? {} : { tracks: [], lands: p.key === "helix" ? lands : [] }), ci: [], sessions: p.key === "helix" ? sessions : [], other_runs: [], usage: {}, more: {}, backlog: health });
  const row = (p) => ({ project: p, release: p.key === "fieldnotes" ? null : releases[1], release_number: 2, done_unclosed: [], open: p.key === "helix" ? [features[16]] : [], next_ready: null, waits_on_you: null, backlog: { items: p.key === "helix" ? 5 : 0, bugs: 1, oldest: iso(40 * DAY) }, no_release: { items: 3, bugs: 0, oldest: iso(40 * DAY) }, ...(older ? {} : { ci: p.key === "helix" ? cis : [] }) });
  const dayOf = (back) => { const d = new Date(now - back * 86_400_000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const M = [9.1, 5.6, 0.2, 9.8, 7.4, 9.9, 9.7, 9.6, 4.2, 0, 4.4, 5.1, 4.6, 2.1];
  const point = (m) => ({ raw: tok(m * 1e6), weighted: m * 2e6, unknown: 0, calls: 100, by_model: [], by_role: [], top: [] });
  const usage = (op) => ({ weights: { read_at: "2026-12-01", rows: [] }, tz: op.tz, days: Array.from({ length: op.days }, (_, i) => dayOf(op.days - 1 - i)), projects: projects.filter((p) => !op.project || p.key === op.project).map((p) => ({ project: p.key, name: p.name, lost: 0, points: Array.from({ length: op.days }, (_, i) => point(M[i % 14])) })) });
  const answer = (op) => {
    if (op.op === "projects") return { projects };
    if (state === "error") return null;
    const p = projects.find((x) => x.key === op.project), mine = op.project === "helix";
    switch (op.op) {
      case "overview": return { projects: (p ? [p] : projects).map(row) };
      case "waits": return { waits, answered: [] };
      case "status": return { at: iso(0), since: op.since, projects: p ? [{ project: p.key, name: p.name, stuck: { runs: [], ci: [], idle_sessions: [], idle_features: [], answered_holding: [], settled: mine ? settled : [] }, more: {} }] : [] };
      case "list": return op.of === "releases" ? { releases: mine ? releases : [], cursor: null } : { items: !mine ? [] : op.of === "backlog" ? items : op.of === "features" ? features : [], cursor: null };
      case "project": return page(p);
      case "usage": return usage(op);
      case "library": return { library: null, standard: { sections: [] }, now: iso(0) };
      case "grants": return { grants: [] };
      case "get": return op.session ? { session: { ...op.session, started_at: iso(100), ended_at: null, runs: [], tasks_moved: [], waits: [], close: null } } : { item: { ...features[16], sessions: [], criteria: [], description: null, deps: [], aliases: [] }, history: [] };
      default: return { ref: null, seq: 1 };
    }
  };
  const worker = (id, name, over = {}) => ({ id, name, project: "helix", role: name.toLowerCase(), state: "running", task: "t", model: "opus", effort: "high", checkpoint: "The importer keeps its place", started_at: iso(3 * H), ended_at: null, last_event_at: iso(1), tokens: tok(3.4e6), session: "HLX-57 build C", task_ref: null, task_refs: [], calls: 90, context: 121000, ctx: [30000, 80000, 121000], remote_url: null, remote_from: null, remote_by: null, ...over });
  const laptop = (name, workers) => ({ laptop: name, at: iso(0), snapshot: { supervisor: { started_at: iso(900), concurrency: 6, active: workers.length, queued: 0 }, workers, pending: [], usage: [], decided: [] } });
  const dashboard = { now: iso(0), peers: [{ address: "Piet@ubu1", name: "Piet", laptop: "ubu1", team: "helix", purpose: null, expertise: [], status: null, online: true, last_seen: iso(1), connected_at: iso(300), client: null, stats: { sent_24h: 2, received_24h: 5, inbox: 0 } }], laptops: [laptop("ubu1", [worker("w_m", "Marvin"), worker("w_h", "Howard")]), laptop("mbp-1", [])], boards: [], updates: [], traffic: [] };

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
      const f = JSON.parse(data);
      if (f.t === "dashboard") setTimeout(() => this.frame({ t: "ok", rid: f.rid, result: dashboard }));
      if (f.t !== "board_op") return;
      const result = answer(f.op);
      setTimeout(() => this.frame(result ? { t: "ok", rid: f.rid, result } : { t: "error", rid: f.rid, code: "unavailable", message: "The board can't be reached." }), 20);
    }
    close() {}
  };
}

const SIZE = { 390: [390, 844], 768: [768, 1024], 1024: [1024, 768], 1440: [1440, 900] };
/** name, address, state, and whether its shots are kept. */
const SCREENS = [
  ["overview", "#overview", "", true], ["progress", "#project/helix/progress", "", true], ["roadmap", "#project/helix/roadmap", "", true], ["roadmap-gates", "#project/helix/roadmap/edit", "", true],
  ["features", "#project/helix/features", "", true], ["triage", "#project/helix/triage", "", true], ["triage-gates", "#project/helix/triage/edit", "", false], ["progress-error", "#project/helix/progress", "error", true],
  ...["progress", "roadmap", "features", "triage"].map((t) => [`${t}-offline`, `#project/helix/${t}`, "offline", true]), ["library-offline", "#library/helix", "offline", false], ["laptops-offline", "#laptops", "offline", false], ["feature-offline", "#feature/helix/HLX-57", "offline", false],
  ["triage-error", "#project/helix/triage", "error", false], ["progress-older", "#project/helix/progress", "older", false], ["progress-empty", "#project/fieldnotes/progress", "", false], ["library", "#library/helix", "", false], ["agents", "#agents", "", false], ["needs", "#needs/Q-12", "", false], ["usage", "#usage/helix", "", false], ["feature", "#feature/helix/HLX-57", "", false],
];
let bad = 0;
const fail = (...x) => { bad++; console.log("FAIL", ...x); };
const browser = await chromium.launch(), press = await browser.newPage();
/** A kept shot is WebP: the repo carries it for good. */
async function save(page, name, full = true) {
  const src = `data:image/png;base64,${(await page.screenshot({ fullPage: full })).toString("base64")}`;
  const url = await press.evaluate(async (s) => { const i = new Image(); i.src = s; await i.decode(); const c = Object.assign(document.createElement("canvas"), { width: i.width, height: i.height }); c.getContext("2d").drawImage(i, 0, 0); return c.toDataURL("image/webp", 0.8); }, src);
  await writeFile(join(out, `${name}.webp`), Buffer.from(url.split(",")[1], "base64"));
}
/** What can be tapped and isn't 44 px high to a finger: the element, or what it grows by, must be hit 21 px above and below its middle. In running text a link keeps the text's line; on Features the title under an id is the row's link, to the same place. */
const small = () => {
  const said = [];
  for (const el of document.querySelectorAll("header a, header button, #view a, #view button, #view summary, #view select, #view input")) {
    if (!el.getClientRects().length || el.disabled || el.closest("p:not(.h-ready), .sum, .flist.big .id")) continue;
    el.scrollIntoView({ block: "center", behavior: "instant" });
    const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    const hit = (dy) => { const t = document.elementFromPoint(x, y + dy); return t && (el.contains(t) || t.contains(el) && t.closest("a, button, label")); };
    if (r.height < 43.5 && !(hit(-20) && hit(20))) said.push(`${el.parentElement.parentElement.className} > ${el.parentElement.className} > ${el.tagName.toLowerCase()}.${el.className} "${el.textContent.trim().slice(0, 40)}" ${Math.round(r.width)}×${Math.round(r.height)}`);
  }
  return [...new Set(said)];
};
if (!only) await mkdir(out, { recursive: true });
for (const [w, [width, height]] of Object.entries(SIZE)) {
  for (const [name, hash, state, keep] of SCREENS) {
    const page = await browser.newPage({ viewport: { width, height }, hasTouch: width < 1200, isMobile: width < 1200, deviceScaleFactor: width === 390 ? 2 : 1 });
    page.on("pageerror", (e) => fail("page error", name, w, e.message));
    page.on("console", (e) => e.type() === "error" && fail("console error", name, w, e.text()));
    await page.addInitScript(fakeBroker, state);
    await page.goto(base + hash);
    // Drawn once its reads have come: a tab's second read goes out after the first is drawn.
    if (state !== "error") await page.waitForFunction(() => document.querySelector("#view").childElementCount && !/Reading (the board|its|what|who|usage)/.test(document.querySelector("#view").innerText), null, { timeout: 5000 }).catch(() => fail("still reading", name, w));
    await page.waitForTimeout(state === "error" ? 1500 : 400);
    // The page cut off, twenty minutes on: its socket closes, and those after it are never answered.
    if (state === "offline") { await page.evaluate(() => { window.__off = true; window.__ws.dispatchEvent(new Event("close")); }); await page.clock.setFixedTime(Date.now() + 20 * 60_000); await page.waitForTimeout(1300); }
    const wide = await page.evaluate((n) => document.documentElement.scrollWidth - n, width);
    if (wide > 0) fail("sideways scroll", name, w, wide, await page.evaluate((n) => [...document.querySelectorAll("#view *, header *")].filter((e) => e.getBoundingClientRect().right > n + 1).slice(0, 4).map((e) => `${e.tagName}.${e.className}`), width));
    if (w === "390") {
      // The menu's line stays while the name scrolls away.
      await page.evaluate(() => window.scrollTo(0, 400));
      const tabs = await page.evaluate(() => { const r = document.getElementById("tabs").getBoundingClientRect(); return [document.documentElement.scrollHeight > innerHeight + 200, Math.round(r.top), Math.round(r.height), document.querySelectorAll("#tabs a").length, new Set([...document.querySelectorAll("#tabs a")].map((a) => a.getBoundingClientRect().top)).size]; });
      if ((tabs[0] && tabs[1] !== 0) || tabs[2] < 48 || tabs[3] !== 4 || tabs[4] !== 1) fail("the menu's line", name, tabs);
      if (name === "progress" && !only) await save(page, "progress-scrolled-390", false);
      for (const s of await page.evaluate(small)) fail("tap", name, s);
    }
    if (keep && !only && (w === "390" || w === "1440")) {
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.evaluate(() => { document.querySelector("header").style.position = "static"; });
      // Cut off, only what says so is new: the first screen of it.
      await save(page, `${name}-${w}`, state !== "offline");
    }
    await page.close();
  }
}
await browser.close();
server.close();
console.log(bad ? `${bad} problems` : `OK: ${SCREENS.length} screens at ${Object.keys(SIZE).join(", ")} px`);
process.exitCode = bad ? 1 : 0;
