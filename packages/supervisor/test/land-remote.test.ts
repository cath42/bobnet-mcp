import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Logger } from "@bobnet/client/log";
import { type BoardOpInput, LIMITS } from "@bobnet/protocol";
import { afterEach, describe, expect, it } from "vitest";
import { GhCiPoll } from "../src/ci-poll.ts";
import { parseSupervisorConfig } from "../src/config.ts";
import type { Machine } from "../src/land-host.ts";
import { Policy } from "../src/policy.ts";
import { Store } from "../src/store.ts";
import { Supervisor } from "../src/supervisor.ts";
import { fakeQuery, quiet, tick, until } from "./fakes.ts";
import { FakeNetwork } from "./network.ts";

// BOB-190 build B, ADR 0020: a land placed by load on another laptop's supervisor. Real git (a bare
// origin, the host's clone, the worker's worktree, in a temp dir) and real supervisors on the
// FakeNetwork: ubu1 (and ubu2) host, mbp-1 places. Nothing here touches the live config or a remote.

const POLICY = new Policy(`rules: []`);
const SLOW = { timeout: 60_000 };

const dirs: string[] = [];
const stores = new Set<Store>();
const running: Supervisor[] = [];
afterEach(async () => {
  await Promise.all(running.splice(0).map((s) => s.shutdown()));
  await tick(20);
  for (const s of stores) s.close();
  stores.clear();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

const temp = (prefix: string) => {
  const d = mkdtempSync(join(tmpdir(), prefix));
  dirs.push(d);
  return d;
};

/** The env without git's author and committer, so `-c user.name` holds whoever runs the suite (a land sets them to its worker). */
const gitEnv = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^GIT_(AUTHOR|COMMITTER)_/.test(k)));
/** git in `cwd`, as Luigi. */
const g = (cwd: string, ...args: string[]) => execFileSync("git", ["-C", cwd, "-c", "user.name=Luigi", "-c", "user.email=luigi@x", ...args], { encoding: "utf8", env: gitEnv }).trim();

/**
 * A bare origin with v2, the seed clone that moves it, the host's clone and the worker's worktree on
 * luigi/work. The host's land script does what `mode` says: ok pushes HEAD to v2; held, flaky and fail
 * exit 4, 3 and 1; loudfail and loudok print the
 * loud file first, then fail and push; move pushes a commit to v2 from the seed, then fails; gate waits for the go file,
 * then pushes; freed waits for the free file,
 * prints BOBNET_FREE_SLOT twice, then does as gate. prepare.sh fails while prepare-fails exists.
 */
function fixture() {
  const root = temp("bobnet-landr-");
  const origin = join(root, "bobnet-mcp.git");
  execFileSync("git", ["init", "-q", "--bare", "-b", "v2", origin]);
  const seed = join(root, "seed");
  execFileSync("git", ["clone", "-q", origin, seed], { stdio: "ignore" });
  g(seed, "symbolic-ref", "HEAD", "refs/heads/v2");
  writeFileSync(join(seed, "README"), "one\n");
  g(seed, "add", ".");
  g(seed, "commit", "-qm", "init");
  g(seed, "push", "-q", "origin", "HEAD:v2");
  const host = join(root, "ubu1-bobnet");
  execFileSync("git", ["clone", "-q", origin, host]);
  const host2 = join(root, "ubu2-bobnet");
  execFileSync("git", ["clone", "-q", origin, host2]);
  const worker = join(root, "mbp-luigi");
  execFileSync("git", ["clone", "-q", origin, worker]);
  g(worker, "checkout", "-q", "-b", "luigi/work");
  const script = (name: string, body: string) => {
    const f = join(root, name);
    writeFileSync(f, `#!/bin/sh\n${body}\n`);
    chmodSync(f, 0o755);
    return f;
  };
  const land = script(
    "land.sh",
    `mode=$(cat ${root}/mode 2>/dev/null || echo ok)
echo "author=$GIT_AUTHOR_NAME committer=$GIT_COMMITTER_NAME in $(pwd)"
case $mode in
  ok) git push -q origin HEAD:v2 && echo "landed: $(git rev-parse --short HEAD)";;
  held) echo "held by the hold"; exit 4;;
  flaky) echo "a flake"; exit 3;;
  fail) echo "tests failed"; exit 1;;
  loudfail) cat ${root}/loud; echo "tests failed"; exit 1;;
  loudok) cat ${root}/loud; git push -q origin HEAD:v2 && echo "landed: $(git rev-parse --short HEAD)";;
  move) git -C ${seed} pull -q --rebase origin v2 && echo moved > ${seed}/moved && git -C ${seed} add moved && git -C ${seed} -c user.name=Seed -c user.email=s@x commit -qm moved && git -C ${seed} push -q origin HEAD:v2; echo "tests failed"; exit 1;;
  gate) while [ ! -f ${root}/go ]; do sleep 0.05; done; [ -f ${root}/abort ] && exit 9; git push -q origin HEAD:v2 && echo "landed: $(git rev-parse --short HEAD)";;
  freed) while [ ! -f ${root}/free ]; do sleep 0.05; done; echo BOBNET_FREE_SLOT; echo BOBNET_FREE_SLOT; while [ ! -f ${root}/go ]; do sleep 0.05; done; git push -q origin HEAD:v2 && echo "landed: $(git rev-parse --short HEAD)";;
esac`,
  );
  const prepare = script("prepare.sh", `echo prepared >> ${root}/prepared\n[ ! -f ${root}/prepare-fails ]`);
  const mode = (m: string) => writeFileSync(join(root, "mode"), m);
  /** A commit on `cwd`'s branch touching `file`; its sha. */
  const commit = (cwd: string, file: string, text: string, message = `edit ${file}`) => {
    writeFileSync(join(cwd, file), text);
    g(cwd, "add", file);
    g(cwd, "commit", "-qm", message);
    return g(cwd, "rev-parse", "HEAD");
  };
  /** Moves v2 from the seed: a commit there, pushed. */
  const advance = (file: string, text: string) => {
    g(seed, "pull", "-q", "--rebase", "origin", "v2");
    const sha = commit(seed, file, text);
    g(seed, "push", "-q", "origin", "HEAD:v2");
    return sha;
  };
  const tip = () => g(origin, "rev-parse", "v2");
  const refs = (prefix = "refs/bobnet/land") => g(origin, "for-each-ref", "--format=%(refname)", prefix).split("\n").filter(Boolean);
  const go = () => writeFileSync(join(root, "go"), "");
  /** The gated run gives up instead of pushing. */
  const abort = () => {
    writeFileSync(join(root, "abort"), "");
    go();
  };
  /** `clone`'s fetches from origin wait until the fetch-go file is there: a host's slow fetch (BOB-301). */
  const slowFetch = (clone: string) => g(clone, "config", "remote.origin.uploadpack", script("upload-pack.sh", `while [ ! -f ${root}/fetch-go ]; do sleep 0.05; done\nexec git upload-pack "$@"`));
  const fetchGo = () => writeFileSync(join(root, "fetch-go"), "");
  return { root, origin, seed, host, host2, worker, land, prepare, mode, commit, advance, tip, refs, go, abort, slowFetch, fetchGo };
}
type Fixture = ReturnType<typeof fixture>;

const HOST_YAML = (f: Fixture, clone: string, state: string, extra = "") => `
orchestrator: Bob
state_dir: ${state}
land_room_load: 0.7
remote:
  supervisor@mbp-1: { land: [bobnet] }
  supervisor@mbp-2: { upgrade: true }
projects:
  bobnet:
    path: ${clone}
    land: { command: [${f.land}], target: origin/v2, held_exit: 4, flaky_exit: 3, prepare: [${f.prepare}] }
    roles: {}
${extra}`;

/** A supervisor on `laptop`, its machine as `machine()` says. */
async function boot(net: FakeNetwork, laptop: string, yaml: string, opts: { machine?: () => Machine; dir?: string; log?: Logger } = {}) {
  const dir = opts.dir ?? temp("bobnet-landr-state-");
  const store = new Store(join(dir, "supervisor.db"));
  stores.add(store);
  const link = net.link(laptop);
  const { queryFn, sessions } = fakeQuery();
  const sup = new Supervisor({
    config: parseSupervisorConfig(yaml.replaceAll("$STATE", dir), (d) => d),
    policy: POLICY,
    store,
    broker: link,
    queryFn,
    log: opts.log ?? quiet,
    sandboxCheck: async () => null,
    ownerCheck: async () => false,
    sleep: net.sleep,
    releases: null,
    ciPoll: new GhCiPoll(quiet, async () => {
      throw new Error("no gh in tests");
    }),
    ...(opts.machine ? { machine: opts.machine } : {}),
  });
  const boardOps: BoardOpInput[] = [];
  link.boardOp = (async (_as: string, op: BoardOpInput) => {
    boardOps.push(op);
    return { ref: null, seq: 1 };
  }) as typeof link.boardOp;
  link.onPush = (f) => sup.onPush(f);
  await sup.start();
  running.push(sup);
  return { sup, store, link, sessions, dir, boardOps };
}

const linux = (load = 0.2, cpus = 16) => () => ({ platform: "linux", cpus, load_per_core: load });

/** A bare stand-in for mbp-1's supervisor: sends raw requests to ubu1 and keeps what comes back. */
async function rawPlacer(net: FakeNetwork, laptop = "mbp-1") {
  const link = net.link(laptop);
  await link.register({ name: "supervisor", supervisor: true });
  const got: Array<Record<string, unknown>> = [];
  link.onPush = (f) => {
    if (f.t !== "deliver") return;
    got.push(JSON.parse(f.msg.body) as Record<string, unknown>);
    link.sendRaw({ t: "ack", as: "supervisor", ids: [f.msg.id] });
  };
  const send = async (body: Record<string, unknown>, to = "supervisor@ubu1") => (await link.request<{ id: string }>({ t: "send", as: "supervisor", to: [to], body: JSON.stringify(body) })).id;
  const replyTo = async (id: string) => {
    await until(() => got.some((b) => b["req"] === id && "re" in b), 20_000);
    return got.find((b) => b["req"] === id && "re" in b)!;
  };
  const events = (id: string) => got.filter((b) => b["event"] === "land" && b["req"] === id);
  const ended = async (id: string) => {
    await until(() => events(id).some((e) => e["stage"] === "ended"), 30_000);
    return events(id).find((e) => e["stage"] === "ended")!;
  };
  return { link, got, send, replyTo, events, ended };
}

/** The worker's HEAD pushed to its land ref, as the placer pushes it, and the land request for it. */
function landOf(f: Fixture, over: Record<string, unknown> = {}, worker = "w_1") {
  const sha = g(f.worker, "rev-parse", "HEAD");
  const ref = `refs/bobnet/land/mbp-1/${worker}`;
  g(f.worker, "push", "-q", "--force", "origin", `HEAD:${ref}`);
  return { v: 2, op: "land", project: "bobnet", repo: repoOf(f.origin), ref, sha, author: { name: "Luigi", email: "luigi@x" }, worker, by: "Luigi", ...over };
}

/** owner/name as repoName reads a path: its last two segments. */
const repoOf = (path: string) => path.split("/").slice(-2).join("/").replace(/\.git$/, "");

describe("the host, serving (ADR 0020 §1, §4 steps 3-4; BOB-291)", SLOW, () => {
  it("answers room: platform, cpus, load per core, slots, the asked projects it lands for the asker, and room", async () => {
    const f = fixture();
    const net = new FakeNetwork();
    let load = 0.2;
    const ubu = await boot(net, "ubu1", HOST_YAML(f, f.host, "$STATE"), { machine: () => ({ platform: "linux", cpus: 16, load_per_core: load }) });
    const p = await rawPlacer(net);
    const room = await p.replyTo(await p.send({ v: 2, op: "room", projects: ["bobnet", "helix"] }));
    expect(room).toEqual({ v: 2, re: "room", req: expect.any(String), ok: true, platform: "linux", cpus: 16, load_per_core: 0.2, slots: { size: 1, busy: 0, queued: 0 }, lands: ["bobnet"], room: true });
    // At the line or above it, no room; nor with the slot taken.
    load = 0.7;
    expect(await p.replyTo(await p.send({ v: 2, op: "room", projects: ["bobnet"] }))).toMatchObject({ load_per_core: 0.7, room: false });
    load = 0.1;
    ubu.sup.takeSlot("bobnet", "Casper", "a probe");
    expect(await p.replyTo(await p.send({ v: 2, op: "room" }))).toMatchObject({ slots: { size: 1, busy: 1, queued: 0 }, lands: ["bobnet"], room: false });
    // An address in the list without the land grant lands nothing here; one not in it is refused.
    const other = await rawPlacer(net, "mbp-2");
    expect(await other.replyTo(await other.send({ v: 2, op: "room", projects: ["bobnet"] }))).toMatchObject({ ok: true, lands: [] });
    const stranger = await rawPlacer(net, "mbp-3");
    expect(await stranger.replyTo(await stranger.send({ v: 2, op: "room" }))).toMatchObject({ ok: false, error: expect.stringMatching(/isn't in this supervisor's remote list/) });
  });

  it("runs a land of a pushed ref in its own slot, as remote:<laptop>/<worker>, in a detached land worktree under state_dir", async () => {
    const f = fixture();
    const net = new FakeNetwork();
    const ubu = await boot(net, "ubu1", HOST_YAML(f, f.host, "$STATE"), { machine: linux() });
    const p = await rawPlacer(net);
    const sha = f.commit(f.worker, "a.txt", "a\n", "BOB-1 a");
    f.mode("gate");
    const id = await p.send(landOf(f));
    expect(await p.replyTo(id)).toEqual({ v: 2, re: "land", req: id, ok: true, stage: "queued", position: 0 });
    await until(() => p.events(id).some((e) => e["stage"] === "running"), 20_000);
    expect(p.events(id)[0]).toMatchObject({ stage: "running", head: sha });
    expect(ubu.sup.slotStatus().holders).toEqual([expect.objectContaining({ holder: "remote:mbp-1/w_1", author: "Luigi", label: "land bobnet for Luigi@mbp-1" })]);
    expect(ubu.sup.snapshot().supervisor.slots).toEqual({ size: 1, busy: 1, queued: 0, holders: [{ label: "land bobnet for Luigi@mbp-1", since: expect.any(String) }] });
    f.go();
    expect(await p.ended(id)).toMatchObject({ outcome: "landed", code: 0, pushed: sha, rebased: null, output: expect.stringMatching(/^author=Luigi committer=Luigi in \S+\/land\/bobnet\/0\n/) });
    expect(f.tip()).toBe(sha);
    expect(ubu.sup.slotStatus().holders).toEqual([]);
    // The worktree is detached and kept for the next land; the fetched ref is gone from the clone.
    expect(g(join(ubu.dir, "land", "bobnet", "0"), "rev-parse", "--abbrev-ref", "HEAD")).toBe("HEAD");
    expect(g(f.host, "for-each-ref", "refs/bobnet")).toBe("");
    // The host reports no slot_run for another laptop's land: the placer does.
    expect(ubu.boardOps.filter((o) => o.op === "slot_run")).toEqual([]);
  });

  it("resets and cleans the kept worktree to the sha: an untracked file from a run before goes", async () => {
    const f = fixture();
    const net = new FakeNetwork();
    const ubu = await boot(net, "ubu1", HOST_YAML(f, f.host, "$STATE"), { machine: linux() });
    const p = await rawPlacer(net);
    f.commit(f.worker, "a.txt", "a\n");
    await p.ended(await p.send(landOf(f)));
    const wt = join(ubu.dir, "land", "bobnet", "0");
    writeFileSync(join(wt, "left-behind"), "x");
    writeFileSync(join(wt, "README"), "edited in place\n");
    const sha = f.commit(f.worker, "b.txt", "b\n");
    expect(await p.ended(await p.send(landOf(f)))).toMatchObject({ outcome: "landed", pushed: sha });
    expect(existsSync(join(wt, "left-behind"))).toBe(false);
    expect(g(wt, "status", "--porcelain")).toBe("");
  });

  it("refuses a wrong sha, repo, ref or grant before the slot: nothing queues, nothing runs; a refusal after the land is recorded is also its ended event", async () => {
    const f = fixture();
    const net = new FakeNetwork();
    const ubu = await boot(net, "ubu1", HOST_YAML(f, f.host, "$STATE"), { machine: linux() });
    const p = await rawPlacer(net);
    f.commit(f.worker, "a.txt", "a\n");
    const before = f.tip();
    const refusals: Array<[Record<string, unknown>, RegExp]> = [
      [{ sha: "b".repeat(40) }, /refs\/bobnet\/land\/mbp-1\/w_1 is at [0-9a-f]{12}, not the sha sent \(bbbbbbbbbbbb\)/],
      [{ repo: "cath42/other" }, /this laptop's clone of bobnet .* is .*bobnet-mcp on origin, not cath42\/other/],
      [{ ref: "refs/bobnet/land/mbp-2/w_1" }, /the land ref of w_1 from mbp-1 is refs\/bobnet\/land\/mbp-1\/w_1, not refs\/bobnet\/land\/mbp-2\/w_1/],
      [{ project: "helix" }, /supervisor@mbp-1 may not land helix here/],
      [{ ref: "refs/bobnet/land/mbp-1/w_9", worker: "w_9" }, /git fetch origin refs\/bobnet\/land\/mbp-1\/w_9 failed/],
    ];
    const recorded: string[] = [];
    for (const [over, error] of refusals) {
      const body = { ...landOf(f), ...over };
      const id = await p.send(body);
      expect(await p.replyTo(id)).toMatchObject({ re: "land", ok: false, error: expect.stringMatching(error) });
      if (ubu.store.remoteLand(id)) recorded.push(id);
    }
    const asker = await rawPlacer(net, "mbp-2");
    expect(await asker.replyTo(await asker.send({ ...landOf(f), ref: "refs/bobnet/land/mbp-2/w_1" }))).toMatchObject({ ok: false, error: "supervisor@mbp-2 may not land bobnet here: its remote entry's land doesn't list it" });
    await tick(50);
    // The sha, repo and fetch refusals come after the land is recorded (BOB-301): each is its ended event, refused, and nothing else.
    expect(recorded).toHaveLength(3);
    for (const id of recorded) expect(p.events(id)).toEqual([expect.objectContaining({ stage: "ended", outcome: "refused" })]);
    expect(p.got.filter((b) => b["event"] === "land")).toHaveLength(3);
    expect(ubu.store.openRemoteLands()).toEqual([]);
    expect(ubu.store.auditLog(100).filter((a) => a.action === "slot")).toEqual([]);
    expect(existsSync(join(ubu.dir, "land"))).toBe(false);
    expect(f.tip()).toBe(before);
  });
});

describe("the host, running (ADR 0020 §4 steps 4-5, §6; BOB-292)", SLOW, () => {
  async function host(extra = "") {
    const f = fixture();
    const net = new FakeNetwork();
    const ubu = await boot(net, "ubu1", HOST_YAML(f, f.host, "$STATE", extra), { machine: linux() });
    const p = await rawPlacer(net);
    return { f, net, ubu, p };
  }

  it("landed: prepare first, then the command as the worker's author; a tip behind is rebased onto the target as that author", async () => {
    const { f, p } = await host();
    const sha = f.commit(f.worker, "a.txt", "a\n");
    const base = f.advance("other.txt", "theirs\n");
    const e = await p.ended(await p.send(landOf(f, { author: { name: "Toad", email: "toad@x" } })));
    expect(e).toMatchObject({ stage: "ended", outcome: "landed", code: 0, timed_out: false, base, rebased: { from: sha, to: e["pushed"] }, output: expect.stringMatching(/^author=Toad committer=Toad /) });
    expect(e["pushed"]).not.toBe(sha);
    expect(f.tip()).toBe(e["pushed"]);
    expect(g(f.origin, "log", "-1", "--format=%an %cn", "v2")).toBe("Luigi Toad");
    expect(g(f.origin, "rev-parse", "v2~1")).toBe(base);
    expect(execFileSync("cat", [join(f.root, "prepared")], { encoding: "utf8" })).toBe("prepared\n");
  });

  it.each([
    ["held", "held", 4, /held by the hold/],
    ["flaky", "flaky", 3, /a flake/],
    ["failed", "fail", 1, /tests failed/],
  ])("%s: the command's exit says so", async (outcome, mode, code, output) => {
    const { f, p } = await host();
    f.commit(f.worker, "a.txt", "a\n");
    const before = f.tip();
    f.mode(mode);
    expect(await p.ended(await p.send(landOf(f)))).toMatchObject({ stage: "ended", outcome, code, timed_out: false, pushed: null, output: expect.stringMatching(output) });
    expect(f.tip()).toBe(before);
  });

  /** 30,000 characters of a test run's output, much of it what JSON escapes: colour codes, quotes, tabs, newlines, emoji. */
  const LOUD = Array.from({ length: 600 }, (_, i) => `\u001b[31m✗\u001b[39m\t"case ${i}" 😀 \\path\\to`).join("\n").padStart(30_000, "=") + "\n";

  it.each([
    ["failed", "loudfail", 1, /tests failed\n$/],
    ["landed", "loudok", 0, /landed: [0-9a-f]+\n$/],
  ])("%s with output well past the broker's limit: the ended event and land_status both arrive, with the outcome and the output's tail (BOB-378)", async (outcome, mode, code, tail) => {
    const { f, net, ubu, p } = await host();
    writeFileSync(join(f.root, "loud"), LOUD);
    f.commit(f.worker, "a.txt", "a\n");
    f.mode(mode);
    const id = await p.send(landOf(f));
    const e = await p.ended(id);
    expect(e).toMatchObject({ outcome, code, timed_out: false, output: expect.stringMatching(tail) });
    const status = await p.replyTo(await p.send({ v: 2, op: "land_status", id }));
    expect(status).toMatchObject({ ok: true, id, stage: "ended", outcome, code, output: expect.stringMatching(tail) });
    for (const out of [e, status]) {
      const output = String(out["output"]);
      // Cut at its start only, and to what fits, not to a stub.
      expect(output).toMatch(/^…/);
      expect(LOUD + output.slice(output.lastIndexOf("\n", output.length - 2) + 1)).toContain(output.slice(1));
      expect(JSON.stringify(out).length).toBeGreaterThan(LIMITS.bodyChars - 1100);
    }
    for (const b of net.between("supervisor@ubu1", "supervisor@mbp-1")) expect(b.length).toBeLessThanOrEqual(LIMITS.bodyChars);
    expect(ubu.store.auditLog(100).filter((a) => a.action === "remote:undeliverable")).toEqual([]);
  });

  it("refused with git's own long error: its ended event arrives, with the error's tail (BOB-378)", async () => {
    const { f, net, p } = await host();
    f.commit(f.worker, "a.txt", "a\n");
    // The checkout of the land worktree fails with a long message: a hook's output, which git's error carries.
    const hook = join(f.host, ".git", "hooks", "post-checkout");
    writeFileSync(hook, `#!/bin/sh\ni=0; while [ $i -lt 900 ]; do echo "hook line $i of a long failure" >&2; i=$((i+1)); done; exit 1\n`);
    chmodSync(hook, 0o755);
    const e = await p.ended(await p.send(landOf(f)));
    expect(e).toMatchObject({ outcome: "refused", output: expect.stringMatching(/hook line 899 of a long failure/) });
    for (const b of net.between("supervisor@ubu1", "supervisor@mbp-1")) expect(b.length).toBeLessThanOrEqual(LIMITS.bodyChars);
  });

  it("BOBNET_FREE_SLOT frees the slot while the command runs on; its end is the land's outcome (BOB-347)", async () => {
    const { f, ubu, p } = await host();
    const sha = f.commit(f.worker, "a.txt", "a\n");
    f.mode("freed");
    const id = await p.send(landOf(f));
    await until(() => p.events(id).some((e) => e["stage"] === "running"), 20_000);
    // A run queued behind the land is given the slot while the land still runs.
    expect(ubu.sup.takeSlot("bobnet", "Casper", "a probe")).toEqual({ queued: true, position: 1 });
    writeFileSync(join(f.root, "free"), "");
    await until(() => ubu.sup.slotStatus().holders.some((h) => h.label === "a probe"), 20_000);
    expect(ubu.sup.slotStatus().holders).toHaveLength(1);
    expect(p.events(id).some((e) => e["stage"] === "ended")).toBe(false);
    expect(ubu.store.lastAudit("remote:land:slot-freed")).toMatchObject({ worker: "w_1" });
    f.go();
    expect(await p.ended(id)).toMatchObject({ outcome: "landed", code: 0, pushed: sha, output: expect.stringMatching(/BOBNET_FREE_SLOT\n/) });
    expect(f.tip()).toBe(sha);
  });

  it("stale, behind: a tip that doesn't rebase onto the target; the command never runs", async () => {
    const { f, p } = await host();
    f.commit(f.worker, "README", "mine\n");
    const base = f.advance("README", "theirs\n");
    const e = await p.ended(await p.send(landOf(f)));
    expect(e).toMatchObject({ stage: "ended", outcome: "stale", stale: "behind", base, output: expect.stringMatching(/CONFLICT/) });
    expect(e).not.toHaveProperty("code");
    expect(p.events(e["req"] as string).map((x) => x["stage"])).toEqual(["ended"]);
    expect(f.tip()).toBe(base);
  });

  it("stale, moved: the target moved during the run and HEAD lacks it, told by git", async () => {
    const { f, p } = await host();
    f.commit(f.worker, "a.txt", "a\n");
    const before = f.tip();
    f.mode("move");
    const e = await p.ended(await p.send(landOf(f)));
    expect(e).toMatchObject({ stage: "ended", outcome: "stale", stale: "moved", code: 1, base: before });
    expect(f.tip()).not.toBe(before);
  });

  it("refused: prepare fails, naming the step; the command never runs", async () => {
    const { f, p } = await host();
    f.commit(f.worker, "a.txt", "a\n");
    writeFileSync(join(f.root, "prepare-fails"), "");
    const e = await p.ended(await p.send(landOf(f)));
    expect(e).toMatchObject({ stage: "ended", outcome: "refused", output: expect.stringMatching(/^prepare: \S+prepare\.sh failed \(exit 1\)/) });
    expect(p.events(e["req"] as string).map((x) => x["stage"])).toEqual(["ended"]);
  });

  it("refused: the host's own env_command and requires_env, as ADR 0002 §4.4 has them", async () => {
    const f = fixture();
    const envSh = join(f.root, "env.sh");
    writeFileSync(envSh, "#!/bin/sh\necho \"export PGHOST='db'\"\n");
    chmodSync(envSh, 0o755);
    const net = new FakeNetwork();
    const yaml = HOST_YAML(f, f.host, "$STATE").replace("prepare: [", `env_command: [${envSh}], requires_env: [PGHOST, PGPASSWORD], prepare: [`);
    await boot(net, "ubu1", yaml, { machine: linux() });
    const p = await rawPlacer(net);
    f.commit(f.worker, "a.txt", "a\n");
    expect(await p.ended(await p.send(landOf(f)))).toMatchObject({ outcome: "refused", output: "the environment: PGPASSWORD must be set on ubu1" });
  });

  it("a land is recorded before its fetch: land_status answers it queued through a slow fetch, and another land of the same worker is refused (BOB-301)", async () => {
    const { f, ubu, p } = await host();
    f.commit(f.worker, "a.txt", "a\n");
    f.slowFetch(f.host);
    const id = await p.send(landOf(f));
    await until(() => ubu.store.openRemoteLands().length === 1, 20_000);
    expect(await p.replyTo(await p.send({ v: 2, op: "land_status", id }))).toMatchObject({ ok: true, id, stage: "queued", position: 0 });
    const again = await p.send(landOf(f));
    expect(await p.replyTo(again)).toMatchObject({ ok: false, error: "a land of w_1 is already here" });
    expect(p.got.some((b) => b["req"] === id && "re" in b)).toBe(false);
    f.fetchGo();
    expect(await p.replyTo(id)).toMatchObject({ ok: true, stage: "queued", position: 0 });
    expect(await p.ended(id)).toMatchObject({ outcome: "landed" });
    expect(p.events(again)).toEqual([]);
    expect(ubu.store.auditLog(100).filter((a) => a.action.startsWith("remote:land:"))).toHaveLength(1);
  });

  it("land_status answers a land's latest stage to its placer, and unknown to anyone else or for an id it doesn't know", async () => {
    const { f, net, p } = await host();
    f.commit(f.worker, "a.txt", "a\n");
    f.mode("gate");
    const id = await p.send(landOf(f));
    await until(() => p.events(id).length === 1, 20_000);
    expect(await p.replyTo(await p.send({ v: 2, op: "land_status", id }))).toMatchObject({ ok: true, id, stage: "running", head: expect.stringMatching(/^[0-9a-f]{40}$/) });
    f.go();
    await p.ended(id);
    expect(await p.replyTo(await p.send({ v: 2, op: "land_status", id }))).toMatchObject({ ok: true, id, stage: "ended", outcome: "landed", pushed: expect.stringMatching(/^[0-9a-f]{40}$/) });
    expect(await p.replyTo(await p.send({ v: 2, op: "land_status", id: "m_nope" }))).toMatchObject({ ok: true, id: "m_nope", stage: "unknown" });
    const other = await rawPlacer(net, "mbp-2");
    expect(await other.replyTo(await other.send({ v: 2, op: "land_status", id }))).toMatchObject({ ok: true, stage: "unknown" });
  });

  it("keeps its lands 24 h: an older one is gone from the store at the next land", async () => {
    const { f, ubu, p } = await host();
    ubu.store.putRemoteLand({ req: "m_old", sender: "supervisor@mbp-1", project: "bobnet", worker: "w_0", sha: "a".repeat(40), stage: "ended", event: "{}" });
    const db = (ubu.store as unknown as { db: { prepare(s: string): { run(...a: unknown[]): void } } }).db;
    db.prepare("UPDATE remote_lands SET created_at = ? WHERE req = 'm_old'").run(new Date(Date.now() - 25 * 3_600_000).toISOString());
    f.commit(f.worker, "a.txt", "a\n");
    const id = await p.send(landOf(f));
    await p.ended(id);
    expect(ubu.store.remoteLand("m_old")).toBeNull();
    expect(ubu.store.remoteLand(id)).toMatchObject({ stage: "ended" });
  });

  it("lost at start: a land it was running when it stopped ends lost, and the placer hears it", async () => {
    const f = fixture();
    const net = new FakeNetwork();
    const p = await rawPlacer(net);
    const dir = temp("bobnet-landr-state-");
    const first = new Store(join(dir, "supervisor.db"));
    first.putRemoteLand({ req: "m_mid", sender: "supervisor@mbp-1", project: "bobnet", worker: "w_1", sha: "a".repeat(40), stage: "running", event: JSON.stringify({ v: 2, event: "land", req: "m_mid", stage: "running" }) });
    first.close();
    const ubu = await boot(net, "ubu1", HOST_YAML(f, f.host, "$STATE"), { machine: linux(), dir });
    expect(await p.ended("m_mid")).toEqual({ v: 2, event: "land", req: "m_mid", stage: "ended", outcome: "lost", output: expect.stringMatching(/restarted mid-land/) });
    expect(ubu.store.openRemoteLands()).toEqual([]);
  });
});

const PLACER_YAML = (f: Fixture, opts: { hosts?: string; linux?: boolean; hold?: string } = {}) => `
orchestrator: Bob
state_dir: $STATE
land_hosts: ${opts.hosts ?? "[ubu1, ubu2]"}
projects:
  bobnet:
    path: ${f.worker}
    board: service
    ${opts.hold ? `hold_file: ${opts.hold}` : ""}
    land: { command: [${f.root}/here.sh], target: origin/v2, flaky_exit: 3, linux: ${opts.linux ?? true} }
    rebase: { onto: origin/v2 }
    roles: { luigi: { dir: ${f.worker}, name: Luigi } }
`;

/** ubu1 and ubu2 as hosts (each its own clone and load), mbp-1 placing; a worker of mbp-1's with a commit to land. */
async function placing(opts: { loads?: [number, number]; placer?: Parameters<typeof PLACER_YAML>[1]; ubu2?: (f: Fixture) => string; log?: Logger } = {}) {
  const f = fixture();
  writeFileSync(join(f.root, "here.sh"), `#!/bin/sh\necho "ran here"\ngit push -q origin HEAD:v2 && echo "landed: $(git rev-parse --short HEAD)"\n`);
  chmodSync(join(f.root, "here.sh"), 0o755);
  const net = new FakeNetwork();
  const loads = [...(opts.loads ?? [0.2, 0.2])];
  const ubu1 = await boot(net, "ubu1", HOST_YAML(f, f.host, "$STATE"), { machine: () => ({ platform: "linux", cpus: 16, load_per_core: loads[0]! }) });
  const ubu2 = await boot(net, "ubu2", opts.ubu2?.(f) ?? HOST_YAML(f, f.host2, "$STATE"), { machine: () => ({ platform: "linux", cpus: 8, load_per_core: loads[1]! }) });
  const mbp = await boot(net, "mbp-1", PLACER_YAML(f, opts.placer), { machine: () => ({ platform: "darwin", cpus: 8, load_per_core: 3 }), ...(opts.log ? { log: opts.log } : {}) });
  const w = mbp.sup.spawn({ project: "bobnet", role: "luigi", task: "BOB-7 a fix", tasks: [], session: null });
  await until(() => mbp.sessions.length === 1);
  const land = () => mbp.sup.land(w.id);
  /** What mbp-1 sent each host, by op. */
  const sent = (host: string, op: string) => net.between("supervisor@mbp-1", `supervisor@${host}`).filter((b) => JSON.parse(b)["op"] === op);
  return { f, net, ubu1, ubu2, mbp, w, land, loads, sent };
}

const slotRuns = (ops: BoardOpInput[]) => ops.filter((o): o is Extract<BoardOpInput, { op: "slot_run" }> => o.op === "slot_run");

describe("the placer (ADR 0020 §2-§5, design §3, §4 step 6, §5; BOB-293)", SLOW, () => {
  it("of two hosts with room, the lower load wins, and the land runs there, not here", async () => {
    const s = await placing({ loads: [0.5, 0.2] });
    const sha = s.f.commit(s.f.worker, "a.txt", "a\n", "BOB-7 a fix\n\nFixes: BOB-7");
    const r = await s.land();
    expect(r).toMatchObject({ ok: true, output: expect.stringMatching(/^Ran on ubu2 \(load 0\.2\/core, slot free; mbp-1 is the fall-back\)\.\n\n/) });
    expect(r.output).not.toMatch(/ran here/);
    expect(s.f.tip()).toBe(sha);
    expect(s.sent("ubu1", "room")).toHaveLength(1);
    expect(s.sent("ubu1", "land")).toHaveLength(0);
    expect(s.sent("ubu2", "land")).toHaveLength(1);
    expect(s.ubu2.store.auditLog(50).some((a) => a.action === "remote:land:landed")).toBe(true);
  });

  it("with room on both, a tie goes to the list's order", async () => {
    const s = await placing({ loads: [0.3, 0.3] });
    s.f.commit(s.f.worker, "a.txt", "a\n");
    expect((await s.land()).output).toMatch(/^Ran on ubu1 /);
  });

  it("with no room anywhere, it queues on the host with the shortest queue, and says so", async () => {
    const s = await placing({ loads: [0.9, 0.1] });
    // ubu1: over its load, its slot busy, none queued. ubu2: slot busy and one queued.
    s.ubu1.sup.takeSlot("bobnet", "Casper", "a probe");
    s.ubu2.sup.takeSlot("bobnet", "Casper", "a probe");
    s.ubu2.sup.takeSlot("bobnet", "Homer", "a probe");
    const sha = s.f.commit(s.f.worker, "a.txt", "a\n");
    const landing = s.land();
    await until(() => s.ubu1.sup.slotStatus().queue.length === 1, 20_000);
    expect(s.ubu1.sup.slotStatus().queue[0]).toMatchObject({ holder: "remote:mbp-1/" + s.w.id, label: "land bobnet for Luigi@mbp-1" });
    s.ubu1.sup.freeSlot("Casper");
    const r = await landing;
    expect(r.output).toMatch(/^Ran on ubu1 \(load 0\.9\/core, queued 1st; no land host had room; mbp-1 is the fall-back\)\.\n\n/);
    expect(s.f.tip()).toBe(sha);
    expect(s.sent("ubu2", "land")).toHaveLength(0);
  });

  it("a held project lands here, and says why; the hosts aren't asked", async () => {
    const f0 = temp("bobnet-hold-");
    const hold = join(f0, "land-hold");
    writeFileSync(hold, JSON.stringify({ reason: "red main" }));
    const s = await placing({ placer: { hold } });
    s.f.commit(s.f.worker, "a.txt", "a\n");
    const r = await s.land();
    expect(r.output).toMatch(/^Ran on mbp-1: bobnet is held \(red main\), and the hold is read here\.\n\n\S+here\.sh exited 0\n\nran here/);
    expect(s.sent("ubu1", "room")).toEqual([]);
  });

  it.each([
    ["hasn't declared linux", { linux: false }],
    ["has no land_hosts", { hosts: "[]" }],
  ])("a project that %s lands here as before: no hosts asked, no first line", async (_what, placer) => {
    const s = await placing({ placer });
    const sha = s.f.commit(s.f.worker, "a.txt", "a\n");
    const r = await s.land();
    expect(r).toMatchObject({ ok: true, output: expect.stringMatching(/^\S+here\.sh exited 0\n\nran here/) });
    expect(s.f.tip()).toBe(sha);
    expect(s.net.log.filter((m) => m.from === "supervisor@mbp-1" && m.to.some((t) => t.startsWith("supervisor@ubu")))).toEqual([]);
    expect(s.f.refs()).toEqual([]);
  });

  it("one refusal goes to the next host, and the first line names it", async () => {
    // ubu1's clone is of another repository: it refuses the land before its slot.
    const s = await placing({ loads: [0.1, 0.4] });
    g(s.f.host, "remote", "set-url", "origin", join(s.f.root, "other", "elsewhere.git"));
    execFileSync("git", ["init", "-q", "--bare", join(s.f.root, "other", "elsewhere.git")]);
    s.f.commit(s.f.worker, "a.txt", "a\n");
    const r = await s.land();
    expect(r.output).toMatch(/^Ran on ubu2 \(load 0\.4\/core, slot free; ubu1 refused: this laptop's clone of bobnet .* is other\/elsewhere on origin, not \S+; mbp-1 is the fall-back\)\.\n\n/);
    expect(s.sent("ubu1", "land")).toHaveLength(1);
    expect(s.sent("ubu2", "land")).toHaveLength(1);
  });

  it("with no candidate, it lands here, the fall-back, and says why for each host", async () => {
    // ubu2 grants mbp-1 nothing to land; ubu1 drops off.
    const s = await placing({ ubu2: (f) => HOST_YAML(f, f.host2, "$STATE").replace("supervisor@mbp-1: { land: [bobnet] }", "supervisor@mbp-1: { upgrade: true }") });
    s.net.disconnect("ubu1");
    s.f.commit(s.f.worker, "a.txt", "a\n");
    const r = await s.land();
    expect(r).toMatchObject({ ok: true, output: expect.stringMatching(/^Ran on mbp-1, the fall-back: ubu1 is offline; ubu2 has no grant for bobnet\.\n\n\S+here\.sh exited 0\n\nran here/) });
    expect(s.f.refs()).toEqual([]);
  });

  it("reports the land's slot run for its worker as land@<host>, and the push with the fixes the host's commits carry", async () => {
    const s = await placing({ loads: [0.1, 0.5] });
    s.f.advance("other.txt", "theirs\n");
    s.f.commit(s.f.worker, "a.txt", "a\n", "BOB-7 a fix\n\nFixes: BOB-7");
    const r = await s.land();
    expect(r.output).toMatch(/^Ran on ubu1 \(load 0\.1\/core, slot free; mbp-1 is the fall-back\)\.\n\nYour tip was behind origin\/v2, so ubu1 rebased it first: [0-9a-f]{8} → [0-9a-f]{8}/);
    await until(() => slotRuns(s.mbp.boardOps).length === 2 && s.mbp.boardOps.some((o) => o.op === "push"), 10_000);
    expect(slotRuns(s.mbp.boardOps).map((o) => [o.name, o.status])).toEqual([["land@ubu1", "running"], ["land@ubu1", "passed"]]);
    expect(slotRuns(s.ubu1.boardOps)).toEqual([]);
    const push = s.mbp.boardOps.find((o): o is Extract<BoardOpInput, { op: "push" }> => o.op === "push")!;
    expect(push).toMatchObject({ project: "bobnet", branch: "v2", sha: s.f.tip(), fixes: [{ ref: "BOB-7", sha: s.f.tip(), subject: "BOB-7 a fix" }] });
    // The worker's branch is rebased onto v2 after the land, as for a local one: the landed commit drops out.
    expect(r.output).toMatch(/Then: Rebased luigi\/work onto origin\/v2/);
    expect(g(s.f.worker, "rev-parse", "HEAD")).toBe(s.f.tip());
  });

  it("pushes HEAD to its land ref for the host and deletes it after; at start it deletes any of its own left behind", async () => {
    const s = await placing();
    s.f.commit(s.f.worker, "a.txt", "a\n");
    await s.land();
    await until(() => s.f.refs().length === 0, 10_000);
    // A ref of a run that is gone, and another laptop's, on the remote.
    g(s.f.worker, "push", "-q", "origin", "HEAD:refs/bobnet/land/mbp-1/w_gone");
    g(s.f.worker, "push", "-q", "origin", "HEAD:refs/bobnet/land/mbp-2/w_theirs");
    await s.mbp.sup.shutdown();
    s.net.disconnect("mbp-1");
    s.net.link("mbp-1").connected = true;
    await boot(s.net, "mbp-1", PLACER_YAML(s.f), { machine: linux() });
    await until(() => s.f.refs().length === 1, 10_000);
    expect(s.f.refs()).toEqual(["refs/bobnet/land/mbp-2/w_theirs"]);
  });

  it("finishes as a local land: a failed run there refuses that HEAD here; a flaky one gets one more run", async () => {
    const s = await placing();
    s.f.commit(s.f.worker, "a.txt", "a\n");
    s.f.mode("flaky");
    expect(await s.land()).toMatchObject({ ok: false, output: expect.stringMatching(/^Ran on ubu1 [^\n]+\n\nFlaky, not refused \(exit 3\)/) });
    s.f.mode("fail");
    expect(await s.land()).toMatchObject({ ok: false, output: expect.stringMatching(/^Ran on ubu1 [^\n]+\n\nThe land command on ubu1 exited 1\n\n[\s\S]*tests failed/) });
    expect(await s.land()).toMatchObject({ ok: false, output: expect.stringMatching(/^Not landed\. Nothing has changed since your last land was refused/) });
    expect(s.sent("ubu1", "land")).toHaveLength(2);
  });

  it("a failed run there with output well past the broker's limit is a refused land here with the output's tail, not a lost one (BOB-378)", async () => {
    const s = await placing();
    writeFileSync(join(s.f.root, "loud"), 'a "quoted" line\n'.repeat(2000));
    s.f.commit(s.f.worker, "a.txt", "a\n");
    s.f.mode("loudfail");
    expect(await s.land()).toMatchObject({ ok: false, output: expect.stringMatching(/^Ran on ubu1 [^\n]+\n\nThe land command on ubu1 exited 1\n\n…[\s\S]*tests failed\n$/) });
    expect(s.sent("ubu1", "land_status")).toHaveLength(0);
  });
});

/** Moves the network's clock `step` s at a time until `p` settles: the placer's waits are on it. */
async function drive<T>(net: FakeNetwork, p: Promise<T>, step = 10): Promise<T> {
  let done = false;
  void p.finally(() => (done = true)).catch(() => {});
  while (!done) {
    net.advance(step);
    await tick(20);
  }
  return p;
}

/** Drops what reaches `laptop` from `from` while `on()` says so: a host or a placer gone deaf to the other. */
function deafen(sup: Supervisor, link: FakeNetwork["link"] extends (l: string) => infer L ? L : never, from: string, on: () => boolean, only: (body: string) => boolean = () => true) {
  link.onPush = (f) => {
    if (on() && f.t === "deliver" && f.msg.from === from && only(f.msg.body)) return;
    sup.onPush(f);
  };
}

describe("failures: design §6's table, the git check and lost (ADR 0020 §6; BOB-294)", SLOW, () => {
  it("room gets no answer in 10 s: that host isn't a candidate, and the land goes elsewhere", async () => {
    const s = await placing({ loads: [0.1, 0.5] });
    deafen(s.ubu1.sup, s.ubu1.link, "supervisor@mbp-1", () => true, (b) => b.includes('"op":"room"'));
    const sha = s.f.commit(s.f.worker, "a.txt", "a\n");
    const r = await drive(s.net, s.land());
    expect(r.output).toMatch(/^Ran on ubu2 \(load 0\.5\/core, slot free; ubu1 didn't answer; mbp-1 is the fall-back\)\./);
    expect(s.f.tip()).toBe(sha);
  });

  it("the push of the land ref fails: refused, naming the push; nothing ran, so the HEAD isn't burnt", async () => {
    const s = await placing();
    const hook = join(s.f.origin, "hooks", "pre-receive");
    writeFileSync(hook, "#!/bin/sh\necho 'no land refs here' >&2\nexit 1\n");
    chmodSync(hook, 0o755);
    const sha = s.f.commit(s.f.worker, "a.txt", "a\n");
    expect(await s.land()).toMatchObject({ ok: false, output: expect.stringMatching(/^Not landed\. The land ref: git push --force origin HEAD:refs\/bobnet\/land\/mbp-1\/w_\w+ failed \(exit 1\), so nothing ran:[\s\S]*no land refs here/) });
    expect(s.sent("ubu1", "land")).toEqual([]);
    rmSync(hook);
    expect(await s.land()).toMatchObject({ ok: true, output: expect.stringMatching(/^Ran on ubu1 /) });
    expect(s.f.tip()).toBe(sha);
  });

  it("land is refused by every candidate: each in turn, then the Mac, the fall-back, naming each refusal", async () => {
    const s = await placing({ loads: [0.1, 0.4] });
    for (const clone of [s.f.host, s.f.host2]) g(clone, "remote", "set-url", "origin", "https://github.com/cath42/elsewhere.git");
    const sha = s.f.commit(s.f.worker, "a.txt", "a\n");
    const r = await s.land();
    expect(r).toMatchObject({ ok: true, output: expect.stringMatching(/^Ran on mbp-1, the fall-back: ubu1 refused: this laptop's clone of bobnet .* is cath42\/elsewhere on origin, not \S+; ubu2 refused: [^\n]+\.\n\n\S+here\.sh exited 0\n\nran here/) });
    expect(s.f.tip()).toBe(sha);
    await until(() => s.f.refs().length === 0, 10_000);
  });

  it("land gets no reply, and it ran: land_status after 60 s, and the land is followed to its end", async () => {
    const s = await placing();
    // The host's reply to the land is lost; its events come.
    deafen(s.mbp.sup, s.mbp.link, "supervisor@ubu1", () => true, (b) => b.includes('"re":"land"'));
    const sha = s.f.commit(s.f.worker, "a.txt", "a\n");
    const landing = s.land();
    await until(() => s.ubu1.store.openRemoteLands().length === 0 && s.ubu1.store.auditLog(50).some((a) => a.action === "remote:land:landed"), 20_000);
    const r = await drive(s.net, landing);
    expect(r).toMatchObject({ ok: true, output: expect.stringMatching(/^Ran on ubu1 \(load 0\.2\/core, slot free; mbp-1 is the fall-back\)\.\n\nThe land command on ubu1 exited 0/) });
    expect(s.sent("ubu1", "land_status").length).toBeGreaterThanOrEqual(1);
    expect(s.sent("ubu2", "land")).toEqual([]);
    expect(s.f.tip()).toBe(sha);
  });

  it("the host's fetch outlasts the land reply wait: land_status says queued, so the placer follows it there, and it runs once (BOB-301)", async () => {
    const s = await placing();
    s.f.slowFetch(s.f.host);
    const sha = s.f.commit(s.f.worker, "a.txt", "a\n");
    const landing = s.land();
    await until(() => s.ubu1.store.openRemoteLands().length === 1, 20_000);
    // Past the 60 s reply wait and a few quiet asks, the host still fetching.
    for (let i = 0; i < 30; i++) {
      s.net.advance(10);
      await tick(20);
    }
    expect(s.sent("ubu1", "land_status").length).toBeGreaterThanOrEqual(1);
    expect(s.ubu1.store.openRemoteLands()).toEqual([expect.objectContaining({ stage: "queued" })]);
    s.f.fetchGo();
    const r = await drive(s.net, landing);
    expect(r).toMatchObject({ ok: true, output: expect.stringMatching(/^Ran on ubu1 \(load 0\.2\/core, slot free; mbp-1 is the fall-back\)\.\n\nThe land command on ubu1 exited 0/) });
    expect(r.output).not.toMatch(/ran here/);
    expect(s.sent("ubu1", "land")).toHaveLength(1);
    expect(s.sent("ubu2", "land")).toEqual([]);
    expect(s.ubu1.store.auditLog(50).filter((a) => a.action.startsWith("remote:land:"))).toEqual([expect.objectContaining({ action: "remote:land:landed" })]);
    expect(s.ubu2.store.auditLog(50).filter((a) => a.action.startsWith("remote:land:"))).toEqual([]);
    expect(s.f.tip()).toBe(sha);
  });

  it("land gets no reply, and it didn't run: land_status says unknown, and the next candidate takes it", async () => {
    const s = await placing();
    // ubu1 never hears the land, but answers everything else.
    deafen(s.ubu1.sup, s.ubu1.link, "supervisor@mbp-1", () => true, (b) => b.includes('"op":"land"'));
    const sha = s.f.commit(s.f.worker, "a.txt", "a\n");
    const r = await drive(s.net, s.land());
    expect(r.output).toMatch(/^Ran on ubu2 \(load 0\.2\/core, slot free; ubu1 didn't answer the land; mbp-1 is the fall-back\)\./);
    expect(s.sent("ubu1", "land_status")).toHaveLength(1);
    expect(s.f.tip()).toBe(sha);
  });

  it("the host goes quiet mid-land, 3 asks 60 s apart unanswered, and git shows the commits on the line: landed", async () => {
    const s = await placing();
    let quiet = false;
    deafen(s.ubu1.sup, s.ubu1.link, "supervisor@mbp-1", () => quiet);
    deafen(s.mbp.sup, s.mbp.link, "supervisor@ubu1", () => quiet);
    const sha = s.f.commit(s.f.worker, "a.txt", "a\n");
    s.f.mode("gate");
    const landing = s.land();
    await until(() => s.ubu1.store.openRemoteLands()[0]?.stage === "running", 20_000);
    quiet = true;
    s.f.go();
    await until(() => s.f.tip() === sha, 20_000);
    const r = await drive(s.net, landing);
    expect(r).toMatchObject({ ok: true, output: expect.stringMatching(/^Ran on ubu1 [^\n]+\n\nThe land command on ubu1 exited 0\n\nubu1 went quiet mid-land, but git shows your commits on origin\/v2\./) });
    expect(s.sent("ubu1", "land_status")).toHaveLength(3);
    expect(s.mbp.store.auditLog(50).some((a) => a.action === "land:ok")).toBe(true);
  });

  it("the host goes quiet mid-land and git shows the commits aren't on the line: lost, which doesn't burn the HEAD", async () => {
    const s = await placing();
    let quiet = false;
    deafen(s.ubu1.sup, s.ubu1.link, "supervisor@mbp-1", () => quiet);
    deafen(s.mbp.sup, s.mbp.link, "supervisor@ubu1", () => quiet);
    const sha = s.f.commit(s.f.worker, "a.txt", "a\n");
    s.f.mode("gate");
    const landing = s.land();
    await until(() => s.ubu1.store.openRemoteLands()[0]?.stage === "running", 20_000);
    quiet = true;
    const r = await drive(s.net, landing);
    expect(r).toMatchObject({ ok: false, output: expect.stringMatching(/^Ran on ubu1 [^\n]+\n\nLost, not refused: ubu1 went quiet mid-land; git shows your commits aren't on origin\/v2\. This run doesn't count against your HEAD; land again\.$/) });
    expect(s.sent("ubu1", "land_status")).toHaveLength(3);
    // The host comes back, its run gives up; the same HEAD lands.
    s.f.abort();
    await until(() => s.ubu1.sup.slotStatus().holders.length === 0, 20_000);
    quiet = false;
    rmSync(join(s.f.root, "abort"));
    s.f.mode("ok");
    expect(await s.land()).toMatchObject({ ok: true, output: expect.stringMatching(/^Ran on ubu1 /) });
    expect(s.f.tip()).toBe(sha);
  });

  it("the host restarted mid-land: at its start the land ends lost, and the placer says so", async () => {
    const s = await placing();
    const sha = s.f.commit(s.f.worker, "a.txt", "a\n");
    s.f.mode("gate");
    const landing = s.land();
    await until(() => s.ubu1.store.openRemoteLands()[0]?.stage === "running", 20_000);
    // ubu1's supervisor dies (its run's child is told to give up), and starts again on the same state.
    await s.ubu1.sup.shutdown();
    s.net.disconnect("ubu1");
    s.net.link("ubu1").connected = true;
    await boot(s.net, "ubu1", HOST_YAML(s.f, s.f.host, "$STATE"), { machine: linux(), dir: s.ubu1.dir });
    const r = await landing;
    expect(r).toMatchObject({ ok: false, output: expect.stringMatching(/^Ran on ubu1 [^\n]+\n\nLost, not refused: This host's supervisor restarted mid-land, so the land's run died with it\. This run doesn't count against your HEAD/) });
    // The old run's child gives up, and its slot is freed before the test's stores close.
    s.f.abort();
    await until(() => s.ubu1.sup.slotStatus().holders.length === 0, 20_000);
    expect(s.f.tip()).not.toBe(sha);
  });

  it("the placer restarted mid-land: what the host pushes stays pushed, its ended event is logged and dropped, and the sweep deletes the ref", async () => {
    const logged: string[] = [];
    const log: Logger = { ...quiet, info: (msg: string) => void logged.push(msg) };
    const s = await placing();
    const sha = s.f.commit(s.f.worker, "a.txt", "a\n");
    s.f.mode("gate");
    void s.land().catch(() => {});
    await until(() => s.ubu1.store.openRemoteLands()[0]?.stage === "running", 20_000);
    await s.mbp.sup.shutdown();
    s.net.disconnect("mbp-1");
    s.net.link("mbp-1").connected = true;
    await boot(s.net, "mbp-1", PLACER_YAML(s.f), { machine: linux(), log });
    await until(() => s.f.refs().length === 0, 10_000);
    s.f.go();
    await until(() => logged.includes("a land event for no land placed here; dropped"), 20_000);
    expect(s.f.tip()).toBe(sha);
    expect(s.ubu1.store.auditLog(50).some((a) => a.action === "remote:land:landed")).toBe(true);
    await until(() => s.ubu1.sup.slotStatus().holders.length === 0, 20_000);
  });
});
