import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type RequestListener } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { BoardExportV1 } from "@bobnet/protocol";
import { describe, expect, it, vi } from "vitest";
import { BoardBackup, exportFetcher, nextRun } from "../src/board-backup.ts";
import { joinBoard } from "../src/board-files.ts";
import { parseSupervisorConfig } from "../src/config.ts";
import { event, fullBoard, project } from "./board-sample.ts";
import { quiet } from "./fakes.ts";

// The board's nightly backup (ADR 0001 §11).

const doc = (seq: number, exportedAt = "2026-11-14T03:00:00.000Z"): BoardExportV1 => ({
  format: "bobnet-board",
  version: 1,
  exported_at: exportedAt,
  source: "BobNet's board",
  last_event_seq: seq,
  grants: [],
  events: [],
  projects: [],
});

function repo(): string {
  const dir = mkdtempSync(join(tmpdir(), "backup-"));
  const git = (...args: string[]) => execFileSync("git", args, { cwd: dir });
  git("init", "-q");
  git("config", "user.email", "test@example.com");
  git("config", "user.name", "Test");
  git("commit", "-q", "--allow-empty", "-m", "start");
  return dir;
}

/** A bare repository the backup's repo pushes to, with its branch tracking it. */
function withRemote(dir: string, remote = mkdtempSync(join(tmpdir(), "backup-remote-"))): string {
  execFileSync("git", ["init", "-q", "--bare"], { cwd: remote });
  execFileSync("git", ["remote", "add", "origin", remote], { cwd: dir });
  execFileSync("git", ["push", "-q", "-u", "origin", "HEAD"], { cwd: dir });
  return remote;
}

/** A logger that keeps its warnings. */
function warnings(): { log: typeof quiet; warned: Record<string, unknown>[] } {
  const warned: Record<string, unknown>[] = [];
  return { log: { ...quiet, warn: (msg, fields) => warned.push({ msg, ...fields }) }, warned };
}

const silent = () => {};

const log = (dir: string) => execFileSync("git", ["log", "--format=%s"], { cwd: dir, encoding: "utf8" }).trim().split("\n");

describe("the board's nightly backup", () => {
  it("is configured per laptop as a repository and a time", () => {
    const config = parseSupervisorConfig("orchestrator: Mario\nboard_backup: { repo: /tmp/board, at: '03:00' }\nprojects: {}\n", (d) => d);
    expect(config.boardBackup).toEqual({ repo: "/tmp/board", at: "03:00" });
    expect(parseSupervisorConfig("orchestrator: Mario\nprojects: {}\n", (d) => d).boardBackup).toBeUndefined();
    expect(() => parseSupervisorConfig("orchestrator: Mario\nboard_backup: { repo: /tmp/board, at: '3am' }\nprojects: {}\n", (d) => d)).toThrow(/HH:MM/);
  });

  it("runs next at its time today, or tomorrow once it has passed", () => {
    const now = new Date(2026, 10, 14, 2, 30);
    expect(nextRun(now, "03:00")).toEqual(new Date(2026, 10, 14, 3, 0));
    expect(nextRun(new Date(2026, 10, 14, 3, 0), "03:00")).toEqual(new Date(2026, 10, 15, 3, 0));
  });

  it("commits board.json when the board changed, and nothing when only the export time did", async () => {
    const dir = repo();
    let next: unknown = doc(5);
    const backup = new BoardBackup({ repo: dir, at: "03:00", notify: silent, fetchExport: async () => next, log: quiet });
    expect(await backup.run()).toMatch(/^[0-9a-f]{40}$/);
    expect(JSON.parse(readFileSync(join(dir, "board.json"), "utf8"))).toEqual({ format: "bobnet-board-files", version: 1, document: doc(5) });
    next = doc(5, "2026-11-15T03:00:00.000Z");
    expect(await backup.run()).toBeNull();
    next = doc(9, "2026-11-16T03:00:00.000Z");
    expect(await backup.run()).not.toBeNull();
    expect(log(dir)).toEqual(["board backup: 0 projects through event 9", "board backup: 0 projects through event 5", "start"]);
  });

  it("writes nothing when the broker can't be reached or doesn't answer with an export", async () => {
    const dir = repo();
    const failing = new BoardBackup({ repo: dir, at: "03:00", notify: silent, fetchExport: async () => { throw new Error("unreachable"); }, log: quiet });
    expect(await failing.run()).toBeNull();
    const wrong = new BoardBackup({ repo: dir, at: "03:00", notify: silent, fetchExport: async () => ({ format: "other" }), log: quiet });
    expect(await wrong.run()).toBeNull();
    expect(log(dir)).toEqual(["start"]);
  });

  it("pushes each commit to the repo's remote", async () => {
    const dir = repo();
    const remote = withRemote(dir);
    const backup = new BoardBackup({ repo: dir, at: "03:00", notify: silent, fetchExport: async () => doc(5), log: quiet });
    const sha = await backup.run();
    expect(log(remote)).toEqual(["board backup: 0 projects through event 5", "start"]);
    expect(execFileSync("git", ["rev-parse", "HEAD"], { cwd: remote, encoding: "utf8" }).trim()).toBe(sha);
  });

  it("commits nothing on a night that changes nothing, but pushes an earlier commit whose push failed", async () => {
    const dir = repo();
    const remote = withRemote(dir);
    const gone = `${remote}-moved`;
    execFileSync("mv", [remote, gone]);
    const calls: string[][] = [];
    const real = async (args: string[], cwd: string) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: "pipe" });
    const git = (args: string[], cwd: string) => (calls.push(args), real(args, cwd));
    let next = doc(5);
    const backup = new BoardBackup({ repo: dir, at: "03:00", notify: silent, fetchExport: async () => next, log: quiet, git });
    const sha = await backup.run();
    execFileSync("mv", [gone, remote]);
    expect(log(remote)).toEqual(["start"]);
    next = doc(5, "2026-11-15T03:00:00.000Z");
    calls.length = 0;
    expect(await backup.run()).toBeNull();
    expect(calls).toEqual([["show", "HEAD:board.json"], ["push", "--quiet"]]);
    expect(log(dir)).toEqual(["board backup: 0 projects through event 5", "start"]);
    expect(execFileSync("git", ["rev-parse", "HEAD"], { cwd: remote, encoding: "utf8" }).trim()).toBe(sha);
  });

  it("keeps the commit and warns when the push fails, and the next night's push carries it", async () => {
    const dir = repo();
    const remote = withRemote(dir);
    const gone = `${remote}-moved`;
    execFileSync("mv", [remote, gone]);
    const { log: warnLog, warned } = warnings();
    let next = doc(5);
    const backup = new BoardBackup({ repo: dir, at: "03:00", notify: silent, fetchExport: async () => next, log: warnLog });
    const first = await backup.run();
    expect(first).toMatch(/^[0-9a-f]{40}$/);
    expect(log(dir)[0]).toBe("board backup: 0 projects through event 5");
    expect(warned).toEqual([expect.objectContaining({ msg: "board backup: push failed, the commit is kept", repo: dir, err: expect.any(String) })]);
    execFileSync("mv", [gone, remote]);
    next = doc(9, "2026-11-16T03:00:00.000Z");
    await backup.run();
    expect(log(remote)).toEqual(["board backup: 0 projects through event 9", "board backup: 0 projects through event 5", "start"]);
  });

  it("keeps the commit and warns when the repo has no remote", async () => {
    const dir = repo();
    const { log: warnLog, warned } = warnings();
    const backup = new BoardBackup({ repo: dir, at: "03:00", notify: silent, fetchExport: async () => doc(5), log: warnLog });
    expect(await backup.run()).toMatch(/^[0-9a-f]{40}$/);
    expect(log(dir)).toEqual(["board backup: 0 projects through event 5", "start"]);
    expect(warned).toHaveLength(1);
  });
});

describe("the night's files (BOB-384)", () => {
  const night = async (dir: string, board: unknown) => {
    const told: string[] = [];
    const sha = await new BoardBackup({ repo: dir, at: "03:00", fetchExport: async () => board, notify: (body) => told.push(body), log: quiet }).run();
    return { sha, told };
  };
  /** What a commit holds, each file with its size. */
  const committed = (dir: string, ref = "HEAD") =>
    new Map(execFileSync("git", ["ls-tree", "-r", "-l", ref], { cwd: dir, encoding: "utf8" }).trim().split("\n").map((l) => [l.split("\t")[1]!, Number(l.split("\t")[0]!.split(/ +/)[3])]));
  /** The board in a repository's last commit. */
  const readBack = (dir: string) => {
    const show = (file: string) => execFileSync("git", ["show", `HEAD:${file}`], { cwd: dir, maxBuffer: 1024 ** 3 });
    return joinBoard(JSON.parse(show("board.json").toString("utf8")), show).document;
  };
  /** To the byte; not toBe on the text, which would print the whole board. */
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

  it("commits and pushes a board past GitHub's 100 MiB a file, in files under 5 MB, and it comes back whole", { timeout: 180_000 }, async () => {
    const dir = repo();
    const remote = withRemote(dir);
    // Few events with long texts, each its own, so that git can't make them one.
    const long = (n: number) => `${n} `.repeat(900_000).slice(0, 900_000);
    const board = { ...fullBoard(), projects: [project("demo", "DEMO", { events: Array.from({ length: 120 }, (_, i) => event(i + 1, long(i))) })] };
    expect(Buffer.byteLength(JSON.stringify(board))).toBeGreaterThan(104_857_600);
    const { sha, told } = await night(dir, board);
    expect(told).toEqual([]);
    expect(execFileSync("git", ["rev-parse", "HEAD"], { cwd: remote, encoding: "utf8" }).trim()).toBe(sha);
    const files = committed(remote);
    expect(files.size).toBeGreaterThan(20);
    expect(Math.max(...files.values())).toBeLessThan(5_000_000);
    expect(same(readBack(remote), board)).toBe(true);
  });

  it("commits the new form the first night on a repository whose board.json is the whole board, unchanged or not", async () => {
    const dir = repo();
    const board = fullBoard();
    writeFileSync(join(dir, "board.json"), `${JSON.stringify(board, null, 2)}\n`);
    execFileSync("git", ["add", "board.json"], { cwd: dir });
    execFileSync("git", ["commit", "-q", "-m", "board backup: the old form"], { cwd: dir });
    expect((await night(dir, board)).sha).toMatch(/^[0-9a-f]{40}$/);
    expect(JSON.parse(readFileSync(join(dir, "board.json"), "utf8")).format).toBe("bobnet-board-files");
    expect([...committed(dir).keys()]).toEqual(expect.arrayContaining(["board.json", "board/_all/grants-0001.jsonl", "board/demo/events-0001.jsonl"]));
    expect(same(readBack(dir), board)).toBe(true);
    expect((await night(dir, { ...board, exported_at: "2026-12-02T10:00:00.000Z" })).sha).toBeNull();
  });

  it("takes the files of a table that shrinks or empties out of the commit", async () => {
    const dir = repo();
    const board = (events: number) => ({ ...doc(5), projects: [project("demo", "DEMO", { events: Array.from({ length: events }, (_, i) => event(i + 1, "x".repeat(900_000))) })] });
    const files = async (b: unknown) => (await night(dir, b), [...committed(dir).keys()]);
    expect(await files(board(12))).toEqual(["board.json", "board/demo/events-0001.jsonl", "board/demo/events-0002.jsonl", "board/demo/events-0003.jsonl"]);
    expect(await files(board(3))).toEqual(["board.json", "board/demo/events-0001.jsonl"]);
    expect(await files(board(0))).toEqual(["board.json"]);
    expect(existsSync(join(dir, "board"))).toBe(false);
    expect(execFileSync("git", ["status", "--porcelain"], { cwd: dir, encoding: "utf8" })).toBe("");
  });

  it("commits the same board the next night after a commit that failed", async () => {
    const dir = repo();
    const lock = join(dir, ".git", "index.lock");
    writeFileSync(lock, "");
    expect(await night(dir, fullBoard())).toEqual({ sha: null, told: [expect.stringContaining("Tonight's board backup failed")] });
    rmSync(lock);
    expect((await night(dir, fullBoard())).sha).toMatch(/^[0-9a-f]{40}$/);
    expect(same(readBack(dir), fullBoard())).toBe(true);
  });

  it("leaves nothing out: a table this release doesn't know, and files an ignore rule names", async () => {
    const dir = repo();
    writeFileSync(join(dir, ".git", "info", "exclude"), "*.jsonl\n");
    const board = fullBoard();
    Object.assign(board.projects[0]!, { later: [{ a: 1 }] });
    await night(dir, board);
    expect([...committed(dir).keys()]).toContain("board/demo/later-0001.jsonl");
    expect(same(readBack(dir), board)).toBe(true);
  });

  it("says so when the repository isn't there, and makes no folder in its place", async () => {
    const gone = join(mkdtempSync(join(tmpdir(), "backup-")), "gone");
    expect((await night(gone, fullBoard())).told).toEqual([expect.stringMatching(/^Tonight's board backup failed: ENOENT/)]);
    expect(existsSync(gone)).toBe(false);
  });
});

describe("a backup that fails tells someone (BOB-379)", () => {
  const today = () => execFileSync("git", ["log", "-1", "--format=%cs"], { cwd: repo(), encoding: "utf8" }).trim();
  /** A night's backup of `fetchExport`, and what it told. */
  const night = async (dir: string, fetchExport: () => Promise<unknown>) => {
    const told: string[] = [];
    const sha = await new BoardBackup({ repo: dir, at: "03:00", fetchExport, notify: (body) => told.push(body), log: quiet }).run();
    return { sha, told };
  };
  /** The broker, answering an export as `answer` does. */
  const broker = async <T>(answer: RequestListener, run: (fetchExport: () => Promise<unknown>) => Promise<T>): Promise<T> => {
    const server = createServer(answer).listen(0, "127.0.0.1");
    await new Promise((resolve) => server.once("listening", resolve));
    try {
      return await run(exportFetcher(`ws://127.0.0.1:${(server.address() as AddressInfo).port}/v1/ws`, { clientId: "id", clientSecret: "secret" }));
    } finally {
      server.closeAllConnections();
      server.close();
    }
  };

  it("says a failed export's status and why, and when the last good backup was", async () => {
    const dir = repo();
    const failing: RequestListener = (_, res) => res.writeHead(500, { "content-type": "application/json" }).end(JSON.stringify({ ok: false, code: "unavailable", message: "The board's export failed: too big" }));
    expect((await broker(failing, (f) => night(dir, f))).told).toEqual([`Tonight's board backup failed: GET /v1/board/export: 500: The board's export failed: too big. No earlier one was found, in ${dir}.`]);
    withRemote(dir);
    expect((await night(dir, async () => doc(5))).told).toEqual([]);
    expect((await broker(failing, (f) => night(dir, f))).told).toEqual([`Tonight's board backup failed: GET /v1/board/export: 500: The board's export failed: too big. The last good one is of ${today()}, in ${dir}.`]);
    // Today's broker answers a 500 with no JSON.
    expect((await broker((_, res) => res.writeHead(500).end("Internal Error"), (f) => night(dir, f))).told[0]).toContain("GET /v1/board/export: 500. The last good one");
    expect(log(dir)).toEqual(["board backup: 0 projects through event 5", "start"]);
  });

  it("tells of an export cut short, one that isn't JSON, one that isn't the board's, and a broker not there", async () => {
    const dir = repo();
    const text = JSON.stringify(doc(5));
    const cut = await broker((_, res) => (res.writeHead(200, { "content-length": text.length }), res.write(text.slice(0, -5), () => res.destroy())), (f) => night(dir, f));
    expect(cut).toEqual({ sha: null, told: [expect.stringContaining("200, but its document is cut short or isn't JSON")] });
    expect((await broker((_, res) => res.end(text.slice(0, -5)), (f) => night(dir, f))).told).toEqual([expect.stringContaining("200, but its document is cut short or isn't JSON")]);
    expect((await night(dir, async () => ({ format: "other" }))).told).toEqual([expect.stringContaining("the export isn't a v1 board export")]);
    const gone = await broker(() => {}, async (f) => f);
    expect((await night(dir, gone)).told).toEqual([expect.stringMatching(/^Tonight's board backup failed: fetch failed \(.*ECONNREFUSED/)]);
    expect(log(dir)).toEqual(["start"]);
  });

  it("tells of a write and a commit that fail, once each", async () => {
    expect((await night("/nowhere/board", async () => doc(5))).told).toEqual([expect.stringMatching(/^Tonight's board backup failed: ENOENT.* No earlier one was found/)]);
    const dir = repo();
    writeFileSync(join(dir, ".git", "index.lock"), "");
    expect((await night(dir, async () => doc(5))).told).toEqual([expect.stringMatching(/^Tonight's board backup failed: .*index\.lock/)]);
  });

  it("tells once that a commit is only on this laptop when its push fails, with no credential of the remote's", async () => {
    const dir = repo();
    withRemote(dir);
    await night(dir, async () => doc(5));
    execFileSync("git", ["remote", "set-url", "origin", "https://user:hunter2@127.0.0.1:1/board.git"], { cwd: dir });
    const { sha, told } = await night(dir, async () => doc(9));
    expect(sha).toMatch(/^[0-9a-f]{40}$/);
    expect(told).toEqual([expect.stringMatching(new RegExp(`^Tonight's board backup is only on this laptop: git push failed: .*127\\.0\\.0\\.1.* The commit is kept in ${dir} and goes with the next push that works\\. The last one pushed is of ${today()}\\.$`))]);
    expect(told[0]).not.toContain("hunter2");
  });

  it("runs the next night whatever the notice did", async () => {
    vi.useFakeTimers({ now: new Date(2026, 10, 14, 2, 59), toFake: ["setTimeout", "clearTimeout", "Date"] });
    let nights = 0;
    const backup = new BoardBackup({
      repo: repo(),
      at: "03:00",
      fetchExport: async () => {
        nights++;
        throw new Error("unreachable");
      },
      notify: () => {
        throw new Error("no broker");
      },
      log: quiet,
    });
    try {
      backup.start();
      for (const n of [1, 2]) {
        await vi.advanceTimersToNextTimerAsync();
        await vi.waitFor(() => expect([nights, vi.getTimerCount()]).toEqual([n, 1]));
      }
    } finally {
      backup.stop();
      vi.useRealTimers();
    }
  });
});
