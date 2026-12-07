// Screenshots of the library's data model page with helix's model at 8.0.0's size in the vendored ERD viewer (BOB-341),
// at phone and desktop widths, against a fake broker in the page: drawn; the parser failing on a table too wide to read
// at once; and the parser stalled (a stand-in viewer that says how far it read, then nothing more for 15 seconds).
// The page and the viewer are served with the Worker's own content policies (src/csp.ts).
//   node test-ui/shots-bob341.mjs   (from packages/broker; writes test-ui/shots/BOB-341/*.png)
import { mkdir, readFile } from "node:fs/promises";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, extname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { checkLibrary, LIBRARY_STANDARD } from "@bobnet/protocol";
import { cspFor, viewerPath } from "../src/csp.ts";
import { grow8 } from "./fixtures/viewers/grow-model.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const pub = join(here, "../public");
const out = join(here, "shots/BOB-341");
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };
const viewers = JSON.parse(readFileSync(join(pub, "vendor/viewers.json"), "utf8"));
const SAMPLE = join(here, "../../../architecture/spikes/bob212/sample");
const walk = (d) => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : [join(d, n)]));
const DBML = "library/data-model.dbml";
const v8 = grow8(readFileSync(join(here, "fixtures/viewers/helix-7.8.0.dbml"), "utf8"));
const wide = `${v8}\nTable "WIDE" {\n${Array.from({ length: 2500 }, (_, i) => `  "column_${i}" bigint`).join("\n")}\n}\n`;

/** The sample's library with `dbml` as its data model, as the Board keeps it (0017 §4). */
function libraryOf(dbml) {
  const files = walk(join(SAMPLE, "library")).map((f) => ({ path: relative(SAMPLE, f), text: readFileSync(f, "utf8") }))
    .map((f) => (f.path === DBML ? { ...f, text: dbml } : f));
  const checked = checkLibrary(files.map((f) => ({ ...f, bytes: Buffer.byteLength(f.text) })));
  const commit = "5b7bbe2a0".padEnd(40, "0");
  return {
    files,
    library: {
      project: "helix", ref: "origin/main", commit, committed_at: "2026-12-06T21:34:00Z", checked_at: new Date().toISOString(), laptop: "mbp-1", github: "https://github.com/example/helix",
      index: { standard: 1, files: checked.files.map((f, i) => ({ ...f, blob: String(i).padStart(40, "0"), changed: { sha: "5b7bbe2", date: "2026-12-06T21:34:00Z" } })) },
      problems: checked.problems,
    },
  };
}

// A viewer that says hello, reads two chunks, then nothing: as a parser that stalls looks to the page.
const STALL = `<!doctype html><script>parent.postMessage({t:"hello"},"*");addEventListener("message",e=>{if(e.data?.t!=="files")return;
parent.postMessage({t:"progress",read:0,of:1206,at:'CREATE TABLE "COMPANY" ('},"*");
setTimeout(()=>parent.postMessage({t:"progress",read:604,of:1206,at:'COMMENT ON COLUMN "LEASE"."lease_status" IS \\'Vocabulary lease_status.'},"*"),300)});</script>`;

let stall = false;
const server = createServer(async (req, res) => {
  const path = new URL(req.url, "http://x").pathname;
  const csp = cspFor(path, req.headers.host);
  try {
    if (path === viewerPath("erd")) {
      if (stall) return res.writeHead(200, { "content-type": "text/html" }).end(STALL);
      return res.writeHead(200, { "content-type": "text/html", "content-security-policy": csp }).end(await readFile(join(pub, "vendor", viewers.erd.file)));
    }
    const body = await readFile(join(pub, path === "/" ? "index.html" : path));
    res.writeHead(200, { "content-type": types[extname(path || ".html")] ?? "text/html", "content-security-policy": csp }).end(body);
  } catch {
    res.writeHead(404).end();
  }
}).listen(0);
const base = `http://localhost:${server.address().port}/`;

/** Runs in the page: a broker that answers the dashboard and the library's reads from memory. */
function fakeBroker([lib, standard]) {
  const now = Date.now();
  const projects = [{ key: "helix", name: "Helix", prefix: "LAND", draft_prefix: null, lead: "Picard@mbp-1", po: "Troi@mbp-1", repos: ["example/helix"],
    library: { commit: lib.library.commit, committed_at: lib.library.committed_at, checked_at: lib.library.checked_at, written: true, title: "Helix", tagline: null, problems: 0 } }];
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

const widths = { 390: [390, 844], 1280: [1280, 900] };
const shots = [];

await mkdir(out, { recursive: true });
const browser = await chromium.launch();
try {
  for (const [name, dbml, isStall] of [["drawn", v8, false], ["parser-failed", wide, false], ["parser-stalled", v8, true]]) {
    stall = isStall;
    const lib = libraryOf(dbml);
    for (const [w, [width, height]] of Object.entries(widths)) {
      const phone = width === 390;
      const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2, hasTouch: phone, isMobile: phone });
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      page.on("console", (m) => m.type() === "error" && !m.text().includes("fonts.googleapis.com") && errors.push(m.text()));
      await page.addInitScript(fakeBroker, [lib, LIBRARY_STANDARD]);
      const t0 = Date.now();
      await page.goto(`${base}#project/helix/library/data`);
      if (name === "drawn") {
        await page.waitForFunction(() => /\d+ tables/.test(document.querySelector(".vf-count")?.textContent ?? ""), null, { timeout: 30_000 });
        const frame = page.frames().find((f) => f.url().includes("erd-viewer-"));
        await frame.waitForSelector(".react-flow__node-table", { timeout: 20_000 });
        await page.waitForTimeout(2000);
        shots.push({ name, w, count: await page.textContent(".vf-count"), tables: await frame.locator(".react-flow__node-table").count(), ms: Date.now() - t0 });
      } else {
        await page.waitForSelector(".vf-fail", { timeout: 25_000 });
        shots.push({ name, w, says: (await page.textContent(".vf-fail p")).slice(0, 140), ms: Date.now() - t0 });
      }
      await page.screenshot({ path: join(out, `${name}-${w}.png`), fullPage: name !== "drawn" });
      if (name === "drawn") {
        // Full screen: the frame fills the screen, as a reader on a phone would look at 70 tables.
        await page.click(".vf-full-b");
        await page.waitForTimeout(1500);
        await page.screenshot({ path: join(out, `drawn-full-screen-${w}.png`) });
      }
      if (errors.length) shots.push({ name, w, errors: errors.join(" | ").slice(0, 300) });
      await page.close();
    }
  }
  console.table(shots);
} finally {
  await browser.close();
  server.close();
}
