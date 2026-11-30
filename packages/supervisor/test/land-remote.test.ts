import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { BoardOpInput } from "@bobnet/protocol";
import { afterEach, describe, expect, it } from "vitest";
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

/** git in `cwd`, as Luigi unless the env says otherwise. */
const g = (cwd: string, ...args: string[]) => execFileSync("git", ["-C", cwd, "-c", "user.name=Luigi", "-c", "user.email=luigi@x", ...args], { encoding: "utf8" }).trim();

/**
 * A bare origin with v2, the seed clone that moves it, the host's clone and the worker's worktree on
 * luigi/work. The host's land script does what `mode` says: ok pushes HEAD to v2; held, flaky and fail
 * exit 4, 3 and 1; move pushes a commit to v2 from the seed, then fails; gate waits for the go file,
 * then pushes. prepare.sh fails while prepare-fails exists.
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
  move) git -C ${seed} pull -q --rebase origin v2 && echo moved > ${seed}/moved && git -C ${seed} add moved && git -C ${seed} -c user.name=Seed -c user.email=s@x commit -qm moved && git -C ${seed} push -q origin HEAD:v2; echo "tests failed"; exit 1;;
  gate) while [ ! -f ${root}/go ]; do sleep 0.05; done; git push -q origin HEAD:v2 && echo "landed: $(git rev-parse --short HEAD)";;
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
  return { root, origin, seed, host, host2, worker, land, prepare, mode, commit, advance, tip, refs, go: () => writeFileSync(join(root, "go"), "") };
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
async function boot(net: FakeNetwork, laptop: string, yaml: string, opts: { machine?: () => Machine; dir?: string } = {}) {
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
    log: quiet,
    sandboxCheck: async () => null,
    ownerCheck: async () => false,
    sleep: net.sleep,
    releases: null,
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

  it("refuses a wrong sha, repo, ref or grant before the slot: nothing queues, nothing runs", async () => {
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
    for (const [over, error] of refusals) {
      const body = { ...landOf(f), ...over };
      expect(await p.replyTo(await p.send(body))).toMatchObject({ re: "land", ok: false, error: expect.stringMatching(error) });
    }
    const asker = await rawPlacer(net, "mbp-2");
    expect(await asker.replyTo(await asker.send({ ...landOf(f), ref: "refs/bobnet/land/mbp-2/w_1" }))).toMatchObject({ ok: false, error: "supervisor@mbp-2 may not land bobnet here: its remote entry's land doesn't list it" });
    await tick(50);
    expect(p.got.filter((b) => b["event"] === "land")).toEqual([]);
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
