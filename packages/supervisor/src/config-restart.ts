import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";
import type { Logger } from "@bobnet/client/log";
import type { ConfigRestart, ConfigStage } from "@bobnet/protocol";
import { preflightConfigs } from "./check.ts";
import {
  BACKUPS_DIR,
  BACKUPS_LISTED,
  clearChange,
  CONFIG_FILE,
  type ConfigMarker,
  lineDiff,
  readMarker,
  redact,
  sha256,
  STAGED_FILE,
  writeAtomic,
  writeMarker,
} from "./config-change.ts";
import { UPGRADE_DRAIN_MS, type WaitingOn, waitingWords } from "./upgrade.ts";

// A supervisor.yaml change after its reply (ADR 0021 §3; BOB-158 design-A §3.2-§3.3): the running
// supervisor waits for idle as an upgrade does, checks again, backs the file up, renames the staged
// text over it and exits 75; the next process's first step (bin.ts, before the config is read) is
// configTrial, which tries the new file for 120 s and, if the supervisor isn't healthy by then, puts
// the backup back and exits 1. The outcome is reported once the process that follows is healthy.

/** How long a trial start has to be healthy: started, the MCP server listening, registered (§3.3). */
export const TRIAL_MS = 120_000;
/** How long after `restarting` the requester waits for `applied` or `rolled_back` before it says so, once (§3.4). */
export const CONFIG_OUTCOME_MS = 10 * 60_000;

/** A change's event fields, apart from `v`, `event` and `req`. */
export type ConfigEvent = Record<string, unknown> & { stage: ConfigStage; backup: string };

/** What the supervisor lends a change's restart. */
export interface ConfigRestartHost {
  dir: string;
  /** What the preflight reads the broker's config and credentials from (start's: process.env). */
  env: NodeJS.ProcessEnv;
  log: Logger;
  /** Null when idle for `restart`'s idea of it; else what it waits on: upgrade's (§3.2). */
  waitingOn(restart: ConfigRestart): WaitingOn | null;
  /** An event (design-A §2.1) to whoever asked, audited: another laptop's supervisor, or "orchestrator" here. */
  emit(requester: string, req: string, event: ConfigEvent): void;
  /** From the switch to the exit: starts nothing new, as an upgrade's hold. */
  hold(): void;
  /** Waits up to `ms` for what was queued to the broker to leave. */
  drain(ms: number): Promise<void>;
  /** Exits EXIT_UPGRADE, as a shutdown otherwise does. */
  restart(): void;
  now?: () => Date;
  /** The preflight's git check of the cleanup paths (tests give their own). */
  ignores?: (repo: string, path: string) => boolean;
}

/** A marker's fields every event carries: the hashes, the restart and Casper's ruling when given (§5). */
const eventBase = (m: ConfigMarker) => ({ backup: m.backup, from: m.from, to: m.to, restart: m.restart, ...(m.ruling ? { ruling: m.ruling } : {}) });

/** The newest `keep` backups stay; older ones go (§3.3 step 2). The names sort by their UTC time. */
export function pruneBackups(dir: string, keep = BACKUPS_LISTED): void {
  const folder = join(dir, BACKUPS_DIR);
  const all = readdirSync(folder)
    .filter((f) => f.startsWith(`${CONFIG_FILE}.`))
    .sort();
  for (const f of all.slice(0, Math.max(0, all.length - keep))) rmSync(join(folder, f), { force: true });
}

/**
 * The running side of a change, one at a time: a change staged at `waiting` restarts at idle (or now),
 * after the checks again and the backup; a boot's outcome is reported once healthy. The marker on
 * disk is the record; `pending` is the change this process staged, so a marker it didn't stage is
 * never switched here.
 */
export class ConfigRestarts {
  private pending: string | null = null;
  private switching = false;
  private readonly host: ConfigRestartHost;

  constructor(host: ConfigRestartHost) {
    this.host = host;
  }

  /** The change under way, in words (an upgrade is refused meanwhile, ADR 0021 §5); null for none. */
  underWay(): string | null {
    const m = readMarker(this.host.dir);
    return m ? `a supervisor.yaml change (${m.req}) is under way (${m.stage})` : null;
  }

  /** A change staged at `waiting`, after its reply: its requester is told what it waits on, and it switches if idle. */
  waiting(m: ConfigMarker): void {
    this.pending = m.req;
    const w = this.host.waitingOn(m.restart);
    this.host.emit(m.requester, m.req, { ...eventBase(m), stage: "waiting", ...(w ? { waiting_on: w } : {}) });
    this.poke();
  }

  /** A change still waiting that a new one replaced (§3.1): it ends failed, superseded. */
  superseded(m: ConfigMarker, by: string): void {
    if (this.pending === m.req) this.pending = null;
    this.host.emit(m.requester, m.req, { ...eventBase(m), stage: "failed", step: "wait", error: `superseded by ${by}` });
  }

  /** A worker, a run, a land or a request ended: a change waiting for idle switches if it now is. */
  poke(): void {
    if (!this.pending || this.switching) return;
    const m = readMarker(this.host.dir);
    if (!m || m.req !== this.pending || m.stage !== "waiting") return;
    if (this.host.waitingOn(m.restart)) return;
    void this.switchAndExit(m);
  }

  /** Ends a change that never restarted onto its file: nothing of it is left, and its requester is told. */
  private fail(m: ConfigMarker, step: string, error: string): void {
    this.pending = null;
    this.switching = false;
    clearChange(this.host.dir);
    this.host.log.warn("supervisor.yaml change not applied", { req: m.req, step, error });
    this.host.emit(m.requester, m.req, { ...eventBase(m), stage: "failed", step, error });
  }

  /**
   * The switch (§3.3): `base` and the preflight again, the backup (0600, newest 20 kept), the marker to
   * `restarting`, the staged file renamed over supervisor.yaml; then upgrade's hold, drain and exit 75.
   * A failure before the rename ends it failed with nothing written.
   */
  private async switchAndExit(m: ConfigMarker): Promise<void> {
    this.switching = true;
    const { dir } = this.host;
    const file = join(dir, CONFIG_FILE);
    let current: string;
    let staged: string;
    try {
      current = readFileSync(file, "utf8");
      staged = readFileSync(join(dir, STAGED_FILE), "utf8");
    } catch (err) {
      return this.fail(m, "switch", (err as Error).message);
    }
    if (sha256(current) !== m.from) return this.fail(m, "check", "the file changed under it since the change was checked; show it again and resend");
    if (sha256(staged) !== m.to) return this.fail(m, "check", "the staged file changed under it");
    const problems = preflightConfigs(dir, staged, this.host.env, this.host.ignores);
    if (problems.length) return this.fail(m, "check", `the preflight failed at the switch: ${problems.join("; ")}`);
    try {
      mkdirSync(join(dir, BACKUPS_DIR), { recursive: true, mode: 0o700 });
      writeAtomic(m.backup, current);
    } catch (err) {
      rmSync(m.backup, { force: true });
      return this.fail(m, "backup", (err as Error).message);
    }
    const restarting: ConfigMarker = { ...m, stage: "restarting", at: (this.host.now?.() ?? new Date()).toISOString() };
    try {
      writeMarker(dir, restarting);
      renameSync(join(dir, STAGED_FILE), file);
    } catch (err) {
      // The file is the old one still: the backup goes too, so the failure leaves nothing behind.
      rmSync(m.backup, { force: true });
      return this.fail(m, "switch", (err as Error).message);
    }
    try {
      pruneBackups(dir);
    } catch (err) {
      this.host.log.warn("supervisor.yaml change: couldn't prune the old backups", { error: (err as Error).message });
    }
    this.host.hold();
    this.host.emit(m.requester, m.req, { ...eventBase(m), stage: "restarting" });
    this.host.log.info("supervisor.yaml changed: restarting onto it", { req: m.req, backup: m.backup });
    await this.host.drain(UPGRADE_DRAIN_MS);
    this.host.restart();
  }

  /**
   * A boot's outcome, once healthy (§3.3; bin.ts calls it): `applied` with the diff for the trial that
   * passed, `rolled_back` on the restored file, `failed` for a restart before the switch. Each is
   * audited by the emit, and the marker goes. A marker at `waiting` or `restarting` is this process's own.
   */
  report(pid = process.pid): void {
    const { dir } = this.host;
    const m = readMarker(dir);
    if (!m) return;
    const base = eventBase(m);
    if (m.stage === "trying") {
      if (m.pid !== pid) return;
      let diff: string;
      try {
        diff = lineDiff(redact(readFileSync(m.backup, "utf8")), redact(readFileSync(join(dir, CONFIG_FILE), "utf8")));
      } catch (err) {
        diff = `(no diff: ${(err as Error).message})`;
      }
      this.host.emit(m.requester, m.req, { ...base, stage: "applied", diff });
    } else if (m.stage === "rolled_back") this.host.emit(m.requester, m.req, { ...base, stage: "rolled_back", step: m.step ?? "start", error: m.error ?? "", restored: m.restored !== false });
    else if (m.stage === "failed") this.host.emit(m.requester, m.req, { ...base, stage: "failed", step: m.step ?? "wait", error: m.error ?? "" });
    else return;
    clearChange(dir);
  }
}

// ---------- The trial start (§3.3), bin.ts's first step ----------

/** What makes a start healthy (§3.3): all three within TRIAL_MS. */
export const HEALTH_PARTS = ["start", "listen", "register"] as const;
export type HealthPart = (typeof HEALTH_PARTS)[number];
const PART_WORDS: Record<HealthPart, string> = { start: "start() didn't resolve", listen: "the MCP server wasn't listening", register: "not registered with the broker" };

export interface TrialOpts {
  log: Logger;
  /** The exit after a rollback: 1, so the service manager starts it again on the old file. */
  exit: (code: number) => void;
  pid?: number;
  now?: () => Date;
  /** The health timer (a fake clock in tests): `fn` after `ms`, and how to cancel it. */
  timer?: (fn: () => void, ms: number) => () => void;
  /** Catches an uncaught exception or rejection during the trial; returns how to stop. Default: process's. */
  catchUncaught?: (onError: (err: unknown) => void) => () => void;
}

const realTimer = (fn: () => void, ms: number) => {
  const t = setTimeout(fn, ms);
  return () => clearTimeout(t);
};

const processUncaught = (onError: (err: unknown) => void) => {
  process.on("uncaughtException", onError);
  process.on("unhandledRejection", onError);
  return () => {
    process.off("uncaughtException", onError);
    process.off("unhandledRejection", onError);
  };
};

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

/**
 * A boot as the marker found it (§3.3's table). `trying` is true during a trial: then a failed step
 * rolls back. Every boot tracks its health, so the outcome is reported once the supervisor is healthy.
 */
export class Trial {
  /** The marker as this boot left it, before the config is read. */
  readonly marker: ConfigMarker | null;
  private parts = new Set<HealthPart>();
  private healthy = false;
  private ended = false;
  private onHealthy: (() => void) | null = null;
  private stopTimer: (() => void) | null = null;
  private stopUncaught: (() => void) | null = null;
  private readonly dir: string;
  private readonly opts: TrialOpts;

  constructor(dir: string, marker: ConfigMarker | null, opts: TrialOpts) {
    this.dir = dir;
    this.marker = marker;
    this.opts = opts;
    if (marker?.stage !== "trying") return;
    this.stopTimer = (opts.timer ?? realTimer)(() => this.rollback("health", `not healthy within ${TRIAL_MS / 1000} s of start: ${HEALTH_PARTS.filter((p) => !this.parts.has(p)).map((p) => PART_WORDS[p]).join(", ")}`), TRIAL_MS);
    this.stopUncaught = (opts.catchUncaught ?? processUncaught)((err) => this.rollback("uncaught", `an uncaught error during the trial: ${message(err)}`));
  }

  /** Whether this boot is trying a new file: a failed step rolls back. */
  get trying(): boolean {
    return this.marker?.stage === "trying" && !this.healthy && !this.ended;
  }

  /** One part of health held; with all three, the trial ends and the outcome is reported. */
  ok(part: HealthPart): void {
    this.parts.add(part);
    if (this.healthy || this.ended || !HEALTH_PARTS.every((p) => this.parts.has(p))) return;
    this.healthy = true;
    this.stop();
    this.onHealthy?.();
  }

  /** What runs once healthy (bin.ts: the supervisor's report); at once if it already is. */
  whenHealthy(fn: () => void): void {
    this.onHealthy = fn;
    if (this.healthy) fn();
  }

  /** A boot step failed: during a trial it rolls back and exits 1 (true); otherwise the caller handles it (false). */
  failed(step: string, err: unknown): boolean {
    if (!this.trying) return false;
    this.rollback(step, message(err));
    return true;
  }

  private stop(): void {
    this.stopTimer?.();
    this.stopUncaught?.();
    this.stopTimer = this.stopUncaught = null;
  }

  /** The backup over supervisor.yaml (a temp file and a rename), the marker at `rolled_back`, exit 1. */
  private rollback(step: string, error: string): void {
    if (this.ended || this.healthy) return;
    this.ended = true;
    this.stop();
    rollBack(this.dir, this.marker!, step, error, this.opts);
  }
}

/**
 * One of bin.ts's boot steps that decide a trial (§3.3): start, then the MCP listen. Done, it is that
 * part of health; thrown, during a trial it rolls back and exits 1, and the error is thrown on either way.
 */
export async function trialStep<T>(trial: Trial, part: "start" | "listen", run: () => Promise<T>): Promise<T> {
  let out: T;
  try {
    out = await run();
  } catch (err) {
    trial.failed(part, err);
    throw err;
  }
  trial.ok(part);
  return out;
}

function rollBack(dir: string, m: ConfigMarker, step: string, error: string, opts: TrialOpts): void {
  let restored = true;
  let why = "";
  try {
    writeAtomic(join(dir, CONFIG_FILE), readFileSync(m.backup, "utf8"));
  } catch (err) {
    restored = false;
    why = `; the backup couldn't be restored (${message(err)})`;
  }
  writeMarker(dir, { ...m, stage: "rolled_back", step, error: `${error}${why}`, restored, at: (opts.now?.() ?? new Date()).toISOString() });
  opts.log.error("supervisor.yaml change rolled back", { req: m.req, step, error, backup: m.backup });
  opts.exit(1);
}

/**
 * bin.ts's first step, before loadSupervisorConfig (§3.3): what the marker says of this boot.
 * - none: a start as before;
 * - `waiting`: a restart before the switch: the staged file goes, the marker is `failed`;
 * - `restarting`: the trial: the marker is `trying` with this pid, and the 120 s timer starts (unless
 *   the rename never happened, which is a restart before the switch too);
 * - `trying`: the trial process died before it was healthy: it rolls back now, before the config is read;
 * - `rolled_back`, `failed`: a start on the file there, reported once healthy.
 */
export function configTrial(dir: string, opts: TrialOpts): Trial {
  const m = readMarker(dir);
  const at = () => (opts.now?.() ?? new Date()).toISOString();
  if (!m) return new Trial(dir, null, opts);
  const before = (error: string) => {
    rmSync(join(dir, STAGED_FILE), { force: true });
    const failed: ConfigMarker = { ...m, stage: "failed", step: "wait", error, at: at() };
    writeMarker(dir, failed);
    return new Trial(dir, failed, opts);
  };
  switch (m.stage) {
    case "waiting":
      return before("restarted before the switch");
    case "restarting": {
      let now = "";
      try {
        now = sha256(readFileSync(join(dir, CONFIG_FILE), "utf8"));
      } catch {
        // No file: the trial's start fails, and it rolls back.
      }
      // The positive check (review m2): the old file means the rename wasn't done; the new one, or
      // anything else (missing, neither), is tried, so a bad file fails its trial and rolls back.
      if (now !== m.to && now === m.from) {
        rmSync(m.backup, { force: true });
        return before("restarted between the marker and the rename: supervisor.yaml is the old file");
      }
      const trying: ConfigMarker = { ...m, stage: "trying", pid: opts.pid ?? process.pid, at: at() };
      writeMarker(dir, trying);
      opts.log.info("supervisor.yaml changed: trying it", { req: m.req, backup: m.backup, seconds: TRIAL_MS / 1000 });
      return new Trial(dir, trying, opts);
    }
    case "trying": {
      rollBack(dir, m, "start", `the trial process${m.pid ? ` (pid ${m.pid})` : ""} ended before it was healthy`, opts);
      return new Trial(dir, readMarker(dir), opts);
    }
    default:
      return new Trial(dir, m, opts);
  }
}

// ---------- The requester's words (§3.4) ----------

const STEPS: Record<string, string> = {
  wait: "the wait for idle",
  check: "the checks at the switch",
  backup: "the backup",
  switch: "the switch",
  config: "reading the config",
  start: "start",
  listen: "the MCP listen",
  uncaught: "an uncaught error",
  health: "the health check",
};

/** The orchestrator's notice for a change's event, one per stage; `laptop` the one changed. */
export function configNotice(laptop: string, e: Record<string, unknown>): string {
  const backup = String(e["backup"]);
  switch (e["stage"]) {
    case "waiting": {
      const w = e["waiting_on"] as WaitingOn | undefined;
      const when = e["restart"] === "now" ? "now" : "when idle";
      return `${laptop}: supervisor.yaml change staged, restarting ${when}${w ? ` (waiting on ${waitingWords(w)})` : ""}`;
    }
    case "restarting":
      return `${laptop}: supervisor restarting onto the changed supervisor.yaml (backup ${backup})`;
    case "applied":
      return `${laptop}: supervisor.yaml change applied (backup ${backup})`;
    case "rolled_back": {
      const at = `${laptop}: supervisor.yaml change rolled back at ${STEPS[String(e["step"])] ?? String(e["step"])}: ${String(e["error"])}`;
      if (e["restored"] === false) {
        const dir = backup.replace(/\/backups\/[^/]+$/, "");
        return `${at}; rolled back, but the backup could NOT be restored: supervisor.yaml there is still the new file; cp ${backup} ${dir}/${CONFIG_FILE} by hand`;
      }
      return `${at} (backup restored ${backup})`;
    }
    default: {
      const step = String(e["step"] ?? "");
      return `${laptop}: supervisor.yaml change not applied${step && step !== "wait" ? ` at ${STEPS[step] ?? step}` : ""}: ${String(e["error"])}`;
    }
  }
}

/** The notice when neither `applied` nor `rolled_back` came (§3.4): how to roll back by hand. */
export function configOverdueNotice(laptop: string, backup: string): string {
  const dir = backup.replace(/\/backups\/[^/]+$/, "");
  return `${laptop}: no applied or rolled_back from the supervisor since it restarted onto a changed supervisor.yaml; it may not have started. Roll back by hand there: cp ${backup} ${dir}/${CONFIG_FILE}, then restart the service (ADR 0021)`;
}
