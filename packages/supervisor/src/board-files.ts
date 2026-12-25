import { createHash } from "node:crypto";
import { z } from "zod";

// The board's backup as files (BOB-384): the export's document, cut into files of 4 MB with one row per line, and
// a list of them with a checksum for each. No git and no disk here: a document to its list and files, and back.
// GitHub refuses a file over 100 MiB; the cut is by size, so a board that grows makes more files, not bigger ones.

export const BOARD_FILES_FORMAT = "bobnet-board-files";
/** A file ends after the row that takes it to this many bytes. */
export const FILE_BYTES = 4_000_000;
/** The folder of the rows for every project; a project's key starts with a letter, so none is called this. */
const EVERY_PROJECT = "_all";

/** What stands in a table's place in the list: its rows' files, in order. */
const TableFiles = z.object({ files: z.array(z.object({ file: z.string().min(1), sha256: z.string().regex(/^[0-9a-f]{64}$/) })) });
type TableFiles = z.infer<typeof TableFiles>;

/** `board.json`: the document, with each table's rows replaced by its files. */
const BoardFilesV1 = z.object({
  format: z.literal(BOARD_FILES_FORMAT),
  version: z.literal(1),
  document: z.looseObject({ projects: z.array(z.looseObject({})) }),
});
export type BoardFilesV1 = z.infer<typeof BoardFilesV1>;

/** A file, by its path from the repository's root. */
export interface BoardFile {
  file: string;
  text: string;
}

const sha256 = (bytes: string | Buffer) => createHash("sha256").update(bytes).digest("hex");

/** The same object with each value changed, its keys in their order. */
const mapped = (o: object, change: (key: string, v: unknown) => unknown) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, change(k, v)]));

/** The document or a project, with `table` for each of its values; the document's projects are walked into. */
const walked = (doc: { projects: object[] }, table: (folder: string, name: string, v: unknown) => unknown) =>
  mapped(doc, (key, v) => (key === "projects" ? doc.projects.map((p) => mapped(p, (name, x) => table((p as { key: string }).key, name, x))) : table(EVERY_PROJECT, key, v)));

/** A table's rows: a list of objects that isn't empty. Any such list is one, so a table added later needs nothing here. */
const isRows = (name: string, v: unknown): v is object[] =>
  /^\w+$/.test(name) && Array.isArray(v) && v.length > 0 && v.every((r) => typeof r === "object" && r !== null && !Array.isArray(r));

/** The document as its list and files. */
export function splitBoard(doc: { projects: object[] }): { list: BoardFilesV1; files: BoardFile[] } {
  const files: BoardFile[] = [];
  const document = walked(doc, (folder, name, v) => {
    if (!isRows(name, v)) return v;
    const table: TableFiles = { files: [] };
    let lines: string[] = [];
    let bytes = 0;
    const end = () => {
      const file = `board/${folder}/${name}-${String(table.files.length + 1).padStart(4, "0")}.jsonl`;
      const text = lines.join("");
      files.push({ file, text });
      table.files.push({ file, sha256: sha256(text) });
      lines = [];
      bytes = 0;
    };
    for (const row of v) {
      const line = `${JSON.stringify(row)}\n`;
      lines.push(line);
      bytes += Buffer.byteLength(line);
      if (bytes >= FILE_BYTES) end();
    }
    if (lines.length > 0) end();
    return table;
  });
  return { list: { format: BOARD_FILES_FORMAT, version: 1, document: document as BoardFilesV1["document"] }, files };
}

/**
 * The document a list and its files hold, whole or not at all: throws, naming the file, when one is missing or
 * isn't as the list says. `read` gives a file's bytes, or null when there is no such file.
 */
export function joinBoard(list: unknown, read: (file: string) => Buffer | null): { document: unknown; files: number } {
  const { format, version } = (list ?? {}) as { format?: unknown; version?: unknown };
  if (format !== BOARD_FILES_FORMAT || version !== 1) throw new Error(`board.json has format ${JSON.stringify(format)} version ${JSON.stringify(version)}, which this release doesn't know`);
  const parsed = BoardFilesV1.safeParse(list);
  if (!parsed.success) throw new Error(`board.json isn't a whole list of files: ${parsed.error.issues[0]?.path.join(".")}: ${parsed.error.issues[0]?.message}`);
  let files = 0;
  // The list as it came: parsed, its keys are in another order.
  const document = walked((list as BoardFilesV1).document, (folder, name, v) => {
    if (typeof v !== "object" || v === null || !("files" in v)) return v;
    const table = TableFiles.safeParse(v);
    if (!table.success) throw new Error(`board.json isn't a whole list of files: ${folder} ${name}: ${table.error.issues[0]?.message}`);
    const rows: unknown[] = [];
    for (const { file, sha256: sum } of table.data.files) {
      const bytes = read(file);
      if (bytes === null) throw new Error(`${file} is missing`);
      if (sha256(bytes) !== sum) throw new Error(`${file} is damaged: it isn't the file that was backed up (its checksum differs)`);
      for (const line of bytes.toString("utf8").split("\n")) if (line !== "") rows.push(JSON.parse(line));
      files++;
    }
    return rows;
  });
  return { document, files };
}
