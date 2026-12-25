import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import type { Envelope } from "@bobnet/protocol";
import type { Episode, Readings, UsageReading } from "./limits.ts";
import type { Tier } from "./policy.ts";

// Everything the supervisor must not lose across a restart: workers, open
// approval and question requests, messages waiting for a role, and the audit
// log. One SQLite file in the state dir.

export type WorkerState = "queued" | "running" | "waiting-approval" | "waiting-answer" | "done" | "failed" | "stopped";
export const ACTIVE_STATES: readonly WorkerState[] = ["running", "waiting-approval", "waiting-answer"];

export interface WorkerRow {
  id: string;
  project: string;
  role: string;
  task: string;
  handoff: string | null;
  state: WorkerState;
  priority: number;
  resume_session: string | null;
  session_id: string | null;
  checkpoint: string | null;
  error: string | null;
  created_at: string;
  started_at: string | null;
  ended_at: string | null;
  last_event_at: string | null;
  /** JSON { cum, base }: the SDK's cumulative usage and, for a resumed session, where it started. */
  usage: string | null;
  /** What it runs on; null is Claude Code's default. */
  model: string | null;
  effort: string | null;
  /** JSON array: the context each model call carried, in order; null before the run ends (or for one never read). */
  ctx: string | null;
  /** JSON array: the backlog ids the spawner said it works on; null for a worker spawned before spawns said. */
  tasks: string | null;
  /** JSON: the session its spawn declared ({ feature, kind, label? }), or "null" for none; SQL null for a worker spawned before spawns declared one. */
  declared_session: string | null;
  /** Who asked for it: "orchestrator", a lead worker's id, or a remote requester's address; null before spawns said. */
  spawned_by: string | null;
  /** "lead" for a long-lived lead its spawn asked for; "worker" (or null, before spawns said) ends after its result. */
  run_as: string | null;
  /** A `v: 2` remote spawn's: the requester's orchestrator (`by`), kept for the record, never authorised on. */
  remote_by: string | null;
  /** A `v: 2` remote spawn's: the message id of the spawn that made it (ADR 0007 §2). */
  spawn_req: string | null;
  /** A usage limit's respawn (BOB-188 §5): the first run of its chain, which names its parked unit. */
  limit_root: string | null;
}

/**
 * One usage-limit episode on this laptop (BOB-188 design A §2): the episode as limits.ts moves it,
 * and what was told. `told_paused` is the attempt the paused line was last sent for, plus one;
 * `waits_key` is set once its Waits ask is made, `waits_ref` once the board, or poe, has it.
 */
export interface HoldRow extends Episode {
  id: number;
  threshold: number | null;
  pct: number | null;
  /** poe cleared it: a threshold hold's window doesn't hold again before its reset (BOB-321). */
  cleared: number;
  told_paused: number;
  waits_key: string | null;
  waits_ref: string | null;
}

export type ParkedState = "parked" | "resumed" | "told" | "skipped";

/** What an episode interrupted: `lead:<project>/<role>` or `worker:<root id>`, the run that hit it, and what became of it. */
export interface ParkedRow {
  hold_id: number;
  unit: string;
  worker_id: string;
  state: ParkedState;
  resumed_as: string | null;
  note: string | null;
  at: string;
}

export type RequestKind = "approval" | "question";
export type RequestState = "open" | "answered" | "expired" | "orphaned";

export interface RequestRow {
  id: string;
  worker_id: string;
  kind: RequestKind;
  tool: string;
  input: string;
  tier: Tier;
  rule: string;
  reason: string;
  state: RequestState;
  decision: string | null;
  message: string | null;
  answers: string | null;
  decided_by: string | null;
  created_at: string;
  decided_at: string | null;
  /** Where it was decided (ADR 0013 §2): "dashboard" when Casper settled it there, else null. */
  via: string | null;
}

export interface InboxRow {
  id: string;
  project: string;
  role: string;
  envelope: string;
  received_at: string;
  consumed_by: string | null;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS workers (
  id TEXT PRIMARY KEY, project TEXT NOT NULL, role TEXT NOT NULL, task TEXT NOT NULL, handoff TEXT,
  state TEXT NOT NULL, priority INTEGER NOT NULL, resume_session TEXT, session_id TEXT, checkpoint TEXT,
  error TEXT, created_at TEXT NOT NULL, started_at TEXT, ended_at TEXT, last_event_at TEXT
);
CREATE INDEX IF NOT EXISTS workers_state ON workers (state);
CREATE TABLE IF NOT EXISTS requests (
  id TEXT PRIMARY KEY, worker_id TEXT NOT NULL, kind TEXT NOT NULL, tool TEXT NOT NULL, input TEXT NOT NULL,
  tier TEXT NOT NULL, rule TEXT NOT NULL, reason TEXT NOT NULL, state TEXT NOT NULL, decision TEXT,
  message TEXT, answers TEXT, decided_by TEXT, created_at TEXT NOT NULL, decided_at TEXT
);
CREATE INDEX IF NOT EXISTS requests_state ON requests (state);
CREATE TABLE IF NOT EXISTS inbox (
  id TEXT PRIMARY KEY, project TEXT NOT NULL, role TEXT NOT NULL, envelope TEXT NOT NULL,
  received_at TEXT NOT NULL, consumed_by TEXT
);
CREATE TABLE IF NOT EXISTS outbox (
  seq INTEGER PRIMARY KEY AUTOINCREMENT, to_name TEXT NOT NULL, body TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS audit (
  seq INTEGER PRIMARY KEY AUTOINCREMENT, ts TEXT NOT NULL, actor TEXT NOT NULL, action TEXT NOT NULL,
  worker_id TEXT, detail TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS remote_requests (
  message_id TEXT PRIMARY KEY, sender TEXT NOT NULL, op TEXT NOT NULL, reply TEXT, at TEXT NOT NULL, v INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS board_notices (
  message_id TEXT PRIMARY KEY, project TEXT NOT NULL, at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS remote_sent (
  id TEXT PRIMARY KEY, message_id TEXT UNIQUE, to_name TEXT NOT NULL, op TEXT NOT NULL, target TEXT, body TEXT NOT NULL,
  state TEXT NOT NULL, reply TEXT, sent_at TEXT NOT NULL, deadline TEXT, replied_at TEXT
);
CREATE TABLE IF NOT EXISTS remote_workers (
  laptop TEXT NOT NULL COLLATE NOCASE, id TEXT NOT NULL, to_name TEXT NOT NULL, spawn_req TEXT, view TEXT, state TEXT NOT NULL,
  as_of TEXT NOT NULL, ended INTEGER NOT NULL DEFAULT 0, handoff TEXT, remote_url TEXT, told INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL, state_withheld INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (laptop, id)
);
CREATE TABLE IF NOT EXISTS remote_asks (
  laptop TEXT NOT NULL COLLATE NOCASE, id TEXT NOT NULL, to_name TEXT NOT NULL, worker TEXT NOT NULL, kind TEXT, tool TEXT, tier TEXT,
  rule TEXT, preview TEXT, created_at TEXT, state TEXT NOT NULL, decision TEXT, decided_by TEXT, as_of TEXT NOT NULL, PRIMARY KEY (laptop, id)
);
CREATE TABLE IF NOT EXISTS upgrades (
  req TEXT PRIMARY KEY, requester TEXT NOT NULL, from_version TEXT, to_version TEXT NOT NULL, tag TEXT NOT NULL,
  stage TEXT NOT NULL, at TEXT NOT NULL, done_at TEXT
);
CREATE TABLE IF NOT EXISTS usage_holds (
  id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, limit_type TEXT, resets_at TEXT, wake_at TEXT,
  attempt INTEGER NOT NULL DEFAULT 0, state TEXT NOT NULL, hit_at TEXT NOT NULL, closed_at TEXT,
  told_paused INTEGER NOT NULL DEFAULT 0, waits_key TEXT, waits_ref TEXT, first_resets_at TEXT, waits_why TEXT,
  threshold INTEGER, pct INTEGER, cleared INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS usage_readings (
  window TEXT PRIMARY KEY, utilization REAL NOT NULL, resets_at TEXT NOT NULL, at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS limit_parked (
  hold_id INTEGER NOT NULL, unit TEXT NOT NULL, worker_id TEXT NOT NULL, state TEXT NOT NULL,
  resumed_as TEXT, note TEXT, at TEXT NOT NULL, PRIMARY KEY (hold_id, unit)
);
CREATE TABLE IF NOT EXISTS remote_lands (
  req TEXT PRIMARY KEY, sender TEXT NOT NULL, project TEXT NOT NULL, worker TEXT NOT NULL, sha TEXT NOT NULL,
  stage TEXT NOT NULL, event TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS remote_upgrades (
  req TEXT PRIMARY KEY, laptop TEXT NOT NULL, to_name TEXT NOT NULL, to_version TEXT NOT NULL, told TEXT NOT NULL,
  restarting_at TEXT, root TEXT, overdue_told INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS remote_configs (
  req TEXT PRIMARY KEY, laptop TEXT NOT NULL, to_name TEXT NOT NULL, backup TEXT NOT NULL, told TEXT NOT NULL,
  restarting_at TEXT, overdue_told INTEGER NOT NULL DEFAULT 0
);
`;

const now = () => new Date().toISOString();
/** The stages of an upgrade not yet ended (ADR 0008 §4). */
const OPEN_UPGRADE = "('installing', 'waiting', 'restarting')";

export const newWorkerId = () => `w_${randomUUID().slice(0, 8)}`;

export type OutboxKind = "message" | "board_op" | "remote";

export interface OutboxRow {
  seq: number;
  to_name: string;
  body: string;
  created_at: string;
  kind: OutboxKind;
  in_reply_to: string | null;
  ttl_seconds: number | null;
}

/**
 * One request this supervisor sent another laptop's (ADR 0007 §2, the requester's record): written
 * before the send, its message id once the broker took it, its reply whenever that comes.
 * `sending` (not known to have left), `sent`, `replied`, `unanswered` (its wait ended without a
 * reply; a later one still counts), `failed` (the broker refused it, or it never left), `unacked`
 * (the send threw once the frame may have left: a drop or the ack's timeout, so no message id; a
 * spawn's is adopted by reconcile, which gives it the worker's `spawn_req`, ADR 0007 §14).
 */
export interface RemoteSentRow {
  id: string;
  message_id: string | null;
  to_name: string;
  op: string;
  target: string | null;
  body: string;
  state: "sending" | "sent" | "replied" | "unanswered" | "failed" | "unacked";
  reply: string | null;
  sent_at: string;
  deadline: string | null;
  replied_at: string | null;
}

/**
 * The requester's copy of a worker it spawned on another laptop (ADR 0007 §7): changed only by the
 * target's replies and events, and only forward. `view` is the target's last remoteView (null until
 * one came: a copy made from an event); `state` its state, or `unknown` (asked for, not returned, or
 * not yet asked); `handoff` the handoff fields once ended (`handoff_text`, null for no file), null
 * until they came; `told` once the orchestrator heard of its end. `state_withheld` 1 once an event of
 * it came withheld and `status` was asked, 2 once that came withheld too and the orchestrator was told.
 */
export interface RemoteWorkerRow {
  laptop: string;
  id: string;
  to_name: string;
  spawn_req: string | null;
  view: string | null;
  state: string;
  as_of: string;
  ended: number;
  handoff: string | null;
  remote_url: string | null;
  told: number;
  created_at: string;
  state_withheld: number;
}

/**
 * The requester's copy of a request of a worker it spawned on another laptop (ADR 0007 §7): made by
 * the target's `request` event, or by a `settled` that came first (its preview fields null then).
 * `state` only moves forward, open to orphaned to answered or expired, the last two final; or to `gone`,
 * final too, when a full list left it out (BOB-97).
 */
export interface RemoteAskRow {
  laptop: string;
  id: string;
  to_name: string;
  worker: string;
  kind: string | null;
  tool: string | null;
  tier: string | null;
  rule: string | null;
  preview: string | null;
  created_at: string | null;
  state: string;
  decision: string | null;
  decided_by: string | null;
  as_of: string;
}

/**
 * An upgrade this supervisor runs (ADR 0008 §4), written when its build starts: `installing`, then
 * `waiting` for idle, then `restarting` from just before the switch until the new process says `ready`
 * (or `failed`, running another version); `installed` when it ends without a restart (restart: no).
 * A process that starts on an `installing` or `waiting` row was restarted mid-upgrade and fails it.
 * `requester` is the address that asked, or "orchestrator" for this laptop's own.
 */
export interface UpgradeRow {
  req: string;
  requester: string;
  from_version: string | null;
  to_version: string;
  tag: string;
  stage: "installing" | "waiting" | "restarting" | "installed" | "ready" | "failed";
  at: string;
  done_at: string | null;
}

/**
 * The requester's record of an upgrade it asked another laptop for (§5): the stages the orchestrator
 * was told of, once each, and when `restarting` came, for the notice that no `ready` followed.
 */
export interface RemoteUpgradeRow {
  req: string;
  laptop: string;
  to_name: string;
  to_version: string;
  told: string;
  restarting_at: string | null;
  root: string | null;
  overdue_told: number;
}

/**
 * The requester's record of a supervisor.yaml change it asked another laptop for (ADR 0021; design-A
 * §3.4): the stages told, once each, and when `restarting` came, for the notice that no outcome followed.
 */
export interface RemoteConfigRow {
  req: string;
  laptop: string;
  to_name: string;
  backup: string;
  told: string;
  restarting_at: string | null;
  overdue_told: number;
}

/**
 * A land another laptop's supervisor asked this one to run (ADR 0020 §4): its latest stage, and the
 * event that said it as it was sent (JSON). Kept 24 h, for `land_status`.
 */
export interface RemoteLandRow {
  req: string;
  sender: string;
  project: string;
  worker: string;
  sha: string;
  stage: string;
  event: string;
  created_at: string;
  updated_at: string;
}

export class Store {
  private readonly db: DatabaseSync;
  /**
   * Told of each request a settle or an orphaning changed, after the write (ADR 0007 §4, "Every settle
   * is told, from one place"): the supervisor sends `settled` for a `v: 2` worker's from here.
   */
  onRequestChange: ((r: RequestRow) => void) | null = null;

  constructor(file: string) {
    if (file !== ":memory:") mkdirSync(dirname(file), { recursive: true });
    this.db = new DatabaseSync(file);
    this.db.exec("PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 2000;");
    this.db.exec(SCHEMA);
    // Columns added after the first release.
    const cols = new Set((this.db.prepare("PRAGMA table_info(workers)").all() as Array<{ name: string }>).map((c) => c.name));
    if (!cols.has("usage")) this.db.exec("ALTER TABLE workers ADD COLUMN usage TEXT");
    if (!cols.has("model")) this.db.exec("ALTER TABLE workers ADD COLUMN model TEXT");
    if (!cols.has("effort")) this.db.exec("ALTER TABLE workers ADD COLUMN effort TEXT");
    if (!cols.has("ctx")) this.db.exec("ALTER TABLE workers ADD COLUMN ctx TEXT");
    if (!cols.has("tasks")) this.db.exec("ALTER TABLE workers ADD COLUMN tasks TEXT");
    if (!cols.has("declared_session")) this.db.exec("ALTER TABLE workers ADD COLUMN declared_session TEXT");
    if (!cols.has("spawned_by")) this.db.exec("ALTER TABLE workers ADD COLUMN spawned_by TEXT");
    if (!cols.has("run_as")) this.db.exec("ALTER TABLE workers ADD COLUMN run_as TEXT");
    if (!cols.has("remote_by")) this.db.exec("ALTER TABLE workers ADD COLUMN remote_by TEXT");
    if (!cols.has("spawn_req")) this.db.exec("ALTER TABLE workers ADD COLUMN spawn_req TEXT");
    if (!cols.has("limit_root")) this.db.exec("ALTER TABLE workers ADD COLUMN limit_root TEXT");
    const holdCols = new Set((this.db.prepare("PRAGMA table_info(usage_holds)").all() as Array<{ name: string }>).map((c) => c.name));
    if (!holdCols.has("threshold")) this.db.exec("ALTER TABLE usage_holds ADD COLUMN threshold INTEGER");
    if (!holdCols.has("pct")) this.db.exec("ALTER TABLE usage_holds ADD COLUMN pct INTEGER");
    if (!holdCols.has("cleared")) this.db.exec("ALTER TABLE usage_holds ADD COLUMN cleared INTEGER NOT NULL DEFAULT 0");
    const requestCols = new Set((this.db.prepare("PRAGMA table_info(requests)").all() as Array<{ name: string }>).map((c) => c.name));
    if (!requestCols.has("via")) this.db.exec("ALTER TABLE requests ADD COLUMN via TEXT");
    this.db.exec("CREATE INDEX IF NOT EXISTS requests_via ON requests (via, decided_at)");
    // The outbox also holds the supervisor's board reports (ADR 0001 §9): kind board_op, to_name the peer, body { ctx, op }.
    const outCols = new Set((this.db.prepare("PRAGMA table_info(outbox)").all() as Array<{ name: string }>).map((c) => c.name));
    if (!outCols.has("kind")) this.db.exec("ALTER TABLE outbox ADD COLUMN kind TEXT NOT NULL DEFAULT 'message'");
    // Kind remote (ADR 0007 §2): a reply or event, sent verbatim with these.
    if (!outCols.has("in_reply_to")) this.db.exec("ALTER TABLE outbox ADD COLUMN in_reply_to TEXT");
    if (!outCols.has("ttl_seconds")) this.db.exec("ALTER TABLE outbox ADD COLUMN ttl_seconds INTEGER");
    const copyCols = new Set((this.db.prepare("PRAGMA table_info(remote_workers)").all() as Array<{ name: string }>).map((c) => c.name));
    if (!copyCols.has("state_withheld")) this.db.exec("ALTER TABLE remote_workers ADD COLUMN state_withheld INTEGER NOT NULL DEFAULT 0");
    // A remote request is recorded in progress (reply null) before any work: the table before that had reply NOT NULL.
    const reqCols = this.db.prepare("PRAGMA table_info(remote_requests)").all() as Array<{ name: string; notnull: number }>;
    // One transaction: a crash or a busy db midway leaves the old table and its dedupe rows, and the next start rebuilds.
    if (reqCols.find((c) => c.name === "reply")?.notnull) {
      this.db.exec("BEGIN IMMEDIATE");
      try {
        this.db.exec(`ALTER TABLE remote_requests RENAME TO remote_requests_old;
          CREATE TABLE remote_requests (
            message_id TEXT PRIMARY KEY, sender TEXT NOT NULL, op TEXT NOT NULL, reply TEXT, at TEXT NOT NULL, v INTEGER NOT NULL DEFAULT 1
          );
          INSERT INTO remote_requests (message_id, sender, op, reply, at) SELECT message_id, sender, op, reply, at FROM remote_requests_old;
          DROP TABLE remote_requests_old;`);
        this.db.exec("COMMIT");
      } catch (err) {
        // SQLite rolls back by itself on some errors (full, I/O, out of memory): a second ROLLBACK would hide this one.
        if (this.db.isTransaction) this.db.exec("ROLLBACK");
        throw err;
      }
    }
  }

  close(): void {
    this.db.close();
  }

  private all<T>(sql: string, ...args: SQLInputValue[]): T[] {
    return this.db.prepare(sql).all(...args) as T[];
  }

  private one<T>(sql: string, ...args: SQLInputValue[]): T | undefined {
    return this.db.prepare(sql).get(...args) as T | undefined;
  }

  private run(sql: string, ...args: SQLInputValue[]): void {
    this.db.prepare(sql).run(...args);
  }

  // ---------- Workers ----------

  createWorker(w: {
    project: string;
    role: string;
    task: string;
    handoff: string | null;
    priority: number;
    resume_session: string | null;
    model?: string | null;
    effort?: string | null;
    tasks?: string[] | null;
    /** Already JSON, as stored. */
    declared_session?: string | null;
    spawned_by?: string | null;
    run_as?: "lead" | "worker";
    remote_by?: string | null;
    spawn_req?: string | null;
    limit_root?: string | null;
    /** Made beforehand when the board needs it before the row exists (a session join). */
    id?: string;
  }): WorkerRow {
    const id = w.id ?? newWorkerId();
    this.run(
      `INSERT INTO workers (id, project, role, task, handoff, state, priority, resume_session, model, effort, tasks, declared_session, spawned_by, run_as, remote_by, spawn_req, limit_root, created_at)
       VALUES (?, ?, ?, ?, ?, 'queued', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id, w.project, w.role, w.task, w.handoff, w.priority, w.resume_session, w.model ?? null, w.effort ?? null, w.tasks ? JSON.stringify(w.tasks) : null, w.declared_session ?? null, w.spawned_by ?? null, w.run_as ?? "worker", w.remote_by ?? null, w.spawn_req ?? null, w.limit_root ?? null, now(),
    );
    return this.worker(id)!;
  }

  worker(id: string): WorkerRow | undefined {
    return this.one<WorkerRow>("SELECT * FROM workers WHERE id = ?", id);
  }

  workers(filter: { project?: string; states?: readonly WorkerState[] } = {}): WorkerRow[] {
    const where: string[] = [];
    const args: SQLInputValue[] = [];
    if (filter.project) {
      where.push("project = ?");
      args.push(filter.project);
    }
    if (filter.states) {
      where.push(`state IN (${filter.states.map(() => "?").join(",")})`);
      args.push(...filter.states);
    }
    return this.all<WorkerRow>(
      `SELECT * FROM workers ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY created_at`,
      ...args,
    );
  }

  /** Queued workers in run order: project priority, then age. */
  queued(): WorkerRow[] {
    return this.all<WorkerRow>("SELECT * FROM workers WHERE state = 'queued' ORDER BY priority, created_at");
  }

  updateWorker(id: string, patch: Partial<Omit<WorkerRow, "id">>): void {
    const keys = Object.keys(patch);
    if (keys.length === 0) return;
    this.run(
      `UPDATE workers SET ${keys.map((k) => `${k} = ?`).join(", ")} WHERE id = ?`,
      ...keys.map((k) => (patch as Record<string, SQLInputValue>)[k] ?? null),
      id,
    );
  }

  // ---------- Requests ----------

  createRequest(r: Omit<RequestRow, "id" | "state" | "decision" | "message" | "answers" | "decided_by" | "created_at" | "decided_at" | "via">): RequestRow {
    const id = `r_${randomUUID().slice(0, 8)}`;
    this.run(
      `INSERT INTO requests (id, worker_id, kind, tool, input, tier, rule, reason, state, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'open', ?)`,
      id, r.worker_id, r.kind, r.tool, r.input, r.tier, r.rule, r.reason, now(),
    );
    return this.request(id)!;
  }

  request(id: string): RequestRow | undefined {
    return this.one<RequestRow>("SELECT * FROM requests WHERE id = ?", id);
  }

  requests(states: readonly RequestState[] = ["open", "orphaned"]): RequestRow[] {
    return this.all<RequestRow>(
      `SELECT * FROM requests WHERE state IN (${states.map(() => "?").join(",")}) ORDER BY created_at`,
      ...states,
    );
  }

  /** Settles a request once; returns false if it was already settled. */
  settleRequest(
    id: string,
    patch: { state: "answered" | "expired"; decision: string; message: string | null; answers: string | null; decided_by: string; via?: string | null },
  ): boolean {
    const before = this.request(id);
    if (!before || (before.state !== "open" && before.state !== "orphaned")) return false;
    this.run(
      "UPDATE requests SET state = ?, decision = ?, message = ?, answers = ?, decided_by = ?, decided_at = ?, via = ? WHERE id = ?",
      patch.state, patch.decision, patch.message, patch.answers, patch.decided_by, now(), patch.via ?? null, id,
    );
    this.onRequestChange?.(this.request(id)!);
    return true;
  }

  /** The requests settled from `via` since `sinceIso`, newest first, at most `limit` (ADR 0013 §2). */
  decidedVia(via: string, sinceIso: string, limit: number): RequestRow[] {
    return this.all<RequestRow>("SELECT * FROM requests WHERE via = ? AND decided_at >= ? ORDER BY decided_at DESC LIMIT ?", via, sinceIso, limit);
  }

  /** An open request whose worker died with the supervisor; answering it resumes the worker. */
  markOrphaned(id: string): void {
    const before = this.request(id);
    if (before?.state !== "open") return;
    this.run("UPDATE requests SET state = 'orphaned' WHERE id = ? AND state = 'open'", id);
    this.onRequestChange?.(this.request(id)!);
  }

  /** Whether a worker after this one resumed its Claude session: an orphan on it would fork the work. */
  resumedAfter(w: Pick<WorkerRow, "id" | "session_id" | "created_at">): boolean {
    return !!this.one("SELECT 1 AS x FROM workers WHERE resume_session = ? AND id != ? AND created_at >= ?", w.session_id, w.id, w.created_at);
  }

  // ---------- Inbox ----------

  /** Stores a directed message for a role, before it is acked; false if already stored (a redelivery). */
  addInbox(project: string, role: string, msg: Envelope): boolean {
    if (this.one("SELECT 1 AS x FROM inbox WHERE id = ?", msg.id)) return false;
    this.run(
      "INSERT INTO inbox (id, project, role, envelope, received_at) VALUES (?, ?, ?, ?, ?)",
      msg.id, project, role, JSON.stringify(msg), now(),
    );
    return true;
  }

  waiting(project: string, role: string): Envelope[] {
    return this.all<InboxRow>(
      "SELECT * FROM inbox WHERE project = ? AND role = ? AND consumed_by IS NULL ORDER BY received_at",
      project, role,
    ).map((r) => JSON.parse(r.envelope) as Envelope);
  }

  /** A worker's turn has taken these messages. */
  consumeInbox(ids: string[], workerId: string): void {
    for (const id of ids) this.run("UPDATE inbox SET consumed_by = ? WHERE id = ?", workerId, id);
  }

  // ---------- Outbox ----------

  /** A notification the broker couldn't take (e.g. the orchestrator never registered); a board report; a remote reply or event. */
  addOutbox(to: string, body: string, kind: OutboxKind = "message", opts: { inReplyTo?: string | null; ttlSeconds?: number | null } = {}): void {
    this.run(
      "INSERT INTO outbox (to_name, body, created_at, kind, in_reply_to, ttl_seconds) VALUES (?, ?, ?, ?, ?, ?)",
      to, body, now(), kind, opts.inReplyTo ?? null, opts.ttlSeconds ?? null,
    );
  }

  outbox(kind?: OutboxKind): OutboxRow[] {
    return kind ? this.all("SELECT * FROM outbox WHERE kind = ? ORDER BY seq", kind) : this.all("SELECT * FROM outbox ORDER BY seq");
  }

  /** How many rows of a kind wait, the head's seq and the oldest's time; no bodies, as it runs on every report. */
  outboxSummary(kind: OutboxKind): { count: number; head: number | null; oldest_at: string | null } {
    const r = this.one<{ count: number; head: number | null; oldest_at: string | null }>(
      "SELECT count(*) AS count, min(seq) AS head, min(created_at) AS oldest_at FROM outbox WHERE kind = ?",
      kind,
    );
    return { count: Number(r?.count ?? 0), head: r?.head ?? null, oldest_at: r?.oldest_at ?? null };
  }

  /** A row sent again differently: without its in_reply_to, or with another body in its place. */
  updateOutbox(seq: number, set: { body?: string; in_reply_to?: null }): void {
    if (set.body !== undefined) this.run("UPDATE outbox SET body = ? WHERE seq = ?", set.body, seq);
    if (set.in_reply_to === null) this.run("UPDATE outbox SET in_reply_to = NULL WHERE seq = ?", seq);
  }

  removeOutbox(seq: number): void {
    this.run("DELETE FROM outbox WHERE seq = ?", seq);
  }

  // ---------- Audit ----------

  // ---------- Remote requests ----------

  /**
   * A request this supervisor was sent, if it has seen it: `reply` null while it is in progress, else
   * the reply it sent. A redelivery is answered or ignored, never acted on twice.
   */
  remoteRequest(messageId: string): { sender: string; op: string; reply: string | null; v: 1 | 2 } | null {
    return this.one<{ sender: string; op: string; reply: string | null; v: 1 | 2 }>("SELECT sender, op, reply, v FROM remote_requests WHERE message_id = ?", messageId) ?? null;
  }

  /** Recorded in progress before any work; false if it was already. */
  beginRemote(messageId: string, sender: string, op: string, v: 1 | 2): boolean {
    if (this.remoteRequest(messageId)) return false;
    this.run("INSERT INTO remote_requests (message_id, sender, op, reply, at, v) VALUES (?, ?, ?, NULL, ?, ?)", messageId, sender, op, now(), v);
    return true;
  }

  finishRemote(messageId: string, reply: string): void {
    this.run("UPDATE remote_requests SET reply = ? WHERE message_id = ?", reply, messageId);
  }

  /** Requests still in progress: at start, those the supervisor died handling. */
  remoteInProgress(): Array<{ message_id: string; sender: string; op: string; v: 1 | 2 }> {
    return this.all("SELECT message_id, sender, op, v FROM remote_requests WHERE reply IS NULL ORDER BY at");
  }

  // ---------- The board's answer notices (ADR 0009 §4) ----------

  /** Recorded before it is forwarded; false if it was already, so a redelivery isn't forwarded twice. */
  beginBoardNotice(messageId: string, project: string): boolean {
    if (this.one("SELECT 1 AS x FROM board_notices WHERE message_id = ?", messageId)) return false;
    this.run("INSERT INTO board_notices (message_id, project, at) VALUES (?, ?, ?)", messageId, project, now());
    return true;
  }

  // ---------- Remote sent (the requester's record, ADR 0007 §2) ----------

  addRemoteSent(r: { id: string; to: string; op: string; target: string | null; body: string; deadline: string }): void {
    this.run(
      "INSERT INTO remote_sent (id, message_id, to_name, op, target, body, state, sent_at, deadline) VALUES (?, NULL, ?, ?, ?, ?, 'sending', ?, ?)",
      r.id, r.to, r.op, r.target, r.body, now(), r.deadline,
    );
  }

  remoteSent(id: string): RemoteSentRow | null {
    return this.one<RemoteSentRow>("SELECT * FROM remote_sent WHERE id = ?", id) ?? null;
  }

  remoteSentList(): RemoteSentRow[] {
    return this.all("SELECT * FROM remote_sent ORDER BY sent_at, rowid");
  }

  remoteSentByMessage(messageId: string): RemoteSentRow | null {
    return this.one<RemoteSentRow>("SELECT * FROM remote_sent WHERE message_id = ?", messageId) ?? null;
  }

  /** The broker took it: its message id, which its reply names as `req`. */
  remoteSentAs(id: string, messageId: string): void {
    this.run("UPDATE remote_sent SET message_id = ?, state = 'sent' WHERE id = ? AND state = 'sending'", messageId, id);
  }

  /** Its outcome; a reply always wins, whenever it comes, and nothing replaces one. */
  settleRemoteSent(id: string, set: { state: "replied"; reply: string } | { state: "unanswered" | "failed" | "unacked" }): void {
    if (set.state === "replied") this.run("UPDATE remote_sent SET state = 'replied', reply = ?, replied_at = ? WHERE id = ? AND state != 'replied'", set.reply, now(), id);
    else this.run("UPDATE remote_sent SET state = ? WHERE id = ? AND state IN ('sending', 'sent')", set.state, id);
  }

  /** The spawns sent since `since` that have no reply yet, for a reconcile's `reqs` (§7). */
  remoteSpawnsUnanswered(since: string): RemoteSentRow[] {
    return this.all("SELECT * FROM remote_sent WHERE op = 'spawn' AND state IN ('sent', 'unanswered') AND message_id IS NOT NULL AND sent_at >= ? ORDER BY sent_at, rowid", since);
  }

  /** The spawns sent since `since` whose broker ack was lost and that no worker was adopted for (§14). */
  remoteSpawnsUnacked(since: string): RemoteSentRow[] {
    return this.all("SELECT * FROM remote_sent WHERE op = 'spawn' AND state = 'unacked' AND message_id IS NULL AND sent_at >= ? ORDER BY sent_at, rowid", since);
  }

  /** An unacked spawn's worker found (§14): the row takes its `spawn_req` as the message id it never got. */
  adoptRemoteSent(id: string, messageId: string): boolean {
    return this.db.prepare("UPDATE remote_sent SET message_id = ? WHERE id = ? AND state = 'unacked' AND message_id IS NULL").run(messageId, id).changes > 0;
  }

  /** Unacked rows sent before `before` (a day, the replies' ttl, §14): nothing can still match them. */
  dropUnacked(before: string): number {
    return Number(this.db.prepare("DELETE FROM remote_sent WHERE state = 'unacked' AND message_id IS NULL AND sent_at < ?").run(before).changes);
  }

  /**
   * At start (§14): a row left `sent` is `unanswered`, one left `sending` `unacked`, as the tool that
   * died with the restart would have left them. Every wait ended with the process, so a `sent` row
   * whose deadline is still ahead counts as past it too: nothing waits for its reply any more.
   */
  remoteSentAtStart(): void {
    this.run("UPDATE remote_sent SET state = 'unanswered' WHERE state = 'sent'");
    this.run("UPDATE remote_sent SET state = 'unacked' WHERE state = 'sending'");
  }

  // ---------- Remote workers (the requester's copies, ADR 0007 §7) ----------

  remoteCopy(laptop: string, id: string): RemoteWorkerRow | null {
    return this.one<RemoteWorkerRow>("SELECT * FROM remote_workers WHERE laptop = ? AND id = ?", laptop, id) ?? null;
  }

  /** Every copy, or those on `laptop`, oldest first. */
  remoteCopies(laptop?: string): RemoteWorkerRow[] {
    return laptop === undefined
      ? this.all("SELECT * FROM remote_workers ORDER BY created_at, rowid")
      : this.all("SELECT * FROM remote_workers WHERE laptop = ? ORDER BY created_at, rowid", laptop);
  }

  /** The copies made for one spawn: its first worker, and any resume or reset of it on the target. */
  remoteCopiesBySpawn(spawnReq: string): RemoteWorkerRow[] {
    return this.all("SELECT * FROM remote_workers WHERE spawn_req = ? ORDER BY created_at, rowid", spawnReq);
  }

  remoteCopiesOf(id: string): RemoteWorkerRow[] {
    return this.all("SELECT * FROM remote_workers WHERE id = ? ORDER BY created_at, rowid", id);
  }

  putRemoteCopy(c: Omit<RemoteWorkerRow, "created_at">): void {
    this.run(
      `INSERT INTO remote_workers (laptop, id, to_name, spawn_req, view, state, as_of, ended, handoff, remote_url, told, created_at, state_withheld)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (laptop, id) DO UPDATE SET to_name = excluded.to_name, spawn_req = excluded.spawn_req, view = excluded.view, state = excluded.state,
         as_of = excluded.as_of, ended = excluded.ended, handoff = excluded.handoff, remote_url = excluded.remote_url, told = excluded.told,
         state_withheld = excluded.state_withheld`,
      c.laptop, c.id, c.to_name, c.spawn_req, c.view, c.state, c.as_of, c.ended, c.handoff, c.remote_url, c.told, now(), c.state_withheld,
    );
  }

  // ---------- Remote requests (the requester's copies, ADR 0007 §7) ----------

  remoteAsk(laptop: string, id: string): RemoteAskRow | null {
    return this.one<RemoteAskRow>("SELECT * FROM remote_asks WHERE laptop = ? AND id = ?", laptop, id) ?? null;
  }

  /** Every request copy, or those on `laptop`, oldest first. */
  remoteAsks(laptop?: string): RemoteAskRow[] {
    return laptop === undefined
      ? this.all("SELECT * FROM remote_asks ORDER BY as_of, rowid")
      : this.all("SELECT * FROM remote_asks WHERE laptop = ? ORDER BY as_of, rowid", laptop);
  }

  remoteAsksOf(id: string): RemoteAskRow[] {
    return this.all("SELECT * FROM remote_asks WHERE id = ? ORDER BY as_of, rowid", id);
  }

  putRemoteAsk(a: RemoteAskRow): void {
    this.run(
      `INSERT INTO remote_asks (laptop, id, to_name, worker, kind, tool, tier, rule, preview, created_at, state, decision, decided_by, as_of)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (laptop, id) DO UPDATE SET to_name = excluded.to_name, worker = excluded.worker, kind = excluded.kind, tool = excluded.tool,
         tier = excluded.tier, rule = excluded.rule, preview = excluded.preview, created_at = excluded.created_at, state = excluded.state,
         decision = excluded.decision, decided_by = excluded.decided_by, as_of = excluded.as_of`,
      a.laptop, a.id, a.to_name, a.worker, a.kind, a.tool, a.tier, a.rule, a.preview, a.created_at, a.state, a.decision, a.decided_by, a.as_of,
    );
  }

  /** Final request copies last changed before `before` (a day, BOB-97): only open and orphaned ones are shown or answered. */
  dropFinalRemoteAsks(before: string): number {
    return Number(this.db.prepare("DELETE FROM remote_asks WHERE state IN ('answered', 'expired', 'gone') AND as_of < ?").run(before).changes);
  }

  // ---------- Upgrades (ADR 0008) ----------

  addUpgrade(u: Pick<UpgradeRow, "req" | "requester" | "from_version" | "to_version" | "tag">): void {
    this.run(
      "INSERT OR REPLACE INTO upgrades (req, requester, from_version, to_version, tag, stage, at, done_at) VALUES (?, ?, ?, ?, ?, 'installing', ?, NULL)",
      u.req, u.requester, u.from_version, u.to_version, u.tag, now(),
    );
  }

  /** Only an open row moves: one already ended (failed by resume(), say) is never reopened. True if it moved. */
  moveUpgrade(req: string, stage: "waiting" | "restarting"): boolean {
    return this.db.prepare(`UPDATE upgrades SET stage = ?, at = ? WHERE req = ? AND stage IN ${OPEN_UPGRADE}`).run(stage, now(), req).changes > 0;
  }

  /** The upgrades at `restarting`: at start, the one this process was started for. */
  upgradesRestarting(): UpgradeRow[] {
    return this.all("SELECT * FROM upgrades WHERE stage = 'restarting' ORDER BY at");
  }

  /** The upgrades not yet ended: at start, the one this process was started for, or one a restart cut short. */
  upgradesOpen(): UpgradeRow[] {
    return this.all(`SELECT * FROM upgrades WHERE stage IN ${OPEN_UPGRADE} ORDER BY at`);
  }

  upgrade(req: string): UpgradeRow | null {
    return this.one<UpgradeRow>("SELECT * FROM upgrades WHERE req = ?", req) ?? null;
  }

  /** Only an open row ends, once: its first end stands. True if it ended. */
  endUpgrade(req: string, stage: "installed" | "ready" | "failed"): boolean {
    return this.db.prepare(`UPDATE upgrades SET stage = ?, done_at = ? WHERE req = ? AND stage IN ${OPEN_UPGRADE}`).run(stage, now(), req).changes > 0;
  }

  remoteUpgrade(req: string): RemoteUpgradeRow | null {
    return this.one<RemoteUpgradeRow>("SELECT * FROM remote_upgrades WHERE req = ?", req) ?? null;
  }

  putRemoteUpgrade(u: RemoteUpgradeRow): void {
    this.run(
      "INSERT OR REPLACE INTO remote_upgrades (req, laptop, to_name, to_version, told, restarting_at, root, overdue_told) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      u.req, u.laptop, u.to_name, u.to_version, u.told, u.restarting_at, u.root, u.overdue_told,
    );
  }

  /** Upgrades asked elsewhere that said `restarting` before `since` and have said nothing since, not yet told. */
  remoteUpgradesOverdue(since: string): RemoteUpgradeRow[] {
    return this.all(
      "SELECT * FROM remote_upgrades WHERE restarting_at IS NOT NULL AND restarting_at < ? AND overdue_told = 0 AND told NOT LIKE '%\"ready\"%' AND told NOT LIKE '%\"failed\"%' ORDER BY restarting_at",
      since,
    );
  }

  remoteConfig(req: string): RemoteConfigRow | null {
    return this.one<RemoteConfigRow>("SELECT * FROM remote_configs WHERE req = ?", req) ?? null;
  }

  putRemoteConfig(c: RemoteConfigRow): void {
    this.run(
      "INSERT OR REPLACE INTO remote_configs (req, laptop, to_name, backup, told, restarting_at, overdue_told) VALUES (?, ?, ?, ?, ?, ?, ?)",
      c.req, c.laptop, c.to_name, c.backup, c.told, c.restarting_at, c.overdue_told,
    );
  }

  /** Changes asked elsewhere that said `restarting` before `since` with no outcome since, not yet told. */
  remoteConfigsOverdue(since: string): RemoteConfigRow[] {
    return this.all(
      "SELECT * FROM remote_configs WHERE restarting_at IS NOT NULL AND restarting_at < ? AND overdue_told = 0 AND told NOT LIKE '%\"applied\"%' AND told NOT LIKE '%\"rolled_back\"%' AND told NOT LIKE '%\"failed\"%' ORDER BY restarting_at",
      since,
    );
  }

  // ---------- Remote lands (ADR 0020 §4): this supervisor as a land host ----------

  remoteLand(req: string): RemoteLandRow | null {
    return this.one<RemoteLandRow>("SELECT * FROM remote_lands WHERE req = ?", req) ?? null;
  }

  putRemoteLand(r: Omit<RemoteLandRow, "created_at" | "updated_at">): void {
    const at = now();
    this.run(
      "INSERT INTO remote_lands (req, sender, project, worker, sha, stage, event, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(req) DO UPDATE SET stage = excluded.stage, event = excluded.event, updated_at = excluded.updated_at",
      r.req, r.sender, r.project, r.worker, r.sha, r.stage, r.event, at, at,
    );
  }

  /** The lands not ended: running when the supervisor stopped, if read at start. */
  openRemoteLands(): RemoteLandRow[] {
    return this.all("SELECT * FROM remote_lands WHERE stage != 'ended' ORDER BY created_at");
  }

  /** Drops the lands asked before `before` (an ISO time). */
  pruneRemoteLands(before: string): void {
    this.run("DELETE FROM remote_lands WHERE created_at < ?", before);
  }

  // ---------- Usage limits (BOB-188 design A §2) ----------

  /** The episode not closed, if any: one per laptop. */
  openHold(): HoldRow | null {
    return this.one<HoldRow>("SELECT * FROM usage_holds WHERE state != 'closed' ORDER BY id DESC LIMIT 1") ?? null;
  }

  hold(id: number): HoldRow | null {
    return this.one<HoldRow>("SELECT * FROM usage_holds WHERE id = ?", id) ?? null;
  }

  /** The newest episode, closed or not. */
  lastHold(): HoldRow | null {
    return this.one<HoldRow>("SELECT * FROM usage_holds ORDER BY id DESC LIMIT 1") ?? null;
  }

  addHold(e: Episode): HoldRow {
    const r = this.db
      .prepare(
        `INSERT INTO usage_holds (kind, limit_type, resets_at, wake_at, attempt, state, hit_at, closed_at, first_resets_at, waits_why, threshold, pct)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(e.kind, e.limit_type, e.resets_at, e.wake_at, e.attempt, e.state, e.hit_at, e.closed_at, e.first_resets_at, e.waits_why, e.threshold ?? null, e.pct ?? null);
    return this.hold(Number(r.lastInsertRowid))!;
  }

  /** The latest reading of each window, as the last run kept them (ADR 0022 §2). */
  readings(): Readings {
    const rows = this.all<UsageReading & { at: string }>("SELECT window, utilization, resets_at, at FROM usage_readings");
    return Object.fromEntries(rows.map((r) => [r.window, { ...r }]));
  }

  saveReading(r: UsageReading & { at: string }): void {
    this.run(
      `INSERT INTO usage_readings (window, utilization, resets_at, at) VALUES (?, ?, ?, ?)
       ON CONFLICT (window) DO UPDATE SET utilization = excluded.utilization, resets_at = excluded.resets_at, at = excluded.at`,
      r.window, r.utilization, r.resets_at, r.at,
    );
  }

  /** Each window's latest reset a cleared threshold hold (BOB-321 §2) suppresses it until, if still to come. */
  suppressed(now: string): Map<string, string> {
    const rows = this.all<{ kind: string; until: string }>(
      "SELECT kind, MAX(resets_at) AS until FROM usage_holds WHERE threshold IS NOT NULL AND cleared = 1 AND resets_at > ? GROUP BY kind",
      now,
    );
    return new Map(rows.map((r) => [r.kind, r.until]));
  }

  updateHold(id: number, patch: Partial<Omit<HoldRow, "id">>): void {
    const keys = Object.keys(patch);
    if (keys.length === 0) return;
    this.run(`UPDATE usage_holds SET ${keys.map((k) => `${k} = ?`).join(", ")} WHERE id = ?`, ...keys.map((k) => (patch as Record<string, SQLInputValue>)[k] ?? null), id);
  }

  /** Parks a unit, or parks it again after a resume that met the limit too: its place in the order is kept. */
  park(holdId: number, unit: string, workerId: string): void {
    this.run(
      `INSERT INTO limit_parked (hold_id, unit, worker_id, state, at) VALUES (?, ?, ?, 'parked', ?)
       ON CONFLICT (hold_id, unit) DO UPDATE SET worker_id = excluded.worker_id, state = 'parked', resumed_as = NULL, note = NULL, at = excluded.at`,
      holdId, unit, workerId, now(),
    );
  }

  /** An episode's units, in the order first parked. */
  parked(holdId: number): ParkedRow[] {
    return this.all("SELECT * FROM limit_parked WHERE hold_id = ? ORDER BY rowid", holdId);
  }

  settleParked(holdId: number, unit: string, set: { state: Exclude<ParkedState, "parked">; resumed_as?: string | null; note?: string | null }): void {
    this.run("UPDATE limit_parked SET state = ?, resumed_as = ?, note = ? WHERE hold_id = ? AND unit = ?", set.state, set.resumed_as ?? null, set.note ?? null, holdId, unit);
  }

  /** Whether a worker was stopped or reset since `since` (BOB-188 §5's skip rule): audit rows of either. */
  stoppedSince(workerId: string, since: string): boolean {
    return !!this.one("SELECT 1 AS x FROM audit WHERE worker_id = ? AND action IN ('stop', 'reset') AND ts >= ?", workerId, since);
  }

  audit(actor: string, action: string, workerId: string | null, detail: Record<string, unknown> = {}): void {
    this.run(
      "INSERT INTO audit (ts, actor, action, worker_id, detail) VALUES (?, ?, ?, ?, ?)",
      now(), actor, action, workerId, JSON.stringify(detail),
    );
  }

  /** The detail of the newest audit row of `action`, or null for none. */
  lastAudit<T>(action: string): T | null {
    const row = this.one<{ detail: string }>("SELECT detail FROM audit WHERE action = ? ORDER BY seq DESC LIMIT 1", action);
    return row ? (JSON.parse(row.detail) as T) : null;
  }

  /** The newest audit row of `action`, or of any action without one; null for none. */
  lastAuditRow<T>(action?: string): { seq: number; ts: string; detail: T } | null {
    const row = action
      ? this.one<{ seq: number; ts: string; detail: string }>("SELECT seq, ts, detail FROM audit WHERE action = ? ORDER BY seq DESC LIMIT 1", action)
      : this.one<{ seq: number; ts: string; detail: string }>("SELECT seq, ts, detail FROM audit ORDER BY seq DESC LIMIT 1");
    return row ? { seq: row.seq, ts: row.ts, detail: JSON.parse(row.detail) as T } : null;
  }

  /** The audit rows of `action` after row `seq`, oldest first. */
  auditAfter<T>(action: string, seq: number): Array<{ seq: number; ts: string; detail: T }> {
    return this.all<{ seq: number; ts: string; detail: string }>("SELECT seq, ts, detail FROM audit WHERE action = ? AND seq > ? ORDER BY seq", action, seq).map((r) => ({ seq: r.seq, ts: r.ts, detail: JSON.parse(r.detail) as T }));
  }

  auditLog(limit = 100): Array<{ ts: string; actor: string; action: string; worker_id: string | null; detail: string }> {
    return this.all("SELECT ts, actor, action, worker_id, detail FROM audit ORDER BY seq DESC LIMIT ?", limit);
  }
}
