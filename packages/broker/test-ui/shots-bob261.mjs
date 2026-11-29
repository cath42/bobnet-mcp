// Screenshots of a feature's criteria card (BOB-261; ADR 0018) at phone and desktop widths, against a fake broker in
// the page: LAND-232 with AC 7 moved to LAND-258 on Casper's words, AC 3 dropped, AC 4 checked on his Q-31; and
// LAND-258 with the moved one, "from LAND-232 AC 7". Each page whole, and its criteria card alone.
//   node test-ui/shots-bob261.mjs   (from packages/broker; writes design/BOB-253/shots-build/*.png)
import { mkdir, readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const here = dirname(fileURLToPath(import.meta.url));
const pub = join(here, "../public");
const out = join(here, "../../../design/BOB-253/shots-build");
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

/** Runs in the page: a broker that answers the dashboard and a feature page's reads from memory. */
function fakeBroker() {
  const now = Date.now();
  const iso = (minAgo) => new Date(now - minAgo * 60_000).toISOString();
  const projects = [{ key: "helix", name: "Helix", prefix: "LAND", draft_prefix: null, lead: "Picard@mbp-1", po: "Riker@mbp-1", repos: [] }];
  const counts = (items, bugs) => ({ items, bugs, oldest: null });
  const releases = [{ ref: "R4", title: "R4 Steps you can trust", goal: null, status: "open", ord: 1000, spec_url: null, closed_at: null, closed_by: null, features: { done: 0, total: 2 }, backlog: counts(0, 0) }];
  const f = (ref, status, title, checked, total) => ({
    ref, kind: "feature", type: "increment", status, title, parent: null, release: "R4", ord: null, labels: [], progress: { checked, total },
    own: { checked, total }, tasks: { done: 0, total: 0 }, open_since: null, archived_at: null, done_at: null,
  });
  const features = [f("LAND-232", "In Review", "A land's steps, each with its state", 5, 6), f("LAND-258", "Ready", "What a step waits on, and since when", 1, 3)];
  const crit = (n, checked, text, over = {}) => ({ section: "ac", n, text, evidence: checked ? "Landed in 4e1c2a9" : null, state: checked ? "checked" : "open", checked_by: checked ? "Riker@mbp-1" : null, checked_at: checked ? iso(200) : null, casper_gate: false, dropped: null, moved_from: null, rulings: [], ...over });
  const words = { words: "Why, I already said so. AC7 goes to LAND-258, where the waits are.", where: "Riker's session, relayed by poe", when: "2026-11-28 19:56" };
  const criteria = {
    "LAND-232": [
      crit(1, true, "Each step shows its state: running, waiting or done"),
      crit(2, true, "A step's state changes without a reload"),
      crit(3, false, "A step's log opens under it", { dropped: { at: iso(90), by: "Riker@mbp-1", reason: "Same as AC 2 now the log is inline", moved_to: null } }),
      crit(4, true, "It reads well on a phone", { casper_gate: true, evidence: "Casper's Q-31", rulings: [{ act: "check", ref: "Q-31", words: "Yes, it reads well on mine", where: null, when: null, by: "Riker@mbp-1", at: iso(60) }] }),
      crit(5, true, "Steps in the order they ran"),
      crit(6, true, "A failed step says why"),
      crit(7, false, "Casper accepts what a step waits on", { casper_gate: true, dropped: { at: iso(30), by: "Riker@mbp-1", reason: "Casper moved it to LAND-258", moved_to: "LAND-258 ac #3" }, rulings: [{ act: "move", ref: null, ...words, by: "Riker@mbp-1", at: iso(30) }] }),
      { ...crit(1, false, "Landed on main"), section: "dod" },
    ],
    "LAND-258": [crit(1, true, "A step's wait names what it waits on"), crit(2, false, "Since when, in the step's own time"), crit(3, false, "Casper accepts what a step waits on", { casper_gate: true, moved_from: "LAND-232 ac #7" })],
  };
  const answer = (op) => {
    switch (op.op) {
      case "projects": return { projects };
      case "overview": return { projects: projects.map((p) => ({ project: p, release: null, release_number: null, open: [], next_ready: null, waits_on_you: null, backlog: counts(0, 0), no_release: counts(0, 0) })) };
      case "list": return op.of === "releases" ? { releases, total: 1, cursor: null } : { items: op.of === "features" ? features : [], total: op.of === "features" ? features.length : 0, cursor: null };
      case "get": {
        const it = features.find((x) => x.ref === op.ref);
        return { item: { ...it, description: null, notes: null, plan: null, aliases: [], deps: [], criteria: criteria[op.ref], sessions: [] }, history: [] };
      }
      case "waits": return { waits: [], answered: [] };
      case "status": return { at: new Date(now).toISOString(), since: iso(60), projects: [] };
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
// [name, hash]
const all = [
  ["criteria-moved-from", "feature/helix/LAND-232"],
  ["criteria-moved-to", "feature/helix/LAND-258"],
];

await mkdir(out, { recursive: true });
const browser = await chromium.launch();
try {
  for (const [name, hash] of all) {
    for (const [w, [width, height]] of Object.entries(widths)) {
      const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2 });
      await page.addInitScript(fakeBroker);
      await page.goto(`${base}#${hash}`);
      await page.waitForSelector(".crit-list li");
      await page.waitForTimeout(800);
      await page.screenshot({ path: join(out, `${name}-${w}.png`), fullPage: true });
      // The page redraws as reads come in, so the card by its box, not as an element.
      const box = await page.evaluate(() => { const r = document.querySelector(".crit-list").getBoundingClientRect(); return { x: r.x + scrollX, y: r.y + scrollY, width: r.width, height: r.height }; });
      await page.screenshot({ path: join(out, `${name}-card-${w}.png`), fullPage: true, clip: box });
      await page.close();
    }
  }
} finally {
  await browser.close();
  server.close();
}
