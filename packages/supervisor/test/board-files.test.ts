import { BoardExportV1 } from "@bobnet/protocol";
import { describe, expect, it } from "vitest";
import { FILE_BYTES, joinBoard, splitBoard } from "../src/board-files.ts";
import { AWKWARD, event, fullBoard, project } from "./board-sample.ts";

// The board's backup as files and their list (BOB-384): out and back, whole or refused.

type Split = ReturnType<typeof splitBoard>;
/** The list as it is read back from board.json, and its files as bytes. */
const stored = ({ list, files }: Split) => ({ list: JSON.parse(JSON.stringify(list, null, 2)) as unknown, files: new Map(files.map((f) => [f.file, Buffer.from(f.text)])) });
const back = ({ list, files }: ReturnType<typeof stored>) => joinBoard(list, (file) => files.get(file) ?? null).document;
/** To the byte; not toBe on the text, which would print megabytes. */
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** A board of one project with this many events, each about `size` bytes. */
const withEvents = (count: number, size: number, text = "x") => ({ ...fullBoard(), projects: [project("demo", "DEMO", { events: Array.from({ length: count }, (_, i) => event(i + 1, text.repeat(size))) })] });

describe("a board's document as files", () => {
  it("comes back the same, with every table filled and text that a careless cut would break", () => {
    const doc = fullBoard();
    expect(BoardExportV1.safeParse(doc).error).toBeUndefined();
    const split = splitBoard(doc);
    // Every table there is, by the schema: one added to it later must be filled here too.
    const rows = (o: Record<string, unknown>) => Object.keys(o).filter((k) => !["format", "version", "exported_at", "source", "last_event_seq", "projects", "key", "name", "prefix", "draft_prefix", "lead", "po", "repos", "next", "created_at"].includes(k));
    expect(split.files.map((f) => f.file).sort()).toEqual(
      [...rows(BoardExportV1.shape).map((t) => `board/_all/${t}-0001.jsonl`), ...rows(BoardExportV1.shape.projects.element.shape).map((t) => `board/demo/${t}-0001.jsonl`)].sort(),
    );
    expect(JSON.stringify(doc)).toContain(JSON.stringify(AWKWARD));
    expect(same(back(stored(split)), doc)).toBe(true);
  });

  it("keeps everything that isn't rows in the list, in its place, and one row on each line", () => {
    const { list, files } = splitBoard(fullBoard());
    const [demo, empty] = list.document.projects as Array<Record<string, unknown>>;
    expect(list).toMatchObject({ format: "bobnet-board-files", version: 1, document: { format: "bobnet-board", version: 1, last_event_seq: 3 } });
    expect(demo).toMatchObject({ key: "demo", repos: ["demo"], next: { item: 3 }, events: { files: [{ file: "board/demo/events-0001.jsonl", sha256: expect.stringMatching(/^[0-9a-f]{64}$/) }] } });
    expect(empty).toEqual(project("empty", "EMP"));
    expect(files.find((f) => f.file === "board/demo/events-0001.jsonl")!.text).toBe(`${JSON.stringify(event(2, AWKWARD))}\n${JSON.stringify(event(3))}\n`);
  });

  it("puts a table this release doesn't know in files too", () => {
    const doc = fullBoard();
    Object.assign(doc.projects[0]!, { later: [{ a: 1 }, { a: 2 }] });
    const split = splitBoard(doc);
    expect(split.files.map((f) => f.file)).toContain("board/demo/later-0001.jsonl");
    expect(same(back(stored(split)), doc)).toBe(true);
  });

  it("ends a file after the row that takes it to 4,000,000 bytes, counted in bytes", () => {
    // Three bytes a character: a count of characters would make files three times too long.
    const doc = withEvents(100, 50_000, "漢");
    const split = splitBoard(doc);
    const events = split.files.filter((f) => f.file.startsWith("board/demo/events-"));
    expect(events.map((f) => f.file)).toEqual([1, 2, 3, 4].map((n) => `board/demo/events-000${n}.jsonl`));
    for (const [n, { text }] of events.entries()) {
      const last = text.slice(text.lastIndexOf("\n", text.length - 2) + 1);
      expect(Buffer.byteLength(text) - Buffer.byteLength(last)).toBeLessThan(FILE_BYTES);
      if (n < events.length - 1) expect(Buffer.byteLength(text)).toBeGreaterThanOrEqual(FILE_BYTES);
    }
    expect(same(back(stored(split)), doc)).toBe(true);
  });

  it("changes only the last events file when events are added, or adds one", () => {
    const sums = (count: number) => new Map(splitBoard(withEvents(count, 100_000)).files.map((f) => [f.file, f.text]));
    const changed = (a: Map<string, string>, b: Map<string, string>) => [...new Set([...a.keys(), ...b.keys()])].filter((f) => a.get(f) !== b.get(f));
    // 40 events of just over 100,000 bytes fill a file.
    expect(changed(sums(50), sums(60))).toEqual(["board/demo/events-0002.jsonl"]);
    expect(changed(sums(80), sums(81))).toEqual(["board/demo/events-0003.jsonl"]);
  });

  it("is refused when a file is missing, cut at a line's end, or changed in one byte, naming the file", () => {
    const file = "board/demo/events-0001.jsonl";
    const refused = (change: (files: Map<string, Buffer>) => void) => {
      const s = stored(splitBoard(fullBoard()));
      change(s.files);
      return () => back(s);
    };
    expect(refused(() => {})).not.toThrow();
    expect(refused((f) => f.delete(file))).toThrow(`${file} is missing`);
    expect(refused((f) => f.set(file, f.get(file)!.subarray(0, f.get(file)!.indexOf(10) + 1)))).toThrow(`${file} is damaged`);
    expect(refused((f) => (f.get(file)![20]! ^= 1))).toThrow(`${file} is damaged`);
  });

  it("is refused when the list is of another version or form, naming it", () => {
    const { list } = splitBoard(fullBoard());
    const none = () => null;
    expect(() => joinBoard({ ...list, version: 2 }, none)).toThrow('format "bobnet-board-files" version 2, which this release doesn\'t know');
    expect(() => joinBoard({ format: "other", version: 1 }, none)).toThrow('format "other" version 1');
    expect(() => joinBoard(null, none)).toThrow("which this release doesn't know");
    expect(() => joinBoard({ ...list, document: { ...list.document, grants: { files: [{ file: "board/_all/grants-0001.jsonl" }] } } }, () => Buffer.from(""))).toThrow("board.json isn't a whole list of files: _all grants");
  });
});
