import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { GhCiPoll } from "../src/ci-poll.ts";
import { BACKUPS_DIR, type ConfigMarker, MARKER_FILE, readMarker, sha256, STAGED_FILE, writeMarker } from "../src/config-change.ts";
import { configNotice, configOverdueNotice, configTrial, HEALTH_PARTS, TRIAL_MS, type Trial, type TrialOpts, trialStep } from "../src/config-restart.ts";
import { loadSupervisorConfig } from "../src/config.ts";
import { callTool, handlers, serveMcp } from "../src/mcp.ts";
import { Policy } from "../src/policy.ts";
import { Store } from "../src/store.ts";
import { Supervisor } from "../src/supervisor.ts";
import { EXIT_UPGRADE, type Releases } from "../src/upgrade.ts";
import { fakeQuery, quiet, testConfig, tick, until } from "./fakes.ts";
import { FakeNetwork } from "./network.ts";

// BOB-158 build B (ADR 0021 §3, §5; design-A §3.2-§3.4, §8 AC3): a staged supervisor.yaml change
// restarts at idle as an upgrade does, after the checks again and a backup; the next boot tries the
// new file for 120 s and rolls itself back; the outcome goes to whoever asked. Two real supervisors on
// the FakeNetwork (mbp-1 asks, ubu1 is changed); ubu1's config folder is a temp dir, and its boots after
// a switch run bin.ts's own steps (configTrial, loadSupervisorConfig, start, the MCP listen) with a fake
// exit and a fake clock for the 120 s timer. Nothing here reads or writes ~/.config/bobnet.

const SUP_MBP = "supervisor@mbp-1";
const SUP_UBU = "supervisor@ubu1";
const TAG = "v2.0.0-rc.43";

/** ubu1's supervisor.yaml on disk: what the op changes and what a boot after the switch reads. */
const fileText = (stateDir: string, port: number) => `# ubu1's supervisor, kept by hand
orchestrator: Bob
state_dir: ${stateDir} # the db lives here
concurrency: 2 # two workers at most
mcp_port: ${port}
projects:
  helix:
    path: /work/helix
    env:
      HELIX_TOKEN: hunter2-helix-token-value
    roles:
      homer: { dir: /work/helix-homer }
remote:
  supervisor@mbp-1: { spawn: { helix: [homer] }, config: true }
`;

/** ubu1's running config in setup: mbp-1 may change it and upgrade it; a studio project with a lead. */
const UBU = `  studio:
    path: /work/studio
    roles:
      ann: { dir: /work/studio-ann }
      boss: { dir: /work/studio-boss, lead: true }
remote:
  supervisor@mbp-1: { spawn: { studio: [ann] }, config: true, upgrade: true }
`;

/** A release source with the tag installed already, so an upgrade needs no git. */
class InstalledReleases implements Releases {
  readonly root = "/fake/releases";
  missing() {
    return null;
  }
  async installed(tag: string) {
    return tag.slice(1);
  }
  async verify(tag: string) {
    return tag.slice(1);
  }
  async build() {}
  discard() {}
  async check() {}
  switch() {}
  async tagged() {
    return null;
  }
}

const dirs: string[] = [];
const stores = new Set<Store>();
const running: Supervisor[] = [];
const servers: Array<{ close: () => void }> = [];
afterEach(async () => {
  for (const s of servers.splice(0)) s.close();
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

/** A port free now, for a file's mcp_port. */
const freePort = () =>
  new Promise<number>((resolve) => {
    const srv = createServer();
    srv.listen(0, "127.0.0.1", () => {
      const port = (srv.address() as { port: number }).port;
      srv.close(() => resolve(port));
    });
  });

/** A port the test holds, so a listen on it fails EADDRINUSE. */
const holdPort = () =>
  new Promise<{ port: number; srv: Server }>((resolve) => {
    const srv = createServer();
    srv.listen(0, "127.0.0.1", () => resolve({ port: (srv.address() as { port: number }).port, srv }));
  });

/** A config folder that passes start's preflight; its broker config from the environment, never the live one. */
async function configFolder() {
  const dir = temp("bobnet-config-");
  const port = await freePort();
  writeFileSync(join(dir, "supervisor.yaml"), fileText(join(dir, "state"), port));
  writeFileSync(join(dir, "policy.yaml"), "rules: []\n");
  writeFileSync(join(dir, "config.json"), JSON.stringify({ url: "wss://broker.invalid/v1/ws" }));
  const env = { PATH: process.env["PATH"] ?? "", HOME: dir, BOBNET_CONFIG_DIR: dir, BOBNET_CONFIG: join(dir, "config.json"), BOBNET_ACCESS_CLIENT_ID: "id", BOBNET_ACCESS_CLIENT_SECRET: "not-a-real-one" };
  return { dir, env, port, text: () => readFileSync(join(dir, "supervisor.yaml"), "utf8") };
}
type Cfg = Awaited<ReturnType<typeof configFolder>>;

function supervisor(net: FakeNetwork, laptop: string, config: ReturnType<typeof testConfig>, store: Store, cfg?: Cfg) {
  const link = net.link(laptop);
  const { queryFn, sessions } = fakeQuery();
  const restarts: number[] = [];
  const sup = new Supervisor({
    config,
    policy: new Policy("rules: []"),
    store,
    broker: link,
    queryFn,
    log: quiet,
    sandboxCheck: async () => null,
    ownerCheck: async () => false,
    sleep: net.sleep,
    ciPoll: new GhCiPoll(quiet, async () => {
      throw new Error("no gh in tests");
    }),
    releases: cfg ? new InstalledReleases() : null,
    restart: () => restarts.push(EXIT_UPGRADE),
    ...(cfg ? { configDir: cfg.dir, configEnv: cfg.env } : {}),
  });
  link.onPush = (f) => sup.onPush(f);
  running.push(sup);
  return { sup, store, link, sessions, restarts };
}

async function boot(net: FakeNetwork, laptop: string, over: string, cfg?: Cfg) {
  const state = temp("bobnet-config-state-");
  const store = new Store(join(state, "supervisor.db"));
  stores.add(store);
  const s = supervisor(net, laptop, testConfig(state, over), store, cfg);
  await s.sup.start();
  await s.link.register({ name: "Bob" });
  return s;
}

/** A tool as an orchestrator calls it: its JSON result, or its error text thrown. */
async function call(h: ReturnType<typeof handlers>, name: string, args: Record<string, unknown> = {}) {
  const r = await callTool(h, name, args);
  const text = r.content[0]!.text;
  if (r.isError) throw new Error(text);
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    return text as unknown as Record<string, unknown>;
  }
}

async function setup() {
  const net = new FakeNetwork();
  const cfg = await configFolder();
  const ubu = await boot(net, "ubu1", UBU, cfg);
  const mbp = await boot(net, "mbp-1", "");
  const change = (args: Record<string, unknown>) => call(handlers(mbp.sup), "change_supervisor_config", { laptop: "ubu1", ...args });
  /** A remote request that finishes on ubu1: anything waiting for idle looks again. */
  const nudge = () => call(handlers(mbp.sup), "show_supervisor_config", { laptop: "ubu1" });
  /** What mbp-1's orchestrator was told. */
  const bob = () => net.between(SUP_MBP, "Bob@mbp-1");
  /** ubu1's config events to mbp-1, as JSON. */
  const events = () =>
    net
      .between(SUP_UBU, SUP_MBP)
      .map((b) => JSON.parse(b) as Record<string, unknown>)
      .filter((e) => e["event"] === "config");
  return { net, cfg, ubu, mbp, change, nudge, bob, events };
}
type Setup = Awaited<ReturnType<typeof setup>>;

const audits = (store: Store, action = "remote:config") =>
  store
    .auditLog(500)
    .filter((a) => a.action === action)
    .map((a): Record<string, unknown> => ({ actor: a.actor, ...(JSON.parse(a.detail) as Record<string, unknown>) }))
    .reverse();

/** The trial's fake exit, clock and uncaught hook: what bin.ts gets from process. */
function trialOpts() {
  const exits: number[] = [];
  const timers: Array<{ fn: () => void; ms: number; cleared: boolean }> = [];
  const uncaught: Array<{ fn: (err: unknown) => void; off: boolean }> = [];
  const opts: TrialOpts = {
    log: quiet,
    exit: (code) => void exits.push(code),
    timer: (fn, ms) => {
      const t = { fn, ms, cleared: false };
      timers.push(t);
      return () => void (t.cleared = true);
    },
    catchUncaught: (fn) => {
      const u = { fn, off: false };
      uncaught.push(u);
      return () => void (u.off = true);
    },
  };
  return { opts, exits, timers, uncaught };
}

/**
 * ubu1's next process, as bin.ts runs it: configTrial before the config is read, then the config, the
 * supervisor's start, registered, and the MCP listen on the file's mcp_port; once healthy, the outcome.
 * The old process is shut down first, as the service manager's restart does.
 */
async function rebootUbu(s: Setup, t = trialOpts()) {
  running.splice(running.indexOf(s.ubu.sup), 1);
  await s.ubu.sup.shutdown();
  const trial = configTrial(s.cfg.dir, t.opts);
  if (t.exits.length) return { trial, t, next: null, error: null };
  const config = loadSupervisorConfig(s.cfg.dir);
  mkdirSync(config.stateDir, { recursive: true });
  const store = new Store(join(config.stateDir, "supervisor.db"));
  stores.add(store);
  const next = supervisor(s.net, "ubu1", config, store, s.cfg);
  trial.whenHealthy(() => next.sup.reportConfigOutcome());
  let error: Error | null = null;
  try {
    await trialStep(trial, "start", () => next.sup.start());
    // bin.ts: the BrokerConnection's onReady; start() has registered by now.
    trial.ok("register");
    const http = await trialStep(trial, "listen", () => serveMcp(next.sup, { port: config.mcpPort, token: "t", log: quiet }));
    servers.push(http);
  } catch (err) {
    error = err as Error;
  }
  s.ubu = next;
  return { trial, t, next, error };
}

/** Stages a change while ubu1 is busy (a remote request in progress), so it waits. */
async function stageBusy(s: Setup, args: Record<string, unknown>) {
  s.ubu.store.beginRemote("m_busy", "supervisor@mbp-9", "spawn", 2);
  const r = await s.change(args);
  await until(() => s.events().some((e) => e["stage"] === "waiting"));
  return r;
}

const free = async (s: Setup) => {
  s.ubu.store.finishRemote("m_busy", "{}");
  await s.nudge();
};

describe("B1 restart timing, shared with upgrade (BOB-313; AC4)", () => {
  it("when_idle waits on a running worker and waiting names it; once it ends, the switch and the exit (75)", async () => {
    const s = await setup();
    await call(handlers(s.ubu.sup), "spawn_worker", { project: "studio", role: "ann", task: "busy" });
    await until(() => s.ubu.sessions.length === 1);
    const r = await s.change({ patch: [{ path: ["concurrency"], set: 3 }] });
    await until(() => s.bob().length === 1);
    expect(s.bob()).toEqual(["ubu1: supervisor.yaml change staged, restarting when idle (waiting on 1 worker)"]);
    expect(s.events()[0]).toEqual({ v: 2, event: "config", req: expect.any(String), stage: "waiting", backup: r["backup"], from: r["from"], to: r["to"], restart: "when_idle", waiting_on: { workers: 1, runs: 0, requests: 0 } });
    await tick(50);
    expect(s.ubu.restarts).toEqual([]);
    expect(readMarker(s.cfg.dir)).toMatchObject({ stage: "waiting" });
    s.ubu.sessions[0]!.finish();
    await until(() => s.ubu.restarts.length === 1);
    expect(s.ubu.restarts).toEqual([75]);
    expect(readMarker(s.cfg.dir)).toMatchObject({ stage: "restarting" });
  });

  it("a live lead holds when_idle, by name", async () => {
    const s = await setup();
    await call(handlers(s.ubu.sup), "spawn_worker", { project: "studio", role: "boss", task: "lead", as: "lead" });
    await until(() => s.ubu.sessions.length === 1);
    s.ubu.sessions[0]!.turnDone();
    await s.change({ patch: [{ path: ["concurrency"], set: 3 }] });
    await until(() => s.bob().length === 1);
    expect(s.bob()).toEqual(["ubu1: supervisor.yaml change staged, restarting when idle (waiting on 1 worker: Boss (lead))"]);
    expect(s.events()[0]).toMatchObject({ waiting_on: { workers: 1, leads: ["Boss"] } });
    await tick(50);
    expect(s.ubu.restarts).toEqual([]);
  });

  it("now doesn't wait for workers, but waits for a run in a slot", async () => {
    const s = await setup();
    const h = handlers(s.ubu.sup);
    await call(h, "spawn_worker", { project: "studio", role: "ann", task: "busy" });
    await until(() => s.ubu.sessions.length === 1);
    await call(h, "take_slot", { project: "studio", name: "Zoe", label: "land" });
    await s.change({ patch: [{ path: ["concurrency"], set: 3 }], restart: "now" });
    await until(() => s.bob().length === 1);
    expect(s.bob()).toEqual(["ubu1: supervisor.yaml change staged, restarting now (waiting on 1 run)"]);
    expect(s.events()[0]).toMatchObject({ restart: "now", waiting_on: { workers: 0, runs: 1, requests: 0 } });
    await tick(50);
    expect(s.ubu.restarts).toEqual([]);
    await call(h, "free_slot", { name: "Zoe" });
    await until(() => s.ubu.restarts.length === 1);
    // The worker was running all along: now orphans it, as any restart does.
    expect(s.ubu.store.workers({ states: ["running"] })).toHaveLength(1);
  });

  it("another laptop's land queued here holds both ops, now as well as when_idle (ADR 0020)", async () => {
    const s = await setup();
    s.ubu.store.putRemoteLand({ req: "m_land", sender: "supervisor@mbp-2", project: "studio", worker: "w_1", sha: "a".repeat(40), stage: "queued", event: "{}" });
    await s.change({ patch: [{ path: ["concurrency"], set: 3 }], restart: "now" });
    await until(() => s.bob().length === 1);
    expect(s.bob()).toEqual(["ubu1: supervisor.yaml change staged, restarting now (waiting on 1 queued land)"]);
    expect(s.events()[0]).toMatchObject({ waiting_on: { workers: 0, runs: 0, requests: 0, lands: 1 } });
    await tick(50);
    expect(s.ubu.restarts).toEqual([]);
    s.ubu.store.putRemoteLand({ req: "m_land", sender: "supervisor@mbp-2", project: "studio", worker: "w_1", sha: "a".repeat(40), stage: "ended", event: "{}" });
    await s.nudge();
    await until(() => s.ubu.restarts.length === 1);
  });

  it("a queued land holds an upgrade too, now included", async () => {
    const s = await setup();
    s.ubu.store.putRemoteLand({ req: "m_land", sender: "supervisor@mbp-2", project: "studio", worker: "w_1", sha: "a".repeat(40), stage: "queued", event: "{}" });
    await call(handlers(s.mbp.sup), "upgrade_supervisor", { laptop: "ubu1", tag: TAG, restart: "now" });
    await until(() => s.bob().length === 1);
    expect(s.bob()).toEqual(["ubu1: supervisor 2.0.0-rc.43 installed, restarting now (waiting on 1 queued land)"]);
    await tick(50);
    expect(s.ubu.restarts).toEqual([]);
  });

  it("one restart at a time: config and upgrade refuse each other, each saying which", async () => {
    const s = await setup();
    const r = await stageBusy(s, { patch: [{ path: ["concurrency"], set: 3 }] });
    const req = readMarker(s.cfg.dir)!.req;
    await expect(call(handlers(s.mbp.sup), "upgrade_supervisor", { laptop: "ubu1", tag: TAG })).rejects.toThrow(`a supervisor.yaml change (${req}) is under way (waiting); ask again once it has ended`);
    // The change ends (superseded here by none: it switches), so take it away and upgrade instead.
    rmSync(join(s.cfg.dir, MARKER_FILE));
    rmSync(join(s.cfg.dir, STAGED_FILE));
    expect(r["staged"]).toBe(true);
    await call(handlers(s.mbp.sup), "upgrade_supervisor", { laptop: "ubu1", tag: TAG });
    await until(() => s.bob().some((b) => b.includes("installed, restarting when idle")));
    await expect(s.change({ patch: [{ path: ["concurrency"], set: 4 }] })).rejects.toThrow(`an upgrade to ${TAG} is under way (waiting); ask again once it has ended`);
    expect(existsSync(join(s.cfg.dir, MARKER_FILE))).toBe(false);
  });

  it("a new change supersedes one waiting: the first ends failed, and its requester is told", async () => {
    const s = await setup();
    await stageBusy(s, { patch: [{ path: ["concurrency"], set: 3 }] });
    const first = readMarker(s.cfg.dir)!.req;
    await s.change({ patch: [{ path: ["concurrency"], set: 4 }] });
    await until(() => s.bob().length === 3);
    const second = readMarker(s.cfg.dir)!.req;
    expect(s.bob()).toEqual([
      "ubu1: supervisor.yaml change staged, restarting when idle (waiting on 1 remote request)",
      `ubu1: supervisor.yaml change not applied: superseded by ${second}`,
      "ubu1: supervisor.yaml change staged, restarting when idle (waiting on 1 remote request)",
    ]);
    expect(s.events()[1]).toMatchObject({ req: first, stage: "failed", step: "wait", error: `superseded by ${second}` });
  });
});

describe("B2 the switch (BOB-314)", () => {
  it("at idle: the checks again, the backup (0600, newest 20 kept), the marker to restarting, the rename, the hold, restarting, exit 75", async () => {
    const s = await setup();
    const was = s.cfg.text();
    // 22 older backups: once this one is written, the newest 20 stay.
    mkdirSync(join(s.cfg.dir, BACKUPS_DIR), { recursive: true });
    for (let i = 10; i < 32; i++) writeFileSync(join(s.cfg.dir, BACKUPS_DIR, `supervisor.yaml.202501${i}T000000.oldoldol`), "old");
    const r = await s.change({ patch: [{ path: ["concurrency"], set: 3 }] });
    await until(() => s.ubu.restarts.length === 1);
    expect(s.ubu.restarts).toEqual([EXIT_UPGRADE]);
    const backup = String(r["backup"]);
    expect(readFileSync(backup, "utf8")).toBe(was);
    expect(statSync(backup).mode & 0o777).toBe(0o600);
    const kept = readdirSync(join(s.cfg.dir, BACKUPS_DIR)).sort();
    expect(kept).toHaveLength(20);
    expect(kept).toContain(backup.split("/").at(-1));
    expect(kept[0]).toBe("supervisor.yaml.20250113T000000.oldoldol");
    expect(sha256(s.cfg.text())).toBe(r["to"]);
    expect(s.cfg.text()).toContain("concurrency: 3 # two workers at most");
    expect(existsSync(join(s.cfg.dir, STAGED_FILE))).toBe(false);
    expect(readMarker(s.cfg.dir)).toMatchObject({ stage: "restarting", backup, from: r["from"], to: r["to"] });
    // Held: nothing new starts until the exit.
    expect(await call(handlers(s.ubu.sup), "spawn_worker", { project: "studio", role: "ann", task: "x" })).toMatchObject({ note: "queued: this supervisor is restarting into a changed supervisor.yaml; the new process starts it" });
    await until(() => s.bob().length === 2);
    expect(s.bob()).toEqual(["ubu1: supervisor.yaml change staged, restarting when idle", `ubu1: supervisor restarting onto the changed supervisor.yaml (backup ${backup})`]);
    expect(s.events().map((e) => e["stage"])).toEqual(["waiting", "restarting"]);
    expect(audits(s.ubu.store).map((a) => a["stage"] ?? (a["ok"] ? "request" : "refused"))).toEqual(["request", "waiting", "restarting"]);
  });

  it("the file changed under it: failed at the switch, and nothing written", async () => {
    const s = await setup();
    await stageBusy(s, { patch: [{ path: ["concurrency"], set: 3 }] });
    const edited = `${s.cfg.text()}# Casper was here\n`;
    writeFileSync(join(s.cfg.dir, "supervisor.yaml"), edited);
    await free(s);
    await until(() => s.bob().length === 2);
    expect(s.bob()[1]).toBe("ubu1: supervisor.yaml change not applied at the checks at the switch: the file changed under it since the change was checked; show it again and resend");
    expect(s.events()[1]).toMatchObject({ stage: "failed", step: "check" });
    expect(s.cfg.text()).toBe(edited);
    expect(existsSync(join(s.cfg.dir, STAGED_FILE))).toBe(false);
    expect(existsSync(join(s.cfg.dir, MARKER_FILE))).toBe(false);
    expect(existsSync(join(s.cfg.dir, BACKUPS_DIR)) && readdirSync(join(s.cfg.dir, BACKUPS_DIR))).toEqual([]);
    expect(s.ubu.restarts).toEqual([]);
    expect(audits(s.ubu.store).at(-1)).toMatchObject({ actor: SUP_MBP, stage: "failed", step: "check" });
  });

  it("the preflight fails again at the switch (policy.yaml broke meanwhile): failed, and nothing written", async () => {
    const s = await setup();
    const was = s.cfg.text();
    await stageBusy(s, { patch: [{ path: ["concurrency"], set: 3 }] });
    writeFileSync(join(s.cfg.dir, "policy.yaml"), "rules: [ {\n");
    await free(s);
    await until(() => s.bob().length === 2);
    expect(s.bob()[1]).toMatch(/^ubu1: supervisor\.yaml change not applied at the checks at the switch: the preflight failed at the switch: policy\.yaml/);
    expect(s.cfg.text()).toBe(was);
    expect(existsSync(join(s.cfg.dir, STAGED_FILE))).toBe(false);
    expect(existsSync(join(s.cfg.dir, MARKER_FILE))).toBe(false);
    expect(readdirSync(join(s.cfg.dir, BACKUPS_DIR))).toEqual([]);
    expect(s.ubu.restarts).toEqual([]);
  });
});

/** A config folder with a change switched in by hand: the backup, the new file, the marker at `stage`. */
async function switched(stage: ConfigMarker["stage"], extra: Partial<ConfigMarker> = {}) {
  const cfg = await configFolder();
  const old = cfg.text();
  const next = old.replace("concurrency: 2", "concurrency: 3");
  mkdirSync(join(cfg.dir, BACKUPS_DIR), { recursive: true });
  const backup = join(cfg.dir, BACKUPS_DIR, "supervisor.yaml.20261203T120000.abcd1234");
  writeFileSync(backup, old);
  writeFileSync(join(cfg.dir, "supervisor.yaml"), next);
  const marker: ConfigMarker = { req: "m_abcd1234", requester: "orchestrator", backup, from: sha256(old), to: sha256(next), restart: "when_idle", class: "poe", stage, at: new Date().toISOString(), ...extra };
  writeMarker(cfg.dir, marker);
  return { cfg, old, next, backup, marker };
}

describe("B3 the trial start in bin.ts (BOB-315)", () => {
  it("bin.ts runs configTrial before loadSupervisorConfig, and its boot steps through trialStep", () => {
    const bin = readFileSync(join(import.meta.dirname, "..", "src", "bin.ts"), "utf8");
    expect(bin.indexOf("configTrial(dir")).toBeGreaterThan(0);
    expect(bin.indexOf("configTrial(dir")).toBeLessThan(bin.indexOf("loadSupervisorConfig(dir)"));
    expect(bin).toContain('trialStep(trial, "start"');
    expect(bin).toContain('trialStep(trial, "listen"');
    expect(bin).toContain('trial.ok("register")');
    expect(bin).toContain("trial.whenHealthy(");
  });

  it("§3.3's table: none starts as today; waiting is a restart before the switch; restarting is the trial; rolled_back starts as is", async () => {
    const none = await configFolder();
    const t0 = trialOpts();
    const plain = configTrial(none.dir, t0.opts);
    expect(plain.marker).toBeNull();
    expect(plain.trying).toBe(false);
    expect(t0.timers).toEqual([]);

    const w = await switched("waiting");
    writeFileSync(join(w.cfg.dir, "supervisor.yaml"), w.old);
    writeFileSync(join(w.cfg.dir, STAGED_FILE), w.next);
    const t1 = trialOpts();
    expect(configTrial(w.cfg.dir, t1.opts).trying).toBe(false);
    expect(readMarker(w.cfg.dir)).toMatchObject({ stage: "failed", step: "wait", error: "restarted before the switch" });
    expect(existsSync(join(w.cfg.dir, STAGED_FILE))).toBe(false);
    expect(w.cfg.text()).toBe(w.old);
    expect(t1.exits).toEqual([]);

    const r = await switched("restarting");
    const t2 = trialOpts();
    const trial = configTrial(r.cfg.dir, { ...t2.opts, pid: 4242 });
    expect(trial.trying).toBe(true);
    expect(readMarker(r.cfg.dir)).toMatchObject({ stage: "trying", pid: 4242 });
    expect(t2.timers.map((t) => t.ms)).toEqual([TRIAL_MS]);
    expect(TRIAL_MS).toBe(120_000);
    expect(t2.uncaught).toHaveLength(1);

    // The marker said restarting, but the rename never happened: a restart before the switch too.
    const half = await switched("restarting");
    writeFileSync(join(half.cfg.dir, "supervisor.yaml"), half.old);
    writeFileSync(join(half.cfg.dir, STAGED_FILE), half.next);
    const t3 = trialOpts();
    expect(configTrial(half.cfg.dir, t3.opts).trying).toBe(false);
    expect(readMarker(half.cfg.dir)).toMatchObject({ stage: "failed", step: "wait" });
    expect(existsSync(half.backup)).toBe(false);

    // B3 by the positive check (review m2): the old file with no staged file is still the rename not done.
    const gone = await switched("restarting");
    writeFileSync(join(gone.cfg.dir, "supervisor.yaml"), gone.old);
    rmSync(join(gone.cfg.dir, STAGED_FILE), { force: true });
    const t5 = trialOpts();
    expect(configTrial(gone.cfg.dir, t5.opts).trying).toBe(false);
    expect(readMarker(gone.cfg.dir)).toMatchObject({ stage: "failed", step: "wait" });
    expect(gone.cfg.text()).toBe(gone.old);
    // Neither file (missing): tried, so the trial fails and rolls back.
    const neither = await switched("restarting");
    rmSync(join(neither.cfg.dir, "supervisor.yaml"), { force: true });
    expect(configTrial(neither.cfg.dir, trialOpts().opts).trying).toBe(true);

    const rb = await switched("rolled_back", { step: "listen", error: "x" });
    writeFileSync(join(rb.cfg.dir, "supervisor.yaml"), rb.old);
    const t4 = trialOpts();
    expect(configTrial(rb.cfg.dir, t4.opts).trying).toBe(false);
    expect(readMarker(rb.cfg.dir)).toMatchObject({ stage: "rolled_back" });
    expect(t4.timers).toEqual([]);
  });

  it("healthy is all three of start, listen and register: the timer and the uncaught hook stop, and nothing rolls back after", async () => {
    const r = await switched("restarting");
    const t = trialOpts();
    const trial = configTrial(r.cfg.dir, t.opts);
    let reported = 0;
    trial.whenHealthy(() => reported++);
    expect(HEALTH_PARTS).toEqual(["start", "listen", "register"]);
    trial.ok("start");
    trial.ok("register");
    expect(reported).toBe(0);
    trial.ok("listen");
    expect(reported).toBe(1);
    expect(t.timers[0]!.cleared).toBe(true);
    expect(t.uncaught[0]!.off).toBe(true);
    expect(trial.trying).toBe(false);
    expect(trial.failed("listen", new Error("late"))).toBe(false);
    t.timers[0]!.fn();
    expect(t.exits).toEqual([]);
    expect(r.cfg.text()).toBe(r.next);
  });

  it("start throws: the backup is restored, the marker is rolled_back with the step, exit 1", async () => {
    const r = await switched("restarting");
    const t = trialOpts();
    const trial = configTrial(r.cfg.dir, t.opts);
    await expect(trialStep(trial, "start", async () => Promise.reject(new Error("no broker for you")))).rejects.toThrow("no broker for you");
    expect(t.exits).toEqual([1]);
    expect(r.cfg.text()).toBe(r.old);
    expect(readMarker(r.cfg.dir)).toMatchObject({ stage: "rolled_back", step: "start", error: "no broker for you" });
  });

  it("a missing backup at the rollback: rolled_back with restored false, the new file still there, the notice says so (review m1)", async () => {
    const r = await switched("restarting");
    const t = trialOpts();
    const trial = configTrial(r.cfg.dir, t.opts);
    rmSync(r.backup, { force: true });
    await expect(trialStep(trial, "start", async () => Promise.reject(new Error("no broker")))).rejects.toThrow("no broker");
    expect(t.exits).toEqual([1]);
    expect(r.cfg.text()).toBe(r.next);
    const m = readMarker(r.cfg.dir)!;
    expect(m).toMatchObject({ stage: "rolled_back", step: "start", restored: false });
    expect(m.error).toMatch(/^no broker; the backup couldn't be restored/);
    expect(configNotice("ubu1", { stage: "rolled_back", backup: "/c/backups/b1", step: "start", error: "x", restored: false })).toBe(
      "ubu1: supervisor.yaml change rolled back at start: x; rolled back, but the backup could NOT be restored: supervisor.yaml there is still the new file; cp /c/backups/b1 /c/supervisor.yaml by hand",
    );
  });

  it("an uncaught error during the trial rolls back; outside a trial a failed step is the caller's", async () => {
    const r = await switched("restarting");
    const t = trialOpts();
    configTrial(r.cfg.dir, t.opts);
    t.uncaught[0]!.fn(new Error("boom"));
    expect(t.exits).toEqual([1]);
    expect(r.cfg.text()).toBe(r.old);
    expect(readMarker(r.cfg.dir)).toMatchObject({ stage: "rolled_back", step: "uncaught", error: "an uncaught error during the trial: boom" });
    // Once rolled back, the timer firing does nothing more.
    t.timers[0]!.fn();
    expect(t.exits).toEqual([1]);

    const plain = await configFolder();
    const t2 = trialOpts();
    expect(configTrial(plain.dir, t2.opts).failed("start", new Error("x"))).toBe(false);
    expect(t2.exits).toEqual([]);
  });
});

describe("B4 the outcome events (BOB-316)", () => {
  it("applied once the trial is healthy: with the diff, to the requester, every stage audited, the marker removed", async () => {
    const s = await setup();
    const r = await s.change({ patch: [{ path: ["concurrency"], set: 3 }] });
    await until(() => s.ubu.restarts.length === 1);
    await until(() => s.events().length === 2);
    const { trial, t, error } = await rebootUbu(s);
    expect(error).toBeNull();
    expect(t.exits).toEqual([]);
    expect(trial.trying).toBe(false);
    await until(() => s.events().length === 3);
    expect(s.events()[2]).toEqual({ v: 2, event: "config", req: expect.any(String), stage: "applied", backup: r["backup"], from: r["from"], to: r["to"], restart: "when_idle", diff: r["diff"] });
    expect(existsSync(join(s.cfg.dir, MARKER_FILE))).toBe(false);
    expect(s.cfg.text()).toContain("concurrency: 3");
    await until(() => s.bob().length === 3);
    expect(s.bob()[2]).toBe(`ubu1: supervisor.yaml change applied (backup ${String(r["backup"])})`);
    // The new process's own audit row; the old process's has the request, waiting and restarting.
    expect(audits(s.ubu.store)).toEqual([expect.objectContaining({ actor: SUP_MBP, stage: "applied", diff: r["diff"], backup: r["backup"] })]);
    // On the requester: each event it got, a remote:config row.
    expect(audits(s.mbp.store).filter((a) => a["stage"]).map((a) => a["stage"])).toEqual(["waiting", "restarting", "applied"]);
  });

  it("failed for a restart before the switch: reported once healthy, the staged file and marker gone, the file as it was", async () => {
    const s = await setup();
    const was = s.cfg.text();
    await stageBusy(s, { patch: [{ path: ["concurrency"], set: 3 }] });
    const { error } = await rebootUbu(s);
    expect(error).toBeNull();
    await until(() => s.events().length === 2);
    expect(s.events()[1]).toMatchObject({ stage: "failed", step: "wait", error: "restarted before the switch" });
    await until(() => s.bob().length === 2);
    expect(s.bob()[1]).toBe("ubu1: supervisor.yaml change not applied: restarted before the switch");
    expect(s.cfg.text()).toBe(was);
    expect(existsSync(join(s.cfg.dir, MARKER_FILE))).toBe(false);
    expect(existsSync(join(s.cfg.dir, STAGED_FILE))).toBe(false);
    expect(audits(s.ubu.store)).toEqual([expect.objectContaining({ stage: "failed", step: "wait" })]);
  });
});

describe("B5 the requester (BOB-317)", () => {
  it("routes config events only from the asked address and for a change it sent, told once per stage", async () => {
    const s = await setup();
    await stageBusy(s, { patch: [{ path: ["concurrency"], set: 3 }] });
    expect(s.bob()).toHaveLength(1);
    const sent = s.mbp.store.remoteSentList().find((r) => r.op === "config")!.message_id!;
    const event = (req: string, stage = "restarting") => JSON.stringify({ v: 2, event: "config", req, stage, backup: "/b" });
    // The same stage again: not told twice.
    await s.ubu.link.request({ t: "send", as: "supervisor", to: [SUP_MBP], body: event(sent, "waiting") });
    // From an address the change didn't go to.
    const evil = s.net.link("evil");
    await evil.register({ name: "supervisor" });
    await evil.request({ t: "send", as: "supervisor", to: [SUP_MBP], body: event(sent) });
    // For a req never sent, and for one sent as another op.
    await s.ubu.link.request({ t: "send", as: "supervisor", to: [SUP_MBP], body: event("m_never_sent") });
    const show = await s.nudge();
    expect(show["laptop"]).toBe("ubu1");
    const sentShow = s.mbp.store.remoteSentList().find((r) => r.op === "config_show")!.message_id!;
    await s.ubu.link.request({ t: "send", as: "supervisor", to: [SUP_MBP], body: event(sentShow) });
    await tick(50);
    expect(s.bob()).toHaveLength(1);
    // From ubu1, for the change, a new stage: told.
    await s.ubu.link.request({ t: "send", as: "supervisor", to: [SUP_MBP], body: event(sent) });
    await until(() => s.bob().length === 2);
    expect(s.bob()[1]).toBe("ubu1: supervisor restarting onto the changed supervisor.yaml (backup /b)");
  });

  it("the notices of §3.4", () => {
    expect(configNotice("ubu1", { stage: "applied", backup: "/c/backups/b1" })).toBe("ubu1: supervisor.yaml change applied (backup /c/backups/b1)");
    expect(configNotice("ubu1", { stage: "rolled_back", backup: "/c/backups/b1", step: "listen", error: "listen EADDRINUSE: address already in use 127.0.0.1:7425" })).toBe(
      "ubu1: supervisor.yaml change rolled back at the MCP listen: listen EADDRINUSE: address already in use 127.0.0.1:7425 (backup restored /c/backups/b1)",
    );
    expect(configNotice("ubu1", { stage: "failed", backup: "/b", step: "check", error: "the file changed under it" })).toBe("ubu1: supervisor.yaml change not applied at the checks at the switch: the file changed under it");
    expect(configOverdueNotice("ubu1", "/home/ct/.config/bobnet/backups/supervisor.yaml.20261203T120000.abcd1234")).toBe(
      "ubu1: no applied or rolled_back from the supervisor since it restarted onto a changed supervisor.yaml; it may not have started. Roll back by hand there: cp /home/ct/.config/bobnet/backups/supervisor.yaml.20261203T120000.abcd1234 /home/ct/.config/bobnet/supervisor.yaml, then restart the service (ADR 0021)",
    );
  });

  it("no applied or rolled_back within 10 minutes of restarting: told once, with the backup, on the 5-minute loop", async () => {
    const s = await setup();
    const r = await s.change({ patch: [{ path: ["concurrency"], set: 3 }] });
    await until(() => s.bob().length === 2);
    const req = s.mbp.store.remoteSentList().find((x) => x.op === "config")!.message_id!;
    const row = s.mbp.store.remoteConfig(req)!;
    expect(row).toMatchObject({ laptop: "ubu1", backup: r["backup"], overdue_told: 0 });
    s.mbp.store.putRemoteConfig({ ...row, restarting_at: new Date(Date.now() - 9 * 60_000).toISOString() });
    s.net.advance(300);
    await tick(30);
    expect(s.bob()).toHaveLength(2);
    s.mbp.store.putRemoteConfig({ ...row, restarting_at: new Date(Date.now() - 11 * 60_000).toISOString() });
    s.net.advance(300);
    await until(() => s.bob().length === 3);
    expect(s.bob()[2]).toBe(configOverdueNotice("ubu1", String(r["backup"])));
    expect(s.bob()[2]).toContain(String(r["backup"]));
    s.net.advance(300);
    await tick(30);
    expect(s.bob()).toHaveLength(3);
    expect(audits(s.mbp.store, "remote:config_overdue")).toEqual([{ actor: SUP_UBU, message: req, backup: r["backup"] }]);
  });

  it("an outcome in time: no overdue notice", async () => {
    const s = await setup();
    await s.change({ patch: [{ path: ["concurrency"], set: 3 }] });
    await until(() => s.bob().length === 2);
    await rebootUbu(s);
    await until(() => s.bob().length === 3);
    const req = s.mbp.store.remoteSentList().find((x) => x.op === "config")!.message_id!;
    s.mbp.store.putRemoteConfig({ ...s.mbp.store.remoteConfig(req)!, restarting_at: new Date(Date.now() - 11 * 60_000).toISOString() });
    s.net.advance(300);
    await tick(30);
    expect(s.bob()).toHaveLength(3);
  });
});

describe("B6 AC3: the trial rolls back by itself (BOB-318)", () => {
  it("a port held by the test makes the listen fail: the backup is restored, and the next boot reports rolled_back with EADDRINUSE", async () => {
    const s = await setup();
    const held = await holdPort();
    servers.push(held.srv);
    const was = s.cfg.text();
    // mcp_port is set by hand (review M2): a change the op may make goes through, and the file is then
    // given the held port too; neither from nor to, it is still tried (review m2).
    const r = await s.change({ patch: [{ path: ["concurrency"], set: 3 }] });
    await until(() => s.ubu.restarts.length === 1);
    writeFileSync(join(s.cfg.dir, "supervisor.yaml"), s.cfg.text().replace(/mcp_port: \d+/, `mcp_port: ${held.port}`));
    expect(s.cfg.text()).toContain(`mcp_port: ${held.port}`);
    // The trial boot, as bin.ts runs it: start passes, the listen fails.
    const first = await rebootUbu(s);
    expect(first.error?.message).toMatch(/EADDRINUSE/);
    expect(first.t.exits).toEqual([1]);
    expect(s.cfg.text()).toBe(was);
    expect(readMarker(s.cfg.dir)).toMatchObject({ stage: "rolled_back", step: "listen", error: expect.stringMatching(/EADDRINUSE/) });
    expect(s.events().map((e) => e["stage"])).toEqual(["waiting", "restarting"]);
    // The service manager starts it again on the old file: healthy, it reports rolled_back.
    const second = await rebootUbu(s);
    expect(second.error).toBeNull();
    expect(second.t.exits).toEqual([]);
    await until(() => s.events().length === 3);
    expect(s.events()[2]).toMatchObject({ stage: "rolled_back", step: "listen", error: expect.stringMatching(/EADDRINUSE/), backup: r["backup"] });
    await until(() => s.bob().length === 3);
    expect(s.bob()[2]).toMatch(new RegExp(`^ubu1: supervisor\\.yaml change rolled back at the MCP listen: .*EADDRINUSE.* \\(backup restored ${String(r["backup"]).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\)$`));
    expect(existsSync(join(s.cfg.dir, MARKER_FILE))).toBe(false);
    expect(audits(s.ubu.store)).toEqual([expect.objectContaining({ actor: SUP_MBP, stage: "rolled_back", step: "listen" })]);
  });

  it("a killed trial (trying at boot) rolls back before the config is read", async () => {
    const r = await switched("trying", { pid: 999_999 });
    // The new file doesn't even parse now: reading it would throw, so the rollback must come first.
    writeFileSync(join(r.cfg.dir, "supervisor.yaml"), "concurrency: [\n");
    const t = trialOpts();
    const trial: Trial = configTrial(r.cfg.dir, t.opts);
    expect(t.exits).toEqual([1]);
    expect(trial.trying).toBe(false);
    expect(r.cfg.text()).toBe(r.old);
    expect(readMarker(r.cfg.dir)).toMatchObject({ stage: "rolled_back", step: "start", error: "the trial process (pid 999999) ended before it was healthy" });
    expect(() => loadSupervisorConfig(r.cfg.dir)).not.toThrow();
  });

  it("the 120 s timer, on a fake clock: started and listening but never registered, it rolls back and says what was missing", async () => {
    const r = await switched("restarting");
    const t = trialOpts();
    const trial = configTrial(r.cfg.dir, t.opts);
    trial.ok("start");
    trial.ok("listen");
    expect(t.timers[0]!.ms).toBe(120_000);
    expect(t.exits).toEqual([]);
    // 120 s on the fake clock.
    t.timers[0]!.fn();
    expect(t.exits).toEqual([1]);
    expect(r.cfg.text()).toBe(r.old);
    expect(readMarker(r.cfg.dir)).toMatchObject({ stage: "rolled_back", step: "health", error: "not healthy within 120 s of start: not registered with the broker" });
    expect(configNotice("ubu1", { ...readMarker(r.cfg.dir)!, stage: "rolled_back" })).toBe(`ubu1: supervisor.yaml change rolled back at the health check: not healthy within 120 s of start: not registered with the broker (backup restored ${r.backup})`);
  });
});
