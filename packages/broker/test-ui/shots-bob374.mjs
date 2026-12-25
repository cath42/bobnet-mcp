// The Overview whole (BOB-374), in a real browser on a fake broker with the clock held: screenshots of its states, and the
// checks of its criteria: no page error, no sideways scroll and the parts in the spec's order at 360, 390, 768, 1024 and
// 1440 px, 44 px taps at 390, nothing drawn over the header.
//   node test-ui/shots-bob374.mjs            writes test-ui/shots/BOB-374/*.webp, then checks
//   node test-ui/shots-bob374.mjs --check    no shots
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { pageCsp } from "../src/csp.ts";

const here = dirname(fileURLToPath(import.meta.url)), pub = join(here, "../public"), out = join(here, "shots/BOB-374");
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
/** Thursday 24 December 2026, 11:00 here (BOB-381). */
const NOW = new Date(2026, 11, 24, 11, 0).getTime();

/** Runs in the page: a broker whose board and laptops are in `state`. */
function fakeBroker(state) {
  const now = Date.now(), H = 60, D = 24 * H, iso = (min) => new Date(now - min * 60_000).toISOString();
  const bare = state === "quiet" || state === "failed" || state === "reading";
  const tok = (n) => ({ input: n, output: 0, cache_read: 0, cache_write: 0 });
  const projects = [["helix", "Helix", "HLX"], ["bobnet", "BobNet", "BOB"], ["toolshed", "Toolshed", "TSH"], ["fieldnotes", "Fieldnotes", "FLD"]].map(([key, name, prefix]) => ({ key, name, prefix, draft_prefix: null, lead: "Piet@ubu1", po: "Peach@mbp-1", repos: [], library: null }));
  const ss = (feature, kind, label) => ({ feature, kind, label });
  const feat = (ref, title, rel) => ({ ref, kind: "feature", type: "increment", status: "In Progress", title, parent: null, release: rel, ord: 1, labels: [], progress: { checked: 0, total: 5 }, tasks: { done: 0, total: 0 }, own: { checked: 0, total: 5 }, done_at: null, open_since: iso(300), archived_at: null });
  const release = (ref, title, done, total) => ({ ref, title: `${ref} ${title}`, goal: null, status: "open", ord: 1, spec_url: null, closed_at: null, closed_by: null, features: { done, total }, backlog: { items: 0, bugs: 0, oldest: null } });
  const track = (f, line, plan) => ({ feature: f.ref, title: f.title, sessions: line.split(", ").map((x) => { const [, kind, label, m] = /^(\w+) ([^*]*?)([*-]?)$/.exec(x); return { kind, label, state: m === "*" ? "current" : m === "-" ? "planned" : "done", started_at: iso(200), ended_at: m ? null : iso(100) }; }), plan: plan ? { final: plan === "final", by: "Piet", at: iso(300) } : null });
  const f57 = feat("HLX-57", "Import a year of history in one go", "R13"), f359 = feat("BOB-359", "Overview at a glance: usage, project progress and questions, each a click from its detail", "R10"), t14 = feat("TSH-14", "Sign in without a password", "1.2");
  const row = (key, o) => ({ project: projects.find((p) => p.key === key), release: null, release_number: 1, done_unclosed: [], open: [], tracks: [], next_ready: null, waits_on_you: null, backlog: { items: 9, bugs: 0, oldest: iso(D) }, no_release: null, ci: [], ...o });
  const rows = [
    row("helix", { release: release("R13", "One model for every report", 16, 27), open: [f57], tracks: [track(f57, "design 1, build A, review A, build B, review B, build C*", "more")] }),
    row("bobnet", { release: release("R10", "Overview, reshaped", 1, 6), open: [f359], tracks: [track(f359, "design prototype, build A*, build B*, review B-", "final")] }),
    row("toolshed", { release: release("1.2", "Lend to a neighbour", 1, 5), open: [t14], tracks: [track(t14, "design 1*", null)] }),
    row("fieldnotes", { release: release("0.4", "Works offline", 0, 3) }),
  ];
  const wait = (project, ref, over) => ({ project, ref, kind: "question", text: `${ref}?`, feature: null, since: iso(180), blocking: false, urgent: false, holds: { items: [], sessions: [], releases: [] }, waiting_sessions: [], asked_by: "Piet@ubu1", recommended: null, context: null, needed_before: null, edits: [], ...over });
  const waits = bare ? [] : [
    wait("toolshed", "Q-4", { blocking: true, feature: "TSH-14", text: "Sign-in for the beta: an email link, or passkeys from day one?", holds: { items: [], sessions: [ss("TSH-14", "design", "1")], releases: [] } }),
    wait("helix", "A-7", { kind: "action", blocking: true, since: iso(5 * H), text: "Look at R13 and approve it", holds: { items: [], sessions: [], releases: ["R14"] } }),
    wait("fieldnotes", "A-2", { kind: "action", urgent: true, since: iso(D + 60), text: "Renew the signing certificate, it ends Sunday" }),
    wait("helix", "Q-3", { since: iso(26 * D), text: "Keep the old export?" }), ...[1, 2, 5].map((n) => wait("bobnet", `Q-${n}`, { since: iso(n * D) })),
  ];
  const worker = (id, name, project, session, over = {}) => ({ id, name, project, role: "engineer", state: "running", task: "t", model: "opus", effort: "high", checkpoint: null, started_at: iso(55), ended_at: null, last_event_at: iso(0), tokens: tok(1_400_000), session, task_ref: null, task_refs: [], calls: 30, context: 88000, ctx: [30000, 88000], remote_url: null, remote_from: null, remote_by: null, ...over });
  const snap = (workers, over = {}) => ({ supervisor: { started_at: iso(900), concurrency: 3, active: workers.length, queued: 0 }, workers, pending: [], usage: [], decided: [], ...over });
  const reading = (used, elapsed) => ({ used, read_at: iso(4), resets_at: new Date(now - 4 * 60_000 + (168 - elapsed) * 3_600_000).toISOString() });
  // The week's reset at a whole hour: Saturday 09:00.
  const sat = (now - 4 * 60_000 - (new Date(2026, 11, 26, 9).getTime() - 7 * D * 60_000)) / 3_600_000;
  const weeks = { pace: reading(0.62, sat), used: reading(1, sat), early: reading(0.06, 7), none: null }, weekly = state in weeks ? weeks[state] : bare ? null : reading(0.84, sat);
  // ubu1 on the new supervisor; mbp-1 on the older one, without the week, stalled or idle.
  const laptops = [
    { laptop: "ubu1", at: iso(0), snapshot: snap(bare ? [] : [worker("w_h", "Howard", "helix", "HLX-57 build C", { state: "waiting-approval", stalled: false, idle: false }), worker("w_r", "Rosa", "helix", "HLX-57 build C", { stalled: state !== "pace", last_event_at: iso(42) })],
      { weekly, pending: bare ? [] : [{ id: "r_1", worker_id: "w_h", name: "Howard", kind: "approval", tool: "Edit", tier: "human", created_at: iso(6), preview: ".github/workflows/ci.yml", ask: { text: ".github/workflows/ci.yml", cut: false, questions: [] } }] }) },
    { laptop: "mbp-1", at: iso(0), snapshot: snap(bare ? [] : [worker("w_m", "Mario", "bobnet", null, { role: "lead" }), worker("w_l", "Luigi", "bobnet", "BOB-359 build B"), worker("w_t", "Tess", "toolshed", "TSH-14 design 1")]) },
    ...(state === "hot" ? [{ laptop: "mini-1", at: iso(38), snapshot: snap([worker("w_f", "Finn", "fieldnotes", null)]) }] : []),
  ];
  const ci = (name, min, over = {}) => ({ source: "github-actions", name, branch: "main", sha: "4be01c77aa", url: null, worker: null, session: null, ended_at: iso(min), ...over });
  const run = (id, agent, outcome, min, session) => ({ id, agent, role: "engineer", session, outcome, reason: null, ended_at: iso(min), laptop: "ubu1" });
  const status = (key, stuck = {}, done = {}) => ({ project: key, name: key, note: null, waits: [], recurring: null, done: { counts: {}, features: [], sessions: [], releases: [], ...done }, stuck: { runs: [], ci: [], idle_sessions: [], idle_features: [], answered_holding: [], settled: [], ...stuck }, backlog: {}, usage: {}, more: {} });
  const some = state === "hot", heldOnly = state === "held";
  const days = {
    helix: status("helix", some ? { ci: [ci("test", 25)], idle_sessions: [] } : heldOnly ? { idle_sessions: [{ session: ss("HLX-52", "build", "B"), since: iso(5 * H) }] } : {}, bare ? {} : { features: [{ ref: "HLX-55", title: "Reports keep the order you left them in", type: "increment", release: "R13", at: iso(13 * H + 20) }] }),
    bobnet: status("bobnet", some ? { ci: [ci("land@ubu1", 12, { source: "slot", worker: "w_l" })], answered_holding: [{ ref: "Q-10", answered_at: iso(2 * D), feature: "BOB-204" }] } : heldOnly ? { answered_holding: [{ ref: "Q-10", answered_at: iso(2 * D), feature: "BOB-204" }, { ref: "Q-11", answered_at: iso(3 * D), feature: null }] } : {}, bare ? {} : { features: [{ ref: "BOB-187", title: "An action is done or not, never picked from", type: "increment", release: "R9", at: iso(108) }], releases: [{ ref: "R9", title: "R9 Runs without you", closed_at: iso(17 * H) }] }),
    toolshed: status("toolshed", heldOnly ? { idle_features: [{ ref: "TSH-9", title: "A photo for each thing", since: iso(D + 30) }] } : {}), fieldnotes: status("fieldnotes"),
  };
  // As a bad day is: many of each, long names.
  if (state === "many") Object.assign(days.helix.stuck, { runs: Array.from({ length: 5 }, (_, i) => run(`w_${i}`, "Marvin", ["lost", "failed", "stopped"][i % 3], 30 + i * 40, ss(`HLX-${50 + i}`, "review", "prototype-2"))), ci: Array.from({ length: 6 }, (_, i) => ci("integration tests on staging", 20 + i * 50, { branch: `renovate/a-long-branch-name-${i}` })) });
  const points = (n) => Array.from({ length: n }, (_, i) => ({ raw: tok(1e6 * (1 + (i % 5))), weighted: 1e6, unknown: 0, calls: 9, by_model: [], by_role: [], top: [] }));
  const day = (back) => { const d = new Date(now); d.setDate(d.getDate() - back); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const answer = (op) => {
    switch (op.op) {
      case "projects": return { projects };
      case "overview": return { projects: rows };
      case "waits": return { waits, answered: [] };
      case "status": return state === "failed" ? null : { at: iso(0), since: op.since, projects: Object.values(days) };
      case "usage": return { weights: { read_at: "2026-11-22", rows: [] }, tz: op.tz, days: Array.from({ length: op.days }, (_, i) => day(op.days - 1 - i)), projects: projects.map((p) => ({ project: p.key, name: p.name, lost: 0, points: points(op.days) })) };
      case "get": return { question: { ref: op.ref, kind: "question", text: "One map for both, or one each?", state: "answered", options: [{ key: "a", text: "One for both" }], answer: { key: "a", words: "One. Split it when it hurts.", by: "owner@example.com", at: iso(3 * D), via: "dashboard" } } };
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
      if (f.t === "dashboard" && state !== "reading") setTimeout(() => this.frame({ t: "ok", rid: f.rid, result: { now: iso(0), peers: [], laptops, boards: [], traffic: [] } }));
      if (f.t !== "board_op" || (state === "reading" && f.op.op !== "projects")) return;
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
async function save(target, name, opts = {}) {
  const src = `data:image/png;base64,${(await target.screenshot(opts)).toString("base64")}`;
  const url = await press.evaluate(async (s) => { const i = new Image(); i.src = s; await i.decode(); const c = Object.assign(document.createElement("canvas"), { width: i.width, height: i.height }); c.getContext("2d").drawImage(i, 0, 0); return c.toDataURL("image/webp", 0.82); }, src);
  await writeFile(join(out, `${name}.webp`), Buffer.from(url.split(",")[1], "base64"));
}
/** Every link and button of the Overview's own parts, 44 px to a finger at its middle; the projects' rows are BOB-373's. */
const small = () => [...document.querySelectorAll(".ov :is(a, button, [role=button]), .named-ask a")].filter((el) => !el.closest(".ov-proj")).flatMap((el) => {
  el.scrollIntoView({ block: "center", behavior: "instant" });
  const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, hit = (dy) => el.contains(document.elementFromPoint(x, y + dy));
  return hit(0) && (r.height >= 43.5 || (hit(-20) && hit(20))) ? [] : [`${el.className || el.tagName} "${el.textContent.slice(0, 40)}" ${Math.round(r.width)}×${Math.round(r.height)}`];
});
/** The parts from top to bottom, as they stand on the page, and any word cut off sideways. */
const laid = () => {
  const top = [...document.querySelector(".ov").children].map((el) => [el.className.split(" ")[0], el.getBoundingClientRect()]);
  return { column: top.sort((a, b) => a[1].top - b[1].top || a[1].left - b[1].left).map(([c]) => c), out: [...document.querySelectorAll(".ov :is(.nd, .pb a, .wk, .ov-foot) *")].filter((el) => el.getBoundingClientRect().right > innerWidth + 0.5).map((el) => el.className) };
};
if (!only) await mkdir(out, { recursive: true });
const WIDTHS = { 360: 800, 390: 844, 768: 1024, 1024: 768, 1440: 900 };
const STATES = ["hot", "pace", "held", "used", "early", "none", "quiet", "failed", "reading", "many"];
const PHONE = ["wk", "ov-needs", "ov-prob", "ov-agents", "ov-proj", "ov-done"];
const open = async (w, height, state, hash, scheme = "light") => {
  const width = Number(w), page = await browser.newPage({ viewport: { width, height }, hasTouch: width < 1200, isMobile: width < 1200, deviceScaleFactor: width === 390 ? 2 : 1, colorScheme: scheme });
  page.on("pageerror", (e) => fail("page error", state, hash, w, e.message));
  page.on("console", (e) => e.type() === "error" && fail("console error", state, hash, w, e.text()));
  await page.clock.setFixedTime(NOW);
  await page.addInitScript(fakeBroker, state);
  await page.goto(base + hash);
  // Every read in, and drawn; then no redraw is on its way.
  if (state !== "reading") await page.waitForFunction(() => document.getElementById("conn").dataset.state === "live" && !/Reading /.test(document.getElementById("view").textContent), null, { timeout: 8000 }).catch(() => fail("still reading", state, hash, w));
  await page.waitForTimeout(400);
  const wide = await page.evaluate((n) => document.documentElement.scrollWidth - n, width);
  if (wide > 0) fail("sideways scroll", state, hash, w, wide);
  return page;
};
for (const [w, height] of Object.entries(WIDTHS)) {
  for (const state of STATES) {
    const page = await open(w, height, state, "#overview"), shot = !only && (w === "390" || w === "1440");
    const { column, out: cut } = await page.evaluate(laid), any = column.includes("ov-prob");
    if (Number(w) < 960 && column.join() !== PHONE.filter((c) => any || c !== "ov-prob").join()) fail("order", state, w, column.join());
    if (Number(w) >= 960 && (column[0] !== "wk" || (any && column[1] !== "ov-prob") || column.at(-1) !== "ov-done")) fail("order", state, w, column.join());
    if (cut.length) fail("cut off", state, w, cut.join());
    if (["pace", "used", "early", "none", "quiet"].includes(state) && any !== (state === "used" || state === "early" || state === "none")) fail("problems", state, w, any);
    if (shot) await page.evaluate(() => { document.querySelector("header").style.position = "static"; });
    if (shot && ["hot", "pace"].includes(state)) await save(page, `overview-${state === "hot" ? "problems" : "no-problems"}-${w}`, { fullPage: true });
    if (shot && ["used", "early", "none", "pace"].includes(state)) await save(page.locator(".wk"), `week-${state}-${w}`);
    if (shot && ["held", "many"].includes(state)) await save(page.locator(".ov-prob"), `problems-${state}-${w}`);
    // Six problems: three by two from 960 px, six in a row from 1280 (BOB-393 m7).
    if (state === "many" && Number(w) >= 960) { const tops = await page.evaluate(() => [...document.querySelectorAll("#problems > li")].map((li) => Math.round(li.getBoundingClientRect().top))), rows = new Set(tops).size; if (tops.length !== 6 || rows !== (Number(w) < 1280 ? 2 : 1)) fail("six problems", w, tops.join()); }
    if (!only && w === "1024" && state === "many") await save(page.locator(".ov-prob"), "problems-many-1024");
    if (shot && ["quiet", "failed", "reading"].includes(state)) await save(page, `overview-${state}-${w}`);
    if (w === "390") for (const x of await page.evaluate(small)) fail("tap", state, x);
    await page.close();
  }
  if (!only && (w === "390" || w === "1440")) {
    const page = await open(w, height, "hot", "#overview", "dark");
    await page.evaluate(() => { document.querySelector("header").style.position = "static"; });
    await save(page, `overview-problems-${w}-dark`, { fullPage: true });
    await page.close();
  }
  for (const [name, hash] of [["needs", "#needs"], ["needs-named", "#needs/Q-11?project=bobnet"], ["usage", "#usage"]]) {
    const page = await open(w, height, "hot", hash);
    if (!only && (w === "390" || w === "1440")) await save(page, `${name}-${w}`);
    await page.close();
  }
}
// A tap on a problem lands on the card that has it.
const page = await open(390, 844, "hot", "#overview");
await page.locator('[data-kind="ci"] a').tap();
await page.waitForTimeout(700);
const at = await page.evaluate(() => [location.hash, Math.round(document.querySelector(".pci").getBoundingClientRect().top - document.querySelector("header").getBoundingClientRect().bottom)]);
if (at[0] !== "#project/helix/progress" || (Math.abs(at[1] - 8) > 2 && !(await page.evaluate(() => innerHeight + scrollY >= document.documentElement.scrollHeight - 2)))) fail("where a problem leads", at.join(" "));
await browser.close();
server.close();
console.log(bad ? `${bad} problems` : `OK: ${STATES.length} states of the Overview, Needs you and Usage at ${Object.keys(WIDTHS).join(", ")} px`);
process.exitCode = bad ? 1 : 0;
