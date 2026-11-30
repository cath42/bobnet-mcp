// Evidence for BOB-275 AC2 (BOB-188 build B2; ADR 0019): the Waits row the broker returns for a question made by
// supervisor_ask, drawn by the dashboard unchanged, at phone and desktop widths, against a fake broker in the page.
// The row is what waitsOf (board/store.ts) builds for A-1 as supervisor-ask.test.ts has it: kind action,
// asked_by "supervisor@mbp-1" (tx.who of a supervisor connection: its name and laptop), the weekly-limit text and
// context of design §7, holds_sessions the parked units' declared sessions, and no holds.items.
//   node test-ui/shots-bob275.mjs   (from packages/broker; writes design/BOB-188/shots-b2/*.png)
import { mkdir, readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const here = dirname(fileURLToPath(import.meta.url));
const pub = join(here, "../public");
const out = join(here, "../../../design/BOB-188/shots-b2");
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };

const server = createServer(async (req, res) => {
  const path = new URL(req.url, "http://x").pathname;
  try {
    const body = await readFile(join(pub, path === "/" ? "index.html" : path));
    res.writeHead(200, { "content-type": types[extname(path || ".html")] ?? "text/html" }).end(body);
  } catch {
    res.writeHead(404).end();
  }
}).listen(0);
const base = `http://localhost:${server.address().port}/`;

/** Runs in the page: a broker that answers the dashboard's reads from memory. */
function fakeBroker() {
  const now = Date.now();
  const H = 3_600_000;
  const iso = (msAgo) => new Date(now - msAgo).toISOString();
  const projects = [{ key: "bobnet", name: "BobNet", prefix: "BOB", draft_prefix: null, lead: "Mario@mbp-1", po: "Peach@mbp-1", repos: [] }];
  const counts = (items, bugs) => ({ items, bugs, oldest: null });
  const releases = [{ ref: "R4", title: "R4 Usage limits", goal: null, status: "open", ord: 1000, spec_url: null, closed_at: null, closed_by: null, features: { done: 0, total: 1 }, backlog: counts(0, 0) }];
  const f = { ref: "BOB-188", kind: "feature", type: "increment", status: "In Progress", title: "Resume work by itself after a usage limit resets", parent: null, release: "R4", ord: null, labels: [], progress: { checked: 2, total: 6 },
    own: { checked: 2, total: 6 }, tasks: { done: 2, total: 5 }, open_since: iso(30 * H), archived_at: null, done_at: null };
  const wait = (over) => ({ project: "bobnet", kind: "question", feature: null, context: null, recommended: null, holds: { items: [], sessions: [] }, waiting_sessions: [], needed_before: null, asked_by: "Peach@mbp-1",
    since: iso(H), blocking: false, edits: [], stale: null, kept: null, fix: null, ...over });
  const waits = [
    // The row A-1 of supervisor-ask.test.ts, as waitsOf returns it: the broker's own record, nothing the dashboard adds.
    wait({
      ref: "A-1", kind: "action", feature: "BOB-188", asked_by: "supervisor@mbp-1", since: iso(25 * 60_000), blocking: true,
      text: "Weekly usage limit reached (resets Sat 2026-12-05 09:00). Nothing resumes by itself.",
      context: "Laptop mbp-1, hit 2026-11-29 14:02. Stopped by it:\nLuigi w_a1b2c3 (BOB-188 build B2), handoff /Users/ct/.local/state/bobnet/handoffs/bobnet/w_a1b2c3.md\nDaisy w_d4e5f6 (BOB-212 review C), handoff /Users/ct/.local/state/bobnet/handoffs/bobnet/w_d4e5f6.md\nSpawns are refused until the limit resets. Mark this done when you have seen it.",
      holds: { items: [], sessions: [{ feature: "BOB-188", kind: "build", label: "B2" }, { feature: "BOB-212", kind: "review", label: "C" }] },
    }),
    wait({ ref: "Q-31", feature: "BOB-188", text: "May a project's PO close R4 once Casper has accepted it, or does the close stay his?", since: iso(5 * H), asked_by: "Mario@mbp-1" }),
  ];
  const answer = (op) => {
    switch (op.op) {
      case "projects": return { projects };
      case "overview": return { projects: projects.map((p) => ({ project: p, release: { ...releases[0], number: 4 }, release_number: 4, open: [f], next_ready: null, waits_on_you: "A-1", done_unclosed: [], backlog: counts(0, 0), no_release: counts(0, 0) })) };
      case "list": return op.of === "releases" ? { releases, total: 1, cursor: null } : { items: op.of === "features" ? [f] : [], total: op.of === "features" ? 1 : 0, cursor: null };
      case "waits": return { waits, answered: [] };
      case "status": return { at: new Date(now).toISOString(), since: iso(H), projects: [] };
      default: return { ref: null, seq: 1 };
    }
  };
  const dashboard = { now: new Date(now).toISOString(), peers: [], laptops: [], boards: [], updates: [], traffic: [] };

  class FakeSocket extends EventTarget {
    static OPEN = 1;
    readyState = 1;
    constructor() {
      super();
      setTimeout(() => this.frame({ t: "welcome", v: 1, identity: { kind: "owner", email: "owner@example.com" } }));
    }
    frame(f) { this.dispatchEvent(Object.assign(new Event("message"), { data: JSON.stringify(f) })); }
    send(data) {
      const f = JSON.parse(data);
      if (f.t === "dashboard") setTimeout(() => this.frame({ t: "ok", rid: f.rid, result: dashboard }));
      if (f.t === "board_op") setTimeout(() => this.frame({ t: "ok", rid: f.rid, result: answer(f.op) }), 30);
    }
    close() {}
  }
  window.WebSocket = FakeSocket;
}

const widths = { 390: [390, 844], 1440: [1440, 900] };
// [name, hash, open the supervisor's row]
const all = [
  ["needs-you", "needs", false],
  ["needs-you-open", "needs", true],
  ["overview", "overview", false],
];

await mkdir(out, { recursive: true });
const browser = await chromium.launch();
try {
  for (const [name, hash, open] of all) {
    for (const [w, [width, height]] of Object.entries(widths)) {
      const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2 });
      await page.addInitScript(fakeBroker);
      await page.goto(`${base}#${hash}`);
      await page.waitForSelector('li[data-ref="A-1"]');
      if (open) await page.locator('li[data-ref="A-1"]').getByRole("button", { name: "Show context" }).click();
      await page.waitForTimeout(600);
      await page.screenshot({ path: join(out, `${name}-${w}.png`), fullPage: true });
      // What the row says, to the words: the check reads it from here.
      console.log(name, w, JSON.stringify(await page.locator('li[data-ref="A-1"]').innerText()));
      await page.close();
    }
  }
} finally {
  await browser.close();
  server.close();
}
