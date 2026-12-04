import { randomBytes, timingSafeEqual } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createServer as createHttpServer, type Server as HttpServer } from "node:http";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import type { Logger } from "@bobnet/client/log";
import { CONFIG_PATCH_MAX, CONFIG_RESTARTS, parseRemoteRequest, UPGRADE_RESTARTS, UPGRADE_TAG } from "@bobnet/protocol";
import { z } from "zod";
import { EFFORTS } from "./config.ts";
import { AnswerError } from "./router.ts";
import { LIST_ALL_DEFAULT, type Supervisor, SupervisorError } from "./supervisor.ts";

// The orchestrator's tools, over MCP Streamable HTTP on 127.0.0.1 only, behind
// a bearer token kept in ~/.config/bobnet/supervisor.token (mode 0600).
// With `laptop`, the orchestrator's tools act on another laptop's supervisor (ADR 0007 §5).

/** Another laptop by its BobNet id; none, or this one's, is this laptop as before. */
const Laptop = z.string().min(1).optional();

const Spawn = z.object({
  project: z.string(),
  role: z.string(),
  task: z.string().min(1),
  tasks: z.array(z.string()).max(50).optional(),
  session: z.object({ feature: z.string(), kind: z.enum(["design", "build", "review", "retro"]), label: z.string().optional() }).nullable().optional(),
  handoff: z.string().optional(),
  resume_session: z.string().optional(),
  model: z.string().optional(),
  effort: z.enum(EFFORTS).optional(),
  as: z.enum(["lead", "worker"]).optional(),
  laptop: Laptop,
});
const WorkerId = z.object({ id: z.string(), laptop: Laptop });
const Reset = z.object({ id: z.string(), model: z.string().optional(), effort: z.enum(EFFORTS).optional(), laptop: Laptop });
const TakeSlot = z.object({ project: z.string(), name: z.string().min(1), label: z.string().min(1), laptop: Laptop });
const FreeSlot = z.object({ name: z.string().min(1), laptop: Laptop });
const OrderQueue = z.object({ names: z.array(z.string()).min(1), laptop: Laptop });
const Here = z.object({ laptop: Laptop });
const Tail = z.object({ id: z.string(), n: z.number().int().positive().max(500).default(40), laptop: Laptop });
const ListArgs = z.object({ project: z.string().optional(), all: z.boolean().default(false), limit: z.number().int().positive().max(500).optional(), since: z.string().optional(), laptop: Laptop });
const StatusArgs = z.object({ id: z.string(), full: z.boolean().default(false), laptop: Laptop });
const AnswerArgs = z.object({
  id: z.string(),
  decision: z.enum(["allow", "deny", "answer"]),
  message: z.string().optional(),
  answers: z.record(z.string(), z.string()).optional(),
  user_decided: z.boolean().default(false),
  resume: z.boolean().default(true),
  laptop: Laptop,
});
const RequestId = z.object({ id: z.string(), laptop: Laptop });
const UpgradeArgs = z.object({ laptop: z.string().min(1), tag: z.string().regex(UPGRADE_TAG, "must be a release tag, v<x.y.z> or v<x.y.z>-rc.<n>"), restart: z.enum(UPGRADE_RESTARTS).optional() });
const ShowConfigArgs = z.object({ laptop: z.string().min(1) });
const CleanupArgs = z.object({ laptop: Laptop, dry_run: z.boolean().optional(), project: z.string().min(1).max(40).optional() });
const UsageHoldArgs = z.object({ clear: z.boolean().default(false), laptop: Laptop });
const AuditArgs = z.object({ limit: z.number().int().positive().max(500).default(50) });

const obj = (properties: Record<string, unknown>, required: string[] = []) => ({
  type: "object",
  properties,
  required,
  additionalProperties: false,
});

/** A spawn's model and effort: the role's defaults unless the task needs more or less. */
const POWER = {
  model: { type: "string", description: "Override the role's default model (opus, sonnet, haiku) for this task; the role may limit which." },
  effort: { type: "string", enum: [...EFFORTS], description: "Override the role's default effort: less for routine work, more for hard design; capped by the role's max_effort." },
};

/** `laptop` on the tools that act on a worker or spawn one. */
const AT = {
  laptop: {
    type: "string",
    description: "Another laptop's BobNet id (e.g. ubu1): act there, through its supervisor. Default: this laptop. A worker spawned elsewhere is found without it.",
  },
};
/** `laptop` on the request tools (§5): only when an id is on two laptops. */
const AT_REQUEST = {
  laptop: { type: "string", description: "The laptop the request is on (e.g. ubu1). Not needed: a request of a worker spawned elsewhere is found without it." },
};
/** `laptop` on the tools that act on this laptop only (§5): another is refused. */
const HERE = { laptop: { type: "string", description: "This laptop only; another laptop's is its own orchestrator's." } };

export const TOOLS = [
  {
    name: "spawn_worker",
    description:
      "Start (or queue, past the concurrency cap) a headless worker for a project role, in the role's folder with its own CLAUDE.md, skills and settings. Returns the worker id. A role's model and effort in supervisor.yaml are only defaults: pass model and effort for each task when the work calls for it, lighter for routine work, heavier for hard design, within the role's max_effort.",
    inputSchema: obj(
      {
        project: { type: "string" },
        role: { type: "string" },
        task: { type: "string", description: "The whole task: what to do, what done means, which files to read." },
        tasks: {
          type: "array",
          items: { type: "string" },
          description:
            "The backlog items it builds, fixes or reviews, e.g. [\"LAND-41.3\", \"LAND-41.32\"]; a feature id (\"LAND-41\") for work on the feature as a whole, [] for none. Required for a project with a backlog: the dashboard shows the worker on these cards and guesses nothing from the brief.",
        },
        session: {
          type: ["object", "null"],
          properties: {
            feature: { type: "string", description: "The feature's id, e.g. LAND-43." },
            kind: { type: "string", enum: ["design", "build", "review", "retro"] },
            label: { type: "string", description: "What you call it, shown as given: \"B\", \"3\". Sessions of a kind with different labels are apart." },
          },
          required: ["feature", "kind"],
          additionalProperties: false,
          description:
            "The session it works in, e.g. { feature: \"LAND-43\", kind: \"build\", label: \"B\" }; null for none (a consult, a fix between sessions: Other work). Required for a project with a backlog: the dashboard groups workers, tokens and build lanes by it and reads nothing from the brief.",
        },
        handoff: { type: "string", description: "Handoff file path to read first and write before finishing." },
        resume_session: { type: "string", description: "Resume this session id instead of starting fresh (review-to-build fix loops)." },
        as: {
          type: "string",
          enum: ["lead", "worker"],
          description:
            "worker (the default): ends after its result and holds a worker slot. lead: a long-lived session Casper talks to, alive until stopped, holding no slot; only for a role with lead: true, and only when Casper asks for one.",
        },
        ...POWER,
        laptop: {
          type: "string",
          description:
            "Another laptop's BobNet id (e.g. ubu1): spawn there, under its supervisor's config, now or refused with its reason, never queued. Not with handoff, resume_session or as: lead. Default: this laptop.",
        },
      },
      ["project", "role", "task"],
    ),
  },
  { name: "stop_worker", description: "Interrupt a worker, then kill it after a grace period.", inputSchema: obj({ id: { type: "string" }, ...AT }, ["id"]) },
  {
    name: "reset_worker",
    description: "Stop a worker and queue a fresh one for the same role and task, with no prior context, on what it ran on unless you set model or effort (a retry that failed for lack of power).",
    inputSchema: obj({ id: { type: "string" }, ...POWER, ...HERE }, ["id"]),
  },
  {
    name: "list_workers",
    description: "Live workers (queued or running) and their states, tasks cut short, optionally for one project. all: true includes finished ones, the newest 20 unless limit says otherwise.",
    inputSchema: obj({
      project: { type: "string" },
      all: { type: "boolean", description: "Include finished workers." },
      limit: { type: "number", description: "The newest this many (all: true defaults to 20; at most 500)." },
      since: { type: "string", description: "ISO time: only workers that started or ended at or after it." },
      laptop: {
        type: "string",
        description: "Another laptop's BobNet id: the workers this supervisor spawned there, asked live, each with as_of. \"*\": this laptop's and every laptop's, each row with laptop. Default: this laptop.",
      },
    }),
  },
  {
    name: "worker_status",
    description: "A worker's state, task (its first 500 characters unless full), last activity, session id and how to open its transcript.",
    inputSchema: obj({ id: { type: "string" }, full: { type: "boolean", description: "The whole brief." }, ...AT }, ["id"]),
  },
  { name: "tail_worker", description: "The worker's last n events, one line each.", inputSchema: obj({ id: { type: "string" }, n: { type: "number" }, ...AT }, ["id"]) },
  { name: "worker_summary", description: "A short digest of what a worker has done: tools used, files changed, last message, result.", inputSchema: obj({ id: { type: "string" }, ...AT }, ["id"]) },
  {
    name: "pending_requests",
    description:
      "Open approvals and questions across all workers (including ones orphaned by a restart, until they can no longer resume or are a day old), one line each, with the laptop each is on: workers you spawned on another laptop too (their rows with as_of). request_detail gives one in full.",
    inputSchema: obj({}),
  },
  { name: "request_detail", description: "One request in full, its whole input included. Only when the one-line preview isn't enough to decide.", inputSchema: obj({ id: { type: "string" }, ...AT_REQUEST }, ["id"]) },
  {
    name: "answer_request",
    description:
      "Allow or deny an approval, or answer a question (answers: question text → answer). Requests with tier \"human\" need the user's own decision: set user_decided only when the user gave this exact decision in this conversation, never on your own judgement. Answering an orphaned request resumes its worker; to just close one without resuming anything, deny it with resume: false.",
    inputSchema: obj(
      {
        id: { type: "string" },
        decision: { type: "string", enum: ["allow", "deny", "answer"] },
        message: {
          type: "string",
          description: "With deny, the reason the worker reads. With allow or answer, a note that reaches the worker as its next message; the result's note_delivered says whether it did.",
        },
        answers: { type: "object", additionalProperties: { type: "string" } },
        user_decided: { type: "boolean" },
        resume: { type: "boolean", description: "Orphaned requests only: false closes it without resuming the worker." },
        ...AT_REQUEST,
      },
      ["id", "decision"],
    ),
  },
  { name: "list_projects", description: "Projects registered on this laptop and their roles.", inputSchema: obj({}) },
  { name: "audit_log", description: "The supervisor's most recent actions, newest first.", inputSchema: obj({ limit: { type: "number" } }) },
  {
    name: "take_slot",
    description:
      "Queue an interactive agent (not a worker) for the laptop's one run slot, for a test, probe, browser run or land. You are told when it's given; tell the agent to go, then free_slot when it reports done. Workers queue themselves.",
    inputSchema: obj({ project: { type: "string" }, name: { type: "string" }, label: { type: "string", description: "What will run" }, ...HERE }, ["project", "name", "label"]),
  },
  { name: "free_slot", description: "Free the run slot (or a place in its queue) held by an agent or worker, by name or worker id.", inputSchema: obj({ name: { type: "string" }, ...HERE }, ["name"]) },
  {
    name: "order_run_queue",
    description: "Put these agents (names or worker ids) first in the run queue, in this order, e.g. by the critical path. The rest keep their order.",
    inputSchema: obj({ names: { type: "array", items: { type: "string" } }, ...HERE }, ["names"]),
  },
  { name: "run_slots", description: "The run slot: the hold if any (read from the projects' hold files, e.g. pnpm integrate hold), who holds the slot and for what, and who is waiting, in order.", inputSchema: obj({ ...HERE }) },
  {
    name: "upgrade_supervisor",
    description:
      "Upgrade a laptop's supervisor to a release tag on the line (ADR 0008): it fetches the tag in its own clone, installs it beside the running release, checks it, and restarts into it. The result is its reply (from and to versions, or why not); installed, restarting, ready or failed come later as notices. Yours as the laptop's orchestrator, never a lead's.",
    inputSchema: obj(
      {
        laptop: { type: "string", description: "The laptop's BobNet id (e.g. ubu1); this laptop's own supervisor too." },
        tag: { type: "string", description: "The release tag, e.g. v2.0.0-rc.43: on origin's line, its package.json the same version. An earlier upgradable tag is the way back." },
        restart: {
          type: "string",
          enum: [...UPGRADE_RESTARTS],
          description:
            "when_idle (default): at the first moment no worker runs (a live lead counts), no run holds a slot and no remote request is in progress. now: without waiting for workers, which are orphaned as on any restart (a lead too: let it write its handoff first); still after a land in its slot. no: install and check only.",
        },
      },
      ["laptop", "tag"],
    ),
  },
  {
    name: "usage_hold",
    description:
      "This laptop's usage-limit hold (BOB-188): the open episode's kind (five_hour, weekly, spend, unknown), resets_at, wake_at, attempt of 2, state (holding: spawns queue until the wake, then what it stopped resumes; waits: on Casper's Waits, spawns refused until resets_at), what it parked and what became of each, and waits_ref. A hold at supervisor.yaml's usage_hold_at (BOB-321) has threshold and pct set; usage shows each window's latest reading, its hold_at and suppressed_until. With clear: true (the laptop's orchestrator only), closes it and lifts the hold without resuming anything: Casper raised his limit early, or wants a weekly hold lifted. A threshold hold cleared resumes what it parked now, and its window doesn't hold again before it resets.",
    inputSchema: obj({ clear: { type: "boolean", description: "Close the episode and lift the hold; nothing parked is resumed (a threshold hold's is, now)." }, ...HERE }),
  },
  {
    name: "cleanup",
    description:
      "Run a laptop's disk cleanup now (BOB-123): each project's steps from supervisor.yaml (merged, clean, unused worktrees; ignored build output; docker, Playwright and pnpm store prunes). It never removes a tracked file, a live worker's or a standing role's worktree. A dry run lists what it would remove, with sizes, and changes nothing. On this laptop it runs for real unless dry_run, holding the run slot, and answers its outcome; on another it is a dry run unless dry_run: false (under that laptop's cleanup grant), and a real one answers that it started.",
    inputSchema: obj({
      laptop: { type: "string", description: "The laptop's BobNet id (e.g. ubu1); unset, this one." },
      dry_run: { type: "boolean", description: "Plan only. Default: false here, true on another laptop." },
      project: { type: "string", description: "One project's steps only." },
    }),
  },
  {
    name: "change_supervisor_config",
    description:
      "Change a laptop's supervisor.yaml (ADR 0021): a patch of YAML paths set or unset (comments and order kept), or the whole file against base (the sha256 show_supervisor_config gave; an env value left <redacted> keeps the current one). Every check runs before the reply: base, the patch, each key's class (the laptop's identity, trust roots and the remote upgrade and config grants are never changed this way; who may act, worker containment, commands outside the sandbox and env are Casper's, refused without his ruling), and start's own preflight on the new text. Refused, nothing is written and the reply lists why; accepted, the new file is staged with the backup path it will keep the old one at, then switched in at idle (restart when_idle, the default) or without waiting for workers (now), one restart at a time with upgrades; the supervisor restarts and, if it isn't healthy within 120 s, puts the backup back by itself. Its stages (waiting, restarting, applied, rolled_back or failed) come as notices. On this laptop in process; on another under its config: true grant. Yours as the laptop's orchestrator, never a lead's.",
    inputSchema: obj(
      {
        laptop: { type: "string", description: "The laptop's BobNet id (e.g. ubu1); this laptop's own supervisor too." },
        patch: {
          type: "array",
          maxItems: CONFIG_PATCH_MAX,
          description: 'Steps, in order: { path: [keys and list indexes], set: <JSON value> } or { path, unset: true }. E.g. { "path": ["projects", "helix", "rebase", "onto"], "set": "origin/main" }. A path makes the maps it needs; a list index may be one past the end (append).',
          items: { type: "object" },
        },
        file: { type: "string", description: "The whole new supervisor.yaml, at most 64 KB (another laptop: what fits one message); needs base." },
        base: { type: "string", description: "The sha256 of the file the change was made against, from show_supervisor_config; refused if the file has changed since." },
        restart: { type: "string", enum: [...CONFIG_RESTARTS], description: "when_idle (default) or now, as for upgrade_supervisor." },
        ruling: {
          type: "object",
          description: "Casper's ruling, for his keys: { ref: \"Q-n\" } (a board question or action he answered) or { words, where, when }. Recorded with the change; never looked up.",
        },
      },
      ["laptop"],
    ),
  },
  {
    name: "show_supervisor_config",
    description: "A laptop's supervisor.yaml with every env value <redacted>, the sha256 of the file as it is (base for a change), and its newest 20 backups. On another laptop under its config: true grant. Yours as the laptop's orchestrator, never a lead's.",
    inputSchema: obj({ laptop: { type: "string", description: "The laptop's BobNet id (e.g. ubu1); this laptop's own too." } }, ["laptop"]),
  },
] as const;

/** Tools that are the laptop orchestrator's own, never a lead worker's (lead-tools.ts leaves them out). */
export const ORCHESTRATOR_ONLY: ReadonlySet<string> = new Set(["upgrade_supervisor", "cleanup", "change_supervisor_config", "show_supervisor_config"]);

/**
 * The tools' bodies. With `lead`, they run for a lead worker (its project's orchestrator, run as a
 * worker): its spawns are its own, and it never stops, resets or answers for itself.
 */
export function handlers(sup: Supervisor, opts: { lead?: string } = {}): Record<string, (args: unknown) => Promise<unknown> | unknown> {
  const notSelf = (id: string, what: string) => {
    if (opts.lead && id === opts.lead) throw new SupervisorError(`You can't ${what} yourself; Casper does that from the dashboard`);
    return id;
  };
  /** A tool that acts on this laptop only (§5), or any tool of a lead's (§1): another laptop is refused. */
  const here = (laptop: string | undefined, tool: string) => {
    if (sup.isHere(laptop)) return;
    if (opts.lead) throw new SupervisorError(`A lead's tools act on its own laptop only (${sup.laptopName}); laptop ${laptop} is the orchestrator's`);
    throw new SupervisorError(`${tool} acts on this laptop only (${sup.laptopName}); ${laptop}'s is its own orchestrator's`);
  };
  /** The laptop a worker id is on: null for this one. A lead's are all here. */
  const where = (id: string, laptop: string | undefined, tool: string): string | null => {
    if (!opts.lead) return sup.remoteWhere(id, laptop);
    here(laptop, tool);
    return null;
  };
  /** The laptop a request id is on (§5): null for this one. A lead's are all here, and a remote request id is refused. */
  const whereRequest = (id: string, laptop: string | undefined, tool: string): string | null => {
    if (!opts.lead) return sup.requestWhere(id, laptop);
    here(laptop, tool);
    let elsewhere: string | null;
    try {
      elsewhere = sup.requestWhere(id);
    } catch {
      elsewhere = null; // on this laptop and another: the lead's is this one's
    }
    if (elsewhere !== null) throw new SupervisorError(`A lead's tools act on its own laptop only (${sup.laptopName}); ${id} is a request on another laptop, the orchestrator's`);
    return null;
  };
  /** A remote worker as a tool shows it: where it is and when that was so. */
  const remoteRow = (w: unknown, laptop: string, as_of: string) => ({ ...(w as Record<string, unknown>), laptop, as_of });
  /** What a reply the requester didn't get in time, its worker found by list instead, says. */
  const found = (r: Record<string, unknown>, laptop: string, what: string) => (r["found"] ? { note: `no reply in time; ${laptop}'s list shows ${what}` } : {});
  /**
   * The workers this supervisor spawned on `laptop`, from its copies (§7) once reconciled: those not
   * ended, or with `all` every one. A laptop that can't be asked leaves the copies as they were, each
   * saying why; with no copies there, it is refused as any request would be.
   */
  const remoteList = async (laptop: string, l: z.infer<typeof ListArgs>): Promise<Array<Record<string, unknown>>> => {
    if (sup.remoteCopies(laptop).length === 0) {
      await sup.remoteTarget(laptop);
      return [];
    }
    const why = await sup.reconcileOn(laptop);
    let ws = sup.remoteCopies(laptop).filter((c) => l.all || !c.ended).map((c) => sup.copyRow(c));
    if (l.project) ws = ws.filter((w) => w["project"] === l.project);
    if (l.since) ws = ws.filter((w) => !w["ended_at"] || String(w["ended_at"]) >= l.since! || String(w["started_at"] ?? "") >= l.since!);
    const limit = l.limit ?? (l.all ? LIST_ALL_DEFAULT : undefined);
    if (limit !== undefined) ws = ws.slice(-limit);
    if (!why) return ws;
    return ws.length > 0 ? ws.map((w) => ({ ...w, unreachable: why })) : [{ laptop, unreachable: why }];
  };
  /** What a tool answered from a copy says (§5): why the target wasn't asked, and how old the copy is. */
  const fromCopy = (r: Record<string, unknown>) => (r["from_copy"] ? { note: `${String(r["from_copy"])}: this is its copy as of ${String(r["as_of"])}` } : {});
  return {
    spawn_worker: async (a) => {
      const s = Spawn.parse(a);
      if (!sup.isHere(s.laptop)) {
        if (opts.lead) here(s.laptop, "spawn_worker");
        const laptop = s.laptop!;
        // Never a path, a session or a lead to another laptop (§3): refused here, before anything is sent.
        if (s.handoff) throw new SupervisorError(`handoff isn't sent to another laptop: a path names nothing on ${laptop}; put what the worker needs in task`);
        if (s.resume_session) throw new SupervisorError(`resume_session isn't sent to another laptop: a spawn on ${laptop} starts fresh`);
        if (s.as === "lead") throw new SupervisorError(`a lead isn't spawned on another laptop; ${laptop}'s own orchestrator spawns its leads`);
        const r = await sup.remoteCall(laptop, {
          v: 2,
          op: "spawn",
          project: s.project,
          role: s.role,
          task: s.task,
          ...(s.tasks ? { tasks: s.tasks } : {}),
          ...(s.session !== undefined ? { session: s.session ? { feature: s.session.feature, kind: s.session.kind, ...(s.session.label ? { label: s.session.label } : {}) } : null } : {}),
          ...(s.model ? { model: s.model } : {}),
          ...(s.effort ? { effort: s.effort } : {}),
          by: sup.orchestratorOf(s.project),
        });
        const c = sup.remoteCopy(laptop, String((r["worker"] as Record<string, unknown>)["id"]));
        return { ...(c ? sup.copyRow(c) : remoteRow(r["worker"], laptop, r.as_of)), ...found(r, laptop, "the worker this spawn made") };
      }
      return sup.spawnJoined({
        project: s.project,
        role: s.role,
        task: s.task,
        ...(s.tasks ? { tasks: s.tasks } : {}),
        ...(s.session !== undefined ? { session: s.session ? { feature: s.session.feature, kind: s.session.kind, ...(s.session.label ? { label: s.session.label } : {}) } : null } : {}),
        ...(s.handoff ? { handoff: s.handoff } : {}),
        ...(s.resume_session ? { resume_session: s.resume_session } : {}),
        ...(s.model ? { model: s.model } : {}),
        ...(s.effort ? { effort: s.effort } : {}),
        ...(s.as ? { as: s.as } : {}),
        ...(opts.lead ? { spawnedBy: opts.lead } : {}),
      });
    },
    stop_worker: async (a) => {
      const x = WorkerId.parse(a);
      const laptop = where(x.id, x.laptop, "stop_worker");
      if (laptop === null) return sup.stop(notSelf(x.id, "stop"));
      const r = await sup.remoteCall(laptop, { v: 2, op: "stop", id: x.id });
      const w = r["worker"] as Record<string, unknown>;
      // A stop that races the worker's own end is common (§5): it is reported as ended, not an error.
      return { ...remoteRow(w, laptop, r.as_of), ...found(r, laptop, `it ${w["state"]}`), ...(r["already_ended"] ? { already_ended: true, note: `${x.id} had already ended (${w["state"]}) on ${laptop}` } : {}) };
    },
    reset_worker: (a) => {
      const r = Reset.parse(a);
      here(r.laptop, "reset_worker");
      return sup.reset(notSelf(r.id, "reset"), { ...(r.model ? { model: r.model } : {}), ...(r.effort ? { effort: r.effort } : {}) }, opts.lead);
    },
    list_workers: async (a) => {
      const l = ListArgs.parse(a);
      const local = () => sup.list(l.project, l.all, { ...(l.limit ? { limit: l.limit } : {}), ...(l.since ? { since: l.since } : {}) });
      if (l.laptop === "*") {
        const rows: Array<Record<string, unknown>> = local().map((w) => ({ ...w, laptop: sup.laptopName }));
        if (opts.lead) return rows;
        // All at once, so a silent laptop costs one wait; one that can't be asked says why, in its place.
        const lists = await Promise.all(sup.remoteLaptops().map((laptop) => remoteList(laptop, l).catch((err: Error) => [{ laptop, unreachable: err.message }])));
        for (const list of lists) rows.push(...list);
        return rows;
      }
      if (sup.isHere(l.laptop)) return local();
      if (opts.lead) here(l.laptop, "list_workers");
      return remoteList(l.laptop!, l);
    },
    worker_status: async (a) => {
      const s = StatusArgs.parse(a);
      const laptop = where(s.id, s.laptop, "worker_status");
      if (laptop === null) return sup.status(s.id, s.full);
      const r = await sup.remoteCall(laptop, { v: 2, op: "status", id: s.id }, { copy: s.id });
      // The copy, once the reply is in it: only forward, its url kept (§7).
      const c = sup.remoteCopy(laptop, s.id);
      return { ...(c ? sup.copyRow(c) : remoteRow(r["worker"], laptop, r.as_of)), ...found(r, laptop, "it"), ...fromCopy(r) };
    },
    tail_worker: async (a) => {
      const t = Tail.parse(a);
      const laptop = where(t.id, t.laptop, "tail_worker");
      if (laptop === null) return sup.tail(t.id, t.n).join("\n") || "(no events yet)";
      const r = await sup.remoteCall(laptop, { v: 2, op: "tail", id: t.id, n: t.n });
      const lines = (r["lines"] as string[]).join("\n") || "(no events yet)";
      return r["truncated"] ? `${lines}\n(cut to fit a message from ${laptop}; ask for fewer lines)` : lines;
    },
    worker_summary: async (a) => {
      const x = WorkerId.parse(a);
      const laptop = where(x.id, x.laptop, "worker_summary");
      if (laptop === null) return sup.summary(x.id);
      const r = await sup.remoteCall(laptop, { v: 2, op: "summary", id: x.id }, { copy: x.id });
      const { from_copy: _f, ...fields } = r;
      // The handoff the copy keeps (§6), where the reply has none.
      return { ...sup.copyHandoff(sup.remoteCopy(laptop, x.id)), ...fields, laptop, ...fromCopy(r) };
    },
    pending_requests: () => {
      const local = sup.pending().map((r) => ({ ...r, laptop: sup.laptopName }));
      // A lead's are its own laptop's (§5); the orchestrator's include its remote workers', from their copies.
      return opts.lead ? local : [...local, ...sup.remotePending()];
    },
    request_detail: async (a) => {
      const x = RequestId.parse(a);
      const laptop = whereRequest(x.id, x.laptop, "request_detail");
      if (laptop === null) return sup.requestDetail(x.id);
      const r = await sup.remoteCall(laptop, { v: 2, op: "request", id: x.id });
      return { ...(r["request"] as Record<string, unknown>), laptop, ...(r["truncated"] ? { truncated: true, note: `cut to fit a message from ${laptop}` } : {}) };
    },
    answer_request: async (a) => {
      const x = AnswerArgs.parse(a);
      if (x.decision === "answer" && !x.answers) throw new AnswerError("decision \"answer\" needs answers");
      const laptop = whereRequest(x.id, x.laptop, "answer_request");
      if (laptop !== null) {
        // The target answers it as a local one (§4) and its reply is the result, into the copy too (BOB-97); its `settled` changes nothing more.
        const r = await sup.remoteCall(laptop, {
          v: 2,
          op: "answer",
          id: x.id,
          decision: x.decision,
          ...(x.message ? { message: x.message } : {}),
          ...(x.decision === "answer" ? { answers: x.answers! } : {}),
          user_decided: x.user_decided,
          resume: x.resume,
        });
        // A note with allow or answer (ADR 0013 §3): an older target replies without note_delivered, and dropped it.
        const noted = x.decision !== "deny" && x.message
          ? {
              note_delivered: r["note_delivered"] === true,
              ...(typeof r["note_delivered"] !== "boolean" ? { note: `not delivered: ${laptop}'s supervisor is older and drops a note sent with allow` } : {}),
            }
          : {};
        // An orphan answered whose resume failed there says so (BOB-99).
        return { id: r["request"], state: r["state"], decision: r["decision"], ...(r["resumed"] ? { resumed: r["resumed"] } : {}), ...(typeof r["resume_error"] === "string" ? { not_resumed: r["resume_error"] } : {}), ...noted, laptop };
      }
      // A lead's own requests are Casper's: it never approves its own call.
      if (opts.lead && sup.requestDetail(x.id).worker_id === opts.lead) throw new AnswerError(`${x.id} is your own request; Casper answers it`);
      // One answerer (ADR 0007 §4): a worker another laptop spawned is answered there, or by Casper on the dashboard.
      const spawner = sup.remoteAnswerer(x.id);
      if (spawner) throw new AnswerError(`${x.id} is ${spawner}'s worker's; it answers`);
      const answer =
        x.decision === "answer"
          ? { decision: "answer" as const, answers: x.answers!, ...(x.message ? { message: x.message } : {}) }
          : { decision: x.decision, ...(x.message ? { message: x.message } : {}) };
      // Only what was settled: the request's input is already known to whoever answered it.
      const r = sup.answer(x.id, answer, x.user_decided ? "human" : "orchestrator", x.resume);
      return { id: r.request.id, state: r.request.state, decision: r.request.decision, ...(r.resumed ? { resumed: r.resumed.id } : {}), ...(r.note_delivered !== undefined ? { note_delivered: r.note_delivered } : {}) };
    },
    list_projects: () => sup.projects(),
    audit_log: (a) => sup.audit(AuditArgs.parse(a).limit),
    take_slot: (a) => {
      const t = TakeSlot.parse(a);
      here(t.laptop, "take_slot");
      return sup.takeSlot(t.project, t.name, t.label);
    },
    free_slot: (a) => {
      const f = FreeSlot.parse(a);
      here(f.laptop, "free_slot");
      return sup.freeSlot(f.name);
    },
    order_run_queue: (a) => {
      const o = OrderQueue.parse(a);
      here(o.laptop, "order_run_queue");
      return sup.orderRunQueue(o.names);
    },
    run_slots: (a) => {
      here(Here.parse(a).laptop, "run_slots");
      return sup.slotStatus();
    },
    upgrade_supervisor: (a) => {
      // A release reaches a laptop when its orchestrator asks (ADR 0008 §7), never from a lead worker.
      if (opts.lead) throw new SupervisorError("upgrade_supervisor is the laptop's orchestrator's, never a lead's (ADR 0008 §5)");
      const u = UpgradeArgs.parse(a);
      return sup.upgradeSupervisor(u.laptop, u.tag, u.restart);
    },
    usage_hold: (a) => {
      const u = UsageHoldArgs.parse(a);
      here(u.laptop, "usage_hold");
      // The hold is the laptop's, every project's: lifting it is the laptop's orchestrator's (BOB-188 §9).
      if (u.clear && opts.lead) throw new SupervisorError("Clearing the usage hold is the laptop's orchestrator's (poe), never a lead's; usage_hold without clear shows it");
      return sup.usageHold(u.clear);
    },
    cleanup: (a) => {
      // Beside upgrade_supervisor (BOB-123): the laptop's orchestrator's, never a lead's.
      if (opts.lead) throw new SupervisorError("cleanup is the laptop's orchestrator's, never a lead's");
      const c = CleanupArgs.parse(a);
      return sup.cleanupTool(c.laptop, c.dry_run, c.project);
    },
    change_supervisor_config: (a) => {
      // Beside upgrade_supervisor (ADR 0021 §1): the laptop's orchestrator's, never a lead's.
      if (opts.lead) throw new SupervisorError("change_supervisor_config is the laptop's orchestrator's, never a lead's (ADR 0021)");
      const { laptop, ...rest } = (a ?? {}) as Record<string, unknown>;
      if (typeof laptop !== "string" || !laptop) throw new SupervisorError("laptop: needed, the laptop's BobNet id");
      // The wire's own schema, here too: the same checks on this laptop as on another.
      const read = parseRemoteRequest({ ...rest, v: 2, op: "config" });
      if ("error" in read) throw new SupervisorError(read.error.replace(/^bad request: /, ""));
      if (read.request.op !== "config") throw new SupervisorError("not a config change");
      const { v: _v, op: _op, ...ask } = read.request;
      return sup.changeSupervisorConfig(laptop, ask);
    },
    show_supervisor_config: (a) => {
      if (opts.lead) throw new SupervisorError("show_supervisor_config is the laptop's orchestrator's, never a lead's (ADR 0021)");
      return sup.showSupervisorConfig(ShowConfigArgs.parse(a).laptop);
    },
  };
}

export const INSTRUCTIONS =
  "Controls the headless workers on this laptop, and with laptop, on another laptop's supervisor. Spawn a fresh worker per story phase; read worker_summary and handoff files, not raw logs. " +
  "Escalations and worker completions arrive as BobNet messages from the supervisor; answer with answer_request. " +
  "Surface to the user anything you can't decide, and every tier-\"human\" request.";

/** Runs one tool, its result or refusal as the tool's text. */
export async function callTool(h: ReturnType<typeof handlers>, name: string, args: unknown): Promise<{ isError?: true; content: Array<{ type: "text"; text: string }> }> {
  const fn = h[name];
  if (!fn) return { isError: true, content: [{ type: "text", text: `Unknown tool ${name}` }] };
  try {
    const result = await fn(args ?? {});
    return { content: [{ type: "text", text: typeof result === "string" ? result : JSON.stringify(result, null, 2) }] };
  } catch (err) {
    const known = err instanceof SupervisorError || err instanceof AnswerError;
    const text =
      err instanceof z.ZodError
        ? `bad_arguments: ${err.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}`
        : known
          ? (err as Error).message
          : `error: ${(err as Error).message}`;
    return { isError: true, content: [{ type: "text", text }] };
  }
}

function mcpServer(sup: Supervisor): Server {
  const server = new Server({ name: "bobnet-supervisor", version: "0.2.0" }, { capabilities: { tools: {} }, instructions: INSTRUCTIONS });
  const h = handlers(sup);
  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: [...TOOLS] }));
  server.setRequestHandler(CallToolRequestSchema, async (req) => callTool(h, req.params.name, req.params.arguments));
  return server;
}

/** Reads the bearer token, creating it (0600) on first run. */
export function ensureToken(file: string): string {
  if (existsSync(file)) return readFileSync(file, "utf8").trim();
  const token = randomBytes(32).toString("base64url");
  writeFileSync(file, `${token}\n`, { mode: 0o600, flag: "wx" });
  return token;
}

export function serveMcp(sup: Supervisor, opts: { port: number; token: string; log: Logger }): Promise<HttpServer> {
  const expected = Buffer.from(`Bearer ${opts.token}`);
  const http = createHttpServer(async (req, res) => {
    const auth = Buffer.from(req.headers.authorization ?? "");
    if (auth.length !== expected.length || !timingSafeEqual(auth, expected)) {
      res.writeHead(401).end("Unauthorized");
      return;
    }
    if (new URL(req.url ?? "/", "http://localhost").pathname !== "/mcp") {
      res.writeHead(404).end("Not found");
      return;
    }
    // Stateless (no session id generator): a fresh server and transport per request.
    const server = mcpServer(sup);
    const transport = new StreamableHTTPServerTransport({});
    res.on("close", () => {
      void transport.close();
      void server.close();
    });
    try {
      await server.connect(transport);
      await transport.handleRequest(req, res);
    } catch (err) {
      opts.log.error("mcp request failed", { err: (err as Error).message });
      if (!res.headersSent) res.writeHead(500).end();
    }
  });
  return new Promise((resolve, reject) => {
    http.once("error", reject);
    http.listen(opts.port, "127.0.0.1", () => resolve(http));
  });
}
