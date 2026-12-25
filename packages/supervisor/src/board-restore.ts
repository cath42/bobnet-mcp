import { execFileSync } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { BOARD_EXPORT_FORMAT, BoardExport } from "@bobnet/protocol";
import type { ImportPosted } from "./board-backup.ts";
import { joinBoard } from "./board-files.ts";

// The way back from the nightly backup (BOB-384): any backup commit, of files or of one whole board.json, as the
// document POST /v1/board/import takes. Whole or refused. It reads the commit and never the folder, so a night that
// stopped halfway can't be restored. Run on the worst day, by someone who may know none of this: it says what it
// found, what it did, and what to do next.

const GIT_TIMEOUT_MS = 120_000;
/** A whole board.json from before BOB-384 is 75 MB. */
const GIT_MAX_BUFFER = 1024 ** 3;

const USAGE = `bobnet-supervisor board-restore --repo <path> [--ref <commit>] [--out <file>] [--post]
Reads a board backup from a git repository, checks that it is whole, and says what is in it.
  --repo  the backup repository, cloned on this computer
  --ref   the backup to read: a commit; the latest one (HEAD) without it
  --out   also write the board to this file, as one JSON document
  --post  put the board into BobNet, which must be empty; nothing is sent without it`;

interface Backup {
  sha: string;
  day: string;
  document: unknown;
  board: BoardExport;
  /** How many files it was put back together from; null for a whole board.json. */
  files: number | null;
}

function git(repo: string, args: string[]): Buffer {
  try {
    return execFileSync("git", args, { cwd: repo, timeout: GIT_TIMEOUT_MS, maxBuffer: GIT_MAX_BUFFER, stdio: ["ignore", "pipe", "pipe"] });
  } catch (err) {
    const { stderr, message, code } = err as NodeJS.ErrnoException & { stderr?: Buffer };
    if (code === "ENOENT") throw new Error(existsSync(repo) ? "git isn't installed" : "there is no such folder");
    throw new Error(stderr?.toString("utf8").trim() || message);
  }
}

/** The backup at a commit, whole; throws, saying what is wrong and naming the file. */
export function readBackup(repo: string, ref: string): Backup {
  let sha: string;
  let day: string;
  try {
    [sha, day] = git(repo, ["log", "-1", "--format=%H %cs", "--end-of-options", ref, "--"]).toString("utf8").trim().split(" ") as [string, string];
  } catch (err) {
    throw new Error(`git can't read ${ref} in ${repo}: ${(err as Error).message}`);
  }
  const names = new Set(git(repo, ["ls-tree", "-r", "-z", "--full-tree", "--name-only", sha]).toString("utf8").split("\0"));
  const read = (file: string) => {
    if (!names.has(file)) return null;
    try {
      return git(repo, ["cat-file", "blob", `${sha}:${file}`]);
    } catch (err) {
      throw new Error(`${file} can't be read: ${(err as Error).message}`);
    }
  };

  const text = read("board.json");
  if (text === null) throw new Error(`commit ${sha.slice(0, 10)} of ${day} has no board.json, so it isn't a board backup`);
  let list: { format?: unknown; version?: unknown } | null;
  try {
    list = JSON.parse(text.toString("utf8")) as typeof list;
  } catch (err) {
    throw new Error(`board.json is damaged: it isn't JSON (${(err as Error).message})`);
  }
  // From before BOB-384, board.json is the document itself.
  const whole = list?.format === BOARD_EXPORT_FORMAT;
  if (whole && list?.version !== 1) throw new Error(`board.json has format "${BOARD_EXPORT_FORMAT}" version ${JSON.stringify(list?.version)}, which this release doesn't know`);
  const { document, files } = whole ? { document: list as unknown, files: null } : joinBoard(list, read);
  const parsed = BoardExport.safeParse(document);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new Error(`the board in it isn't a whole board export: ${issue?.path.join(".") || "document"}: ${issue?.message ?? "invalid"}`);
  }
  return { sha, day, document, board: parsed.data, files };
}

function summary({ sha, day, board, files }: Backup): string {
  const n = (count: number, one: string) => `${count} ${one}${count === 1 ? "" : "s"}`;
  const width = Math.max(0, ...board.projects.map((p) => p.key.length));
  return [
    `Backup ${sha.slice(0, 10)} of ${day}, taken ${board.exported_at}, through event ${board.last_event_seq}.`,
    files === null ? "It is whole: one board.json, from before backups were cut into files." : `It is whole: ${n(files, "file")}, each as it was backed up.`,
    `It holds ${n(board.projects.length, "project")}:`,
    ...board.projects.map((p) => `  ${p.key.padEnd(width)}  ${n(p.items.length, "item")}, ${n(p.events.length, "event")}`),
    ...(board.grants.length + board.events.length > 0 ? [`and for every project ${n(board.grants.length, "rule")}, ${n(board.events.length, "event")}.`] : []),
  ].join("\n");
}

/** What to do about an import the broker refused. */
function advice(status: number): string {
  if (status === 409) {
    return (
      "Nothing was changed. If an earlier try ended without an answer, that try went in: the board is restored, and there is nothing more to do. " +
      "If not, this BobNet already has a board, and a backup never goes over one that is there: it needs an empty BobNet."
    );
  }
  if (status === 403) return "Nothing was changed. A whole backup goes only into an empty BobNet, from a laptop it knows: check which BobNet this laptop is set up for, and that it is empty.";
  if (status === 401 || (status >= 300 && status < 400)) return "Nothing was changed. BobNet's sign-in didn't accept this laptop: check its service token (BobNet's README, \"Each laptop\"), then run the same command again.";
  if (status === 413) return "Nothing was changed. The board is larger than one request to this BobNet may be. The backup itself is whole; --out writes it to a file.";
  return "The backup itself is whole. Look at the board before you post again; if it has the projects above, it is restored.";
}

/** The `board-restore` command: its exit code. `post` is made only for --post, since it reads the broker's credentials. */
export async function boardRestoreCommand(argv: string[], post: () => (doc: unknown) => Promise<ImportPosted>): Promise<number> {
  let v: { repo?: string; ref: string; out?: string; post: boolean };
  try {
    v = parseArgs({
      args: argv,
      options: { repo: { type: "string" }, ref: { type: "string", default: "HEAD" }, out: { type: "string" }, post: { type: "boolean", default: false } },
    }).values;
    if (!v.repo) throw new Error("--repo is needed: the backup repository's folder");
  } catch (err) {
    console.error(`${(err as Error).message}\n\n${USAGE}`);
    return 2;
  }

  let backup: Backup;
  try {
    backup = readBackup(v.repo, v.ref);
  } catch (err) {
    console.error(`Not restored: ${(err as Error).message}.`);
    console.error("Nothing was written or sent.");
    if (/this release doesn't know$/.test((err as Error).message)) console.error("A newer BobNet release may have made this backup: run board-restore from the newest release.");
    else console.error(`Another backup may be whole. List them with\n  git -C ${v.repo} log --oneline -- board.json\nand give one with --ref <commit>.`);
    return 1;
  }
  console.log(summary(backup));

  if (v.out) {
    try {
      writeFileSync(v.out, `${JSON.stringify(backup.document)}\n`);
    } catch (err) {
      console.error(`Can't write --out ${v.out}: ${(err as Error).message}${v.post ? ". Nothing was sent." : ""}`);
      return 1;
    }
    console.log(`Written to ${v.out}, as one document.`);
  }
  if (!v.post) {
    console.log("Nothing was sent. To put this board into an empty BobNet, run the same command with --post.");
    return 0;
  }

  let send: (doc: unknown) => Promise<ImportPosted>;
  try {
    send = post();
  } catch (err) {
    console.error(`Not sent: this laptop isn't set up for BobNet: ${(err as Error).message}. BobNet's README says how, under "Each laptop".`);
    return 1;
  }
  console.log("Sending it to BobNet. This can take some minutes.");
  let answer: ImportPosted;
  try {
    answer = await send(backup.document);
  } catch (err) {
    // It may have been taken all the same. The import takes a project once, so posting again is the check.
    console.error(`No answer from BobNet (${(err as Error).message}). The board may have gone in all the same, whole or not at all.`);
    console.error(`Run the same command again: if it then says 409 and that a project "exists", the board went in and is restored.`);
    return 1;
  }
  const { status, reply } = answer;
  if (status < 200 || status >= 300 || !reply?.ok) {
    console.error(`Not restored: BobNet answered ${status}, ${reply && !reply.ok ? `${reply.code}: ${reply.message}` : "with no reply this command can read"}.`);
    console.error(advice(status));
    return 1;
  }
  console.log(`Restored: ${reply.projects.map((p) => `${p.key} (${p.items} items, ${p.events} events)`).join(", ")}.`);
  return 0;
}
