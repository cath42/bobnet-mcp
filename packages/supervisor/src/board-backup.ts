import { execFile } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { dirname, join } from "node:path";
import { BoardExportV1, type BoardImportReply } from "@bobnet/protocol";
import type { Logger } from "@bobnet/client/log";
import { type BoardFile, type BoardFilesV1, splitBoard } from "./board-files.ts";

// The board's nightly backup (ADR 0001 §11): the board's export, written to a git repository as files of
// 4 MB in board/ and their list, board.json (BOB-384), committed and pushed to its remote. A backup and an
// exit route, never a second store: nothing reads it back but board-restore, and that reads a commit, never
// the folder. A night when only exported_at would change commits nothing, but still pushes, so a commit
// whose push failed goes out without waiting for the board to change.
// A night that fails tells the laptop's orchestrator, once: seven nights failed with only the log to say so (BOB-379).

const FILE = "board.json";
const FOLDER = "board";
/** The list, the files, and those that are gone; unlike naming the folder, it also works when there is none. */
const ALL = "board*";
/** A push of the first night's files is about 6 MB. */
const GIT_TIMEOUT_MS = 120_000;
/** Reading the last commit's board.json: whole boards from before BOB-384 are 75 MB. */
const GIT_MAX_BUFFER = 1024 ** 3;
/** A fetch that hangs would never settle, and no later night would be scheduled. */
const FETCH_TIMEOUT_MS = 60_000;
/** A whole board going up: 42 MB in a minute would take 6 Mbit/s. */
const IMPORT_TIMEOUT_MS = 10 * 60_000;

export interface BoardBackupOptions {
  repo: string;
  /** HH:MM, this laptop's time. */
  at: string;
  /** GET /v1/board/export, as this laptop. */
  fetchExport: () => Promise<unknown>;
  /** Tells whoever looks after this laptop that a night's backup failed. */
  notify: (body: string) => void;
  log: Logger;
  now?: () => Date;
  git?: (args: string[], cwd: string) => Promise<string>;
}

const git = (args: string[], cwd: string) =>
  new Promise<string>((resolve, reject) =>
    execFile("git", args, { cwd, encoding: "utf8", timeout: GIT_TIMEOUT_MS, maxBuffer: GIT_MAX_BUFFER }, (err, out, stderr) => (err ? reject(new Error(stderr.trim() || err.message)) : resolve(out))),
  );

/** The next time it is `at` (HH:MM) after `now`, local time. */
export function nextRun(now: Date, at: string): Date {
  const [h, m] = at.split(":").map(Number) as [number, number];
  const next = new Date(now);
  next.setHours(h, m, 0, 0);
  if (next <= now) next.setDate(next.getDate() + 1);
  return next;
}

export class BoardBackup {
  private timer: NodeJS.Timeout | null = null;
  private readonly now: () => Date;
  private readonly git: (args: string[], cwd: string) => Promise<string>;
  private readonly opts: BoardBackupOptions;

  constructor(opts: BoardBackupOptions) {
    this.opts = opts;
    this.now = opts.now ?? (() => new Date());
    this.git = opts.git ?? git;
  }

  start(): void {
    const wait = nextRun(this.now(), this.opts.at).getTime() - this.now().getTime();
    this.timer = setTimeout(() => {
      void this.run().finally(() => this.start());
    }, wait);
    this.timer.unref();
  }

  stop(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  /** One backup: the commit it made, or null when the board hadn't changed or the backup failed (logged, and told). */
  async run(): Promise<string | null> {
    const { repo, log } = this.opts;
    try {
      const fetched = await this.opts.fetchExport();
      const parsed = BoardExportV1.safeParse(fetched);
      if (!parsed.success) throw new Error(`the export isn't a v1 board export: ${parsed.error.issues[0]?.message ?? "invalid"}`);
      const doc = parsed.data;
      // Split as it came, not as parsed: a newer broker's table that this release doesn't know is backed up too.
      const { list, files } = splitBoard(fetched as BoardExportV1);
      if (await this.isCommitted(list)) {
        log.info("board backup: unchanged", { repo, projects: doc.projects.length });
        await this.push();
        return null;
      }
      this.write(list, files);
      // -f: a file that some ignore rule matched would be left out without a word, and the backup not whole.
      await this.git(["add", "-A", "-f", "--", ALL], repo);
      await this.git(["commit", "--quiet", "-m", `board backup: ${doc.projects.length} projects through event ${doc.last_event_seq}`, "--", ALL], repo);
      const sha = (await this.git(["rev-parse", "HEAD"], repo)).trim();
      // A laptop's export holds only what its read rules cover, so a partial backup shows here.
      log.info("board backup: committed", { repo, sha, projects: doc.projects.map((p) => p.key), last_event_seq: doc.last_event_seq });
      await this.push();
      return sha;
    } catch (err) {
      log.error("board backup failed", { repo, err: (err as Error).message });
      const last = await this.lastBackup("HEAD");
      this.tell(`Tonight's board backup failed: ${reason(err)}. ${last ? `The last good one is of ${last}` : "No earlier one was found"}, in ${repo}.`);
      return null;
    }
  }

  /**
   * Whether the last commit holds this board, apart from when it was exported: the list has every file's checksum.
   * The commit, not the folder, so a night whose commit failed is tried again. A whole board.json from before
   * BOB-384, or one that can't be read, isn't this board.
   */
  private async isCommitted(list: BoardFilesV1): Promise<boolean> {
    const timeless = (l: BoardFilesV1) => JSON.stringify({ ...l, document: { ...l.document, exported_at: "" } });
    try {
      return timeless(JSON.parse(await this.git(["show", `HEAD:${FILE}`], this.opts.repo)) as BoardFilesV1) === timeless(list);
    } catch {
      return false;
    }
  }

  /** The files in place of the last night's. */
  private write(list: BoardFilesV1, files: BoardFile[]): void {
    const { repo } = this.opts;
    rmSync(join(repo, FOLDER), { recursive: true, force: true });
    // Not recursive: a repository that isn't there is an error, never a new folder.
    if (files.length > 0) mkdirSync(join(repo, FOLDER));
    for (const { file, text } of files) {
      mkdirSync(dirname(join(repo, file)), { recursive: true });
      writeFileSync(join(repo, file), text);
    }
    writeFileSync(join(repo, FILE), `${JSON.stringify(list, null, 2)}\n`);
  }

  /** The day of the last backup committed at `ref`; null when git has none to show. */
  private async lastBackup(ref: string): Promise<string | null> {
    try {
      return (await this.git(["log", "-1", "--format=%cs", ref, "--", FILE], this.opts.repo)).trim() || null;
    } catch {
      return null;
    }
  }

  /** A notice that can't be sent is logged; the next night still runs. */
  private tell(body: string): void {
    try {
      this.opts.notify(body);
    } catch (err) {
      this.opts.log.error("board backup: the notice failed", { err: (err as Error).message });
    }
  }

  /** Pushes what the remote lacks, nothing when it is up to date. A failed push (no remote, no network, refused) leaves the commit local for the next night's push. */
  private async push(): Promise<void> {
    const { repo, log } = this.opts;
    try {
      await this.git(["push", "--quiet"], repo);
    } catch (err) {
      log.warn("board backup: push failed, the commit is kept", { repo, err: (err as Error).message });
      const last = await this.lastBackup("@{upstream}");
      this.tell(`Tonight's board backup is only on this laptop: git push failed: ${reason(err)}. The commit is kept in ${repo} and goes with the next push that works.${last ? ` The last one pushed is of ${last}.` : ""}`);
    }
  }
}

/** Why, in a line for a message: with what lay under a failed fetch, and no credential of a remote's URL. */
function reason(err: unknown): string {
  const { message, cause } = err as Error;
  const line = `${message}${cause instanceof Error && cause.message ? ` (${cause.message})` : ""}`.replace(/\/\/[^/@\s]+@/g, "//").replace(/\s+/g, " ").trim();
  return line.length > 300 ? `${line.slice(0, 299)}…` : line;
}

/** GET /v1/board/export with this laptop's Access service token; `url` is the broker's socket URL. */
export function exportFetcher(url: string, credentials: { clientId: string; clientSecret: string }): () => Promise<unknown> {
  const target = new URL("/v1/board/export", url.replace(/^ws/, "http"));
  return async () => {
    const res = await fetch(target, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS), headers: { "CF-Access-Client-Id": credentials.clientId, "CF-Access-Client-Secret": credentials.clientSecret } });
    if (!res.ok) {
      const why = ((await res.json().catch(() => null)) as { message?: unknown } | null)?.message;
      throw new Error(`GET ${target.pathname}: ${res.status}${typeof why === "string" ? `: ${why}` : ""}`);
    }
    return res.json().catch((err: Error) => {
      throw new Error(`GET ${target.pathname}: ${res.status}, but its document is cut short or isn't JSON: ${err.message}`);
    });
  };
}

/** What the broker answered an import: its status, and its reply when the body was JSON. */
export interface ImportPosted {
  status: number;
  reply: BoardImportReply | null;
}

/**
 * POST /v1/board/import with this laptop's Access service token (the Backlog.md import's --post, and board-restore's).
 * Not fetch: it gives up 300 s after it starts, the upload included, whatever its signal says.
 */
export function importPoster(url: string, credentials: { clientId: string; clientSecret: string }): (doc: unknown) => Promise<ImportPosted> {
  const target = new URL("/v1/board/import", url.replace(/^ws/, "http"));
  return (doc) =>
    new Promise((resolve, reject) => {
      const body = Buffer.from(JSON.stringify(doc));
      const signal = AbortSignal.timeout(IMPORT_TIMEOUT_MS);
      const failed = (err: Error) => reject(signal.aborted ? new Error(`nothing in ${IMPORT_TIMEOUT_MS / 60_000} minutes`) : err);
      const req = (target.protocol === "https:" ? httpsRequest : httpRequest)(
        target,
        {
          method: "POST",
          signal,
          headers: { "content-type": "application/json", "content-length": body.length, "CF-Access-Client-Id": credentials.clientId, "CF-Access-Client-Secret": credentials.clientSecret },
        },
        (res) => {
          const chunks: Buffer[] = [];
          res.on("data", (c: Buffer) => chunks.push(c));
          res.on("error", failed);
          res.on("end", () => {
            let reply: BoardImportReply | null = null;
            try {
              reply = JSON.parse(Buffer.concat(chunks).toString("utf8")) as BoardImportReply;
            } catch {
              // Not the broker's: a proxy's page, or nothing.
            }
            resolve({ status: res.statusCode ?? 0, reply });
          });
        },
      );
      req.on("error", failed);
      req.end(body);
    });
}
