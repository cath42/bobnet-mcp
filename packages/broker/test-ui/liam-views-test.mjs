// BOB-344 (architecture/bob344/ruling.md §1.7 item 5): the data model's tabs on the library page, in a real Chromium,
// against a fake broker in the page, with the vendored ERD viewer, at 1280 by mouse and 390 by touch:
//   - All tables, then a tab per DiagramView (the sample's catalogue and lending), from the viewer's ready;
//   - the Lending tab is its own address and draws its 6 tables; Back goes to All tables' 9;
//   - an address naming a view the file doesn't have draws all tables, and the address is put back on …/data;
//   - an empty view is a plain card with its line.
// The page and the viewer are served with the Worker's own content policies (src/csp.ts). test-ui/viewers.test.ts
// runs it in the broker's suite.
//   node test-ui/liam-views-test.mjs [shots dir]   (from packages/broker; BOB-344's shots: test-ui/shots/BOB-344)
import assert from "node:assert/strict";
import { mkdirSync, readdirSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, extname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { checkLibrary, LIBRARY_STANDARD } from "@bobnet/protocol";
import { cspFor, viewerPath } from "../src/csp.ts";

const here = dirname(fileURLToPath(import.meta.url));
const pub = join(here, "../public");
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };
const viewers = JSON.parse(readFileSync(join(pub, "vendor/viewers.json"), "utf8"));
const SAMPLE = join(here, "../../../architecture/spikes/bob212/sample");
const walk = (d) => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : [join(d, n)]));
const DBML = "library/data-model.dbml";
const sample = readFileSync(join(SAMPLE, DBML), "utf8");
const KEY = "toolshed";

/** The sample's library with `dbml` as its data model, as the Board keeps it (0017 §4). */
function libraryOf(dbml) {
  const files = walk(join(SAMPLE, "library")).map((f) => ({ path: relative(SAMPLE, f), text: readFileSync(f, "utf8") }))
    .map((f) => (f.path === DBML ? { ...f, text: dbml } : f));
  const checked = checkLibrary(files.map((f) => ({ ...f, bytes: Buffer.byteLength(f.text) })));
  const commit = "1c83f2b".padEnd(40, "0");
  return {
    files,
    library: {
      project: KEY, ref: "origin/main", commit, committed_at: "2026-12-06T21:34:00Z", checked_at: new Date().toISOString(), laptop: "mbp-1", github: "https://github.com/cath42/toolshed",
      index: { standard: 1, files: checked.files.map((f, i) => ({ ...f, blob: String(i).padStart(40, "0"), changed: { sha: "1c83f2b", date: "2026-12-06T21:34:00Z" } })) },
      problems: checked.problems,
    },
  };
}

/** Runs in the page: a broker that answers the dashboard and the library's reads from memory. */
function fakeBroker([lib, standard]) {
  const now = Date.now();
  const projects = [{ key: "toolshed", name: "Toolshed", prefix: "TS", draft_prefix: null, lead: "Otto@mbp-1", po: "Wren@mbp-1", repos: ["cath42/toolshed"],
    library: { commit: lib.library.commit, committed_at: lib.library.committed_at, checked_at: lib.library.checked_at, written: true, title: "Toolshed", tagline: null, problems: 0 } }];
  const answer = (op) => {
    switch (op.op) {
      case "projects": return { projects };
      case "overview": return { projects: [] };
      case "waits": return { waits: [], answered: [] };
      case "status": return { at: new Date(now).toISOString(), since: new Date(now - 3_600_000).toISOString(), projects: [] };
      case "library": return { library: lib.library, standard, now: new Date().toISOString() };
      case "library_page": {
        const paths = lib.library.index.files.filter((f) => f.section === op.section && (!op.path || f.path === op.path)).map((f) => f.path);
        return { commit: lib.library.commit, files: lib.files.filter((f) => paths.includes(f.path)) };
      }
      case "list": return { items: [], total: 0, cursor: null, releases: [] };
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

function serve() {
  const server = createServer((req, res) => {
    const path = new URL(req.url, "http://x").pathname;
    const csp = cspFor(path, req.headers.host);
    try {
      const body = path === viewerPath("erd") ? readFileSync(join(pub, "vendor", viewers.erd.file)) : readFileSync(join(pub, path === "/" ? "index.html" : path));
      res.writeHead(200, { "content-type": path === viewerPath("erd") ? "text/html" : types[extname(path || ".html")] ?? "text/html", "content-security-policy": csp }).end(body);
    } catch {
      res.writeHead(404).end();
    }
  }).listen(0);
  return { url: () => `http://localhost:${server.address().port}/`, close: () => new Promise((r) => server.close(r)) };
}

export async function liamViewsTest(browser, shots) {
  if (shots) mkdirSync(shots, { recursive: true });
  const server = serve();
  const results = [];
  const page = async (width, dbml) => {
    const phone = width === 390;
    const p = await browser.newPage({ viewport: phone ? { width: 390, height: 844 } : width === 768 ? { width: 768, height: 1024 } : { width: 1280, height: 900 }, deviceScaleFactor: 2, hasTouch: phone || width === 768, isMobile: phone });
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("console", (m) => m.type() === "error" && !m.text().includes("fonts.googleapis.com") && errors.push(m.text()));
    await p.addInitScript(fakeBroker, [libraryOf(dbml), LIBRARY_STANDARD]);
    return { p, errors, phone };
  };
  const hash = (p) => p.evaluate(() => location.hash);
  const tabs = (p) => p.$$eval(".sec-head .dia-tabs:not([hidden]) a", (as) => as.map((a) => a.textContent));
  const current = (p) => p.textContent(".dia-tabs a[aria-current]");
  /** Waits for the frame to say it drew n tables, and for Liam to draw them. */
  const drawn = async (p, n) => {
    await p.waitForFunction((n) => document.querySelector(".vf-count")?.textContent === `${n} tables`, n, { timeout: 30_000 });
    const frame = p.frames().find((f) => f.url().includes("erd-viewer-"));
    await frame.waitForSelector(".react-flow__node-table", { timeout: 20_000 });
    await p.waitForTimeout(1500);
    return frame.locator(".react-flow__node-table").count();
  };
  try {
    for (const width of [1280, 768, 390]) {
      const { p, errors, phone } = await page(width, sample);
      await p.goto(`${server.url()}#project/${KEY}/library/data`);
      assert.equal(await drawn(p, 9), 9);
      assert.deepEqual(await tabs(p), ["All tables 9", "Catalogue 4", "Lending 6"]);
      assert.equal(await current(p), "All tables 9");
      if (shots) await p.screenshot({ path: join(shots, `all-tables-${width}.png`), fullPage: phone });
      // A tab is a link: a new address and a frame of its own, drawing only the view's tables.
      const lending = p.locator(".dia-tabs a", { hasText: "Lending" });
      if (phone || width === 768) await lending.tap(); else await lending.click();
      await p.waitForFunction(() => location.hash.endsWith("/data/lending"));
      assert.equal(await drawn(p, 6), 6);
      assert.equal(await current(p), "Lending 6");
      assert.deepEqual(await tabs(p), ["All tables 9", "Catalogue 4", "Lending 6"]);
      if (shots) await p.screenshot({ path: join(shots, `lending-${width}.png`), fullPage: phone });
      await p.goBack();
      assert.equal(await hash(p), `#project/${KEY}/library/data`);
      assert.equal(await drawn(p, 9), 9);
      assert.equal(await current(p), "All tables 9");
      // An old link to a view the file doesn't have: all tables, and the address says so, with no history entry.
      await p.evaluate((k) => { location.hash = `#project/${k}/library/data/orders`; }, KEY);
      await p.waitForFunction(() => location.hash.endsWith("/library/data") && document.querySelector(".vf-count")?.textContent === "9 tables", null, { timeout: 30_000 });
      assert.equal(await current(p), "All tables 9");
      assert.equal(await p.$(".vf-fail"), null);
      assert.deepEqual(errors, []);
      results.push({ width, tabs: await tabs(p) });
      await p.close();
    }
    // An empty view: its tab with 0, and a plain card with its line.
    for (const width of [1280, 390]) {
      const { p, errors } = await page(width, `${sample}\nDiagramView repairs {\n}\n`);
      await p.goto(`${server.url()}#project/${KEY}/library/data/repairs`);
      await p.waitForSelector(".vf-empty", { timeout: 30_000 });
      assert.equal((await p.textContent(".vf-empty")).replace(/\s+/g, " "), "Repairs has no tables.Its DiagramView: data-model.dbml line 137 ↗");
      assert.deepEqual(await tabs(p), ["All tables", "Catalogue 4", "Lending 6", "Repairs 0"]);
      assert.equal(await current(p), "Repairs 0");
      // On a phone the row scrolls sideways in itself: the page doesn't get wider.
      assert.deepEqual(await p.evaluate(() => [document.documentElement.scrollWidth, innerWidth]), [width, width]);
      assert.equal(await p.evaluate(() => [".sec-head", ".vf-empty"].every((s) => document.querySelector(s).getBoundingClientRect().right <= document.querySelector(".doc-page").getBoundingClientRect().right)), true);
      if (shots) await p.screenshot({ path: join(shots, `empty-view-${width}.png`) });
      assert.deepEqual(errors, []);
      results.push({ width, empty: "repairs" });
      await p.close();
    }
  } finally {
    await server.close();
  }
  return results;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { chromium } = await import("playwright-core");
  const browser = await chromium.launch();
  try {
    console.log(await liamViewsTest(browser, process.argv[2]));
  } finally {
    await browser.close();
  }
}
