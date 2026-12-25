import { execFile } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { BoardExportV1, type BoardImportReply } from "@bobnet/protocol";
import type { Logger } from "@bobnet/client/log";

// The board's nightly backup (ADR 0001 §11): the board's export, written to board.json in a git
// repository, committed and pushed to its remote. A backup and an exit route, never a second store:
// nothing reads it back but an import. A night when only exported_at would change commits nothing,
// but still pushes, so a commit whose push failed goes out without waiting for the board to change.
// A night that fails tells the laptop's orchestrator, once: seven nights failed with only the log to say so (BOB-379).

const FILE = "board.json";
const GIT_TIMEOUT_MS = 30_000;
/** A fetch that hangs would never settle, and no later night would be scheduled. */
const FETCH_TIMEOUT_MS = 60_000;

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
    execFile("git", args, { cwd, encoding: "utf8", timeout: GIT_TIMEOUT_MS }, (err, out, stderr) => (err ? reject(new Error(stderr.trim() || err.message)) : resolve(out))),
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
      const parsed = BoardExportV1.safeParse(await this.opts.fetchExport());
      if (!parsed.success) throw new Error(`the export isn't a v1 board export: ${parsed.error.issues[0]?.message ?? "invalid"}`);
      const doc = parsed.data;
      const path = join(repo, FILE);
      if (existsSync(path) && sameBoard(readFileSync(path, "utf8"), doc)) {
        log.info("board backup: unchanged", { repo, projects: doc.projects.length });
        await this.push();
        return null;
      }
      writeFileSync(path, `${JSON.stringify(doc, null, 2)}\n`);
      await this.git(["add", FILE], repo);
      await this.git(["commit", "--quiet", "-m", `board backup: ${doc.projects.length} projects through event ${doc.last_event_seq}`, "--", FILE], repo);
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

/** Whether a committed board.json holds this board, apart from when it was exported. */
function sameBoard(committed: string, doc: BoardExportV1): boolean {
  try {
    const old = JSON.parse(committed) as BoardExportV1;
    return JSON.stringify({ ...old, exported_at: "" }) === JSON.stringify({ ...doc, exported_at: "" });
  } catch {
    return false;
  }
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

/** POST /v1/board/import with this laptop's Access service token (the Backlog.md import's --post). */

export function importPoster(url: string, credentials: { clientId: string; clientSecret: string }): (doc: unknown) => Promise<ImportPosted> {
  const target = new URL("/v1/board/import", url.replace(/^ws/, "http"));
  return async (doc) => {
    const res = await fetch(target, {
      method: "POST",
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: { "content-type": "application/json", "CF-Access-Client-Id": credentials.clientId, "CF-Access-Client-Secret": credentials.clientSecret },
      body: JSON.stringify(doc),
    });
    return { status: res.status, reply: (await res.json().catch(() => null)) as BoardImportReply | null };
  };
}
