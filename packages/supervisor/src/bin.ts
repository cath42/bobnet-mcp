#!/usr/bin/env node
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { query } from "@anthropic-ai/claude-agent-sdk";
import { loadConfig } from "@bobnet/client/config";
import { BrokerConnection } from "@bobnet/client/connection";
import { createLogger } from "@bobnet/client/log";
import ownPackage from "../package.json" with { type: "json" };
import { importBacklogCommand } from "./backlog-import.ts";
import { BoardBackup, exportFetcher, importPoster } from "./board-backup.ts";
import { boardRestoreCommand } from "./board-restore.ts";
import { preflight } from "./check.ts";
import { configTrial, trialStep } from "./config-restart.ts";
import { configDir, guardedFolders, loadSupervisorConfig, releaseRoot, strandedState } from "./config.ts";
import { installLaunchAgent } from "./launchd.ts";
import { installSystemdUnit } from "./systemd.ts";
import { ensureToken, serveMcp } from "./mcp.ts";
import { type AccessConfig, ownerCheck } from "./owner.ts";
import { Policy } from "./policy.ts";
import { Store } from "./store.ts";
import { Supervisor } from "./supervisor.ts";
import { EXIT_UPGRADE, GitReleases, serviceBin } from "./upgrade.ts";

const log = createLogger();
const dir = configDir();

/** The broker's import, as this laptop: its config and credentials are read only when something is posted. */
const poster = () => {
  const broker = loadConfig();
  return importPoster(broker.url, broker.credentials);
};
// The one-off Backlog.md import (ADR 0001 §11): a dry run unless --post.
if (process.argv[2] === "import-backlog") process.exit(await importBacklogCommand(process.argv.slice(3), poster));
// A board backup, back into the document it was made from (BOB-384): nothing is sent unless --post.
if (process.argv[2] === "board-restore") process.exit(await boardRestoreCommand(process.argv.slice(3), poster));

// The preflight of an upgrade (ADR 0008 §4): run by the new release before the switch. Its modules
// imported to get here; it reads the configs and nothing else.
if (process.argv[2] === "check") {
  const problems = preflight(dir, join(dirname(new URL(import.meta.url).pathname), "..", "..", ".."));
  for (const p of problems) console.error(p);
  if (problems.length === 0) console.log(`ok: ${ownPackage.version} on node ${process.versions.node}`);
  process.exit(problems.length === 0 ? 0 : 1);
}

// Run from a release under <root>, the service runs <root>/current, which an upgrade switches (ADR 0008 §1).
const serviceBinPath = () => serviceBin(new URL(import.meta.url).pathname, releaseRoot(dir));
if (process.argv[2] === "install-launchd") {
  console.log(`Installed ${installLaunchAgent(serviceBinPath())}`);
  process.exit(0);
}
if (process.argv[2] === "install-systemd") {
  console.log(`Installed ${installSystemdUnit(serviceBinPath())}`);
  console.log("Start it: systemctl --user daemon-reload && systemctl --user enable --now bobnet-supervisor");
  console.log("Keep it running when you're logged out: loginctl enable-linger $USER");
  process.exit(0);
}

// A supervisor.yaml change's trial start (ADR 0021 §3; design-A §3.3), before the config is read: a
// trial that died rolls back here; one starting is healthy within 120 s, or the backup goes back.
let pidFile: string | null = null;
const trial = configTrial(dir, {
  log,
  exit: (code) => {
    if (pidFile) rmSync(pidFile, { force: true });
    process.exit(code);
  },
});

let config: ReturnType<typeof loadSupervisorConfig>;
try {
  config = loadSupervisorConfig(dir);
} catch (err) {
  if (!trial.failed("config", err)) throw err;
  process.exit(1);
}
const stranded = strandedState(readFileSync(join(dir, "supervisor.yaml"), "utf8"), config.stateDir);
if (stranded) {
  log.error(stranded);
  trial.failed("config", stranded);
  process.exit(1);
}

// One supervisor per laptop: a second would fight the first for every role name.
pidFile = join(config.stateDir, "supervisor.pid");
// Left behind: the last run ended without its shutdown, which removes it (BOB-354).
const uncleanExit = existsSync(pidFile);
if (uncleanExit) {
  const pid = Number(readFileSync(pidFile, "utf8"));
  let alive = false;
  try {
    process.kill(pid, 0);
    alive = true;
  } catch {
    // Stale pid file from a crash.
  }
  if (alive && pid !== process.pid) {
    log.error("another supervisor is running", { pid });
    process.exit(1);
  }
}
// Workers never touch the releases (ADR 0008, Consequences) or the clone upgrades come from (ruling 5).
const policy = Policy.load(dir, guardedFolders(config));
const brokerConfig = loadConfig();
const store = new Store(join(config.stateDir, "supervisor.db"));

const describe = (err: unknown) => (err instanceof Error ? (err.stack ?? err.message).split("\n").slice(0, 2).join(" ") : String(err));
// A crash is recorded for the next start's notice (BOB-354), then ends the process as Node would. The pid file
// stays: the next start reads it as an unplanned exit. Registered after the trial's handlers, which go first.
process.on("uncaughtException", (err) => {
  try {
    store.audit("supervisor", "crash", null, { error: describe(err) });
  } catch {
    // The store may be what failed; the log still has it.
  }
  log.error("uncaught exception; exiting", { err: describe(err) });
  console.error(err);
  process.exit(1);
});
// A rejection no one awaited is one async step that failed: logged, never the end of every worker (BOB-352).
process.on("unhandledRejection", (err) => log.error("unhandled rejection; carrying on", { err: describe(err) }));

let supervisor: Supervisor | null = null;
const connection = new BrokerConnection({
  url: brokerConfig.url,
  credentials: brokerConfig.credentials,
  log,
  onPush: (frame) => supervisor?.onPush(frame),
  // Board reports and captures that waited for the broker go once it is back. Registered: one part of a trial's health.
  onReady: () => {
    trial.ok("register");
    supervisor?.onConnected();
  },
  client: { package: ownPackage.name, version: ownPackage.version },
});
connection.start();

// Access settings in config.json let the owner act from the dashboard.
const access = (JSON.parse(readFileSync(join(dir, "config.json"), "utf8")) as { access?: AccessConfig }).access;
if (!access) log.warn("no \"access\" in config.json: dashboard actions will be refused");

/** Set once everything has started; until then an upgrade's exit only removes the pid file. */
let shutdown: ((code?: number) => Promise<void>) | null = null;
supervisor = new Supervisor({
  config,
  policy,
  store,
  broker: connection,
  queryFn: query,
  log,
  ...(access ? { ownerCheck: ownerCheck(access) } : {}),
  boards: {},
  uncleanExit,
  version: ownPackage.version,
  releases: config.upgrade ? new GitReleases(config.upgrade, { configDir: dir }) : null,
  // Where a supervisor.yaml change is staged (ADR 0021): the folder this config was read from.
  configDir: dir,
  // An upgrade switched current: shut down as on SIGTERM, but exit 75 so the service manager starts it again (§4).
  restart: () => {
    if (shutdown) return void shutdown(EXIT_UPGRADE);
    rmSync(pidFile, { force: true });
    process.exit(EXIT_UPGRADE);
  },
});
writeFileSync(pidFile, String(process.pid));
// Healthy (started, listening, registered): a change's outcome goes to whoever asked, and its marker goes.
trial.whenHealthy(() => supervisor?.reportConfigOutcome());
/**
 * A start or listen that failed: exit 1. The pid file goes only if this run made it: one left by a crash stays,
 * so the next start still reads that exit as unplanned and tells it (BOB-354).
 */
function failedToStart(what: string, err: unknown): never {
  log.error(`supervisor failed to ${what}`, { err: (err as Error).message });
  if (!uncleanExit) rmSync(pidFile!, { force: true });
  process.exit(1);
}
try {
  await trialStep(trial, "start", () => supervisor!.start());
} catch (err) {
  failedToStart("start", err);
}

// The board's nightly backup, on the laptop whose config names a repository for it.
const backup = config.boardBackup
  ? new BoardBackup({ ...config.boardBackup, fetchExport: exportFetcher(brokerConfig.url, brokerConfig.credentials), notify: (body) => supervisor!.notify(body), log })
  : null;
backup?.start();

const token = ensureToken(join(dir, "supervisor.token"));
let http: Awaited<ReturnType<typeof serveMcp>>;
try {
  http = await trialStep(trial, "listen", () => serveMcp(supervisor!, { port: config.mcpPort, token, log }));
} catch (err) {
  failedToStart("listen", err);
}
log.info("supervisor ready", { mcp: `http://127.0.0.1:${config.mcpPort}/mcp`, projects: [...config.projects.keys()] });

/** Past the workers' stop grace (10 s) and SHUTDOWN_WAIT_MS (15 s), with room for the store's close. */
const SHUTDOWN_HARD_MS = 40_000;
let stopping = false;
shutdown = async (code = 0) => {
  if (stopping) return;
  stopping = true;
  log.info("shutting down", { code });
  // A stop that never settles (an SDK interrupt) must not hold the exit either: past the stops' grace and
  // SHUTDOWN_WAIT_MS, it goes anyway. The pid file stays, so the next start says it ended badly.
  setTimeout(() => {
    log.error("shutdown didn't finish; exiting", { code });
    process.exit(code);
  }, SHUTDOWN_HARD_MS).unref();
  // Exits whatever throws: a rejection no longer ends the process, and an upgrade's 75 must still reach the
  // service manager. One that threw keeps the pid file, so the next start says it ended badly.
  try {
    http.close();
    backup?.stop();
    await supervisor?.shutdown();
    connection.stop();
    store.close();
    rmSync(pidFile!, { force: true });
  } catch (err) {
    log.error("shutdown failed", { err: describe(err) });
    try {
      store.audit("supervisor", "crash", null, { error: `shutdown failed: ${describe(err)}` });
    } catch {
      // Closed already, or what failed.
    }
  } finally {
    process.exit(code);
  }
};
process.on("SIGTERM", () => void shutdown?.());
process.on("SIGINT", () => void shutdown?.());
