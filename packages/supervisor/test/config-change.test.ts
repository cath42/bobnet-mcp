import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import * as rc41 from "../../protocol/test/fixtures/remote-rc41.ts";
import { preflightConfigs } from "../src/check.ts";
import { guardedFolders, parseSupervisorConfig } from "../src/config.ts";
import {
  applyPatch,
  BACKUPS_DIR,
  changedPaths,
  checkChange,
  classify,
  DIFF_MAX,
  envClass,
  KEY_CLASS,
  keyClass,
  lineDiff,
  MARKER_FILE,
  readMarker,
  REDACTED,
  redact,
  schemaLeaves,
  schemaPath,
  sha256,
  STAGED_FILE,
} from "../src/config-change.ts";
import { callTool, handlers, ORCHESTRATOR_ONLY, TOOLS } from "../src/mcp.ts";
import { Policy } from "../src/policy.ts";
import { Store } from "../src/store.ts";
import { Supervisor } from "../src/supervisor.ts";
import { GhCiPoll } from "../src/ci-poll.ts";
import { fakeQuery, quiet, testConfig, tick, until } from "./fakes.ts";
import { FakeNetwork } from "./network.ts";

// BOB-158 build A (ADR 0021; design-A §2, §4, §5): the orchestrator shows and changes a laptop's
// supervisor.yaml, up to the reply: every check, then the new text staged with its marker at waiting.
// Two real supervisors on the FakeNetwork (mbp-1 asks, ubu1 is changed), each config folder a temp dir
// with its own supervisor.yaml, policy.yaml and config.json. Nothing here reads or writes ~/.config/bobnet.

const SUP_MBP = "supervisor@mbp-1";
const SECRET_1 = "hunter2-helix-token-value";
const SECRET_2 = "hunter2-homer-key-value";

/** ubu1's supervisor.yaml on disk, with Casper's comments: the file the op changes. */
const fileText = (stateDir: string) => `# ubu1's supervisor, kept by hand
orchestrator: Bob
state_dir: ${stateDir} # the db lives here
concurrency: 2 # two workers at most
projects:
  helix:
    path: /work/helix # the repository
    env:
      HELIX_TOKEN: ${SECRET_1}
    roles:
      homer:
        dir: /work/helix-homer
        env:
          HOMER_KEY: ${SECRET_2}
remote:
  supervisor@mbp-1: { spawn: { helix: [homer] }, config: true }
`;

/** ubu1's grants as its running config has them: mbp-1 may change it, mbp-2 only spawn, mbp-3 only upgrade. */
const UBU = `remote:
  supervisor@mbp-1: { spawn: { helix: [bill] }, config: true }
  supervisor@mbp-2: { spawn: { helix: [bill] } }
  supervisor@mbp-3: { upgrade: true }
`;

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

/** A config folder that passes start's preflight, its broker config from the environment, never the live one. */
function configFolder() {
  const dir = temp("bobnet-config-");
  writeFileSync(join(dir, "supervisor.yaml"), fileText(join(dir, "state")));
  writeFileSync(join(dir, "policy.yaml"), "rules: []\n");
  writeFileSync(join(dir, "config.json"), JSON.stringify({ url: "wss://broker.invalid/v1/ws" }));
  const env = { PATH: process.env["PATH"] ?? "", HOME: dir, BOBNET_CONFIG_DIR: dir, BOBNET_CONFIG: join(dir, "config.json"), BOBNET_ACCESS_CLIENT_ID: "id", BOBNET_ACCESS_CLIENT_SECRET: "not-a-real-one" };
  return { dir, env, text: () => readFileSync(join(dir, "supervisor.yaml"), "utf8") };
}

async function boot(net: FakeNetwork, laptop: string, over: string, config?: { dir: string; env: NodeJS.ProcessEnv }) {
  const state = temp("bobnet-config-state-");
  const store = new Store(join(state, "supervisor.db"));
  stores.add(store);
  const link = net.link(laptop);
  const { queryFn } = fakeQuery();
  const sup = new Supervisor({
    config: testConfig(state, over),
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
    releases: null,
    ...(config ? { configDir: config.dir, configEnv: config.env } : {}),
  });
  link.onPush = (f) => sup.onPush(f);
  await sup.start();
  running.push(sup);
  await link.register({ name: "Bob" });
  return { sup, store, link };
}

/** A tool as an orchestrator calls it: its JSON result, or its error text thrown. */
async function call(h: ReturnType<typeof handlers>, name: string, args: Record<string, unknown> = {}) {
  const r = await callTool(h, name, args);
  const text = r.content[0]!.text;
  if (r.isError) throw new Error(text);
  return JSON.parse(text) as Record<string, unknown>;
}

async function setup() {
  const net = new FakeNetwork();
  const cfg = configFolder();
  const ubu = await boot(net, "ubu1", UBU, cfg);
  // Busy (a remote request in progress), so a change stays at waiting: the switch is build B's (config-restart.test.ts).
  ubu.store.beginRemote("m_busy", "supervisor@mbp-9", "spawn", 2);
  const mbp = await boot(net, "mbp-1", "");
  const change = (args: Record<string, unknown>) => call(handlers(mbp.sup), "change_supervisor_config", { laptop: "ubu1", ...args });
  const show = () => call(handlers(mbp.sup), "show_supervisor_config", { laptop: "ubu1" });
  return { net, cfg, ubu, mbp, change, show };
}

const audits = (store: Store, action = "remote:config") =>
  store
    .auditLog(500)
    .filter((a) => a.action === action)
    .map((a): Record<string, unknown> => ({ actor: a.actor, ...(JSON.parse(a.detail) as Record<string, unknown>) }))
    .reverse();

/** Nothing written: the file as it was, no staged file, no marker, no backups folder. */
const untouched = (cfg: { dir: string; text: () => string }, was: string) => {
  expect(cfg.text()).toBe(was);
  expect(existsSync(join(cfg.dir, STAGED_FILE))).toBe(false);
  expect(existsSync(join(cfg.dir, MARKER_FILE))).toBe(false);
  expect(existsSync(join(cfg.dir, BACKUPS_DIR))).toBe(false);
};

describe("A2 who may (BOB-307; AC1)", () => {
  it("the grant is its own key: config: true, default false, enough on its own, never implied by upgrade", () => {
    const base = (remote: string) => `orchestrator: Bob\nprojects:\n  p:\n    path: /w\n    roles:\n      a: { dir: /w/a }\nremote:\n${remote}`;
    const c = parseSupervisorConfig(base(`  x@l1: { config: true }\n  y@l2: { upgrade: true }\n  z@l3: { spawn: { p: [a] }, config: false }\n`), (d) => d);
    expect([...c.remoteConfig]).toEqual(["x@l1"]);
    expect([...c.remoteUpgrade]).toEqual(["y@l2"]);
    expect(() => parseSupervisorConfig(base(`  x@l1: { config: false }\n`), (d) => d)).toThrow("must grant spawn, upgrade: true, cleanup: true, land, config: true, or more than one");
  });

  it("from an address with no config: true (spawn only, upgrade only) a change and a show are refused, audited, and nothing is written", async () => {
    const s = await setup();
    const was = s.cfg.text();
    for (const laptop of ["mbp-2", "mbp-3"]) {
      const a = await boot(s.net, laptop, "");
      await expect(call(handlers(a.sup), "change_supervisor_config", { laptop: "ubu1", patch: [{ path: ["concurrency"], set: 3 }] })).rejects.toThrow(
        `supervisor@${laptop} may not show or change this supervisor.yaml: its remote entry has no config: true`,
      );
      await expect(call(handlers(a.sup), "show_supervisor_config", { laptop: "ubu1" })).rejects.toThrow("has no config: true");
    }
    // Not in the list at all: refused before the grant is looked at.
    const stranger = await boot(s.net, "mbp-4", "");
    await expect(call(handlers(stranger.sup), "change_supervisor_config", { laptop: "ubu1", patch: [{ path: ["concurrency"], set: 3 }] })).rejects.toThrow("isn't in this supervisor's remote list");
    untouched(s.cfg, was);
    expect(audits(s.ubu.store)).toEqual([
      expect.objectContaining({ actor: "supervisor@mbp-2", ok: false, error: expect.stringContaining("no config: true") }),
      expect.objectContaining({ actor: "supervisor@mbp-3", ok: false, error: expect.stringContaining("no config: true") }),
      expect.objectContaining({ actor: "supervisor@mbp-4", ok: false, error: expect.stringContaining("remote list") }),
    ]);
  });

  it("both tools are the laptop orchestrator's: refused for a lead, and not among a lead's tools", async () => {
    const s = await setup();
    const was = s.cfg.text();
    expect(ORCHESTRATOR_ONLY.has("change_supervisor_config")).toBe(true);
    expect(ORCHESTRATOR_ONLY.has("show_supervisor_config")).toBe(true);
    expect(TOOLS.filter((t) => !ORCHESTRATOR_ONLY.has(t.name)).map((t) => t.name)).not.toEqual(expect.arrayContaining(["change_supervisor_config"]));
    expect(TOOLS.filter((t) => !ORCHESTRATOR_ONLY.has(t.name)).map((t) => t.name)).not.toEqual(expect.arrayContaining(["show_supervisor_config"]));
    const lead = handlers(s.ubu.sup, { lead: "w_lead" });
    await expect(call(lead, "change_supervisor_config", { laptop: "ubu1", patch: [{ path: ["concurrency"], set: 3 }] })).rejects.toThrow("change_supervisor_config is the laptop's orchestrator's, never a lead's");
    await expect(call(lead, "show_supervisor_config", { laptop: "ubu1" })).rejects.toThrow("show_supervisor_config is the laptop's orchestrator's, never a lead's");
    untouched(s.cfg, was);
  });

  it("a supervisor not given its config folder refuses both, so no test reaches the live one", async () => {
    const net = new FakeNetwork();
    const a = await boot(net, "mbp-1", "");
    await expect(call(handlers(a.sup), "show_supervisor_config", { laptop: "mbp-1" })).rejects.toThrow("wasn't started with its config folder");
    await expect(call(handlers(a.sup), "change_supervisor_config", { laptop: "mbp-1", patch: [{ path: ["concurrency"], set: 3 }] })).rejects.toThrow("wasn't started with its config folder");
  });

  it("a real guard denies every worker, the orchestrator lead too, the file, the backups, the staged file and the marker", () => {
    const cfg = configFolder();
    writeFileSync(join(cfg.dir, "policy.yaml"), `rules:\n  - { id: any, tools: ["*"], decision: allow }\n  - { id: bash, tools: [Bash], command: ".", decision: allow, allow_compound: true }\n`);
    const p = Policy.load(cfg.dir, guardedFolders(parseSupervisorConfig(cfg.text(), (d) => d)));
    const paths = [join(cfg.dir, "supervisor.yaml"), join(cfg.dir, BACKUPS_DIR, "supervisor.yaml.20261203T101500.abcd1234"), join(cfg.dir, STAGED_FILE), join(cfg.dir, MARKER_FILE)];
    for (const ctx of [
      { project: "p", role: "r", writeRoots: ["/w", cfg.dir], cwd: "/w" },
      { project: "p", role: "mario", writeRoots: ["/w"], cwd: "/w", orchestrator: true },
    ]) {
      for (const path of paths) {
        expect(p.evaluate("Write", { file_path: path, content: "x" }, ctx)).toMatchObject({ decision: "deny", rule: "builtin:supervisor" });
        expect(p.evaluate("Edit", { file_path: path, old_string: "a", new_string: "b" }, ctx)).toMatchObject({ decision: "deny", rule: "builtin:supervisor" });
        expect(p.evaluate("Bash", { command: `cp /tmp/x ${path}` }, ctx)).toMatchObject({ decision: "deny", rule: "builtin:supervisor" });
        expect(p.evaluate("Bash", { command: `cat ${path}` }, ctx)).toMatchObject({ decision: "deny", rule: "builtin:supervisor" });
      }
      expect(p.evaluate("Write", { file_path: "/w/README.md", content: "x" }, ctx).rule).not.toBe("builtin:supervisor");
    }
  });
});

describe("A3 the change: patch and whole file (BOB-308)", () => {
  it("a patch is setIn and deleteIn on the document: comments and order stay, and a path makes the maps it needs", () => {
    const text = fileText("/s");
    const r = applyPatch(text, [
      { path: ["concurrency"], set: 3 },
      { path: ["projects", "helix", "rebase", "onto"], set: "origin/main" },
      { path: ["land_hosts"], set: ["ubu1"] },
      { path: ["land_hosts", 1], set: "ubu2" },
      { path: ["remote", "supervisor@mbp-1", "spawn"], unset: true },
    ]);
    expect("text" in r).toBe(true);
    const out = (r as { text: string }).text;
    expect(out).toContain("# ubu1's supervisor, kept by hand\n");
    expect(out).toContain("concurrency: 3 # two workers at most\n");
    expect(out).toContain("path: /work/helix # the repository\n");
    expect(out).toContain("    rebase:\n      onto: origin/main\n");
    expect(out.indexOf("orchestrator:")).toBeLessThan(out.indexOf("state_dir:"));
    expect(parseSupervisorConfig(out, (d) => d).landHosts).toEqual(["ubu1", "ubu2"]);
    expect(out).toContain("supervisor@mbp-1: { config: true }");
  });

  it("the path rules: no index past the end, never through a scalar, a list by number and a map by name, nothing to unset", () => {
    const text = `${fileText("/s")}land_hosts: [ubu1]\n`;
    const bad = (path: Array<string | number>, how: { set: unknown } | { unset: true }, why: RegExp) => {
      const r = applyPatch(text, [{ path, ...how } as never]);
      expect(r).toEqual({ problems: [expect.stringMatching(why)] });
    };
    bad(["land_hosts", 2], { set: "x" }, /^land_hosts\.2: index 2 is past the end of land_hosts \(1 long\)$/);
    bad(["land_hosts", 1], { unset: true }, /index 1 is past the end/);
    bad(["concurrency", "max"], { set: 3 }, /^concurrency\.max: concurrency is a value, not a map or a list$/);
    bad(["land_hosts", "first"], { set: "x" }, /land_hosts is a list, indexed by number/);
    bad(["projects", 0], { set: "x" }, /projects is a map, keyed by name/);
    bad(["cleanup", 0], { set: "x" }, /no list at cleanup to index/);
    bad(["board_backup"], { unset: true }, /nothing there to unset/);
    bad(["board_backup", "at"], { unset: true }, /nothing there to unset/);
    // Every problem, not the first only.
    expect(applyPatch(text, [{ path: ["concurrency", "x"], set: 1 }, { path: ["mcp_port"], unset: true }])).toEqual({ problems: [expect.stringContaining("concurrency.x"), expect.stringContaining("mcp_port")] });
  });

  it("<redacted> env values in a whole file are the current ones; one with no current value is refused", () => {
    const cfg = configFolder();
    const shown = redact(cfg.text());
    expect(shown).not.toContain(SECRET_1);
    expect(shown).not.toContain(SECRET_2);
    const c = checkChange(cfg.dir, { req: "m_1", requester: SUP_MBP, base: sha256(cfg.text()), file: shown.replace("concurrency: 2", "concurrency: 3") }, { env: cfg.env });
    expect(c.text).toContain(`HELIX_TOKEN: ${SECRET_1}`);
    expect(c.text).toContain(`HOMER_KEY: ${SECRET_2}`);
    expect(c.keys).toEqual({ poe: ["concurrency"], casper: [], hand: [] });
    const added = shown.replace("      HELIX_TOKEN:", `      NEW_ONE: "${REDACTED}"\n      HELIX_TOKEN:`);
    expect(() => checkChange(cfg.dir, { req: "m_2", requester: SUP_MBP, base: sha256(cfg.text()), file: added, ruling: { ref: "Q-1" } }, { env: cfg.env })).toThrow(
      `projects.helix.env.NEW_ONE is ${REDACTED}, and the current file has no value there to keep`,
    );
  });

  it("base is the file's sha256: a stale one is refused; the diff is of the redacted texts, cut at 4 KB", () => {
    const cfg = configFolder();
    expect(() => checkChange(cfg.dir, { req: "m_1", requester: SUP_MBP, base: sha256("another file"), patch: [{ path: ["concurrency"], set: 3 }] }, { env: cfg.env })).toThrow(/base [0-9a-f]{12}… isn't the file now/);
    const c = checkChange(cfg.dir, { req: "m_1", requester: SUP_MBP, base: sha256(cfg.text()), patch: [{ path: ["projects", "helix", "env", "HELIX_TOKEN"], set: "hunter3-a-new-value" }], ruling: { ref: "Q-9" } }, { env: cfg.env });
    expect(c.from).toBe(sha256(cfg.text()));
    expect(c.to).toBe(sha256(c.text));
    expect(c.keys.casper).toEqual(["projects.helix.env.HELIX_TOKEN"]);
    expect(c.diff).not.toContain("hunter");
    const big = lineDiff("a", Array.from({ length: 2000 }, (_, i) => `line ${i}`).join("\n"));
    expect(Buffer.byteLength(big)).toBeLessThanOrEqual(DIFF_MAX);
    expect(big).toMatch(/… \(diff cut at 4 KB\)$/);
    expect(lineDiff("a: 1\nb: 2\nc: 3", "a: 1\nb: 5\nc: 3\nd: 4")).toBe("- b: 2\n+ b: 5\n+ d: 4");
  });

  it("a new file over 64 KB is refused, and a patch that changes nothing", () => {
    const cfg = configFolder();
    const huge = `${cfg.text()}# ${"x".repeat(64 * 1024)}\n`;
    expect(() => checkChange(cfg.dir, { req: "m_1", requester: SUP_MBP, base: sha256(cfg.text()), file: huge }, { env: cfg.env })).toThrow(/the new file is \d+ bytes, over 65536/);
    expect(() => checkChange(cfg.dir, { req: "m_1", requester: SUP_MBP, patch: [{ path: ["concurrency"], set: 2 }] }, { env: cfg.env })).toThrow("it changes nothing");
  });
});

describe("A4 key classes (BOB-309)", () => {
  it("the table reaches every leaf of SupervisorFile's schema: a new key can't be poe's by default", () => {
    const leaves = schemaLeaves();
    expect(leaves.length).toBeGreaterThan(80);
    const unclassified = leaves.filter((l) => keyClass(l) === null || !Object.keys(KEY_CLASS).some((k) => l === k || l.startsWith(`${k}.`)));
    expect(unclassified).toEqual([]);
  });

  it("the walk fails on a leaf the table doesn't reach", async () => {
    const { z } = await import("zod");
    const grown = z.object({ concurrency: z.number(), projects: z.record(z.string(), z.object({ path: z.string(), brand_new: z.string().optional() })) });
    const leaves = schemaLeaves(grown);
    expect(leaves).toEqual(["concurrency", "projects.*.path", "projects.*.brand_new"]);
    expect(leaves.filter((l) => !Object.keys(KEY_CLASS).some((k) => l === k || l.startsWith(`${k}.`)))).toEqual(["projects.*.brand_new"]);
  });

  it("§5's table as written: identity and trust roots hand, containment and commands Casper's, tuning poe's", () => {
    const of = (path: Array<string | number>) => keyClass(schemaPath(path)!);
    for (const p of [["name"], ["orchestrator"], ["team"], ["state_dir"], ["upgrade", "repo"], ["remote", "a@b", "upgrade"], ["remote", "a@b", "config"], ["mcp_port"]]) expect(of(p)).toBe("hand");
    for (const p of [
      ["remote", "a@b", "spawn", "helix"],
      ["remote", "a@b", "cleanup"],
      ["remote", "a@b", "land"],
      ["sandbox_write"],
      ["projects", "h", "path"],
      ["projects", "h", "env", "X"],
      ["projects", "h", "runs", "dev", "command"],
      ["projects", "h", "land", "command"],
      ["projects", "h", "land", "env_command"],
      ["projects", "h", "land", "prepare"],
      ["projects", "h", "roles", "r", "write_roots"],
      ["projects", "h", "roles", "r", "sandbox"],
      ["projects", "h", "roles", "r", "permission_mode"],
      ["projects", "h", "roles", "r", "lead"],
      ["projects", "h", "roles", "r", "dir"],
      ["projects", "h", "roles", "r", "name"],
    ])
      expect(of(p)).toBe("casper");
    for (const p of [["concurrency"], ["land_hosts"], ["usage_hold_at", "weekly"], ["cleanup", "logs", "keep_days"], ["projects", "h", "rebase", "onto"], ["projects", "h", "land", "linux"], ["projects", "h", "land", "target"], ["projects", "h", "roles", "r", "model"]]) expect(of(p)).toBe("poe");
    // A whole remote entry added is its keys; above every entry, the highest class under it.
    expect(keyClass("remote.*")).toBe("hand");
    expect(schemaPath(["projects", "h", "nonsense"])).toBeNull();
  });

  it("the highest class wins, compared on the parsed files before zod's defaults", () => {
    const paths = changedPaths({ concurrency: 2, remote: { "a@b": { spawn: { p: ["r"] } } } }, { concurrency: 3, remote: { "a@b": { spawn: { p: ["r"] }, config: true } }, mystery: 1 });
    expect(paths).toEqual([["concurrency"], ["remote", "a@b", "config"], ["mystery"]]);
    expect(classify({ concurrency: 2, remote: { "a@b": { spawn: { p: ["r"] } } } }, { concurrency: 3, remote: { "a@b": { spawn: { p: ["r"] }, config: true } }, mystery: 1 })).toEqual({
      class: "hand",
      keys: { poe: ["concurrency"], casper: [], hand: ["remote.a@b.config"] },
      unknown: ["mystery"],
      env: [],
    });
    expect(classify({ a: 1 }, { a: 1 }).class).toBe("poe");
  });

  it("hand is refused, Casper's without a ruling is refused, each naming the keys; with his ruling it is staged and recorded", async () => {
    const s = await setup();
    const was = s.cfg.text();
    await expect(s.change({ patch: [{ path: ["remote", "supervisor@mbp-1", "upgrade"], set: true }, { path: ["state_dir"], set: "/elsewhere" }] })).rejects.toThrow(
      "set by hand on the laptop, never by this op (ADR 0021 §4): state_dir, remote.supervisor@mbp-1.upgrade",
    );
    await expect(s.change({ patch: [{ path: ["projects", "helix", "land"], set: { command: ["pnpm", "land"] } }, { path: ["concurrency"], set: 3 }] })).rejects.toThrow(
      "Casper's keys, refused without his ruling (ruling: { ref } or { words, where, when }): projects.helix.land.command",
    );
    await expect(s.change({ patch: [{ path: ["projects", "helix", "flavour"], set: "x" }] })).rejects.toThrow("not a key of supervisor.yaml in this release: projects.helix.flavour");
    untouched(s.cfg, was);
    // A lead role's name decides whether it is the orchestrator (review M1): Casper's.
    const led = was.replace("      homer:\n", "      homer:\n        lead: true\n");
    writeFileSync(join(s.cfg.dir, "supervisor.yaml"), led);
    await expect(s.change({ patch: [{ path: ["projects", "helix", "roles", "homer", "name"], set: "Bob" }] })).rejects.toThrow(
      "Casper's keys, refused without his ruling (ruling: { ref } or { words, where, when }): projects.helix.roles.homer.name",
    );
    untouched(s.cfg, led);
    writeFileSync(join(s.cfg.dir, "supervisor.yaml"), was);
    const r = await s.change({ patch: [{ path: ["projects", "helix", "land"], set: { command: ["pnpm", "land"] } }], ruling: { ref: "Q-40" } });
    expect(r).toMatchObject({ class: "casper", keys: { casper: ["projects.helix.land.command"] } });
    expect(readMarker(s.cfg.dir)).toMatchObject({ class: "casper", ruling: { ref: "Q-40" }, stage: "waiting" });
    await until(() => audits(s.ubu.store).some((a) => a["stage"] === "waiting"));
    expect(audits(s.ubu.store).filter((a) => a["ok"] === true || a["stage"] === "waiting")).toEqual([
      expect.objectContaining({ ok: true, class: "casper", ruling: { ref: "Q-40" } }),
      expect.objectContaining({ stage: "waiting", ruling: { ref: "Q-40" } }),
    ]);
  });
});

describe("A5 the preflight on the new text (BOB-310; AC2)", () => {
  it("preflightConfigs takes the text: the schema, the stranded state, the cleanup paths, policy.yaml under the new config's guard, config.json", () => {
    const cfg = configFolder();
    expect(preflightConfigs(cfg.dir, cfg.text(), cfg.env)).toEqual([]);
    expect(preflightConfigs(cfg.dir, cfg.text().replace("concurrency: 2", "concurrency: 0"), cfg.env)).toEqual([expect.stringMatching(/^supervisor\.yaml: concurrency: /)]);
    const cleanup = cfg.text().replace("    path: /work/helix # the repository\n", "    path: /work/helix\n    cleanup:\n      - paths: [build]\n");
    expect(preflightConfigs(cfg.dir, cleanup, cfg.env, () => false)).toEqual(["supervisor.yaml: helix.cleanup.paths: build isn't ignored by git in /work/helix; add it to .gitignore to clear it"]);
    writeFileSync(join(cfg.dir, "policy.yaml"), "rules: [oops\n");
    rmSync(join(cfg.dir, "config.json"));
    expect(preflightConfigs(cfg.dir, cfg.text(), cfg.env)).toEqual([expect.stringMatching(/^policy\.yaml: /), expect.stringMatching(/^config\.json: /)]);
  });

  it("a bad file, a bad patch, a stale base: each refused, every reason in one reply, and nothing written", async () => {
    const s = await setup();
    const was = s.cfg.text();
    await expect(s.change({ patch: [{ path: ["concurrency"], set: 0 }] })).rejects.toThrow(/supervisor\.yaml not changed: the preflight: supervisor\.yaml: concurrency: /);
    await expect(s.change({ patch: [{ path: ["concurrency", "max"], set: 3 }] })).rejects.toThrow("concurrency.max: concurrency is a value, not a map or a list");
    // Every reason found, in §2.4's order: base, then a hand key, then the preflight.
    const err = await s.change({ base: sha256("old"), patch: [{ path: ["name"], set: "sup2" }, { path: ["mcp_port"], set: 80 }] }).catch((e: Error) => e.message);
    expect(err).toMatch(/^supervisor\.yaml not changed: base [0-9a-f]{12}… isn't the file now .*; set by hand on the laptop, never by this op \(ADR 0021 §4\): name, mcp_port; the preflight: supervisor\.yaml: mcp_port: /);
    await expect(s.change({ file: "orchestrator: [unclosed\n", base: sha256(was) })).rejects.toThrow("the new file doesn't parse as YAML");
    untouched(s.cfg, was);
    expect(audits(s.ubu.store).every((a) => a["ok"] === false && typeof a["error"] === "string")).toBe(true);
    expect(audits(s.ubu.store)).toHaveLength(4);
  });
});

describe("A6 config_show (BOB-311)", () => {
  it("the text with env values <redacted>, the file's sha256 and the newest 20 backups; no env value in the reply", async () => {
    const s = await setup();
    mkdirSync(join(s.cfg.dir, BACKUPS_DIR));
    const names = Array.from({ length: 25 }, (_, i) => `supervisor.yaml.202612${String(i + 1).padStart(2, "0")}T101500.abcd1234`);
    for (const n of names) writeFileSync(join(s.cfg.dir, BACKUPS_DIR, n), "x");
    for (const r of [await s.show(), await call(handlers(s.ubu.sup), "show_supervisor_config", { laptop: "ubu1" })]) {
      expect(JSON.stringify(r)).not.toContain(SECRET_1);
      expect(JSON.stringify(r)).not.toContain(SECRET_2);
      expect(r["sha256"]).toBe(sha256(s.cfg.text()));
      expect(r["text"]).toContain(`HELIX_TOKEN: ${REDACTED}`);
      expect(r["text"]).toContain("concurrency: 2 # two workers at most");
      expect(r["backups"]).toEqual(names.slice(5).reverse());
      expect(r["laptop"]).toBe("ubu1");
    }
    // Nothing of the env values reached the wire either.
    expect(s.net.between("supervisor@ubu1", SUP_MBP).join("")).not.toContain("hunter2");
  });

  it("show, edit, send: the whole file round-trips without a secret on the wire", async () => {
    const s = await setup();
    const shown = await s.show();
    const r = await s.change({ base: shown["sha256"], file: String(shown["text"]).replace("concurrency: 2", "concurrency: 4") });
    expect(r).toMatchObject({ class: "poe", keys: { poe: ["concurrency"] } });
    const staged = readFileSync(join(s.cfg.dir, STAGED_FILE), "utf8");
    expect(staged).toContain(`HELIX_TOKEN: ${SECRET_1}`);
    expect(staged).toContain("concurrency: 4 # two workers at most");
    expect(s.net.between(SUP_MBP, "supervisor@ubu1").join("")).not.toContain("hunter2");
  });
});

describe("A7 the tools and the audit (BOB-312)", () => {
  it("another laptop's, as v: 2: the reply names the backup; the staged file and the marker are at waiting; the file itself is untouched", async () => {
    const s = await setup();
    const was = s.cfg.text();
    const r = await s.change({ patch: [{ path: ["projects", "helix", "rebase", "onto"], set: "origin/main" }] });
    expect(r).toMatchObject({ laptop: "ubu1", from: sha256(was), class: "poe", restart: "when_idle", staged: true, diff: "+     rebase:\n+       onto: origin/main" });
    expect(r["backup"]).toMatch(new RegExp(`^${s.cfg.dir}/backups/supervisor\\.yaml\\.\\d{8}T\\d{6}\\.[A-Za-z0-9]{1,8}$`));
    expect(cfgUnchanged(s.cfg.text(), was)).toBe(true);
    const staged = readFileSync(join(s.cfg.dir, STAGED_FILE), "utf8");
    expect(sha256(staged)).toBe(r["to"]);
    expect(statSync(join(s.cfg.dir, STAGED_FILE)).mode & 0o777).toBe(0o600);
    expect(statSync(join(s.cfg.dir, MARKER_FILE)).mode & 0o777).toBe(0o600);
    const marker = readMarker(s.cfg.dir)!;
    expect(marker).toMatchObject({ requester: SUP_MBP, backup: r["backup"], from: r["from"], to: r["to"], restart: "when_idle", class: "poe", stage: "waiting" });
    // Nothing is backed up until the switch (build B): the reply names the path it will be.
    expect(existsSync(String(r["backup"]))).toBe(false);
    // The request and its stage, each a remote:config row on the target, actor the requester.
    await until(() => audits(s.ubu.store).length === 2);
    expect(audits(s.ubu.store)).toEqual([
      { actor: SUP_MBP, message: marker.req, ok: true, from: r["from"], to: r["to"], backup: r["backup"], class: "poe", restart: "when_idle", diff: r["diff"] },
      { actor: SUP_MBP, message: marker.req, stage: "waiting", backup: r["backup"], from: r["from"], to: r["to"], restart: "when_idle", waiting_on: { workers: 0, runs: 0, requests: 1 } },
    ]);
  });

  it("this laptop's own, in process with no grant: the same, its actor the orchestrator; restart now carried", async () => {
    const s = await setup();
    const r = await call(handlers(s.ubu.sup), "change_supervisor_config", { laptop: "ubu1", patch: [{ path: ["concurrency"], set: 3 }], restart: "now" });
    expect(r).toMatchObject({ laptop: "ubu1", class: "poe", restart: "now", diff: "- concurrency: 2 # two workers at most\n+ concurrency: 3 # two workers at most" });
    expect(readMarker(s.cfg.dir)).toMatchObject({ requester: "orchestrator", restart: "now", stage: "waiting" });
    await until(() => audits(s.ubu.store).length === 2);
    expect(audits(s.ubu.store)).toEqual([
      expect.objectContaining({ actor: "orchestrator", ok: true, restart: "now", diff: r["diff"] }),
      expect.objectContaining({ actor: "orchestrator", stage: "waiting" }),
    ]);
    await expect(call(handlers(s.ubu.sup), "change_supervisor_config", { laptop: "ubu1", patch: [{ path: ["name"], set: "x" }] })).rejects.toThrow("set by hand");
    expect(audits(s.ubu.store)[2]).toMatchObject({ actor: "orchestrator", ok: false, error: expect.stringContaining("set by hand") });
  });

  it("a new change replaces one still waiting, which ends failed, superseded; one past waiting refuses a new one", async () => {
    const s = await setup();
    const first = await s.change({ patch: [{ path: ["concurrency"], set: 3 }] });
    const second = await s.change({ patch: [{ path: ["concurrency"], set: 4 }] });
    expect(readFileSync(join(s.cfg.dir, STAGED_FILE), "utf8")).toContain("concurrency: 4");
    const firstReq = audits(s.ubu.store)[0]!["message"];
    expect(audits(s.ubu.store)).toContainEqual({ actor: SUP_MBP, message: firstReq, stage: "failed", step: "wait", backup: first["backup"], from: first["from"], to: first["to"], restart: "when_idle", error: expect.stringMatching(/^superseded by /) });
    expect(readMarker(s.cfg.dir)).toMatchObject({ backup: second["backup"], stage: "waiting" });
    // Build B moves it on: from then on, no change is staged over it.
    const m = readMarker(s.cfg.dir)!;
    writeFileSync(join(s.cfg.dir, MARKER_FILE), JSON.stringify({ ...m, stage: "restarting" }));
    await expect(s.change({ patch: [{ path: ["concurrency"], set: 5 }] })).rejects.toThrow(`change ${m.req} is under way (restarting); ask again once it has ended`);
  });

  it("the tool checks its arguments by the wire's schema, here as there", async () => {
    const s = await setup();
    const h = handlers(s.ubu.sup);
    await expect(call(h, "change_supervisor_config", { laptop: "ubu1" })).rejects.toThrow("patch must have exactly one of patch or file");
    await expect(call(h, "change_supervisor_config", { laptop: "ubu1", file: "x: 1" })).rejects.toThrow("base is needed with a whole file");
    await expect(call(h, "change_supervisor_config", { laptop: "ubu1", patch: [{ path: ["concurrency"], set: 3 }], restart: "no" })).rejects.toThrow(/^restart /);
    await expect(call(h, "change_supervisor_config", { patch: [{ path: ["concurrency"], set: 3 }] })).rejects.toThrow("laptop: needed");
  });

  it("an older target's 'bad request: op' gets 'upgrade it first', for both tools", async () => {
    const net = new FakeNetwork();
    const mbp = await boot(net, "mbp-1", "");
    const old = net.link("old1");
    await old.register({ name: "supervisor" });
    net.clients.set("supervisor@old1", { package: "@bobnet/supervisor", version: "2.0.0-rc.63", protocol: 1 });
    old.onPush = (f) => {
      if (f.t !== "deliver") return;
      const read = rc41.readRemoteRequest(f.msg.body, f.msg.in_reply_to);
      if (read && "error" in read) void old.request({ t: "send", as: "supervisor", to: [f.msg.from], body: JSON.stringify({ v: 2, re: read.re, req: f.msg.id, ok: false, error: read.error }), in_reply_to: f.msg.id });
    };
    await expect(call(handlers(mbp.sup), "change_supervisor_config", { laptop: "old1", patch: [{ path: ["concurrency"], set: 3 }] })).rejects.toThrow(/old1's supervisor has no config op \(a release before it\); upgrade it first\. Its reply: bad request: op /);
    await expect(call(handlers(mbp.sup), "show_supervisor_config", { laptop: "old1" })).rejects.toThrow(/old1's supervisor has no config_show op \(a release before it\); upgrade it first/);
  });

  it("a whole file too big for one message is refused before it is sent: a patch is the way", async () => {
    const s = await setup();
    const text = `${s.cfg.text()}# ${"x".repeat(20_000)}\n`;
    await expect(s.change({ file: text, base: sha256(s.cfg.text()) })).rejects.toThrow(/too big for one message .*send it as a patch/);
    expect(s.net.between(SUP_MBP, "supervisor@ubu1")).toEqual([]);
  });
});

const cfgUnchanged = (now: string, was: string) => now === was;

describe("BOB-336 an env value without a secret is poe's (ADR 0021, amendment BOB-336 §6)", () => {
  const DB_URL = "postgres://helix:pw-of-db@db/helix";
  /** ubu1's file with a run, and env values both plain and not: helix's run is the one poe tunes. */
  function envFolder() {
    const cfg = configFolder();
    const text = cfg.text().replace(
      `      HELIX_TOKEN: ${SECRET_1}\n`,
      `      HELIX_TOKEN: ${SECRET_1}\n      LOG_LEVEL: debug # plain\n    runs:\n      web-browser-tests:\n        command: [/bin/echo]\n        description: the browser tests\n        env:\n          LAND_MODE: plain\n          DB_URL: ${DB_URL}\n`,
    );
    writeFileSync(join(cfg.dir, "supervisor.yaml"), text);
    return cfg;
  }
  const RUN_ENV = ["projects", "helix", "runs", "web-browser-tests", "env"];
  const ask = (cfg: { text: () => string }, patch: unknown[], ruling?: { ref: string }) => ({ req: "m_1", requester: SUP_MBP, base: sha256(cfg.text()), patch: patch as never, ...(ruling ? { ruling } : {}) });

  it("LAND_SCREENSHOTS: container in a runs.*.env is poe's: staged with no ruling", () => {
    const cfg = envFolder();
    const c = checkChange(cfg.dir, ask(cfg, [{ path: [...RUN_ENV, "LAND_SCREENSHOTS"], set: "container" }]), { env: cfg.env });
    expect(c.class).toBe("poe");
    expect(c.keys.poe).toEqual(["projects.helix.runs.web-browser-tests.env.LAND_SCREENSHOTS"]);
    expect(c.env).toEqual([{ path: "projects.helix.runs.web-browser-tests.env.LAND_SCREENSHOTS", class: "poe" }]);
    expect(c.diff).toContain("LAND_SCREENSHOTS: container");
    // So is a plain project env value, and an empty env added; the table alone still says casper.
    expect(checkChange(cfg.dir, ask(cfg, [{ path: ["projects", "helix", "env", "LOG_LEVEL"], set: "info" }]), { env: cfg.env }).class).toBe("poe");
    expect(classify({ projects: { h: { path: "/w" } } }, { projects: { h: { path: "/w", env: {} } } })).toMatchObject({ class: "poe", keys: { poe: ["projects.h.env"] }, env: [] });
    expect(keyClass("projects.*.runs.*.env")).toBe("casper");
  });

  it("the name and the value checks: each failing one is casper's, with its reason and never the value", () => {
    expect(envClass("LAND_SCREENSHOTS", "container")).toEqual({ class: "poe" });
    expect(envClass("API_KEY", "x")).toEqual({ class: "casper", reason: "name:KEY" });
    expect(envClass("keyboard_layout", "dk")).toEqual({ class: "casper", reason: "name:KEY" });
    expect(envClass("GH", `ghp_${"a1B2".repeat(9)}`)).toEqual({ class: "casper", reason: "value:github_token" });
    expect(envClass("DB_URL", DB_URL)).toEqual({ class: "casper", reason: "value:userinfo" });
    expect(envClass("PROXY", "http://u:p@proxy:3128")).toEqual({ class: "casper", reason: "value:userinfo" });
    expect(envClass("DIGEST", "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b")).toEqual({ class: "casper", reason: "value:token-run" });
    expect(envClass("NOTE", "one\ntwo")).toEqual({ class: "casper", reason: "value:multiline" });
    expect(envClass("NOTE", "x".repeat(257))).toEqual({ class: "casper", reason: "value:long" });
    expect(envClass("NOTE", "x".repeat(256))).toEqual({ class: "poe" });
    expect(envClass("PATH_EXTRA", "/usr/local/bin:/opt/homebrew/bin")).toEqual({ class: "poe" });
    // Every value present: a plain new one doesn't clear an old secret.
    expect(envClass("DB_URL", DB_URL, "plain")).toEqual({ class: "casper", reason: "value:userinfo" });
  });

  it("a plain name with a secret's value, a userinfo URL, a 40-hex value, two lines: casper's, refused naming each key's reason", () => {
    const cfg = envFolder();
    const at = (k: string) => [...RUN_ENV, k];
    const err = (() => {
      try {
        checkChange(cfg.dir, ask(cfg, [
          { path: at("GH"), set: `ghp_${"a1B2".repeat(9)}` },
          { path: at("PROXY"), set: "http://u:p@proxy:3128" },
          { path: at("DIGEST"), set: "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b" },
          { path: at("NOTE"), set: "one\ntwo" },
        ]), { env: cfg.env });
      } catch (e) {
        return (e as Error).message;
      }
      return "";
    })();
    const p = "projects.helix.runs.web-browser-tests.env";
    expect(err).toContain(`Casper's keys, refused without his ruling (ruling: { ref } or { words, where, when }): ${p}.GH (value:github_token), ${p}.PROXY (value:userinfo), ${p}.DIGEST (value:token-run), ${p}.NOTE (value:multiline)`);
    expect(err).not.toContain("ghp_");
    expect(err).not.toContain("u:p@");
  });

  it("removing a secret-named key, and a secret replaced by a plain value, are casper's", () => {
    const cfg = envFolder();
    const rm = checkChange(cfg.dir, ask(cfg, [{ path: ["projects", "helix", "env", "HELIX_TOKEN"], unset: true }], { ref: "Q-1" }), { env: cfg.env });
    expect(rm.class).toBe("casper");
    expect(rm.env).toEqual([{ path: "projects.helix.env.HELIX_TOKEN", class: "casper", reason: "name:TOKEN" }]);
    const plain = checkChange(cfg.dir, ask(cfg, [{ path: [...RUN_ENV, "DB_URL"], set: "sqlite" }], { ref: "Q-1" }), { env: cfg.env });
    expect(plain.env).toEqual([{ path: "projects.helix.runs.web-browser-tests.env.DB_URL", class: "casper", reason: "value:userinfo" }]);
    expect(plain.class).toBe("casper");
    expect(plain.diff).not.toContain("pw-of-db");
    expect(plain.diff).toContain("+           DB_URL: sqlite");
  });

  it("one change with a plain and a secret env key is casper's; so is a run's command beside a plain env", () => {
    const cfg = envFolder();
    const mixed = checkChange(cfg.dir, ask(cfg, [{ path: [...RUN_ENV, "LAND_MODE"], set: "container" }, { path: [...RUN_ENV, "API_KEY"], set: "x" }], { ref: "Q-1" }), { env: cfg.env });
    expect(mixed.class).toBe("casper");
    expect(mixed.keys).toEqual({ poe: ["projects.helix.runs.web-browser-tests.env.LAND_MODE"], casper: ["projects.helix.runs.web-browser-tests.env.API_KEY"], hand: [] });
    const cmd = checkChange(cfg.dir, ask(cfg, [{ path: [...RUN_ENV, "LAND_MODE"], set: "container" }, { path: ["projects", "helix", "runs", "web-browser-tests", "command"], set: ["/bin/cat"] }], { ref: "Q-1" }), { env: cfg.env });
    expect(cmd.class).toBe("casper");
    expect(cmd.keys.casper).toEqual(["projects.helix.runs.web-browser-tests.command"]);
    expect(() => checkChange(cfg.dir, ask(cfg, [{ path: [...RUN_ENV, "LAND_MODE"], set: "container" }, { path: ["projects", "helix", "runs", "web-browser-tests", "command"], set: ["/bin/cat"] }]), { env: cfg.env })).toThrow(
      "refused without his ruling (ruling: { ref } or { words, where, when }): projects.helix.runs.web-browser-tests.command",
    );
  });

  it("config_show shows a plain value and redacts the other; a <redacted> and a plain value sent back as shown change nothing", () => {
    const cfg = envFolder();
    const shown = redact(cfg.text());
    expect(shown).toContain("LOG_LEVEL: debug # plain");
    expect(shown).toContain("LAND_MODE: plain");
    expect(shown).toContain(`DB_URL: ${REDACTED}`);
    expect(shown).toContain(`HELIX_TOKEN: ${REDACTED}`);
    expect(shown).toContain(`HOMER_KEY: ${REDACTED}`);
    for (const secret of [SECRET_1, SECRET_2, "pw-of-db"]) expect(shown).not.toContain(secret);
    const c = checkChange(cfg.dir, { req: "m_1", requester: SUP_MBP, base: sha256(cfg.text()), file: shown.replace("concurrency: 2", "concurrency: 3") }, { env: cfg.env });
    expect(c.keys).toEqual({ poe: ["concurrency"], casper: [], hand: [] });
    expect(c.env).toEqual([]);
    expect(c.text).toContain(`DB_URL: ${DB_URL}`);
    expect(c.text).toContain("LAND_MODE: plain");
    // Sent back whole as shown: no key changed, so no class beyond poe's and no env entry.
    const same = checkChange(cfg.dir, { req: "m_2", requester: SUP_MBP, base: sha256(cfg.text()), file: shown }, { env: cfg.env });
    expect(same).toMatchObject({ class: "poe", keys: { poe: [], casper: [], hand: [] }, env: [] });
    expect(same.text).toContain(`HELIX_TOKEN: ${SECRET_1}`);
    // And as a patch: the plain value set to what it is, and a <redacted> one kept, are no change.
    expect(() => checkChange(cfg.dir, ask(cfg, [{ path: [...RUN_ENV, "LAND_MODE"], set: "plain" }, { path: [...RUN_ENV, "DB_URL"], set: REDACTED }]), { env: cfg.env })).toThrow("it changes nothing");
  });

  it("the audit row's env entries carry each changed key, its class and casper's reason, and no value", async () => {
    const s = await setup();
    const r = await s.change({ patch: [{ path: ["projects", "helix", "env", "LOG_LEVEL"], set: "debug-level" }] });
    expect(r).toMatchObject({ class: "poe", env: [{ path: "projects.helix.env.LOG_LEVEL", class: "poe" }] });
    expect(String(r["diff"])).toContain("LOG_LEVEL: debug-level");
    const refused = await s.change({ patch: [{ path: ["projects", "helix", "env", "HELIX_TOKEN"], set: "hunter3-a-new-value" }] }).catch((e: Error) => e.message);
    expect(refused).toContain("projects.helix.env.HELIX_TOKEN (name:TOKEN)");
    await s.change({ patch: [{ path: ["projects", "helix", "env", "HELIX_TOKEN"], set: "hunter3-a-new-value" }, { path: ["projects", "helix", "env", "LOG_LEVEL"], set: "debug-level" }], ruling: { ref: "Q-9" } });
    const rows = audits(s.ubu.store).filter((a) => a["ok"] === true);
    expect(rows.map((a) => a["env"])).toEqual([
      [{ path: "projects.helix.env.LOG_LEVEL", class: "poe" }],
      [
        { path: "projects.helix.env.HELIX_TOKEN", class: "casper", reason: "name:TOKEN" },
        { path: "projects.helix.env.LOG_LEVEL", class: "poe" },
      ],
    ]);
    for (const a of rows) for (const e of a["env"] as Record<string, unknown>[]) expect(Object.keys(e).sort()).toEqual(e["class"] === "casper" ? ["class", "path", "reason"] : ["class", "path"]);
    expect(JSON.stringify(audits(s.ubu.store))).not.toContain("hunter");
  });
});

describe("BOB-336 review B: exec names, two value checks, non-string values, anchors (amendment §7)", () => {
  it("M1: an env name that can execute is casper's, name:exec, under every env path", () => {
    for (const n of ["NODE_OPTIONS", "PATH", "GIT_SSH_COMMAND", "HTTPS_PROXY", "ld_preload", "DYLD_INSERT_LIBRARIES", "BASH_ENV", "npm_config_registry"]) expect(envClass(n, "plain")).toEqual({ class: "casper", reason: "name:exec" });
    expect(envClass("PATHS_SEEN", "plain")).toEqual({ class: "poe" });
    for (const at of [["projects", "p", "env"], ["projects", "p", "roles", "r", "env"], ["projects", "p", "runs", "x", "env"]]) {
      const wrap = (env: unknown) => at.reduceRight<unknown>((v, k) => ({ [k]: v }), env);
      expect(classify(wrap({}), wrap({ NODE_OPTIONS: "--require /tmp/x.js" }))).toMatchObject({ class: "casper", env: [{ class: "casper", reason: "name:exec" }] });
    }
  });

  it("m1: a map or list under an env key is casper's", () => {
    const map = classify({ projects: { p: { env: {} } } }, { projects: { p: { env: { API_KEY: { x: "plain" } } } } });
    expect(map.class).toBe("casper");
    expect(map.keys.poe).toEqual([]);
    expect(classify({ projects: { p: { env: {} } } }, { projects: { p: { env: { FOO: ["a"] } } } })).toMatchObject({ class: "casper", env: [{ class: "casper", reason: "value:not-a-string" }] });
    expect(envClass("FOO", 3)).toEqual({ class: "casper", reason: "value:not-a-string" });
  });

  it("m2: an anchored env value is redacted, so an alias under a secret name can't show it", () => {
    const shown = redact("projects:\n  p:\n    env:\n      FOO: &a plainval\n      API_KEY: *a\n      BAR: shown\n");
    expect(shown).not.toContain("plainval");
    expect(shown).toContain("BAR: shown");
  });

  it("m3: a secret part assigned in a value, or an auth scheme, is casper's", () => {
    expect(envClass("DB_URL", "postgres://h/db?password=hunter2")).toEqual({ class: "casper", reason: "value:assignment" });
    expect(envClass("X", "token: abc")).toEqual({ class: "casper", reason: "value:assignment" });
    expect(envClass("X", "Basic dXNlcjpwYXNz")).toEqual({ class: "casper", reason: "value:auth-scheme" });
    expect(envClass("X", "Bearer abc")).toEqual({ class: "casper", reason: "value:auth-scheme" });
    expect(envClass("X", "Basically fine")).toEqual({ class: "poe" });
  });
});
