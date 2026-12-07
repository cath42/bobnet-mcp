// BOB-341 (fixes BOB-320): the vendored ERD viewer on models the size of helix's, in Chromium, as the library page
// frames it. pg_query (in Liam's parser) breaks once one input reaches about 64 KiB; Liam's own 500-line chunks
// reached it on helix's model, and the viewer stalled. The viewer's chunks (tools/vendor/liam-chunks.js) never pass
// 32 KiB. Each model below parses in the frame within LIMIT_MS, with no errors, its biggest chunk at most 32 KiB:
//   - BOB-320's reproducer: helix's library/data-model.dbml at 42993834, which stalled the viewer for good;
//   - 8.0.0's size, grown from helix's 7.8.0 file to Bill's sizing (fixtures/viewers/grow-model.mjs), and twice it;
//   - adversarial: one table's 300 columns each with a 1.2 KB note (four of the old hang in one 500-line window), and
//     multi-line notes of multibyte text, and a note of 120 KB, cut to fit (liam-chunks.test.ts checks the cut);
//   - a table too wide to read at once fails, saying so: "The model's parser failed: …".
// Then the 8.0.0 model drawn at 1280 by mouse and 390 by touch. test-ui/viewers.test.ts runs it in the broker's suite.
//   node test-ui/liam-big-test.mjs [shots dir]   (from packages/broker)
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { open, serveViewer } from "./viewer-server.mjs";
import { double, grow8 } from "./fixtures/viewers/grow-model.mjs";

/** The most one model may take to parse in the frame; each takes about a second on a laptop. */
export const LIMIT_MS = 10_000;
const CHUNK_BYTES = 32 * 1024;
const PATH = "library/data-model.dbml";
const fixtures = new URL("./fixtures/viewers/", import.meta.url).pathname;
const helix = (name) => readFileSync(join(fixtures, name), "utf8");
const files = (t) => ({ t: "files", kind: "erd", files: [{ path: PATH, text: t }] });

const note = (s) => s.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
const table = (name, cols, colNote, tableNote) =>
  `Table "${name}" {\n  "id" bigint [pk]\n${Array.from({ length: cols }, (_, i) => `  "c${i}" text${colNote ? ` [note: '${note(colNote(i))}']` : ""}`).join("\n")}\n${tableNote ? `  Note: '''\n${tableNote}\n  '''\n` : ""}}\n`;

/** The models: [name, DBML, tables it has]. */
export function models() {
  const v8 = grow8(helix("helix-7.8.0.dbml"));
  return [
    ["BOB-320's reproducer (helix 42993834)", helix("helix-42993834.dbml"), 56],
    ["8.0.0's size", v8, 70],
    ["twice 8.0.0's size", double(v8), 140],
    ["one chunk's worth of long notes", table("T", 300, (i) => `Note ${i}: it's long; ${"x".repeat(1200)}`) + table("U", 3), 2],
    ["multi-line multibyte notes", Array.from({ length: 40 }, (_, k) => table(`M${k}`, 8, (i) => `Kolonne ${i}: ærø – ✓ 🛢 `.repeat(30),
      Array.from({ length: 6 }, (_, i) => `    Linje ${i}: ærø – ünïcödé ✓ 🛢 ${"ø".repeat(200)}`).join("\n"))).join(""), 40],
    ["a 120 KB note", table("BIG", 2, null, `    ${"Long. ".repeat(20_000)}`) + table("AFTER", 2), 2],
  ];
}

/** Parses `text` in the frame as the page's files do, and the chunks the parser was handed. */
const parseIn = (frame, text) => frame.evaluate(async (t) => {
  const sizes = [];
  const t0 = performance.now();
  const r = await window.dbmlToLiam(t, (p) => p.bytes && sizes.push(p.bytes));
  return { ms: Math.round(performance.now() - t0), errors: r.errors, tables: r.schema ? Object.keys(r.schema.tables).length : 0,
    chunks: sizes.length, max: Math.max(0, ...sizes) };
}, text);

export async function liamBigTest(browser, shots) {
  const results = [];
  const all = models();
  const v8 = all[1][1];
  const server = serveViewer("erd", files(v8));
  try {
    // 8.0.0 drawn, as the page frames it: ready with 70 tables, and Liam draws 70.
    for (const width of [1280, 390]) {
      const t0 = Date.now();
      const v = await open(browser, server, width);
      const ready = (await v.msgs()).find((m) => m.t === "ready");
      assert.deepEqual({ ...ready, views: ready.views.length }, { t: "ready", errors: [], tables: 70, views: 10 });
      const progress = (await v.msgs()).filter((m) => m.t === "progress");
      assert.equal(progress.length >= 2, true, "the frame says how far the parser has read");
      assert.deepEqual(progress.at(-1), { t: "progress", read: progress.at(-1).of, of: progress.at(-1).of, at: "" });
      await v.frame.waitForSelector(".react-flow__node-table", { timeout: 20000 });
      await v.page.waitForTimeout(2000);
      // Liam's own group for the tables with no relations is a node too.
      assert.equal(await v.frame.locator(".react-flow__node-table").count(), 70);
      if (shots) await v.page.screenshot({ path: join(shots, `erd-8.0.0-${width}.png`) });
      results.push({ drawn: "8.0.0", width, ms: Date.now() - t0 });
      if (width === 390) await v.page.close();
      else {
        for (const [name, text, tables] of all) {
          const r = await parseIn(v.frame, text);
          assert.deepEqual(r.errors, [], `${name}: ${JSON.stringify(r.errors)}`);
          assert.equal(r.tables, tables, name);
          assert.equal(r.max <= CHUNK_BYTES, true, `${name}: a chunk of ${r.max} bytes`);
          assert.equal(r.ms < LIMIT_MS, true, `${name}: ${r.ms} ms`);
          results.push({ model: name, kb: Math.round(Buffer.byteLength(text) / 1024), ms: r.ms, chunks: r.chunks, maxChunk: r.max });
        }
        // Wider than the parser can take, with nothing to shorten: it fails, and says so.
        const wide = await v.frame.evaluate((t) => window.dbmlToLiam(t), table("WIDE", 2500));
        assert.equal(wide.schema, null);
        assert.match(wide.errors[0].message, /^The model's parser failed: one statement is \d+ KB, more than the 32 KB it can read at once/);
        results.push({ wide: wide.errors[0].message.slice(0, 120) });
        // BOB-344: a view's tab parses only its tables: 8.0.0's widest, Land_and_ownership, 9 tables and 16 refs.
        const t1 = Date.now();
        const land = await v.frame.evaluate((t) => window.dbmlToLiam(t, null, "Land_and_ownership"), v8);
        assert.deepEqual([land.errors, Object.keys(land.schema.tables).length], [[], 9]);
        assert.equal(Date.now() - t1 < LIMIT_MS, true);
        results.push({ view: "Land_and_ownership", tables: 9, ms: Date.now() - t1 });
        await v.page.close();
      }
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
    console.table(await liamBigTest(browser, process.argv[2]));
  } finally {
    await browser.close();
  }
}
