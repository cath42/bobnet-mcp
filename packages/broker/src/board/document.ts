import { BoardExport, BoardExportV1, type ExportProject } from "@bobnet/protocol";
import { BoardError } from "./errors.ts";

// The export's document (ADR 0001 §11) as bytes, out and in, a row at a time (BOB-379). It goes between the
// Worker and the Board as a byte stream, since a value over RPC is 32 MiB at most, and the board is never in
// memory as objects, as a string and as bytes at once: about the document's own size is held, as UTF-8.

/** `T` with its tables' rows to be read in turn, not held. */
type Tables<T> = { [K in keyof T]: NonNullable<T[K]> extends Array<infer R extends object> ? Iterable<R> | Extract<T[K], undefined> : T[K] };
export type ProjectRows = Tables<ExportProject>;
export type BoardRows = Omit<Tables<BoardExportV1>, "projects"> & { projects: Iterable<ProjectRows> };

/** How much text is made into bytes, or read back from them, at a time. */
const PIECE = 256 * 1024;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

// ---------- Out ----------

/** The document's JSON, as `JSON.stringify` writes it, in pieces of bytes. In one go: nothing else runs on the board in between. */
export function documentBytes(doc: BoardRows): Uint8Array<ArrayBuffer>[] {
  const pieces: Uint8Array<ArrayBuffer>[] = [];
  let text = "";
  const write = (s: string) => {
    text += s;
    if (text.length < PIECE) return;
    pieces.push(encoder.encode(text));
    text = "";
  };
  const list = <T>(rows: Iterable<T>, row: (r: T) => void) => {
    let before = "[";
    for (const r of rows) {
      write(before);
      row(r);
      before = ",";
    }
    write(before === "[" ? "[]" : "]");
  };
  const object = (o: object, value: (key: string, v: unknown) => void) => {
    let before = "{";
    for (const [key, v] of Object.entries(o)) {
      if (v === undefined) continue;
      write(`${before}${JSON.stringify(key)}:`);
      value(key, v);
      before = ",";
    }
    write("}");
  };
  const whole = (v: unknown) => write(JSON.stringify(v));
  const table = (v: unknown) => (typeof v === "object" && v !== null && Symbol.iterator in v ? list(v as Iterable<unknown>, whole) : whole(v));
  object(doc, (key, v) => (key === "projects" ? list(v as Iterable<ProjectRows>, (p) => object(p, (_, x) => table(x))) : table(v)));
  pieces.push(encoder.encode(text));
  return pieces;
}

/** The pieces as a stream of bytes, each let go once it is sent. */
export function byteStream(pieces: Uint8Array<ArrayBuffer>[]): ReadableStream<Uint8Array> {
  return new ReadableStream({
    type: "bytes",
    pull(c) {
      const piece = pieces.shift();
      if (piece) return c.enqueue(piece);
      c.close();
      c.byobRequest?.respond(0);
    },
    cancel() {
      pieces.length = 0;
    },
  });
}

// ---------- In ----------

const notJson = () => new BoardError("invalid", "The body is not JSON");

const code = (c: string) => c.charCodeAt(0);
const [QUOTE, BACKSLASH, COMMA, COLON, OPEN, CLOSE, OPEN_LIST, CLOSE_LIST] = [...'"\\,:{}[]'].map(code) as [number, number, number, number, number, number, number, number];

/** Reads JSON as it arrives: walks into the objects and lists asked for, and takes any other value whole. */
class JsonReader {
  private readonly source: ReadableStreamDefaultReader<Uint8Array>;
  private buf = new Uint8Array(PIECE);
  private pos = 0;
  private end = 0;

  constructor(body: ReadableStream<Uint8Array>) {
    this.source = body.getReader();
  }

  /** Takes in the next bytes, keeping those not read yet; false at the body's end. */
  private async more(): Promise<boolean> {
    // A body that breaks off is as one cut short: not JSON.
    const { done, value } = await this.source.read().catch(() => {
      throw notJson();
    });
    if (done) return false;
    if (this.end + value.length > this.buf.length) {
      const left = this.buf.subarray(this.pos, this.end);
      const to = left.length + value.length > this.buf.length / 2 ? new Uint8Array(2 * (left.length + value.length)) : this.buf;
      to.set(left);
      this.buf = to;
      this.pos = 0;
      this.end = left.length;
    }
    this.buf.set(value, this.end);
    this.end += value.length;
    return true;
  }

  /** The next byte past any whitespace, not taken; undefined at the end. */
  async peek(): Promise<number | undefined> {
    for (;;) {
      if (this.pos === this.end && !(await this.more())) return undefined;
      const c = this.buf[this.pos]!;
      if (c !== 0x20 && c !== 0x0a && c !== 0x0d && c !== 0x09) return c;
      this.pos++;
    }
  }

  private async take(): Promise<number | undefined> {
    const c = await this.peek();
    this.pos++;
    return c;
  }

  /** The value that starts here, up to the comma, colon or bracket after it. */
  async value(): Promise<unknown> {
    let depth = 0;
    let quoted = false;
    let n = 0;
    scan: for (; ; n++) {
      // A backslash passes over the byte after it, which may not have arrived.
      while (this.pos + n >= this.end) if (!(await this.more())) break scan;
      const c = this.buf[this.pos + n];
      if (c === QUOTE) quoted = !quoted;
      else if (quoted) {
        if (c === BACKSLASH) n++;
      } else if (c === OPEN || c === OPEN_LIST) depth++;
      else if (c === CLOSE || c === CLOSE_LIST) {
        if (depth-- === 0) break;
      } else if (depth === 0 && (c === COMMA || c === COLON)) break;
    }
    const text = decoder.decode(this.buf.subarray(this.pos, Math.min(this.pos + n, this.end)));
    this.pos = Math.min(this.pos + n, this.end);
    try {
      return JSON.parse(text);
    } catch {
      throw notJson();
    }
  }

  /** Each key of the object that starts here; the caller takes its value before the next. */
  async *keys(): AsyncGenerator<string> {
    await this.take();
    if ((await this.peek()) === CLOSE) return void this.pos++;
    do {
      const key = await this.value();
      if (typeof key !== "string" || (await this.take()) !== COLON) throw notJson();
      yield key;
    } while (await this.another(CLOSE));
  }

  /** Each place of the list that starts here; the caller takes its value before the next. */
  async *places(): AsyncGenerator<number> {
    await this.take();
    if ((await this.peek()) === CLOSE_LIST) return void this.pos++;
    let n = 0;
    do yield n++;
    while (await this.another(CLOSE_LIST));
  }

  private async another(close: number): Promise<boolean> {
    const c = await this.take();
    if (c !== COMMA && c !== close) throw notJson();
    return c === COMMA;
  }

  async ended(): Promise<void> {
    if ((await this.peek()) !== undefined) throw notJson();
  }

  /** Lets the body go; the rest of one that isn't JSON goes unread. */
  async done(): Promise<void> {
    await this.source.cancel().catch(() => {});
  }
}

/** A table's rows kept as bytes, and made into objects again each time they are read. */
class PackedRows implements Iterable<object> {
  private readonly packs: Uint8Array[] = [];
  private rows: string[] = [];
  private size = 0;

  push(row: object): void {
    const text = JSON.stringify(row);
    this.rows.push(text);
    this.size += text.length;
    if (this.size >= PIECE) this.pack();
  }

  pack(): void {
    if (this.rows.length > 0) this.packs.push(encoder.encode(`[${this.rows.join(",")}]`));
    this.rows = [];
    this.size = 0;
  }

  *[Symbol.iterator](): Iterator<object> {
    for (const p of this.packs) yield* JSON.parse(decoder.decode(p)) as object[];
  }
}

interface RowSchema {
  safeParse(v: unknown): { success: true; data: object } | { success: false; error: { issues: Array<{ path: PropertyKey[]; message: string }> } };
}

// The tables whose rows are read one by one. A list that isn't here is read whole with its project, and works the same.
const V1 = BoardExportV1.shape;
const P = V1.projects.element.shape;
const BOARD_TABLES = new Map<string, RowSchema>([["grants", V1.grants.element], ["events", V1.events.element]]);
const PROJECT_TABLES = new Map<string, RowSchema>([
  ["releases", P.releases.element],
  ["items", P.items.element],
  ["sessions", P.sessions.element],
  ["questions", P.questions.element],
  ["runs", P.runs.element],
  ["pushes", P.pushes.element],
  ["ci_runs", P.ci_runs.element],
  ["fixes", P.fixes.unwrap().element],
  ["release_tags", P.release_tags.unwrap().element],
  ["grants", P.grants.element],
  ["events", P.events.element],
]);

/**
 * A document from its bytes, checked against the protocol's schema row by row as it arrives. Throws a
 * BoardError for one that isn't JSON, or isn't an export.
 */
export async function readDocument(body: ReadableStream<Uint8Array>): Promise<BoardRows> {
  const json = new JsonReader(body);
  type Issue = { path: PropertyKey[]; message: string } | undefined;
  const refused = (issue: Issue) => new BoardError("invalid", `Not a board export: ${issue?.path.join(".") || "document"}: ${issue?.message ?? "invalid"}`);
  /** The first row that isn't as its table's are. The rest is still read: it may not be JSON. */
  let bad: Issue;

  const table = async (schema: RowSchema, path: PropertyKey[]) => {
    const rows = new PackedRows();
    for await (const n of json.places()) {
      const row = schema.safeParse(await json.value());
      if (!row.success) bad ??= { path: [...path, n, ...(row.error.issues[0]?.path ?? [])], message: row.error.issues[0]?.message ?? "invalid" };
      else if (!bad) rows.push(row.data);
    }
    rows.pack();
    return rows;
  };
  /** An object with its tables apart: each is an empty list in `shell`, for the schema, with its rows in `tables`. */
  const object = async (schemas: Map<string, RowSchema>, path: PropertyKey[], other: (key: string) => Promise<unknown> = () => json.value()) => {
    const shell = new Map<string, unknown>();
    const tables = new Map<string, PackedRows>();
    for await (const key of json.keys()) {
      const schema = schemas.get(key);
      tables.delete(key);
      if (schema && (await json.peek()) === OPEN_LIST) {
        tables.set(key, await table(schema, [...path, key]));
        shell.set(key, []);
      } else shell.set(key, await other(key));
    }
    return { shell: Object.fromEntries(shell), tables: Object.fromEntries(tables) };
  };

  try {
    let projects: Array<Record<string, PackedRows>> = [];
    const readProjects = async () => {
      const shells: unknown[] = [];
      projects = [];
      for await (const n of json.places()) {
        const p = (await json.peek()) === OPEN ? await object(PROJECT_TABLES, ["projects", n]) : { shell: await json.value(), tables: {} };
        shells.push(p.shell);
        projects.push(p.tables);
      }
      return shells;
    };
    const doc =
      (await json.peek()) === OPEN
        ? await object(BOARD_TABLES, [], async (key) => (key === "projects" && (await json.peek()) === OPEN_LIST ? readProjects() : json.value()))
        : { shell: await json.value(), tables: {} };
    await json.ended();
    const parsed = BoardExport.safeParse(doc.shell);
    if (!parsed.success) throw refused(parsed.error.issues[0]);
    if (bad) throw refused(bad);
    return { ...parsed.data, ...doc.tables, projects: parsed.data.projects.map((p, n) => ({ ...p, ...projects[n] })) };
  } finally {
    await json.done();
  }
}
