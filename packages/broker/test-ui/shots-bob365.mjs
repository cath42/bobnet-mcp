// An answer by voice on the dashboard (BOB-446, BOB-262), in a real browser on a fake broker with the clock held: screenshots
// at 390 and 1440 px, and the checks: under the Worker's own content policy no page or console error, no sideways scroll, 44 px taps at 390.
//   node test-ui/shots-bob365.mjs    writes design/BOB-365/shots/*.webp
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { pageCsp } from "../src/csp.ts";

const here = dirname(fileURLToPath(import.meta.url)), pub = join(here, "../public"), out = join(here, "../../../design/BOB-365/shots");
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };
const server = createServer(async (req, res) => {
  const path = new URL(req.url, "http://x").pathname;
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
/** Tuesday 29 December 2026, 11:00 here. */
const NOW = new Date(2026, 11, 29, 11, 0).getTime();

/** Runs in the page: a broker with answers by voice and from here. An undo is kept in the browser's session, so a reload finds the board as it left it. */
function fakeBroker() {
  const H = 60, now = Date.now(), iso = (min) => new Date(now - min * 60_000).toISOString();
  const tok = (n) => ({ input: n, output: 0, cache_read: 0, cache_write: 0 });
  const projects = [["helix", "Helix", "LAND", "Bob"], ["bobnet", "BobNet", "BOB", "Mario"]].map(([key, name, prefix, lead]) => ({ key, name, prefix, draft_prefix: null, lead: `${lead}@mbp-1`, po: `Peach@mbp-1`, repos: [] }));
  const undone = () => sessionStorage.getItem("undone") !== null;
  const TOUR = "Which tour do we show first on the opening page: the guided one or the short one?";
  const options = [{ key: "a", text: "The guided tour", recommended: true }, { key: "b", text: "The short one", recommended: false }];
  const voice = { via: "voice", through: "Guppy" };
  const wait = (ref, over) => ({ project: "helix", ref, kind: "question", text: TOUR, feature: "LAND-258", since: iso(3 * H), blocking: false, urgent: false, holds: { items: [], sessions: [], releases: [] }, waiting_sessions: [], asked_by: "Bob@mbp-1", recommended: null, context: null, needed_before: null, edits: [], ...over });
  const answered = () => [
    ...(undone() ? [] : [{ project: "helix", ref: "Q-412", kind: "question", text: TOUR, key: "a", words: "The tour, but keep it short.", at: iso(46), ...voice, undo: { seq: 41, until: iso(46 - 24 * H) } }]),
    { project: "helix", ref: "A-7", kind: "action", text: "Plug the test phone in at the office", key: null, words: null, at: iso(90), ...voice, undo: { seq: 39, until: iso(90 - 24 * H) } },
    { project: "bobnet", ref: "Q-13", kind: "question", text: "Build it now?", key: null, words: "Yes", at: iso(1), via: "dashboard", undo: { seq: 44, until: iso(-1) } },
    { project: "helix", ref: "Q-408", kind: "question", text: "Does the export keep the old names?", key: null, words: "Keep them until spring", at: iso(13 * H + 46), ...voice, undo: { seq: 30, until: iso(13 * H + 46 - 24 * H) } },
  ];
  const agent = (who, role = null) => ({ kind: "agent", who, role, worker: null, session: null });
  const owner = { kind: "owner", who: "owner@example.com", role: null, worker: null, session: null };
  const ev = (seq, min, op, actor, changes, undo_of = null) => ({ seq, at: iso(min), actor, op, record: { table: "questions", ref: "Q-409" }, reason: null, undo_of, changes: changes.map(([field, old, now]) => ({ field, old, new: now })) });
  const byVoice = [["state", "open", "answered"], ["answered_via", null, "voice"], ["voice_through", null, "Guppy"]];
  const history = [ev(20, 5 * H, "ask", agent("Bob@mbp-1", "lead"), []), ev(21, 4 * H, "answer_by_voice", agent("guppy-tools@mbp-1"), byVoice), ev(22, 3 * H, "undo", owner, [["state", "answered", "open"]], 21), ev(23, 2 * H, "answer_by_voice", agent("guppy-tools@mbp-1"), byVoice)];
  const question = { ref: "Q-409", kind: "question", text: TOUR, state: "answered", options, answer: { key: "b", words: "The short one after all", by: "guppy-tools@mbp-1", at: iso(2 * H), ...voice } };
  const crit = (n, text, rulings) => ({ section: "ac", n, text, evidence: "test/tour.test.ts", state: "checked", checked_by: "Peach@mbp-1", checked_at: iso(60), casper_gate: false, dropped: null, moved_from: null, rulings });
  const ruling = (ref, words, answer) => ({ act: "check", ref, words, where: null, when: null, by: "Peach@mbp-1", at: iso(200), ...(answer ? { answer } : {}) });
  const feature = { ref: "LAND-258", kind: "feature", type: "increment", status: "In Progress", title: "The opening page has a tour", parent: null, release: "R2", ord: 1, labels: [], progress: { checked: 4, total: 4 }, own: { checked: 4, total: 4 }, tasks: { done: 0, total: 0 }, done_at: null, open_since: iso(400), archived_at: null, description: null, sessions: [],
    criteria: [crit(1, "The opening page starts a tour", [ruling("Q-401", "Yes, a tour")]), crit(2, "The tour can be left at any step", [ruling("Q-412", "The tour, but keep it short.", { undone_at: iso(108) })]), crit(3, "The tour is the short one", [ruling("Q-409", "a: The guided tour", { undone_at: iso(3 * H), again_at: iso(2 * H) })]), crit(4, "Seen on the test phone", [ruling("A-7", "done", { undone_at: iso(100) })])] };
  const answer = (op) => {
    switch (op.op) {
      case "projects": return { projects };
      case "overview": return { projects: [] };
      case "waits": return { waits: [wait("Q-415", { text: "Do we keep last year's maps?", since: iso(30) }), ...(undone() ? [wait("Q-412", {})] : [])], answered: answered() };
      case "status": return { at: iso(0), since: op.since, projects: [] };
      case "project": return { sessions: [], other_runs: [] };
      case "list": return op.of === "releases" ? { releases: [{ ref: "R2", title: "Edit and audit", goal: null, status: "open", ord: 1, spec_url: null, closed_at: null, closed_by: null, features: { done: 0, total: 1 }, backlog: null }], total: 1, cursor: null } : { items: op.of === "features" && op.project === "helix" ? [feature] : [], total: 0, cursor: null };
      case "get": return op.ref === "LAND-258" ? { item: feature, history: [] } : { question: op.ref === "Q-409" ? question : { ...question, ref: op.ref }, ...(op.history ? { history } : {}) };
      case "undo": sessionStorage.setItem("undone", "1"); return { ref: "Q-412", seq: 45, told: ["Bob@mbp-1"] };
      case "grants": return { grants: [] };
      case "usage": return { weights: { read_at: "2026-11-22", rows: [] }, tz: op.tz, days: [], projects: [] };
      default: return null;
    }
  };
  const client = { package: "@bobnet/client", version: "2.0.0", protocol: 1 };
  const peer = (name, over) => ({ address: `${name}@mbp-1`, name, laptop: "mbp-1", team: null, purpose: null, expertise: [], status: null, online: true, last_seen: iso(1), client, connected_at: iso(90), stats: { sent_24h: 7, received_24h: 5, inbox: 0 }, ...over });
  const peers = [peer("poe", {}), peer("guppy-tools", { tools_for: "Guppy", purpose: "BobNet's tools for Guppy; takes only poe's replies" }), peer("Luigi", { team: "bobnet", client: { ...client, package: "@bobnet/supervisor" } })];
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
      if (f.t === "dashboard") setTimeout(() => this.frame({ t: "ok", rid: f.rid, result: { now: iso(0), peers, laptops: [{ laptop: "mbp-1", at: iso(0), snapshot: { supervisor: { started_at: iso(900), concurrency: 3, active: 0, queued: 0 }, workers: [], pending: [], usage: [], decided: [] } }], boards: [], traffic: [] } }));
      if (f.t !== "board_op") return;
      const result = answer(f.op);
      setTimeout(() => this.frame(result ? { t: "ok", rid: f.rid, result } : { t: "error", rid: f.rid, code: "unavailable", message: `No ${f.op.op} here` }), 10);
    }
    close() {}
  };
}

let bad = 0;
const fail = (...x) => { bad++; console.log("FAIL", ...x); };
const browser = await chromium.launch(), press = await browser.newPage();
/** A kept shot is WebP: the repo carries it for good. */
async function save(page, name) {
  await page.evaluate(() => { document.querySelector("header").style.position = "static"; });
  const src = `data:image/png;base64,${(await page.screenshot({ fullPage: true })).toString("base64")}`;
  const url = await press.evaluate(async (s) => { const i = new Image(); i.src = s; await i.decode(); const c = Object.assign(document.createElement("canvas"), { width: i.width, height: i.height }); c.getContext("2d").drawImage(i, 0, 0); return c.toDataURL("image/webp", 0.82); }, src);
  await writeFile(join(out, `${name}.webp`), Buffer.from(url.split(",")[1], "base64"));
}
/** Every link and button of the part looked at, 44 px to a finger at its middle. */
const small = (at) => [...document.querySelectorAll(`${at} :is(a, button, summary)`)].flatMap((el) => {
  el.scrollIntoView({ block: "center", behavior: "instant" });
  const r = el.getClientRects()[0];
  if (!r) return [];
  const x = r.left + r.width / 2, y = r.top + r.height / 2, hit = (dy) => el.contains(document.elementFromPoint(x, y + dy));
  return hit(0) && (r.height >= 43.5 || (hit(-20) && hit(20))) ? [] : [`"${el.textContent.slice(0, 40)}" ${Math.round(r.width)}×${Math.round(r.height)}`];
});
await mkdir(out, { recursive: true });
// Both widths at once.
await Promise.all([[390, 844], [1440, 900]].map(async ([width, height]) => {
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: width < 1200, isMobile: width < 1200, deviceScaleFactor: width === 390 ? 2 : 1, timezoneId: Intl.DateTimeFormat().resolvedOptions().timeZone });
  const page = await context.newPage();
  page.on("pageerror", (e) => fail("page error", width, e.message));
  page.on("console", (m) => m.type() === "error" && fail("console", width, m.text().slice(0, 160)));
  await page.clock.setFixedTime(NOW);
  await page.addInitScript(fakeBroker);
  const ready = async () => { await page.waitForFunction(() => document.getElementById("conn").dataset.state === "live" && !/reading (what|who|the board|its)/i.test(document.getElementById("view").textContent), null, { timeout: 8000 }).catch(() => fail("still reading", width, page.url())); await page.waitForTimeout(700); };
  const go = async (hash) => { await page.goto("about:blank"); await page.goto(base + hash); await ready(); };
  const done = async (name, part) => {
    const past = await page.evaluate((n) => document.documentElement.scrollWidth - n, width);
    if (past > 0) fail("sideways scroll", name, width, past);
    if (width === 390) for (const x of await page.evaluate(small, part)) fail("tap", name, x);
    await page.evaluate(() => window.scrollTo(0, 0));
    await save(page, `${name}-${width}`);
  };
  const has = async (sel, words) => { const t = (await page.locator(sel).first().textContent()) ?? ""; if (!t.includes(words)) fail(`no "${words}"`, sel, width, t.slice(0, 200)); };
  await go("#needs");
  await has('#needs-answered li[data-ref="Q-412"]', "can be undone until tomorrow 10:14");
  await has('#needs-answered li[data-ref="Q-408"]', "yesterday 21:14");
  await done("answered", "#needs-answered");
  await page.reload();
  await ready();
  if (await page.locator('#needs-answered li[data-ref="Q-412"] .answer-btn').count() !== 1) fail("no Undo after a reload", width);
  await done("answered-after-reload", "#needs-answered");
  await page.locator('#needs-answered li[data-ref="Q-412"] .answer-btn').click();
  await page.waitForTimeout(600);
  await has("#toast", "Undone: Q-412 waits on you again; sent to Bob.");
  if (await page.locator('li.need[data-ref="Q-412"]').count() !== 1) fail("Q-412 isn't open again", width);
  await done("undone", "#needs-answered");
  await go("#needs/Q-409?project=helix");
  await done("card", ".named-ask");
  await page.locator(".named-ask summary").click();
  await page.waitForTimeout(300);
  await has(".named-ask .events", "Casper · by voice, through Guppy");
  await done("history", ".named-ask");
  await go("#agents");
  await has("#others", "BobNet's tools for Guppy; takes only poe's replies");
  await done("agents", "#others");
  await go("#laptops");
  await has("table#agents", "BobNet's tools for Guppy; takes only poe's replies");
  await done("laptops", "table#agents");
  await go("#feature/helix/LAND-258");
  await has(".crit-list", "you took this answer back and gave another 29 Dec 09:00");
  await done("ruling", ".crit-list");
  await context.close();
}));
await browser.close();
server.close();
console.log(bad ? `${bad} problems` : "OK");
process.exitCode = bad ? 1 : 0;
