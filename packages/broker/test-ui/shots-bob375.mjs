// Agents (BOB-375), in a real browser on a fake broker with the clock held: screenshots of the Overview's lines, the Agents
// screen and an agent's page in their states, and the checks: under the Worker's own
// content policy no page or console error, no sideways scroll and nothing cut off at 360, 390, 768, 1024 and 1440 px, 44 px
// taps at 390, a point read under a finger, and Back to the place he left.
//   node test-ui/shots-bob375.mjs            writes test-ui/shots/BOB-375/*.webp, then checks
//   node test-ui/shots-bob375.mjs --check    no shots
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { pageCsp } from "../src/csp.ts";

const here = dirname(fileURLToPath(import.meta.url)), pub = join(here, "../public"), out = join(here, "shots/BOB-375");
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

/** Runs in the page: a broker whose laptops are in `state`: "" as a busy day is, none (nobody runs), reading, failed (the board), long (names). */
function fakeBroker(state) {
  const now = Date.now(), H = 60, D = 24 * H, M = 1e6, iso = (min) => new Date(now - min * 60_000).toISOString();
  const tok = (n) => ({ input: n, output: 0, cache_read: 0, cache_write: 0 });
  const projects = [["helix", "Helix", "HLX", "Piet@ubu1"], ["bobnet", "BobNet", "BOB", "Mario@mbp-1"], ["toolshed", "Toolshed", "TSH", "Tess@mbp-1"], ["fieldnotes", "Fieldnotes", "FLD", "Ada@mbp-1"]].map(([key, name, prefix, lead]) => ({ key, name, prefix, draft_prefix: null, lead, po: "Peach@mbp-1", repos: [] }));
  const ref = (x) => { const [feature, kind, ...label] = x.split(" "); return { feature, kind, label: label.join(" ") }; };
  const usual = (role, kind, sessions, tokens) => ({ role, kind, sessions, tokens: tokens * M });
  const row = (key, o = {}) => ({ project: projects.find((p) => p.key === key), release: null, release_number: null, done_unclosed: [], open: [], tracks: [], next_ready: null, waits_on_you: null, backlog: { items: 9, bugs: 0, oldest: iso(D) }, no_release: null, ci: [], usual: [], spent: [], ...o });
  const rows = [
    row("helix", { usual: [usual("reviewer", "review", 31, 1.9), usual("builder", "build", 44, 1.6)] }),
    row("bobnet", { usual: [usual("builder", "build", 38, 2.4)], spent: [{ session: ref("BOB-359 build B2"), role: "builder", tokens: 1.4 * M, lost: 0 }] }),
    row("toolshed", { usual: [usual("reviewer", "review", 3, 1), usual("builder", "build", 12, 5.7)] }), row("fieldnotes"),
  ];
  /** `ctx`: [minutes ago, context in k], oldest first; the first is its first call. */
  const agent = (id, name, project, role, session, ctx, tokens, over = {}) => { const from = ctx[0][0] + 1; return { id, name, project, role, state: "running", task: "t", model: "claude-opus-5-5", effort: "high", checkpoint: null, started_at: iso(from), ended_at: null, last_event_at: iso(ctx.at(-1)[0]), tokens: tok(tokens * M), session, task_ref: null, task_refs: [],
    calls: ctx.length * 40, context: ctx.at(-1)[1] * 1000, ctx: ctx.map(([, k]) => k * 1000), ctx_even: true, ctx_at: ctx.map(([min]) => (from - min) * 60), grew_10m: 9000, checkpoint_at: null, stalled: false, idle: false, remote_url: `https://claude.ai/code/${id}`, remote_from: null, remote_by: null, ...over }; };
  const older = (a) => { const { ctx_at: _a, grew_10m: _g, checkpoint_at: _c, stalled: _s, idle: _i, ...rest } = a; return rest; };
  const snap = (workers, over = {}) => ({ supervisor: { started_at: iso(900), concurrency: 3, active: workers.length, queued: 0 }, workers, pending: [], usage: [], decided: [], ...over });
  const long = state === "long";
  const ubu = [
    agent("w_mv", long ? "Bartholomew-the-second" : "Marvin", "helix", "reviewer", long ? "HLX-57 review prototype-of-the-navigation-2" : "HLX-57 review 1", [[134, 28], [112, 47], [90, 66], [68, 80], [46, 97], [22, 112], [1, 121]], 4.9, { task: "Review the import against its 8 criteria", checkpoint: "Review 1 · 5 of 8 criteria read · 1 major so far", checkpoint_at: iso(21) }),
    agent("w_h", "Howard", "helix", "builder", "HLX-57 build C", [[51, 22], [42, 41], [33, 56], [24, 71], [15, 80], [6, 88]], 1.2, { state: "waiting-approval", task: "The import runs in CI" }),
    agent("w_r", "Rosa", "helix", "builder", "HLX-57 build C", [[78, 23], [64, 44], [50, 58], [42, 73]], 1.4, { stalled: true, task: "The import's progress bar" }),
    agent("w_n", "Nils", "toolshed", "reviewer", "TSH-14 review 1", [[64, 27], [49, 45], [33, 62], [18, 80], [0, 93]], 2.4, { task: "Read the design against the criteria" }),
    agent("w_b", "Bea", "toolshed", "builder", "TSH-14 build A", [[300, 30], [200, 90], [100, 118], [0, 140]], 56.1, { task: "Sign in by a link" }),
    agent("w_f", "Finn", "fieldnotes", "designer", "FLD-21 design 1", [[6, 24], [5, 41], [3, 58], [1, 66], [0, 71]], 0.3, { grew_10m: null, task: "Keep the last month on the phone" }),
  ];
  const mbp = [
    agent("w_m", "Mario", "bobnet", "lead", null, [[402, 31], [360, 52], [318, 70], [270, 96], [228, 118], [180, 139], [138, 158], [90, 181], [42, 199], [9, 212]], 9.4, { idle: true, task: "Take R4 to its last feature, land in order", checkpoint: "BOB-359 · build B1 landed · B2 with Luigi · review next", checkpoint_at: iso(9) }),
    agent("w_l", "Luigi", "bobnet", "builder", "BOB-359 build B2", [[96, 24], [84, 38], [71, 52], [58, 61], [45, 79], [33, 94], [21, 107], [10, 118], [6, 139], [3, 153], [0, 164]], 1.7, { grew_10m: 46_000, task: "The Agents part of the Overview, the Agents screen and an agent's own page", task_refs: ["BOB-375"], checkpoint: "B2 · story 3 of 4 · tests green, reading the old scheduler", checkpoint_at: iso(14) }),
    agent("w_dy", "Daisy", "bobnet", "designer", "BOB-359 design words", [[40, 22], [20, 41], [6, 52]], 0.8, { state: "waiting-answer", task: "The idle words" }),
    older(agent("w_t", "Tess", "toolshed", "designer", "TSH-14 design 1", [[37, 26], [28, 33], [19, 39], [9, 43], [0, 46]], 0.7, { task: "Sign in without a password" })),
    { ...agent("w_q", "Yoshi", "bobnet", "builder", "BOB-360 build A", [[1, 20]], 0), state: "queued", started_at: null },
  ];
  const ask = (id, worker_id, name, tier, over) => ({ id, worker_id, name, kind: "approval", tool: "Bash", tier, created_at: iso(6), preview: "", ...over });
  const q = "What does an idle lead say, and what does any other idle agent say?", opt = (label, description) => ({ label, description });
  const laptops = [
    { laptop: "ubu1", at: iso(0), snapshot: snap(state === "none" ? [] : ubu, { pending: state === "none" ? [] : [ask("r_1", "w_h", "Howard", "human", { tool: "Edit", preview: ".github/workflows/ci.yml", ask: { text: ".github/workflows/ci.yml", cut: false, questions: [] } })] }) },
    { laptop: "mbp-1", at: iso(0), snapshot: snap(state === "none" ? [] : mbp, { pending: state === "none" ? [] : [ask("r_2", "w_dy", "Daisy", "orchestrator", { kind: "question", tool: "AskUserQuestion", preview: q, ask: { text: q, cut: false, questions: [{ question: q, header: "Idle", multi: false, options: [opt("The same words", "One word for both."), opt("Each its own", "A lead waits for a message, any other for its background work.")] }] } })] }) },
    ...(state === "none" ? [] : [{ laptop: "mini-1", at: iso(38), snapshot: snap([agent("w_v", "Vera", "fieldnotes", "builder", "FLD-20 build A", [[90, 25], [60, 60], [40, 82]], 1.1, { task: "The map offline" })]) }]),
  ];
  const run = (agent, laptop, role, min) => ({ id: `r_${agent}`, agent, role, laptop, model: "opus", effort: "high", started_at: iso(min + 40), ended_at: iso(min), outcome: "done", outcome_reason: null, tokens: tok(M), tasks: [] });
  const past = { bobnet: { sessions: [{ session: ref("BOB-190 design 1"), runs: [run("Peach", "mbp-1", "product owner", 38)] }, { session: ref("BOB-187 review 1"), runs: [run("Toad", "mbp-1", "architect", D + 20)] }], other_runs: [] }, helix: { sessions: [{ session: ref("HLX-57 build B"), runs: [run("Piet", "ubu1", "lead", 25)] }], other_runs: [] }, fieldnotes: { sessions: [], other_runs: [run("Ada", "mbp-1", "lead", D + 200)] } };
  const peer = (name, laptop, over = {}) => ({ address: `${name}@${laptop}`, name, laptop, team: null, purpose: null, expertise: [], status: "role · no worker running", online: true, last_seen: iso(1), client: { package: "@bobnet/supervisor", version: "2.0.0", protocol: 1 }, connected_at: iso(9), stats: { sent_24h: 0, received_24h: 0, inbox: 0 }, ...over });
  const peers = [["Peach", "mbp-1"], ["Toad", "mbp-1"], ["Piet", "ubu1"], ["Ada", "mbp-1"], ["Kamek", "ubu1"], ["Luigi", "mbp-1"]].map((x) => peer(...x)).concat(peer("poe", "mbp-1", { status: "with Casper", client: null }));
  const answer = (op) => {
    if (state === "failed" && op.op !== "projects") return null;
    switch (op.op) {
      case "projects": return { projects };
      case "overview": return { projects: rows };
      case "waits": return { waits: [], answered: [] };
      case "status": return { at: iso(0), since: op.since, projects: [] };
      case "project": return past[op.project] ?? { sessions: [], other_runs: [] };
      default: return null;
    }
  };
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
      if (f.t === "dashboard" && state !== "reading") setTimeout(() => this.frame({ t: "ok", rid: f.rid, result: { now: iso(0), peers, laptops, boards: [], traffic: [] } }));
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
/** Every link and button of the part looked at, 44 px to a finger at its middle. */
const small = (at) => [...document.querySelectorAll(`${at} :is(a, button, [role=button])`)].flatMap((el) => {
  el.scrollIntoView({ block: "center", behavior: "instant" });
  const r = el.getClientRects()[0], x = r.left + r.width / 2, y = r.top + r.height / 2, hit = (dy) => el.contains(document.elementFromPoint(x, y + dy));
  return hit(0) && (r.height >= 43.5 || (hit(-20) && hit(20))) ? [] : [`${el.className || el.tagName} "${el.textContent.slice(0, 40)}" ${Math.round(r.width)}×${Math.round(r.height)}`];
});
/** What stands past its own line or card, which cut it off. */
const out_ = () => [...document.querySelectorAll("#view :is(.ag, .ag-others li, .dt > *) *")].filter((el) => !el.closest(".vh, svg") && el.getBoundingClientRect().right > el.closest(".ag, .ag-others li, .dt > *").getBoundingClientRect().right + 0.5).map((el) => el.className || el.tagName);
/** The chart's words, none over another. */
const over = () => { const r = [...document.querySelectorAll(".lc .ax, .tk span")].map((el) => [el.textContent, el.getBoundingClientRect()]); return r.flatMap(([a, p], i) => r.slice(i + 1).filter(([, q]) => p.left < q.right && q.left < p.right && p.top + 2 < q.bottom && q.top + 2 < p.bottom).map(([b]) => `${a} over ${b}`)); };
if (!only) await mkdir(out, { recursive: true });
const WIDTHS = { 360: 800, 390: 844, 768: 1024, 1024: 768, 1440: 900 };
/** [name, state, address, the part the taps are of]. */
const SCREENS = [
  ["overview-agents", "", "#overview", ".ov-agents"], ["overview-none", "none", "#overview", ".ov-agents"], ["overview-long", "long", "#overview", ".ov-agents"],
  ["agents", "", "#agents", "#view"], ["agents-none", "none", "#agents", "#view"], ["agents-reading", "reading", "#agents", "#view"], ["agents-failed", "failed", "#agents", "#view"], ["agents-long", "long", "#agents", "#view"],
  ["agent", "", "#agent/Luigi@mbp-1", "#view"], ["agent-waits-on-you", "", "#agent/Howard@ubu1", "#view"], ["agent-waits-on-lead", "", "#agent/Daisy@mbp-1", "#view"], ["agent-heavy", "", "#agent/Marvin@ubu1", "#view"], ["agent-ten-times", "", "#agent/Bea@ubu1", "#view"], ["agent-stalled", "", "#agent/Rosa@ubu1", "#view"],
  ["agent-idle-lead", "", "#agent/Mario@mbp-1", "#view"], ["agent-new", "", "#agent/Finn@ubu1", "#view"], ["agent-few", "", "#agent/Nils@ubu1", "#view"], ["agent-older-supervisor", "", "#agent/Tess@mbp-1", "#view"], ["agent-quiet-laptop", "", "#agent/Vera@mini-1", "#view"], ["agent-offline", "offline", "#agent/Luigi@mbp-1", "#view"],
  ["agent-not-running", "", "#agent/Peach@mbp-1", "#view"], ["agent-usual-unread", "failed", "#agent/Luigi@mbp-1", "#view"],
];
const open = async (w, height, state, hash, scheme = "light") => {
  const width = Number(w), page = await browser.newPage({ viewport: { width, height }, hasTouch: width < 1200, isMobile: width < 1200, deviceScaleFactor: width === 390 ? 2 : 1, colorScheme: scheme });
  page.on("pageerror", (e) => fail("page error", state, hash, w, e.message));
  page.on("console", (m) => m.type() === "error" && fail("console", state, hash, w, m.text().slice(0, 160)));
  await page.clock.setFixedTime(NOW);
  await page.addInitScript(fakeBroker, state);
  await page.goto(base + hash);
  if (state !== "reading") await page.waitForFunction(() => document.getElementById("conn").dataset.state === "live" && !/reading (who|its|when)|Reading who/i.test(document.getElementById("view").textContent), null, { timeout: 8000 }).catch(() => fail("still reading", state, hash, w));
  await page.waitForTimeout(900);
  // The page cut off, twenty minutes on: its socket closes, and those after it are never answered.
  if (state === "offline") { await page.evaluate(() => { window.__off = true; window.__ws.dispatchEvent(new Event("close")); }); await page.clock.setFixedTime(NOW + 20 * 60_000); await page.waitForTimeout(1300); }
  const wide = await page.evaluate((n) => document.documentElement.scrollWidth - n, width);
  if (wide > 0) fail("sideways scroll", state, hash, w, wide);
  return page;
};
for (const [w, height] of Object.entries(WIDTHS)) {
  for (const [name, state, hash, part] of SCREENS) {
    const page = await open(w, height, state, hash), shot = !only && (w === "390" || w === "1440");
    for (const [what, f] of [["cut off", out_], ["words over words", over]]) { const x = await page.evaluate(f); if (x.length) fail(what, name, w, x.join("; ")); }
    if (shot) await page.evaluate(() => { document.querySelector("header").style.position = "static"; });
    // Every read is in: nothing draws the page again by itself.
    if (w === "390" && state !== "failed" && state !== "reading" && await page.evaluate(() => { const was = document.getElementById("view").firstElementChild; return new Promise((r) => setTimeout(() => r(!was.isConnected), 1500)); })) fail("drawn again", name);
    if (shot) await (name.startsWith("overview") ? save(page.locator(".ov-agents"), `${name}-${w}`) : save(page, `${name}-${w}`, { fullPage: true }));
    if (Number(w) < 960) for (const x of await page.evaluate(small, part)) fail("tap", name, w, x);
    await page.close();
  }
  if (!only && (w === "390" || w === "1440")) for (const [name, , hash] of SCREENS.filter(([n]) => n === "agents" || n === "agent")) {
    const page = await open(w, height, "", hash, "dark");
    await page.evaluate(() => { document.querySelector("header").style.position = "static"; });
    await save(page, `${name}-${w}-dark`, { fullPage: true });
    await page.close();
  }
}
// A line opens its page, a point is read by a finger and by the keys, and Back returns to the place on the Overview.
const page = await open(390, 844, "", "#overview");
await page.locator('[data-worker="w_t"] a').scrollIntoViewIfNeeded();
const from = await page.evaluate(() => scrollY);
await page.locator('[data-worker="w_l"] a').tap();
await page.waitForTimeout(500);
const top = await page.evaluate(() => [location.hash, scrollY]);
if (top[0] !== "#agent/Luigi@mbp-1" || top[1] !== 0) fail("a line's tap", top.join(" "));
const box = await page.locator(".lc").boundingBox();
await page.touchscreen.tap(box.x + box.width / 2, box.y + 60);
await page.waitForTimeout(400);
const tip = await page.evaluate(() => { const t = document.querySelector(".lc .tip"); return t.hidden ? "" : t.textContent; });
if (!/^\d+k \d\d:\d\d$/.test(tip)) fail("a point under a finger", tip);
if (!only) await save(page.locator(".dt-c"), "agent-point-390");
await page.goBack();
await page.waitForTimeout(700);
const back = await page.evaluate(() => scrollY);
if (from < 50 || Math.abs(back - from) > 60) fail("Back", from, back);
await browser.close();
server.close();
console.log(bad ? `${bad} problems` : `OK: ${SCREENS.length} states of Agents and an agent at ${Object.keys(WIDTHS).join(", ")} px`);
process.exitCode = bad ? 1 : 0;
