// Screenshots of a laptop's load and run slot on the Laptops card (BOB-295, design/BOB-190/b7-laptops-load.md) at
// phone and desktop widths, against a fake broker in the page: the cards with the fields (a free slot, a held one with
// its holder, a stale one) and the same laptops from supervisors that don't send them (the cards as before).
//   node test-ui/shots-bob295.mjs   (from packages/broker; writes design/BOB-190/shots-b7/*.png)
import { mkdir, readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const here = dirname(fileURLToPath(import.meta.url));
const pub = join(here, "../public");
const out = join(here, "../../../design/BOB-190/shots-b7");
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

/** Runs in the page: a broker that answers the dashboard and the board's reads from memory, with the laptops of `scene`. */
function fakeBroker(scene) {
  const now = Date.now();
  const iso = (minAgo) => new Date(now - minAgo * 60_000).toISOString();
  const projects = [{ key: "bobnet", name: "BobNet", prefix: "BOB", draft_prefix: null, lead: "Mario@mbp-1", po: "Peach@mbp-1", repos: [] }];
  const overviewRow = (p) => ({ project: p, release: null, release_number: null, open: [], next_ready: null, waits_on_you: null, backlog: { items: 0, bugs: 0, oldest: null } });
  const answer = (op) => {
    switch (op.op) {
      case "projects": return { projects };
      case "overview": return { projects: projects.map(overviewRow) };
      case "waits": return { waits: [], answered: [] };
      case "status": return { at: new Date(now).toISOString(), since: iso(60), projects: [] };
      default: return { ref: null, seq: 1 };
    }
  };
  const cleanup = { at: iso(60 * 5), trigger: "schedule", freed_bytes: 2_400_000_000, projects: [{ project: "bobnet", freed_bytes: 2_400_000_000, steps: [] }], steps: [], skipped: null };
  const snapshot = (sup, fields) => ({ supervisor: { started_at: iso(60 * 52), concurrency: 4, active: 2, queued: 0, ...sup, ...(scene === "with" ? fields : {}) }, workers: [], pending: [], usage: [], cleanup, board_outbox: { count: 0, oldest_at: null, code: null } });
  const laptops = [
    { laptop: "mbp-1", at: iso(0), snapshot: snapshot({}, { platform: "darwin", cpus: 10, load_per_core: 0.21, slots: { size: 1, busy: 0, queued: 0, holders: [] } }) },
    { laptop: "ubu1", at: iso(0), snapshot: snapshot({ started_at: iso(60 * 50), active: 1 }, { platform: "linux", cpus: 16, load_per_core: 0.84, slots: { size: 1, busy: 1, queued: 2, holders: [{ label: "land bobnet for Toad@mbp-1", since: iso(3) }] } }) },
    { laptop: "ubu2", at: iso(12), snapshot: snapshot({ active: 0 }, { platform: "linux", cpus: 128, load_per_core: 12, slots: { size: 1, busy: 1, queued: 0, holders: [{ label: "land helix for Picard@ubu2", since: iso(20) }] } }) },
  ];
  const dashboard = { now: new Date(now).toISOString(), peers: [], laptops, boards: [], updates: [], traffic: [] };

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
// [name, scene, hash, selector to wait for, element to shoot (null: the viewport)]
const all = [
  ["laptops-load", "with", "laptops", "#laptops .load .holder", "section:has(#laptops)"],
  ["laptops-without", "without", "laptops", "#laptops .card", "section:has(#laptops)"],
];

await mkdir(out, { recursive: true });
const browser = await chromium.launch();
try {
  for (const [name, scene, hash, ready, element] of all) {
    for (const [w, [width, height]] of Object.entries(widths)) {
      const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2 });
      await page.addInitScript(fakeBroker, scene);
      await page.goto(`${base}#${hash}`);
      await page.waitForSelector(ready);
      await page.waitForTimeout(1000);
      const path = join(out, `${name}-${w}.png`);
      if (element) {
        // The page re-renders as the board answers: shoot the element's box on the whole page, not the node.
        await page.addStyleTag({ content: "header { position: static !important; } #toast { display: none !important; }" });
        await page.evaluate(() => window.scrollTo(0, 0));
        const box = await page.locator(element).boundingBox();
        await page.screenshot({ path, fullPage: true, clip: { x: 0, y: box.y - 8, width, height: box.height + 16 } });
      } else await page.screenshot({ path });
      await page.close();
    }
  }
} finally {
  await browser.close();
  server.close();
}
