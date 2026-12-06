// Screenshots of a feature's page with its own words (BOB-340): description, plan, Casper's words and deps, and a task
// opened, at phone and desktop widths, against a fake broker in the page.
//   node test-ui/shots-bob340.mjs   (from packages/broker; writes test-ui/shots/BOB-340/*.png)
import { mkdir, readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const here = dirname(fileURLToPath(import.meta.url));
const pub = join(here, "../public");
const out = join(here, "shots/BOB-340");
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

/** Runs in the page: a broker that answers the dashboard and the board's reads from memory. */
function fakeBroker() {
  const now = Date.now();
  const iso = (minAgo) => new Date(now - minAgo * 60_000).toISOString();
  const projects = [{ key: "helix", name: "Helix", prefix: "LAND", draft_prefix: null, lead: "Picard@mbp-1", po: "Troi@mbp-1", repos: ["example/helix"] }];
  const overviewRow = (p) => ({ project: p, release: null, release_number: null, open: [], next_ready: null, waits_on_you: null, backlog: { items: 0, bugs: 0, oldest: null } });
  const feat = (ref, status, title, over = {}) => ({ ref, kind: "feature", type: "increment", status, title, parent: null, release: "R3", ord: 1, labels: [], progress: { checked: 0, total: 3 }, tasks: { done: 0, total: 2 }, own: { checked: 0, total: 3 }, done_at: null, open_since: null, archived_at: null, ...over });
  const crit = (n, checked, text) => ({ section: "ac", n, text, evidence: null, state: checked ? "checked" : "open", checked_by: null, checked_at: null, casper_gate: false, dropped: null, moved_from: null, rulings: [] });
  const features = [feat("LAND-301", "Ready", "Import a bank statement as CSV"), feat("LAND-288", "Done", "Accounts and their balances", { done_at: iso(60 * 24 * 3) })];
  const tasks = [
    { ...feat("LAND-301.1", "Ready", "Parse the CSV and match each column"), kind: "task", parent: "LAND-301", tasks: null, progress: { checked: 0, total: 2 } },
    { ...feat("LAND-301.2", "Draft", "Show the rows before they are saved"), kind: "task", parent: "LAND-301", tasks: null, progress: { checked: 0, total: 1 } },
  ];
  const item = {
    ...features[0], aliases: [], sessions: [], archive_reason: null, parent_hint: null, bug_where: null, blocks_use: false, found_in: null, captured_by: "Troi@mbp-1", created_at: iso(600), updated_at: iso(60),
    description: "A user brings a month of transactions from their bank as a **CSV file** and sees them in Helix, matched to the right account.\n\nToday they type each one by hand; a month is about 120 rows. The bank's export is described in [the bank's guide](https://example.com/csv-guide).\n\n<script>alert('not run')</script>",
    plan: "1. Read the file in the browser; nothing leaves the device until the user saves.\n2. Match columns by their header (`Date`, `Amount`, `Text`), and ask when one is missing.\n3. Show the rows, with duplicates of rows already saved marked, then save them in one go.",
    notes: "Two banks so far: Danske Bank and Nordea. Their decimal separator is a comma.",
    casper_words: "I want to drop the bank's CSV in and see my month, without typing it.",
    deps: ["LAND-288", "LAND-290"],
    criteria: [crit(1, false, "A CSV of 120 rows imports in one step"), crit(2, false, "A row already saved is marked, not saved twice"), crit(3, false, "A missing column is asked for, by name")],
  };
  const taskItem = { ...tasks[0], aliases: [], sessions: [], deps: [], casper_words: null, notes: "Danske Bank quotes every field; Nordea doesn't.", plan: null,
    description: "Read the header row and map `Date`, `Amount` and `Text` to the transaction's fields. A header the parser doesn't know is shown to the user to map by hand.",
    criteria: [crit(1, false, "Both banks' files parse"), crit(2, false, "An unknown header is asked for")] };
  const answer = (op) => {
    switch (op.op) {
      case "projects": return { projects };
      case "overview": return { projects: projects.map(overviewRow) };
      case "waits": return { waits: [], answered: [] };
      case "status": return { at: new Date(now).toISOString(), since: iso(60), projects: [] };
      case "list":
        if (op.of === "releases") return { releases: [{ ref: "R3", title: "Bank import", goal: null, status: "open", ord: 1, spec_url: null, closed_at: null, closed_by: null, features: { done: 1, total: 2 }, backlog: null }], total: 1, cursor: null };
        if (op.of === "tasks") return { items: tasks, total: 2, cursor: null };
        return { items: op.of === "features" ? features : [], total: op.of === "features" ? 2 : 0, cursor: null };
      case "get": return op.ref === "LAND-301.1" ? { item: taskItem } : { item, history: [] };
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

const widths = { 390: [390, 844], 1280: [1280, 900] };

await mkdir(out, { recursive: true });
const browser = await chromium.launch();
try {
  for (const [w, [width, height]] of Object.entries(widths)) {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2 });
    await page.addInitScript(fakeBroker);
    await page.goto(`${base}#feature/helix/LAND-301`);
    await page.waitForSelector("#feature-details");
    await page.waitForTimeout(800);
    await page.addStyleTag({ content: "header { position: static !important; } #toast { display: none !important; }" });
    await page.screenshot({ path: join(out, `feature-details-${w}.png`), fullPage: true });
    await page.locator("li.t-row button.tt").first().click();
    await page.waitForSelector(".t-more .crit-list");
    await page.waitForTimeout(500);
    await page.locator(".t-more").first().scrollIntoViewIfNeeded();
    await page.screenshot({ path: join(out, `task-opened-${w}.png`), fullPage: true });
    await page.close();
  }
} finally {
  await browser.close();
  server.close();
}
