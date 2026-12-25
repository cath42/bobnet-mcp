import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type IncomingHttpHeaders } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { BoardBackup, importPoster } from "../src/board-backup.ts";
import { boardRestoreCommand } from "../src/board-restore.ts";
import { fullBoard } from "./board-sample.ts";
import { quiet } from "./fakes.ts";

// The way back from the nightly backup (BOB-384): a commit's files as the document the import takes, whole or refused.

const git = (dir: string, ...args: string[]) => execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.com", ...args], { cwd: dir, encoding: "utf8", stdio: "pipe" }).trim();
const identified = async (args: string[], cwd: string) => git(cwd, ...args);

function repo(): string {
  const dir = mkdtempSync(join(tmpdir(), "restore-"));
  git(dir, "init", "-q");
  return dir;
}
/** A night's backup of `board`: its commit. */
const backedUp = async (dir: string, board: unknown = fullBoard()) =>
  (await new BoardBackup({ repo: dir, at: "03:00", fetchExport: async () => board, notify: () => {}, log: quiet, git: identified }).run())!;
const commitAll = (dir: string) => {
  git(dir, "add", "-A");
  git(dir, "commit", "-q", "-m", "changed by hand");
};

/** The command, with what it said and whether it asked for the broker's credentials. */
async function restore(argv: string[], post?: ReturnType<typeof importPoster>) {
  const said: string[] = [];
  const spies = (["log", "error"] as const).map((k) => vi.spyOn(console, k).mockImplementation((...a) => void said.push(a.join(" "))));
  let credentials = 0;
  try {
    const code = await boardRestoreCommand(argv, () => {
      credentials++;
      if (!post) throw new Error("No broker URL");
      return post;
    });
    return { code, said: said.join("\n"), credentials };
  } finally {
    for (const s of spies) s.mockRestore();
  }
}

/** A stand-in for the broker, answering each import with `status` and `reply`; null hangs up without one. */
async function broker<T>(answer: { status: number; reply: unknown } | null, run: (post: ReturnType<typeof importPoster>) => Promise<T>) {
  const got: Array<{ url: string | undefined; method: string | undefined; headers: IncomingHttpHeaders; body: string }> = [];
  const server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => {
      got.push({ url: req.url, method: req.method, headers: req.headers, body: Buffer.concat(chunks).toString("utf8") });
      if (!answer) return void res.destroy();
      res.writeHead(answer.status, { "content-type": "application/json" }).end(typeof answer.reply === "string" ? answer.reply : JSON.stringify(answer.reply));
    });
  }).listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  try {
    return { ...(await run(importPoster(`ws://127.0.0.1:${(server.address() as AddressInfo).port}/v1/ws`, { clientId: "id", clientSecret: "secret" }))), got };
  } finally {
    server.closeAllConnections();
    server.close();
  }
}
const took = { status: 200, reply: { ok: true, projects: [{ key: "demo", items: 2, events: 2, next_item: 3 }, { key: "empty", items: 0, events: 0, next_item: 1 }] } };

// Each test makes git repositories: under the land's load they can pass 5 s.
describe("board-restore", { timeout: 30_000 }, () => {
  it("posts a night's backup whole, equal to the export", async () => {
    const dir = repo();
    await backedUp(dir);
    const { code, said, got } = await broker(took, (post) => restore(["--repo", dir, "--post"], post));
    expect(code).toBe(0);
    expect(got).toHaveLength(1);
    expect(got[0]).toMatchObject({ method: "POST", url: "/v1/board/import", headers: { "content-type": "application/json", "cf-access-client-id": "id", "cf-access-client-secret": "secret" } });
    expect(got[0]!.body).toBe(JSON.stringify(fullBoard()));
    expect(said).toContain("Restored: demo (2 items, 2 events), empty (0 items, 0 events).");
  });

  it("says what a backup holds, sends nothing and reads no credentials without --post", async () => {
    const dir = repo();
    const sha = await backedUp(dir);
    const { code, said, credentials } = await restore(["--repo", dir]);
    expect({ code, credentials }).toEqual({ code: 0, credentials: 0 });
    expect(said).toMatch(new RegExp(`^Backup ${sha.slice(0, 10)} of \\d{4}-\\d\\d-\\d\\d, taken 2026-12-01T10:00:00\\.000Z, through event 3\\.\\nIt is whole: 13 files, each as it was backed up\\.\\nIt holds 2 projects:\\n  demo   2 items, 2 events\\n  empty  0 items, 0 events\\nand for every project 1 rule, 1 event\\.\\nNothing was sent\\.`));
  });

  it("writes the document with --out", async () => {
    const dir = repo();
    await backedUp(dir);
    const out = join(mkdtempSync(join(tmpdir(), "restore-out-")), "board.json");
    expect((await restore(["--repo", dir, "--out", out])).code).toBe(0);
    expect(readFileSync(out, "utf8")).toBe(`${JSON.stringify(fullBoard())}\n`);
    const nowhere = await restore(["--repo", dir, "--out", join(out, "x"), "--post"]);
    expect(nowhere).toMatchObject({ code: 1, credentials: 0, said: expect.stringMatching(/Can't write --out .* Nothing was sent\.$/) });
  });

  it("restores an older commit's board, from when board.json was the whole of it", async () => {
    const dir = repo();
    const old = { ...fullBoard(), last_event_seq: 2 };
    writeFileSync(join(dir, "board.json"), `${JSON.stringify(old, null, 2)}\n`);
    commitAll(dir);
    const ref = git(dir, "rev-parse", "HEAD");
    await backedUp(dir);
    const { code, said, got } = await broker(took, (post) => restore(["--repo", dir, "--ref", ref, "--post"], post));
    expect(code).toBe(0);
    expect(got[0]!.body).toBe(JSON.stringify(old));
    expect(said).toContain("through event 2.\nIt is whole: one board.json, from before backups were cut into files.");
  });

  it("refuses a commit with a file missing or changed: names it, writes nothing and sends nothing", async () => {
    const file = "board/demo/events-0001.jsonl";
    for (const [change, why] of [
      [(path: string) => rmSync(path), `${file} is missing`],
      [(path: string) => appendFileSync(path, "{}\n"), `${file} is damaged`],
    ] as const) {
      const dir = repo();
      const whole = await backedUp(dir);
      change(join(dir, file));
      commitAll(dir);
      const out = join(dir, "out.json");
      const { code, said, credentials, got } = await broker(took, (post) => restore(["--repo", dir, "--out", out, "--post"], post));
      expect({ code, credentials, got, out: existsSync(out) }).toEqual({ code: 1, credentials: 0, got: [], out: false });
      expect(said).toContain(`Not restored: ${why}`);
      expect(said).toContain(`Nothing was written or sent.\nAnother backup may be whole. List them with\n  git -C ${dir} log --oneline -- board.json`);
      expect((await restore(["--repo", dir, "--ref", whole])).code).toBe(0);
    }
  });

  it("reads the commit, whatever a night that stopped halfway left in the folder", async () => {
    const dir = repo();
    await backedUp(dir);
    writeFileSync(join(dir, "board.json"), "{ half");
    rmSync(join(dir, "board", "demo"), { recursive: true });
    writeFileSync(join(dir, "board", "_all", "events-0001.jsonl"), "{ half");
    const { code, got } = await broker(took, (post) => restore(["--repo", dir, "--post"], post));
    expect(code).toBe(0);
    expect(got[0]!.body).toBe(JSON.stringify(fullBoard()));
  });

  it("says what to do when BobNet refuses the board, or doesn't answer", async () => {
    const dir = repo();
    await backedUp(dir);
    const said = async (answer: Parameters<typeof broker>[0]) => {
      const r = await broker(answer, (post) => restore(["--repo", dir, "--post"], post));
      expect({ code: r.code, sent: r.got.length }).toEqual({ code: 1, sent: 1 });
      return r.said;
    };
    const exists = await said({ status: 409, reply: { ok: false, code: "conflict", message: "Project demo exists; an import brings new projects only, never into one the board has" } });
    expect(exists).toContain("Not restored: BobNet answered 409, conflict: Project demo exists");
    expect(exists).toContain("If an earlier try ended without an answer, that try went in: the board is restored");
    expect(exists).toContain("it needs an empty BobNet");
    const silent = await said(null);
    expect(silent).toMatch(/No answer from BobNet \(.+\)\. The board may have gone in all the same, whole or not at all\.\nRun the same command again: if it then says 409/);
    expect(await said({ status: 403, reply: { ok: false, code: "forbidden", message: "Only the owner" } })).toContain("A whole backup goes only into an empty BobNet");
    expect(await said({ status: 502, reply: "<html>" })).toContain("BobNet answered 502, with no reply this command can read.");
    expect(await said({ status: 302, reply: "" })).toContain("BobNet's sign-in didn't accept this laptop");
    // A page, or anything else that isn't the broker's yes, is no restore.
    expect(await said({ status: 200, reply: "<html>" })).toContain("Not restored: BobNet answered 200");
  });

  it("says so when the laptop isn't set up to send", async () => {
    const dir = repo();
    await backedUp(dir);
    expect(await restore(["--repo", dir, "--post"])).toMatchObject({ code: 1, said: expect.stringContaining("Not sent: this laptop isn't set up for BobNet: No broker URL.") });
  });

  it("refuses what isn't a backup it can read, saying what it is", async () => {
    const dir = repo();
    writeFileSync(join(dir, "README.md"), "x");
    commitAll(dir);
    expect(await restore(["--repo", dir])).toMatchObject({ code: 1, said: expect.stringMatching(/has no board\.json, so it isn't a board backup/) });
    expect(await restore(["--repo", dir, "--ref", "nope"])).toMatchObject({ code: 1, said: expect.stringContaining(`git can't read nope in ${dir}`) });
    expect(await restore(["--repo", join(dir, "gone")])).toMatchObject({ code: 1, said: expect.stringContaining("there is no such folder") });
    for (const [text, why] of [
      ['{"format":"bobnet-board-files","version":2}', 'version 2, which this release doesn\'t know.\nNothing was written or sent.\nA newer BobNet release may have made this backup'],
      ['{"format":"bobnet-board","version":2}', 'version 2, which this release doesn\'t know.\nNothing was written or sent.\nA newer BobNet release may have made this backup'],
      ['{"format":"bobnet-board","version":1}', "the board in it isn't a whole board export: exported_at"],
      ["{ half", "board.json is damaged: it isn't JSON"],
    ] as const) {
      writeFileSync(join(dir, "board.json"), text);
      commitAll(dir);
      expect(await restore(["--repo", dir])).toMatchObject({ code: 1, said: expect.stringContaining(why) });
    }
    expect(await restore([])).toMatchObject({ code: 2, said: expect.stringContaining("--repo is needed") });
    expect(await restore(["--rep", dir])).toMatchObject({ code: 2, said: expect.stringContaining("board-restore --repo <path>") });
  });
});
