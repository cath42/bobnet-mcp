// BOB-363's restyle, step by step, in a real browser on a made-up board at the real one's lengths (bob363-world.mjs): each
// step's screenshots, and the checks every step is done by (design/BOB-363/spec.md, 2.8, "Each step is done when" 2). They go
// over every address: those below and each one a link on them leads to. No sideways scroll at 360, 390 and 768 px, no page or
// console error, nothing the Worker's own content policy refuses, 44 px taps at 390 and 768, no list whose words lie
// under its arrow, no word on a drawing cut by its edge, contrast by WCAG AA in light and dark, an icon on its disc 3 to 1.
//   node test-ui/shots-bob363.mjs              writes the shots, then checks. The repo keeps each at 390, light and dark, and at
//                                              1440 light (test-ui/shots/BOB-363/); its other widths go to bob363-shots in the
//                                              system's temporary folder, to be looked at and not committed
//   node test-ui/shots-bob363.mjs --only needs --width 390 --light    of those only what is this wide, and light
//   node test-ui/shots-bob363.mjs --check      no shots
//   node test-ui/shots-bob363.mjs --only needs the shots whose name has "needs", and no checks
//   node test-ui/shots-bob363.mjs --check --only roadmap   the checks on every address, screen in a state and shot whose name
//                                              has "roadmap" ("#needs cut" is a screen in a state), not on what their links
//                                              lead to; an address that is only led to is named whole. One that names nothing fails
//   node test-ui/shots-bob363.mjs --check --at v2~3   the same checks on the page as it was at a commit
//   node test-ui/shots-bob363.mjs --check --older     writes what it finds of taps and contrast to bob363-older.json,
//                                              and fails as without it on what that list did not have
//   node test-ui/shots-bob363.mjs --same f875092      draws every address, state and shot as the page was at a commit and as it
//                                              is here, at every width, light and dark, and compares them by pixel; no checks.
//                                              Each that differs is named, with both pictures in bob363-shots. With --only, of those
//   … --one                                    one page at a time, for a laptop in use; --pages 3: so many at once, not six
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
if (process.argv.includes("--older") && process.argv.includes("--only")) { console.log("--older writes the whole list: not with --only"); process.exit(1); }
const check = process.argv.includes("--check"), list = process.argv.includes("--older"), only = arg("--only"), commit = arg("--at"), same = arg("--same");

// ---------- the page as the Worker serves it ----------

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
const kept = new Map();
/** A file of the page, from the work tree or from a commit; read once. */
function fileAt(path, commit) {
  const id = `${commit ?? ""}:${path}`;
  if (!kept.has(id)) kept.set(id, commit ? execFileSync("git", ["show", `${commit}:./public/${path}`], { cwd: join(here, ".."), maxBuffer: 1 << 28, stdio: ["ignore", "pipe", "ignore"] }) : readFile(join(pub, path)));
  return kept.get(id);
}
const serve = (commit) => createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, "http://x").pathname), name = path === "/" ? "index.html" : path.slice(1);
  try {
    // A viewer's address has no extension, as Workers' assets serve it.
    const body = await Promise.resolve().then(() => fileAt(name, commit)).catch(() => fileAt(`${name}.html`, commit));
    res.writeHead(200, { "content-type": TYPES[extname(name)] ?? "text/html", "content-security-policy": cspFor(path, req.headers.host) }).end(body);
  } catch {
    res.writeHead(404).end();
  }
}).listen(0);
const server = serve(commit), was = same && serve(same), at = (x) => `http://localhost:${x.address().port}/`, base = at(server);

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
  "#overview", "#agents", "#agent/Marvin@ubu1", "#agent/Rosa@ubu1", "#agent/Ines@ubu1", "#agent/Finn@mini-1", "#agent/Nils@ubu1", "#efficiency", "#efficiency/all", "#needs", "#needs/Q-12", "#needs/Q-8?project=helix", "#usage", `#usage/${KEY}`, "#laptops", "#rules",
  ...["progress", "roadmap", "roadmap/edit", "features", "triage", "triage/edit"].map((t) => `#project/${KEY}/${t}`), "#project/fieldnotes/progress", "#project/harbor/roadmap", "#project/harbor/roadmap/edit", "#project/harbor/triage", "#project/fieldnotes/roadmap", FEATURE, "#feature/helix/HLX-38", "#feature/helix/HLX-61",
  "#library/toolshed", ...["overview", "architecture", "data", "decisions", "usecases", "ux", "glossary"].map((s) => `#library/toolshed/${s}`), "#library/helix",
];
const STATES = ["calm", "nothing", "reading", "failed", "again", "cut", "mute"];
/** The screens whose states are gone through; the rest have no read of their own. */
const STATED = ["#overview", "#agents", "#agent/Marvin@ubu1", "#efficiency", "#needs", `#usage/${KEY}`, "#laptops", "#rules", ...["progress", "roadmap", "features", "triage"].map((t) => `#project/${KEY}/${t}`), FEATURE, "#library/toolshed", "#library/toolshed/overview"];
const tap = (sel) => async (page) => { await page.locator(sel).first().click(); await page.waitForTimeout(350); };
/** Everything of the first ask open: its text, its edits, its context with the block, its form with the options. */
const openAsk = async (page) => { await tap('[data-ref="Q-12"] .l-t')(page); await tap('[data-ref="Q-12"] .edits summary')(page); await tap('[data-ref="Q-12"] .ctx-row button')(page); await tap('[data-ref="Q-12"] .answer-btn')(page); await page.waitForTimeout(300); };
const capture = async (page) => { await tap("#capture-open")(page); await page.locator("#cap-text").fill("The legend covers the chart on a phone"); await tap("#capture button[type=submit], #capture button.primary")(page); await page.waitForTimeout(300); };
/** Scrolled well into the roadmap: his gates' banner is under the header. */
const down = async (page) => { await page.evaluate(() => scrollTo(0, 2400)); await page.waitForTimeout(300); };
const chooseDone = async (page) => { await page.locator(".seg.filters button", { hasText: "Done" }).click(); await page.evaluate(() => window.__ws.frame({ t: "board_changed", project: "helix", seq: 2, refs: [] })); await page.waitForTimeout(1600); };
/** Agents once Efficiency was read: its share stands on the band. */
const readShare = async (page) => { await page.evaluate(() => { location.hash = "#efficiency"; }); await page.locator(".ef-top").waitFor(); await page.evaluate(() => { location.hash = "#agents"; }); await page.waitForTimeout(400); };
/** The steps' shots: name, address, state, what is done first, and the part of it that is kept when not the page. Four widths, light and dark. */
const answer = tap('[data-ref="Q-12"] .answer-btn');
/** A capture the board refuses comes back with his words. */
const refusedCapture = async (page) => { await page.evaluate(() => { const ask = window.__ask; window.__ask = async (d) => { const f = JSON.parse(d); return f.op?.op === "capture" ? { t: "error", rid: f.rid, code: "secret_detected", message: "it looks like it has a password or a key in it; take that out and send it again" } : ask(d); }; }); await capture(page); };
/** One captured just now, in the list. */
const captured = async (page) => { await page.evaluate(() => { const ask = window.__ask; window.__ask = async (d) => { const f = JSON.parse(d); return f.op?.op === "capture" ? { t: "ok", rid: f.rid, result: { ref: "HLX-300", seq: 9 } } : ask(d); }; }); await capture(page); await page.locator(".triage li.is-open").waitFor(); await page.waitForTimeout(200); };
/** Capture on a feature, for a bug: everything it can hold. */
const captureBug = async (page) => { await tap("#capture-open")(page); await page.locator("#capture button", { hasText: "Bug" }).click(); await page.locator("#cap-blocks").check(); await page.waitForTimeout(200); };
/** A command past its fold: before he allows it, the question says so in sight, whatever the screen's height (step 5's review, M1). */
const allowLong = async (page) => { await tap('[data-ref="r_3"] .answer-btn')(page); await tap('form.answer button:text-is("Allow")')(page); await saidCut(page); };
/** The same on a request that its lead answers (BOB-426). */
const allowLed = async (page) => { await tap('.dt-lead button:text-is("Allow")')(page); await saidCut(page); };
const saidCut = async (page) => {
  const { width, height } = page.viewportSize(), seen = () => page.evaluate(() => [...document.querySelectorAll("#confirm .cmd-fold > *")].filter((el) => { const r = el.getBoundingClientRect(); return el.contains(document.elementFromPoint(r.left + 5, r.top + r.height / 2)); }).map((el) => el.textContent).join(" "));
  for (const [w, high] of [[width, height], [390, 667], [844, 390]]) {
    await page.setViewportSize({ width: w, height: high });
    await page.waitForTimeout(100);
    if (await seen() !== "This is only the start of the command. Show all of it") fail("a cut command isn't said to be", `${w} x ${high}`, await seen());
  }
  await page.setViewportSize({ width, height });
  await page.waitForTimeout(400);
};
/** Helix's card on Usage, and the day of its first spike opened. */
const HELIX_CARD = '.ucard[data-project="helix"]', pickSpike = tap(`${HELIX_CARD} .u-spike button`);
const SHOTS = [
  // Step 5: Needs you, its states, its forms, what the page asks before it sends, Capture, the toast.
  ["5-needs", "#needs"], ...["nothing", "reading", "failed", "cut"].map((x) => [`5-needs-${x}`, "#needs", x]), ["5-needs-open", "#needs", "", async (page) => { for (const x of [".l-t", ".edits summary", ".ctx-row button"]) await tap(`[data-ref="Q-12"] ${x}`)(page); }, '[data-ref="Q-12"]'],
  ["5-needs-answering", "#needs", "", async (page) => { await answer(page); await page.waitForTimeout(300); await page.locator(".opt-row").nth(1).click(); await page.waitForTimeout(250); }, '[data-ref="Q-12"]'], ["5-needs-permission", "#needs", "", tap('[data-ref="r_1"] .answer-btn')],
  ["5-needs-patch", "#needs", "patch", tap('[data-ref="r_3"] .answer-btn'), '[data-ref="r_3"]'], ["5-needs-patch-all", "#needs", "patch", async (page) => { await tap('[data-ref="r_3"] .answer-btn')(page); await tap('[data-ref="r_3"] .cmd-more')(page); }, '[data-ref="r_3"]'],
  ["5-asks-allow", "#needs", "", async (page) => { await tap('[data-ref="r_1"] .answer-btn')(page); await page.locator("form.answer textarea").fill("Fine, but not on the live file"); await tap('form.answer button:text-is("Allow")')(page); }, "screen"], ["5-asks-allow-long", "#needs", "long", allowLong, "screen"],
  ["5-asks-allow-lead", "#agent/Ines@ubu1", "led", allowLed, "screen"], ["5-agent-lead-cut", "#agent/Ines@ubu1", "led-older"],
  ["5-asks-stop", "#agent/Ines@ubu1", "calm", tap('.dt-i button:text-is("Stop")'), "screen"],
  ["5-capture", "#overview", "", tap("#capture-open"), "screen"], ["5-capture-bug", FEATURE, "", captureBug, "screen"], ["5-capture-refused", "#overview", "", refusedCapture, "screen"], ["5-toast", "#overview", "", capture, "screen"],
  // Step 4: the Overview with the week on its band, Agents, an agent and Efficiency, their states.
  ...["overview", "agents", "efficiency"].map((x) => [`4-${x}`, `#${x}`]), ["4-overview-calm", "#overview", "calm"], ["4-overview-hot", "#overview", "hot"], ["4-overview-quiet-day", "#overview", "none"], ["4-problems-all", "#overview", "", tap(".ov-prob .ov-all"), ".ov-prob"],
  ["4-agents-calm", "#agents", "calm", readShare], ["4-agent", "#agent/Ines@ubu1", "calm"], ["4-agent-waits-on-you", "#agent/Rosa@ubu1", "calm"], ["4-agent-waits-on-lead", "#agent/Marvin@ubu1"], ["4-agent-off", "#agent/Nils@ubu1"], ["4-efficiency-all", "#efficiency/all", "", tap(".ef-l button")],
  ...[["overview", "#overview"], ["agents", "#agents"], ["efficiency", "#efficiency"]].flatMap(([name, hash]) => ["nothing", "reading", "failed", "cut"].map((x) => [`4-${name}-${x}`, hash, x])), ["4-agent-reading", "#agent/Ines@ubu1", "reading"], ["4-agent-cut", "#agent/Ines@ubu1", "cut"],
  // The week's line with an old reading or none (BOB-422), on the Overview's band and Usage's.
  ...["old", "old-one", "old-hot", "old-hot-two", "old-zero", "first", "used", "none", "unread"].flatMap((x) => ["overview", "usage"].map((on) => [`4-week-${x}-${on}`, `#${on}`, `week-${x}`, null, "main > .band"])),
  // No plan recorded (BOB-423).
  ["4-no-plan-overview", "#overview", "no-plan", null, ".ov-proj .pj"], ["6-progress-no-plan", `#project/${KEY}/progress`, "no-plan", null, ".prel"],
  // Step 3: every other screen in the new look, its states, what opens over it.
  // Step 9: Usage, with a day and a session opened, Laptops and rules, their states.
  ...["usage", "laptops", "rules"].flatMap((x) => [[`9-${x}`, `#${x}`], ...["nothing", "reading", "failed", "cut"].map((y) => [`9-${x}-${y}`, `#${x}`, y])]),
  ["9-usage-day", "#usage", "", pickSpike, HELIX_CARD], ["9-usage-session", "#usage", "", async (page) => { await pickSpike(page); await tap(`${HELIX_CARD} button.u-s`)(page); }, HELIX_CARD], ["9-usage-factored", "#usage", "", tap(".factored summary"), ".u-bar"],
  ["9-laptops-messages", "#laptops", "", tap(".msgs summary"), ".msgs"], ["9-laptops-top", "#laptops", "", null, "screen"], ["9-rules-again", "#rules", "again"],
  // What step 9 mends elsewhere: a folded request (BOB-429), Agents cut off, a feature of one session or none, a quiet laptop and a failed read at once.
  ["9-agent-folded", "#agent/Ines@ubu1", "led", null, ".dt-lead"], ["9-progress-again", `#project/${KEY}/progress`, "again", null, "screen"],
  ["6-progress", `#project/${KEY}/progress`], ["6-progress-all", `#project/${KEY}/progress`, "", async (page) => { for (const x of [".pwaits .all", ".pdone", ".others > summary"]) await tap(x)(page); }], 
  // Step 8: a feature's page whole, done, with nothing on it, its states; a session's words opened, one come to by its stop, a criterion and a task opened, a tablet's fold of tasks.
  ["8-feature", FEATURE], ["8-feature-done", "#feature/helix/HLX-38"], ["8-feature-nothing", "#feature/helix/HLX-62"], ...["reading", "partial", "failed", "again"].map((x) => [`8-feature-${x}`, FEATURE, x]),
  ["8-feature-session", FEATURE, "", async (page) => { for (const x of [".ran > summary", ".consults > summary", ".moved > summary", '.ctx-btn:has-text("What it found")', '.ctx-btn:has-text("Handoff")', '.ctx-btn:has-text("Context")']) await tap(`#step-review-B ${x}`)(page); }, "#step-review-B"],
  ["8-feature-came", FEATURE, "", tap(".ft-w .ss li:nth-child(15) a"), "screen"], ["8-feature-criteria", FEATURE, "", tap(".crit-list li:nth-child(2) .cr-more"), ".crits"],
  ["8-feature-tasks", FEATURE, "", async (page) => { for (const x of [".tasks .tt", ".t-done > summary"]) await tap(`#all-tasks ${x}`)(page); }, ".ft-tasks"], ["8-feature-history", FEATURE, "", tap(".hist .seg button:nth-child(2)"), ".hist"],
  // Step 7: Roadmap, Features and Triage, his gates, what closes a release; their states.
  ...["roadmap", "features", "triage"].flatMap((x) => [[`7-${x}`, `#project/${KEY}/${x}`], ...["nothing", "reading", "failed"].map((y) => [`7-${x}-${y}`, `#project/${KEY}/${x}`, y])]),
  ["7-roadmap-open", `#project/${KEY}/roadmap`, "", async (page) => { for (const x of ["#rel-R12 .fold button", "#rel-R13 .fold button", "#rel-R13 .goal-more"]) await tap(x)(page); }], ["7-roadmap-again", `#project/${KEY}/roadmap`, "again", null, "screen"], ["7-roadmap-all-done", "#project/harbor/roadmap"],
  ["7-roadmap-gates", `#project/${KEY}/roadmap/edit`], ["7-roadmap-gates-down", `#project/${KEY}/roadmap/edit`, "", down, "screen"], ["7-triage-gates", `#project/${KEY}/triage/edit`],
  ["7-close-release", `#project/${KEY}/roadmap/edit`, "", tap("#rel-R13 .gate button.danger"), "screen"], ["7-close-all-done", "#project/harbor/roadmap", "", tap(".gate button.primary"), "screen"],
  ["7-features-none", `#project/${KEY}/features`, "", async (page) => { await page.locator("#find").fill("zeppelin"); await page.waitForTimeout(200); }, "screen"], ["7-triage-captured", `#project/${KEY}/triage`, "", captured, ".triage li.is-open"],
  // Where each opens, the chosen one in view; the board drawn anew after the tap.
  ["7-features-done", `#project/${KEY}/features`, "", chooseDone, "screen"], 
  // Step 9, its second half: the Library, its states, a card, and its sections opened on a phone.
  ["9-library", "#library/toolshed", "calm"], ...["overview", "architecture", "data", "decisions", "usecases", "ux", "glossary"].map((x) => [`9-library-${x}`, `#library/toolshed/${x}`]),
  ...["reading", "failed", "again", "cut"].map((x) => [`9-library-${x}`, "#library/toolshed", x]), ["9-library-page-reading", "#library/toolshed/overview", "reading"], ["9-library-none", "#library/helix"],
  ["9-library-decision", "#library/toolshed/decisions/0001"], ["9-library-usecase", "#library/toolshed/usecases/0001"], ["9-library-design", "#library/toolshed/ux/0001"], ["9-library-no-card", "#library/toolshed/decisions/9999"],
  ["9-library-sections", "#library/toolshed/overview", "", async (page) => { if (await page.locator(".secs-pick").isVisible()) await tap(".secs-pick")(page); }, "screen"],
  ...["nothing", "reading", "failed", "cut"].map((x) => [`6-progress-${x}`, `#project/${KEY}/progress`, x, null, x === "cut" ? "screen" : null]),
];
/** What opens on a tap, and states no other look has: gone through as the shots' are, and kept as no picture. */
const LOOKED = [["needs-open", "#needs", "", openAsk], ...["two", "four", "five"].map((n) => [`problems-${n}`, "#overview", n])];
const SIZE = { 320: 640, 360: 800, 390: 844, 768: 1024, 1024: 768, 1440: 900 };

// ---------- opening one ----------

const older = new Set(commit ? [] : JSON.parse(await readFile(olderFile, "utf8").catch(() => "[]")).map((x) => x.what));
const found = new Map();
let bad = 0;
const fail = (...x) => { bad++; console.log("FAIL", ...x); };
const browser = await chromium.launch(), press = await browser.newPage();

async function open(hash, state, width, scheme = "light", from = base) {
  const touch = width < 1200, page = await browser.newPage({ viewport: { width, height: SIZE[width] }, hasTouch: touch, isMobile: touch, deviceScaleFactor: 1, colorScheme: scheme });
  const broker = world(["again", "cut", "mute"].includes(state) ? "" : state), say = () => `${page.url().split("/").slice(3).join("/")} ${state} ${width}`;
  page.on("pageerror", (e) => fail("page error", say(), e.message));
  // What the content policy refuses is a console error too. The data model's vendored viewer asks for its web font in its own
  // frame, and is refused it: as in shots-bob341.mjs and e2e-bob212.mjs, nothing of the page's.
  page.on("console", (m) => m.type() === "error" && !/^Loading the stylesheet 'https:\/\/fonts\.googleapis\.com/.test(m.text()) && fail("console error", say(), m.text()));
  await page.clock.setFixedTime(NOW);
  await page.exposeFunction("__ask", (data) => broker.ask(JSON.parse(data)));
  await page.addInitScript(socket);
  await page.goto(from + hash);
  await drawn(page, state, say);
  if (state === "again") { broker.fail(); await page.evaluate(() => { for (const project of ["helix", "toolshed"]) window.__ws.frame({ t: "board_changed", project, seq: 2, refs: [] }); }); await page.clock.setFixedTime(NOW + 60_000); await page.waitForTimeout(1600); }
  if (state === "cut") await page.evaluate(() => { window.__off = true; window.__ws.dispatchEvent(new Event("close")); });
  if (state === "mute") await page.evaluate(() => { window.__mute = true; });
  if (state === "cut" || state === "mute") { await page.clock.setFixedTime(NOW + 20 * 60_000); await page.waitForTimeout(1500); }
  return page;
}
/** Its reads have come and are drawn: no redraw is on its way. */
async function drawn(page, state, say) {
  if (!["reading", "failed", "partial"].includes(state)) await page.waitForFunction(() => document.getElementById("view").childElementCount && !document.querySelector(".doc-page .bones") && !/Reading (the|its|what|who|usage)\b/.test(document.getElementById("view").innerText), null, { timeout: 8000 }).catch(() => fail("still reading", say()));
  // A feature whose sessions are still read: its own figures stand over the bones.
  if (state === "partial") await page.locator(".ft-w").waitFor({ timeout: 8000 }).catch(() => fail("where it stands isn't drawn", say()));
  // A viewer in its frame has said it is ready once the architecture's views can be picked, or the data model's tables are counted.
  if (/#library\/\w+\/(architecture|data)/.test(page.url()) && !state) await page.locator(".vf-act select:enabled, .vf-count:not(:empty)").first().waitFor({ timeout: 8000 }).catch(() => fail("the viewer isn't drawn, so not all of it is checked", say()));
  await page.waitForTimeout(state === "failed" ? 900 : 400);
}

/** Runs jobs a few at a time: one after another (`--one`, for a laptop in use) the whole takes half an hour. */
async function each(jobs, job) {
  const left = [...jobs];
  await Promise.all(Array.from({ length: process.argv.includes("--one") ? 1 : Number(arg("--pages")) || 6 }, async () => { while (left.length) await job(...left.shift()); }));
}

// ---------- the checks, run in the page ----------

/** How an element is named in what is found: its own class or tag in its nearest named place, whatever its words. */
const NAMING = () => {
  const own = (e) => `${e.tagName.toLowerCase()}${typeof e.className === "string" && e.className.trim() ? `.${e.className.trim().split(/\s+/).join(".")}` : ""}`;
  window.__name = (e) => { const up = e.parentElement?.closest("[class]"); return `${up ? `${own(up)} ` : ""}${own(e)}`; };
};
/** What can be tapped (under an open dialog nothing can, nor what a shut fold holds, though it has a place) and isn't 44 px to a finger: it, or what it grows by, must be hit 21 px above and below its middle. In running text a link keeps the text's line. */
const small = () => [...document.querySelectorAll(document.querySelector("dialog[open]") ? "dialog[open] :is(a, button, select, input)" : "header a, header button, #view :is(a, button, summary, select, input, textarea, [role=button]), dialog[open] :is(a, button, select, input)")].flatMap((el) => {
  if (!el.getClientRects().length || el.disabled || el.closest("details:not([open]) > :not(summary)") || el.closest("p, .doc, .sum") || /^(radio|checkbox)$/.test(el.type)) return [];
  el.scrollIntoView({ block: "center", behavior: "instant" });
  const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
  const hit = (dy) => { const t = document.elementFromPoint(x, y + dy); return !!t && (el.contains(t) || (t.contains(el) && !!t.closest("a, button, label"))); };
  return r.height >= 43.5 || (hit(-21) && hit(21)) ? [] : [[window.__name(el), `"${el.textContent.trim().slice(0, 30)}" ${Math.round(r.width)}×${Math.round(r.height)}`]];
});
/** A list to choose from whose words are wider than its room: they lie under its arrow, or are cut with no "…", or under 80 px of them is left: a release's id and the start of its name. */
const tight = () => {
  const g = document.createElement("canvas").getContext("2d"), LEFT = 80, ARROW = 24;
  return [...document.querySelectorAll("#view select, dialog[open] select")].flatMap((el) => {
    if (!el.getClientRects().length) return [];
    const cs = getComputedStyle(el), right = parseFloat(cs.paddingRight), room = el.clientWidth - parseFloat(cs.paddingLeft) - Math.max(right, ARROW), words = el.selectedOptions[0]?.textContent.trim() ?? "";
    g.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    const wide = g.measureText(words).width;
    return wide <= room + 1 || (right >= ARROW && cs.textOverflow === "ellipsis" && room >= LEFT) ? [] : [[window.__name(el), `"${words.slice(0, 30)}" ${Math.round(wide)} px in ${Math.round(room)}`]];
  });
};
/** A drawing's words that its own edge cuts: "800.0M" on a scale read "300.0M". */
const cutOff = () => [...document.querySelectorAll("#view svg text, dialog[open] svg text")].flatMap((el) => {
  const svg = el.ownerSVGElement;
  if (!el.getClientRects().length || !el.textContent.trim() || getComputedStyle(svg).overflow === "visible") return [];
  const t = el.getBoundingClientRect(), r = svg.getBoundingClientRect(), by = Math.max(r.left - t.left, t.right - r.right);
  return by > 0.5 ? [[`svg text.${el.getAttribute("class") ?? ""} in ${window.__name(svg)}`, `"${el.textContent.trim().slice(0, 30)}" by ${by.toFixed(1)} px`]] : [];
});
/** Words under WCAG AA on what is behind them: 4.5, or 3 when large; an icon on its disc or tile: 3. */
const faint = () => {
  const g = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d", { willReadFrequently: true }), said = new Map();
  const rgba = (c) => { g.clearRect(0, 0, 1, 1); g.fillStyle = c; g.fillRect(0, 0, 1, 1); const d = g.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const over = (a, b) => [0, 1, 2].map((i) => a[i] * a[3] + b[i] * (1 - a[3]));
  const lum = (c) => { const [r, gr, b] = c.map((v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * gr + 0.0722 * b; };
  // The band and its tabs lie behind the first part, which is no child of theirs: what stands on no ground of its own is read on it, and on the page where it reaches past its foot.
  const bands = [...document.querySelectorAll("main > .band, main > .p-tabs")].map((e) => [e.getBoundingClientRect(), rgba(getComputedStyle(e).backgroundColor)]);
  const behind = (el) => {
    const stack = []; let n = el;
    for (; n; n = n.parentElement) { const c = rgba(getComputedStyle(n).backgroundColor); if (c[3]) stack.push(c); if (c[3] === 1) break; }
    const at = el.getBoundingClientRect(), on = bands.filter(([b]) => at.top < b.bottom - 2 && at.bottom > b.top + 2), flat = (last) => last.reduceRight((under, c) => over(c, under), [255, 255, 255]);
    if (n && n !== document.body && n !== document.documentElement) return [flat(stack)];
    const seen = on.map(([, c]) => flat([...stack.slice(0, -1), c]));
    return !on.length || on.every(([b]) => at.bottom > b.bottom + 2) ? [...seen, flat(stack)] : seen;
  };
  for (const el of document.querySelectorAll("header *, #view *, dialog[open] *")) {
    if (!el.getClientRects().length || ![...el.childNodes].some((n) => n.nodeType === 3 && n.data.trim()) || el.closest(".vh, [disabled], [aria-disabled=true], [hidden]")) continue;
    const cs = getComputedStyle(el), svg = el instanceof SVGElement;
    let see = 1; for (let n = el; n; n = n.parentElement) see *= Number(getComputedStyle(n).opacity);
    if (!see || cs.visibility === "hidden") continue;
    const c = rgba(svg ? cs.fill : cs.color), k = Math.min(...behind(el).map((bg) => { const [hi, lo] = [lum(over([c[0], c[1], c[2], c[3] * see], bg)), lum(bg)].sort((a, b) => b - a); return (hi + 0.05) / (lo + 0.05); })), px = parseFloat(cs.fontSize);
    if (k < (px >= 24 || (px >= 18.66 && cs.fontWeight >= 700) ? 3 : 4.5) - 0.005) { const name = svg ? `svg text.${el.getAttribute("class") ?? ""}` : window.__name(el), had = said.get(name); if (!had || k < had[0]) said.set(name, [k, el.textContent.trim().slice(0, 30)]); }
  }
  for (const el of document.querySelectorAll("#view :is(.mk, .tile, .dot) > svg, dialog[open] :is(.mk, .tile, .dot) > svg")) {
    if (!el.getClientRects().length) continue;
    const c = rgba(getComputedStyle(el).color), k = Math.min(...behind(el.parentElement).map((bg) => { const [hi, lo] = [lum(over(c, bg)), lum(bg)].sort((a, b) => b - a); return (hi + 0.05) / (lo + 0.05); }));
    if (k < 2.995) { const name = `icon on ${window.__name(el.parentElement)}`, had = said.get(name); if (!had || k < had[0]) said.set(name, [k, el.parentElement.getAttribute("aria-label") ?? ""]); }
  }
  return [...said].map(([name, [k, words]]) => [name, `${k.toFixed(2)} "${words}"`]);
};
/** One found: a failure, unless it is older than the restyle. */
function note(kind, name, what, where) {
  // A state in a class or a place in a list isn't another thing to mend.
  const id = `${kind}: ${name}`;
  if (found.has(id)) return void found.get(id).screens.add(where.split(" ")[0].replace(/^(#[^/]+(\/[^/]+)?).*/, "$1"));
  found.set(id, { what: id, example: what, screens: new Set([where.split(" ")[0].replace(/^(#[^/]+(\/[^/]+)?).*/, "$1")]) });
  if (!older.has(id) && !commit) fail(kind, where, name, what);
}
async function look(page, where, width, scheme) {
  await page.evaluate(NAMING);
  if (width <= 768) {
    const wide = await page.evaluate((w) => document.documentElement.scrollWidth - w, width);
    if (wide > 0) fail("sideways scroll", where, `${wide} px`, await page.evaluate((w) => [...document.querySelectorAll("header *, #view *")].filter((e) => e.getBoundingClientRect().right > w + 1).slice(0, 4).map((e) => window.__name(e)).join(" | "), width));
  }
  if (scheme === "light" && (width === 390 || width === 768)) for (const [name, what] of await page.evaluate(small)) note("tap", name, what, where);
  if (scheme === "light") for (const [name, what] of await page.evaluate(tight)) note("list", name, what, where);
  if (scheme === "light") for (const [name, what] of await page.evaluate(cutOff)) note("cut", name, what, where);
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
const wanted = (name) => !only || name.includes(only);
if (!check && !same) {
  if (!SHOTS.some(([name]) => wanted(name))) fail("no shot has this in its name", only);
  for (const dir of [out, rest]) await mkdir(dir, { recursive: true });
  const jobs = SHOTS.filter(([name]) => wanted(name)).flatMap((shot) => [390, 768, 1024, 1440].filter((x) => !arg("--width") || arg("--width") === String(x)).flatMap((width) => ["light", "dark"].filter((x) => !process.argv.includes("--light") || x === "light").map((scheme) => [shot, width, scheme])));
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

// A day of Usage is one screen, whichever day; so is a feature that is done, a run's agent, a decision.
const like = (h) => h.replace(/\/\d{4}-\d\d-\d\d.*/, "/day").replace(/(#feature\/\w+\/)HLX-(1\d\d|[23]\d)$/, "$1done").replace(/\?project=\w+$/, "?");
const linked = (page) => page.$$eval("#view a[href^='#'], header a[href^='#']", (l) => l.map((a) => a.getAttribute("href")).filter((x) => x.length > 1));

if ((check || !only) && !same) {
  let addresses = 0;
  const named = ADDRESSES.filter(wanted), first = only?.startsWith("#") && !only.includes(" ") && !named.length ? [only] : named;
  const states = STATES.flatMap((state) => STATED.map((hash) => [state, hash])).filter(([state, hash]) => wanted(`${hash} ${state}`));
  // What opens on a tap; by its name, a state only a shot has too.
  const opened = [...SHOTS, ...LOOKED].filter(([name, , state, tapped]) => (tapped || (only && state)) && wanted(name));
  if (!first.length && !states.length && !opened.length) fail("nothing has this in its name, so nothing is checked", only);
  if (first.length) await each([[390, "light"], [390, "dark"], [320, "light"], [360, "light"], [768, "light"], [1440, "light"], [1440, "dark"]], async (width, scheme) => {
    const page = await open("#overview", "", width, scheme), seen = new Set(), todo = [...first];
    while (todo.length) {
      const hash = todo.shift(), id = like(hash);
      if (seen.has(id)) continue;
      seen.add(id);
      await page.evaluate((x) => { location.hash = x; }, hash);
      await drawn(page, "", () => `${hash} ${width}`);
      await look(page, `${hash} ${width}`, width, scheme);
      if (!only) todo.push(...await linked(page));
    }
    addresses = Math.max(addresses, seen.size);
    await page.close();
  });
  const at = [[390, "light"], [360, "light"], [768, "light"]];
  await each(states.flatMap((x) => [...at, [1440, "dark"]].map((y) => [...x, ...y])), async (state, hash, width, scheme) => {
    const page = await open(hash, state, width, scheme);
    await look(page, `${hash} ${state} ${width}`, width, scheme);
    await page.close();
  });
  await each(opened.flatMap((shot) => [...at, [390, "dark"]].map((x) => [shot, ...x])), async ([name, hash, state = "", tapped], width, scheme) => {
    const page = await open(hash, state, width, scheme);
    if (tapped) await tapped(page);
    await look(page, `${name} ${width}`, width, scheme);
    await page.close();
  });
  const all = [...found.values()].map((x) => ({ ...x, screens: [...x.screens].sort() })).sort((a, b) => a.what.localeCompare(b.what));
  if (list) await writeFile(olderFile, `${JSON.stringify(all, null, 1)}\n`);
  const count = (kind) => all.filter((x) => x.what.startsWith(kind)).length, gone = only ? [] : [...older].filter((x) => !found.has(x));
  console.log(`${addresses} addresses, ${only ? `${states.length} screens in a state, ${opened.length} that open` : `${STATED.length} screens in ${STATES.length} states`}; lengths ${JSON.stringify(LENGTHS)}`);
  console.log(`taps under 44 px: ${count("tap")}, lists too narrow for their words: ${count("list")}, contrasts under AA: ${count("contrast")}${commit ? "" : `; ${all.filter((x) => older.has(x.what)).length} of them older than step 1`}`);
  if (commit) for (const x of all) console.log(x.what);
  if (gone.length) console.log(`in bob363-older.json and no longer found: ${gone.join("; ")}`);
}

// ---------- the same picture as at a commit ----------

if (same) {
  const pictures = { count: 0, differ: 0 }, addresses = new Set();
  /** How many pixels of two pictures differ, and where the first does, by more than the one step of 255 the same page differs by from itself; their sizes, when those do. Runs in a page. */
  const compare = async ([a, b]) => {
    const [x, y] = await Promise.all([a, b].map(async (src) => { const i = new Image(); i.src = `data:image/png;base64,${src}`; await i.decode(); const g = Object.assign(document.createElement("canvas"), { width: i.width, height: i.height }).getContext("2d", { willReadFrequently: true }); g.drawImage(i, 0, 0); return g.getImageData(0, 0, i.width, i.height); }));
    if (x.width !== y.width || x.height !== y.height) return `${x.width}×${x.height} was, ${y.width}×${y.height} is`;
    let n = 0, first = null;
    for (let i = 0; i < x.data.length; i += 4) if (Math.max(...[0, 1, 2].map((c) => Math.abs(x.data[i + c] - y.data[i + c]))) > 1) { n++; first ??= `${(i / 4) % x.width},${Math.floor(i / 4 / x.width)}`; }
    return n ? `${n} pixels, the first at ${first}` : null;
  };
  const SETTLE = `new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)))`;
  async function both(pages, name, anew) {
    const shoot = (page) => page.evaluate(SETTLE).then(() => page.screenshot({ fullPage: true, animations: "disabled" }));
    let found = null, shots;
    // A viewer in its frame draws when it is ready, and letters drawn over what stood there can come out a shade off: what
    // differs is looked at again, then twice in two pages opened on it, before it counts.
    // `--at` and `--same` on one commit show what is left: a very tall page's letters, now and then.
    for (const [i, wait] of [0, 800, 3000, 3000].entries()) {
      if (wait) await pages[0].waitForTimeout(wait);
      const fresh = i > 1 && await anew();
      shots = await Promise.all((fresh || pages).map(shoot));
      if (fresh) await done(fresh);
      // The same file is the same picture; else the pixels say.
      found = shots[0].equals(shots[1]) ? null : await press.evaluate(compare, shots.map((x) => x.toString("base64")));
      if (!found) break;
    }
    pictures.count++;
    if (!found) return;
    pictures.differ++;
    fail("not the same picture", name, found);
    for (const [i, side] of ["was", "is"].entries()) await writeFile(join(rest, `${name.replace(/[^\w-]+/g, "_")}-${side}.png`), shots[i]);
  }
  await mkdir(rest, { recursive: true });
  const looks = [360, 390, 768, 1024, 1440].flatMap((width) => ["light", "dark"].map((scheme) => [width, scheme]));
  const pair = (...x) => Promise.all([at(was), base].map((from) => open(...x, from))), done = (pages) => Promise.all(pages.map((page) => page.close()));
  // `--only "#needs cut"` is a screen in a state: no address alone.
  if (!only?.includes(" ")) await each(looks, async (width, scheme) => {
    const pages = await pair("#overview", "", width, scheme), seen = new Set(), todo = [...ADDRESSES];
    while (todo.length) {
      const hash = todo.shift(), id = like(hash);
      if (seen.has(id)) continue;
      seen.add(id);
      addresses.add(id);
      await Promise.all(pages.map(async (page) => { await page.evaluate((x) => { location.hash = x; scrollTo(0, 0); }, hash); await drawn(page, "", () => `${hash} ${width}`); }));
      if (wanted(hash)) await both(pages, `${hash} ${width} ${scheme}`, () => pair(hash, "", width, scheme));
      let [a, b] = await Promise.all(pages.map(linked));
      if (a.join() !== b.join()) { await pages[0].waitForTimeout(2000); [a, b] = await Promise.all(pages.map(linked)); }
      if (a.join() !== b.join()) fail("not the same links", hash, width);
      todo.push(...b);
    }
    await done(pages);
  });
  await each(STATES.flatMap((state) => STATED.flatMap((hash) => looks.map((x) => [state, hash, ...x]))).filter(([state, hash]) => wanted(`${hash} ${state}`)), async (state, hash, width, scheme) => {
    const pages = await pair(hash, state, width, scheme);
    await both(pages, `${hash} ${state} ${width} ${scheme}`, () => pair(hash, state, width, scheme));
    await done(pages);
  });
  // What opens on a tap, and the states only a shot has.
  await each([...SHOTS, ...LOOKED].filter(([name, , state, first]) => (first || (state && !STATES.includes(state))) && wanted(name)).flatMap((shot) => looks.map((x) => [shot, ...x])), async ([name, hash, state = "", first], width, scheme) => {
    const opened = async () => { const pages = await pair(hash, state, width, scheme); if (first) await Promise.all(pages.map(first)); await Promise.all(pages.map((page) => page.mouse.move(0, 0))); return pages; };
    const pages = await opened();
    await both(pages, `${name} ${width} ${scheme}`, opened);
    await done(pages);
  });
  console.log(`${pictures.count} pictures of ${addresses.size} addresses, ${STATED.length} screens in ${STATES.length} states and what opens, against ${same}: ${pictures.differ} differ`);
  was.close();
}
await browser.close();
server.close();
if (!check && !same) console.log(`the widths the repo does not keep: ${rest}`);
console.log(bad ? `${bad} problems` : "OK");
process.exitCode = bad ? 1 : 0;
