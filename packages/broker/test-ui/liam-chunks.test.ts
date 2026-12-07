// @vitest-environment node
// BOB-341 (fixes BOB-320): the chunker the ERD viewer's parser runs on (tools/vendor/liam-chunks.js, packed by
// build.mjs in place of Liam's 500-line one). pg_query breaks once one input reaches about 64 KiB (65,400 bytes
// measured); no chunk may pass CHUNK_BYTES, half that, whatever the layout. The parse itself, in the viewer, is in
// liam-big-test.mjs (viewers.test.ts).
import { describe, expect, it } from "vitest";
// @ts-expect-error: plain JS outside the workspace, packed into the viewer.
import { CHUNK_BYTES, chunks, processSQLInChunks, shorten, statements } from "../../../tools/vendor/liam-chunks.js";

type Chunk = { text: string; offset: number; line: number; first: number; count: number; bytes: number; cut?: true; tooBig?: number };
const bytes = (s: string) => Buffer.byteLength(s);
const HANGS = 65_400;

/** Every chunk under the budget, each a run of whole statements in order: together the input again, unless cut. */
function check(sql: string, lines = 500) {
  const cs = chunks(sql, lines) as Chunk[];
  for (const c of cs) expect(bytes(c.text)).toBe(c.bytes);
  expect(Math.max(...cs.map((c) => c.bytes))).toBeLessThanOrEqual(CHUNK_BYTES);
  if (!cs.some((c) => c.cut)) expect(cs.map((c) => c.text).join("")).toBe(sql);
  for (const c of cs) expect(sql.slice(c.offset).startsWith(c.cut ? c.text.slice(0, 20) : c.text)).toBe(true);
  return cs;
}
const comment = (t: string, c: string, note: string) => `COMMENT ON COLUMN "${t}"."${c}" IS '${note.replace(/'/g, "''")}';\n\n`;

describe("the ERD parser's chunks (BOB-341, BOB-320)", () => {
  it("keeps the budget at half of what breaks pg_query", () => {
    expect(CHUNK_BYTES).toBe(32 * 1024);
    expect(CHUNK_BYTES * 2).toBeLessThan(HANGS + 200);
  });

  it("cuts only between statements: not in a string, a quoted name, a comment or a dollar quote", () => {
    const sql = [
      `CREATE TABLE "a;b" ("x;" text);\n`,
      `COMMENT ON TABLE "a;b" IS 'it''s; -- not a comment /* nor this */ $$ nor a quote';\n`,
      `COMMENT ON COLUMN "a;b"."x;" IS E'a \\' quote; and on\nmore lines;\n';\n`,
      `-- a comment; with a semicolon\n/* a block; /* nested; */ still; */\n`,
      `CREATE FUNCTION f() RETURNS int AS $body$ SELECT 1; $body$ LANGUAGE sql;\n`,
      `SELECT $1, foo$bar FROM t;\n`,
      `CREATE TABLE "z" ("n" int)`,
    ].join("");
    const st = statements(sql) as Array<{ start: number; end: number }>;
    expect(st.map((s) => sql.slice(s.start, s.end).split("\n")[0])).toEqual([
      `CREATE TABLE "a;b" ("x;" text);`,
      `COMMENT ON TABLE "a;b" IS 'it''s; -- not a comment /* nor this */ $$ nor a quote';`,
      `COMMENT ON COLUMN "a;b"."x;" IS E'a \\' quote; and on`,
      `-- a comment; with a semicolon`,
      `SELECT $1, foo$bar FROM t;`,
      `CREATE TABLE "z" ("n" int)`,
    ]);
    expect(st.map((s) => sql.slice(s.start, s.end)).join("")).toBe(sql);
  });

  it("one huge chunk's worth of long notes: 600 lines of 1.2 KB notes, which Liam cut into 500-line chunks of 300 KB", () => {
    const sql = `CREATE TABLE "T" (${Array.from({ length: 300 }, (_, i) => `"c${i}" text`).join(", ")});\n\n`
      + Array.from({ length: 300 }, (_, i) => comment("T", `c${i}`, `Note ${i}: it's long; ${"x".repeat(1200)}`)).join("");
    let window = 0;
    const lines = sql.split("\n");
    for (let k = 0; k + 500 <= lines.length; k++) window = Math.max(window, bytes(lines.slice(k, k + 500).join("\n")));
    expect(window).toBeGreaterThan(4 * HANGS);
    const cs = check(sql);
    expect(cs.length).toBeGreaterThanOrEqual(Math.ceil(bytes(sql) / CHUNK_BYTES));
  });

  it("few line breaks: the whole model on one line", () => {
    const sql = Array.from({ length: 400 }, (_, i) => `CREATE TABLE "t${i}" ("id" bigint PRIMARY KEY, "note" text); COMMENT ON TABLE "t${i}" IS '${"y".repeat(600)}'; `).join("");
    expect(sql.includes("\n")).toBe(false);
    check(sql);
  });

  it("many lines: short statements, cut at Liam's 500 lines too", () => {
    const sql = Array.from({ length: 3000 }, (_, i) => `CREATE INDEX "i${i}" ON "t" (\n  "c${i}"\n);\n`).join("");
    const cs = check(sql);
    for (const c of cs) expect(c.text.split("\n").length - 1).toBeLessThanOrEqual(500);
  });

  it("multi-line notes of multibyte text: the budget is UTF-8 bytes, not characters", () => {
    const note = Array.from({ length: 6 }, (_, i) => `Linje ${i}: ærø – ünïcödé ✓ 🛢 `.repeat(20)).join("\n");
    const sql = Array.from({ length: 200 }, (_, i) => comment("T", `c${i}`, note)).join("");
    expect(bytes(sql)).toBeGreaterThan(sql.length * 1.3);
    check(sql);
  });

  it("a note longer than the budget alone is shortened in its own chunk, and says it was", () => {
    const big = comment("T", "huge", `Start. ${"æ".repeat(60_000)} it''s the end`);
    const sql = `CREATE TABLE "T" ("huge" text);\n` + big + `CREATE TABLE "U" ("id" int);\n`;
    const cs = check(sql);
    const cut = cs.find((c) => c.cut)!;
    expect(cut.count).toBe(1);
    expect(cut.text).toMatch(/^COMMENT ON COLUMN "T"\."huge" IS 'Start\. æ+ … \(cut: too long for the viewer\)';\n\n$/);
    expect(cs.at(-1)!.text).toBe(`CREATE TABLE "U" ("id" int);\n`);
    // A quote pair never split: the literal still ends where it should.
    expect(shorten(`X '${"a''".repeat(20_000)}';`, [[2, 2 + 60_002]], 1000)).toMatch(/^X '(a'')*a?(?:'')? … \(cut: too long for the viewer\)';$/);
  });

  it("says plainly, before pg_query sees it, a statement it can neither read nor shorten", async () => {
    const wide = `CREATE TABLE "WIDE" (${Array.from({ length: 2500 }, (_, i) => `"column_${i}" bigint`).join(", ")});\n`;
    const seen: string[] = [];
    const errors = await processSQLInChunks(`CREATE TABLE "a" ("id" int);\n${wide}`, 500, async (chunk: string) => (seen.push(chunk), [null, null, []]));
    expect(seen).toEqual([`CREATE TABLE "a" ("id" int);\n`]);
    expect(errors.map((e: Error) => e.message)).toEqual([expect.stringMatching(/^The model's parser failed: one statement is \d+ KB, more than the 32 KB it can read at once, and has no long text to shorten \(line 2 of the converted model, at CREATE TABLE "WIDE" \("column_0" bigint, [^)]*\)$/)]);
  });

  it("hands Liam's callback each chunk at its offset, tells progress before each, and passes on a failure where it was", async () => {
    const sql = Array.from({ length: 100 }, (_, i) => comment("T", `c${i}`, "z".repeat(1000))).join("");
    const calls: Array<[string, number]> = [], progress: unknown[] = [];
    const { hooks } = await import("../../../tools/vendor/liam-chunks.js" as string);
    hooks.progress = (p: unknown) => progress.push(p);
    try {
      expect(await processSQLInChunks(sql, 500, async (c: string, at: number) => (calls.push([c, at]), [null, null, []]))).toEqual([]);
      for (const [c, at] of calls) expect(sql.slice(at, at + c.length)).toBe(c);
      expect(calls.map(([c]) => c).join("")).toBe(sql);
      expect(progress.at(-1)).toEqual({ read: 100, of: 100, at: "", bytes: 0 });
      expect(progress.length).toBe(calls.length + 1);
      const errors = await processSQLInChunks(sql, 500, async (_c: string, at: number) => (at > 0 ? [null, null, [new Error("Ma[F[c]] is not a function")]] : [null, null, []]));
      expect(errors.map((e: Error) => e.message)).toEqual([expect.stringMatching(/^The model's parser failed: Ma\[F\[c\]\] is not a function \(line \d+ of the converted model, at COMMENT ON COLUMN "T"\."c\d+" IS 'z+/)]);
    } finally {
      hooks.progress = null;
    }
  });
});
