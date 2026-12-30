import { z } from "zod";

// Requests, replies and events between supervisors (ADR 0007 §2): message bodies, one JSON object
// each, sent to another laptop's supervisor. Two supervisors may run different releases, so the
// wire is defined here, once. A request without `v` is today's (rc.37's): spawn, status, stop,
// list, answered `{ ok, op, ... }`. A request with `v: 2` is the remote tools' and is answered
// `{ v: 2, re, req, ok, ... }`. Both are `.strict()`: an old target refuses `v`, and nobody sends a
// path (`handoff`, `resume_session`) to another worker's context.

export const EFFORTS = ["low", "medium", "high", "xhigh", "max"] as const;
export type Effort = (typeof EFFORTS)[number];

const Session = z.object({ feature: z.string(), kind: z.enum(["design", "build", "review", "retro"]), label: z.string().optional() }).strict();

const spawnFields = {
  project: z.string(),
  role: z.string(),
  task: z.string().min(1),
  tasks: z.array(z.string()).max(50).optional(),
  session: Session.nullable().optional(),
  model: z.string().optional(),
  effort: z.enum(EFFORTS).optional(),
};

/** Today's request, without `v`: what rc.37 serves and hand-written requests send. */
export const RemoteRequestV1 = z.discriminatedUnion("op", [
  z.object({ op: z.literal("spawn"), ...spawnFields, as: z.enum(["lead", "worker"]).optional() }).strict(),
  z.object({ op: z.literal("status"), id: z.string() }).strict(),
  z.object({ op: z.literal("stop"), id: z.string() }).strict(),
  z.object({ op: z.literal("list") }).strict(),
]);
export type RemoteRequestV1 = z.infer<typeof RemoteRequestV1>;

const v = z.literal(2);
const id = z.string().min(1);

/** A release tag a supervisor may upgrade to (ADR 0008 §3): v<semver>, or one of its rcs. */
export const UPGRADE_TAG = /^v\d+\.\d+\.\d+(-rc\.\d+)?$/;
/** When an upgraded supervisor restarts (§4): at its first idle, now (its workers orphaned), or not. */
export const UPGRADE_RESTARTS = ["when_idle", "now", "no"] as const;
export type UpgradeRestart = (typeof UPGRADE_RESTARTS)[number];

/** Where a placer pushes a land's commits (ADR 0020 §3): outside refs/heads, one ref per laptop and worker. */
export const LAND_REF = /^refs\/bobnet\/land\/[\w.-]+\/[\w.-]+$/;

/** When a supervisor.yaml change restarts the supervisor onto it (ADR 0021 §5): upgrade's, without "no". */
export const CONFIG_RESTARTS = ["when_idle", "now"] as const;
export type ConfigRestart = (typeof CONFIG_RESTARTS)[number];

/** The most steps a `config` patch has, and the most a whole `file` may be (ADR 0021 §1; design-A §2.1). */
export const CONFIG_PATCH_MAX = 50;
export const CONFIG_FILE_MAX = 64 * 1024;

/** One step of a `config` patch: a YAML path (map keys, sequence indexes) set to a JSON value, or unset. */
export const ConfigStep = z.union([
  z.object({ path: z.array(z.union([z.string().min(1), z.number().int().nonnegative()])).min(1).max(20), set: z.json() }).strict(),
  z.object({ path: z.array(z.union([z.string().min(1), z.number().int().nonnegative()])).min(1).max(20), unset: z.literal(true) }).strict(),
]);
export type ConfigStep = z.infer<typeof ConfigStep>;

/** Casper's ruling for a `casper` key (ADR 0018's shape): a board question or action, or his words, where and when. */
export const ConfigRuling = z.union([
  z.object({ ref: z.string().regex(/^[QA]-\d{1,6}$/, "must be a Q-n or A-n") }).strict(),
  z.object({ words: z.string().min(1).max(2000), where: z.string().min(1).max(200), when: z.string().min(1).max(100) }).strict(),
]);
export type ConfigRuling = z.infer<typeof ConfigRuling>;

/** A `v: 2` request (§2's table). `id` is a worker id, or a request id for `request` and `answer`. */
export const RemoteRequestV2 = z.discriminatedUnion("op", [
  // Never a lead from afar; `by` is the requester's orchestrator, kept for the record, never authorised on.
  z.object({ v, op: z.literal("spawn"), ...spawnFields, as: z.literal("worker").optional(), by: z.string().min(1) }).strict(),
  z.object({ v, op: z.literal("status"), id }).strict(),
  z.object({ v, op: z.literal("stop"), id }).strict(),
  z.object({ v, op: z.literal("list"), ids: z.array(id).max(100).optional(), reqs: z.array(id).max(100).optional() }).strict(),
  z.object({ v, op: z.literal("tail"), id, n: z.number().int().positive().max(500) }).strict(),
  z.object({ v, op: z.literal("summary"), id }).strict(),
  z.object({ v, op: z.literal("request"), id }).strict(),
  // Its reply may carry `note_delivered` (ADR 0013 §3): whether a `message` with allow or answer reached
  // the agent. An older target replies without it, and drops the note.
  z
    .object({
      v,
      op: z.literal("answer"),
      id,
      decision: z.enum(["allow", "deny", "answer"]),
      message: z.string().optional(),
      answers: z.record(z.string(), z.string()).optional(),
      user_decided: z.boolean(),
      resume: z.boolean(),
    })
    .strict(),
  // A tag on the line, built on the target from its own clone (ADR 0008 §2, §3): never a path, an archive or code.
  z
    .object({
      v,
      op: z.literal("upgrade"),
      tag: z.string().regex(UPGRADE_TAG, "must be a release tag, v<x.y.z> or v<x.y.z>-rc.<n>"),
      restart: z.enum(UPGRADE_RESTARTS).optional(),
    })
    .strict(),
  // A disk cleanup on the target (BOB-123), its own grant beside upgrade's: a dry run unless `dry_run: false`.
  z.object({ v, op: z.literal("cleanup"), dry_run: z.boolean().optional(), project: z.string().min(1).max(40).optional() }).strict(),
  // Whether the target has room for a land (ADR 0020 §1), and which of `projects` it may land for the asker.
  z.object({ v, op: z.literal("room"), projects: z.array(z.string().min(1).max(40)).max(20).optional() }).strict(),
  // A land of the sha at `ref` on the project's remote, run by the target's own config for the project (§3):
  // never a command, a path, an env or a file. `author` is the worker's git author, not a credential.
  z
    .object({
      v,
      op: z.literal("land"),
      project: z.string().min(1).max(40),
      repo: z.string().regex(/^[\w.-]+\/[\w.-]+$/, "must be owner/name"),
      ref: z.string().regex(LAND_REF, "must be refs/bobnet/land/<laptop>/<worker>"),
      sha: z.string().regex(/^[0-9a-f]{40}$/, "must be a full sha"),
      author: z.object({ name: z.string().min(1).max(100), email: z.string().min(1).max(200) }).strict(),
      worker: id,
      by: z.string().min(1),
    })
    .strict(),
  // A land's latest stage (§4), by the land request's message id.
  z.object({ v, op: z.literal("land_status"), id }).strict(),
  // A change to the target's supervisor.yaml (ADR 0021 §1), its own grant: a patch of YAML paths, or the
  // whole file against `base` (the sha256 of the file it was made from). Never policy.yaml or config.json.
  z
    .object({
      v,
      op: z.literal("config"),
      base: z.string().regex(/^[0-9a-f]{64}$/, "must be a sha256 in hex").optional(),
      patch: z.array(ConfigStep).min(1).max(CONFIG_PATCH_MAX).optional(),
      file: z.string().min(1).max(CONFIG_FILE_MAX).optional(),
      restart: z.enum(CONFIG_RESTARTS).optional(),
      ruling: ConfigRuling.optional(),
    })
    .strict()
    .refine((r) => (r.patch === undefined) !== (r.file === undefined), { message: "must have exactly one of patch or file", path: ["patch"] })
    .refine((r) => r.file === undefined || r.base !== undefined, { message: "is needed with a whole file", path: ["base"] }),
  // The target's supervisor.yaml, its env values redacted, under the same grant.
  z.object({ v, op: z.literal("config_show") }).strict(),
]);
export type RemoteRequestV2 = z.infer<typeof RemoteRequestV2>;
export type RemoteOp = RemoteRequestV2["op"];

export type RemoteRequest = RemoteRequestV1 | RemoteRequestV2;

/** A worker as a reply names it: its id at least; the rest is the target's view, read loosely (the additive rule). */
const View = z.looseObject({ id });

/** A `v: 2` reply: one per request, matched on `req` (the request's message id), never on the envelope. */
export const RemoteReply = z.union([
  z.looseObject({ v, re: z.string(), req: id, ok: z.literal(true), worker: View.optional(), workers: z.array(View).optional() }),
  z.looseObject({ v, re: z.string(), req: id, ok: z.literal(false), error: z.string() }),
]);
export type RemoteReply = z.infer<typeof RemoteReply>;

export const REMOTE_EVENTS = ["remote_control", "request", "settled", "resumed", "exit", "withheld"] as const;
export type RemoteEventName = (typeof REMOTE_EVENTS)[number];

/** A `v: 2` event, requester-bound and unasked; `spawn_req` is the message id of the spawn that made the worker. */
export const RemoteEvent = z.looseObject({ v, event: z.enum(REMOTE_EVENTS), worker: id, spawn_req: id });
export type RemoteEvent = z.infer<typeof RemoteEvent>;

/** An upgrade's stages, as its events report them to the requester (ADR 0008 §5). */
export const UPGRADE_STAGES = ["installed", "restarting", "ready", "failed"] as const;
export type UpgradeStage = (typeof UPGRADE_STAGES)[number];

/**
 * An upgrade's event (§5): about the supervisor, not a worker, so not a RemoteEvent; a requester routes
 * `event: "upgrade"` here first. `req` is the upgrade's message id; `from` and `to` the versions. An
 * older requester's RemoteEvent refuses it (no worker, an unknown event), and it is dropped.
 */
export const RemoteUpgrade = z.looseObject({ v, event: z.literal("upgrade"), req: id, stage: z.enum(UPGRADE_STAGES), from: z.string().nullable(), to: z.string() });
export type RemoteUpgrade = z.infer<typeof RemoteUpgrade>;

/** A supervisor.yaml change's stages, as its events report them to the requester (ADR 0021 §3; design-A §2.1). */
export const CONFIG_STAGES = ["waiting", "restarting", "applied", "rolled_back", "failed"] as const;
export type ConfigStage = (typeof CONFIG_STAGES)[number];

/**
 * A supervisor.yaml change's event (ADR 0021 §3): about the supervisor, not a worker, so not a
 * RemoteEvent; a requester routes `event: "config"` here first, as it does an upgrade's. `req` is the
 * change's message id, `backup` the path the old file is (or will be) kept at. `rolled_back` and
 * `failed` carry `step` and `error`. An older requester's RemoteEvent refuses it, and it is dropped.
 */
export const RemoteConfig = z.looseObject({ v, event: z.literal("config"), req: id, stage: z.enum(CONFIG_STAGES), backup: z.string() });
export type RemoteConfig = z.infer<typeof RemoteConfig>;

/** What a host answers to `room` (ADR 0020 §1), read loosely: a newer host's extra fields pass. */
export const RoomReply = z.looseObject({
  platform: z.string(),
  cpus: z.number().int().positive(),
  load_per_core: z.number().nonnegative(),
  slots: z.looseObject({ size: z.number().int().positive(), busy: z.number().int().nonnegative(), queued: z.number().int().nonnegative() }),
  lands: z.array(z.string()),
  room: z.boolean(),
});
export type RoomReply = z.infer<typeof RoomReply>;

/** A land's stages, as its events report them to the placer (ADR 0020 §4). */
export const LAND_STAGES = ["queued", "running", "ended"] as const;
export type LandStage = (typeof LAND_STAGES)[number];

/**
 * How a land ended (ADR 0002 §5, ADR 0020 §6): `refused` names a step that failed before the command
 * (nothing burnt); `lost` is a host that went quiet or restarted mid-land, the commits not on the line.
 */
export const LAND_OUTCOMES = ["landed", "held", "stale", "flaky", "failed", "refused", "lost"] as const;
export type LandOutcome = (typeof LAND_OUTCOMES)[number];

/**
 * A land's event (§4): about a land, not a worker, so not a RemoteEvent; a placer routes `event: "land"`
 * here first, as it does an upgrade's. `req` is the land request's message id. `ended` carries the
 * outcome, and for `stale` whether the tip was `behind` (it didn't rebase) or the target `moved` during
 * the run; `pushed` the sha pushed when landed, `base` the target's tip it was rebased onto or found.
 * An older placer's RemoteEvent refuses it (no worker, an unknown event), and it is dropped.
 */
export const RemoteLand = z.looseObject({
  v,
  event: z.literal("land"),
  req: id,
  stage: z.enum(LAND_STAGES),
  position: z.number().int().nonnegative().optional(),
  head: z.string().optional(),
  outcome: z.enum(LAND_OUTCOMES).optional(),
  stale: z.enum(["behind", "moved"]).optional(),
  code: z.number().int().nullable().optional(),
  timed_out: z.boolean().optional(),
  output: z.string().optional(),
  pushed: z.string().nullable().optional(),
  base: z.string().nullable().optional(),
  rebased: z.looseObject({ from: z.string(), to: z.string() }).nullable().optional(),
});
export type RemoteLand = z.infer<typeof RemoteLand>;

/** What an answer to a board question or action is now (ADR 0009 §3): answered, done (an action), or withdrawn by an undo. */
export const BOARD_ANSWER_STATES = ["answered", "done", "withdrawn"] as const;

const HeldSession = z.looseObject({ feature: z.string(), kind: z.string(), label: z.string() });

/**
 * An answer's event (ADR 0009 §3): from the board (`BobNet@board`), to the supervisor that runs its
 * project, which tells its orchestrator (§4). `by` is "owner" for Casper's answer on the dashboard,
 * else the recorder's address; `via` is "dashboard", "conversation" or "voice", the last with `through`, whom he spoke to
 * (ADR 0023 §4); `key` and `words` are what was withdrawn when `state` is withdrawn, and `said` what he said in taking it
 * back by voice. `replaces`: the answer that this one corrected, which is withdrawn (§3).
 * `holds.releases` is absent from an older board (ADR 0022 §4). `still_held`: the other open questions
 * that hold the items and sessions this one holds, never its releases. An older supervisor's
 * RemoteEvent refuses it (an unknown event), and it is dropped.
 */
export const BoardAnswerEvent = z.looseObject({
  v,
  event: z.literal("answer"),
  seq: z.number().int(),
  project: z.string().min(1),
  ref: z.string().min(1),
  kind: z.enum(["question", "action"]),
  state: z.enum(BOARD_ANSWER_STATES),
  key: z.string().nullable(),
  option: z.string().nullable(),
  words: z.string().nullable(),
  by: z.string().min(1),
  via: z.string().nullable(),
  through: z.string().optional(),
  asked_by: z.string().nullable(),
  holds: z.looseObject({ items: z.array(z.string()), sessions: z.array(HeldSession), releases: z.array(z.string()).optional() }),
  replaces: z.looseObject({ key: z.string().nullable(), option: z.string().nullable(), words: z.string().nullable(), at: z.string() }).optional(),
  said: z.string().optional(),
  /** The criteria ticked on the answer withdrawn, a corrected one too, "LAND-3 AC 2", which stay ticked; absent when none is (ADR 0023 §4). */
  ticked: z.array(z.string()).optional(),
  still_held: z.array(z.looseObject({ item: z.string().optional(), session: HeldSession.optional(), by: z.array(z.string()) })),
  at: z.string(),
});
export type BoardAnswerEvent = z.infer<typeof BoardAnswerEvent>;

/** What a board notice other than an answer says (ADR 0011 §4): a bug's fix landed or was released, or a row went stale. */
export const BOARD_NOTICE_KINDS = ["fix_landed", "fix_released", "stale"] as const;

/**
 * A board notice (ADR 0011 §4): from the board (`BobNet@board`), to the supervisor that runs its
 * project, which forwards `text` to its orchestrator as it does an answer. `to`: whom the text went to;
 * `asked_by`: the row's owner. An older supervisor drops it as an unknown event.
 */
export const BoardNoticeEvent = z.looseObject({
  v,
  event: z.literal("board_notice"),
  seq: z.number().int(),
  project: z.string().min(1),
  ref: z.string().min(1),
  kind: z.enum(BOARD_NOTICE_KINDS),
  to: z.array(z.string()),
  lead: z.string().nullable(),
  asked_by: z.string().nullable(),
  text: z.string(),
  at: z.string(),
});
export type BoardNoticeEvent = z.infer<typeof BoardNoticeEvent>;

/** The states that end a worker, as an `exit` says them. */
export const EXIT_STATES = ["done", "failed", "stopped"] as const;

/** An `exit` event (§6): an end the requester takes as final, so its state is one that ends a worker. */
export const RemoteExit = RemoteEvent.extend({ event: z.literal("exit"), state: z.enum(EXIT_STATES) });
export type RemoteExit = z.infer<typeof RemoteExit>;

/**
 * What stands in for a reply or event the broker refused as a credential (§2): who it was about, as
 * far as the body said. A reply's keeps `re` and `req`, so the requester takes it as the answer.
 */
export const RemoteWithheld = z.looseObject({ v: v.optional(), event: z.literal("withheld"), worker: id.optional(), spawn_req: id.optional(), re: z.string().optional(), req: id.optional() });
export type RemoteWithheld = z.infer<typeof RemoteWithheld>;

export type RemoteKind = "request" | "reply" | "event";

/**
 * What a message to a supervisor is (ADR 0007 §2), with its JSON: one object, bare or in a ```json
 * fence. A supervisor never answers an answer: a request has `op`, isn't sent in reply
 * (`inReplyTo`, the envelope's), and carries neither `re` nor `event`; anything else that is an
 * object is a reply, or an event when it has `event`. Today's replies carry `op`; answered as
 * malformed requests, two supervisors would answer each other without end. Null for a body that
 * isn't one JSON object (a plain message).
 */
export function classifyRemote(body: string, inReplyTo: string | null = null): { kind: RemoteKind; json: Record<string, unknown> } | null {
  const fenced = /^\s*```(?:json)?\s*\n([\s\S]*?)\n\s*```\s*$/.exec(body);
  const text = (fenced ? fenced[1]! : body).trim();
  if (!text.startsWith("{")) return null;
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof json !== "object" || json === null || Array.isArray(json)) return null;
  const o = json as Record<string, unknown>;
  if ("event" in o) return { kind: "event", json: o };
  if (inReplyTo !== null || "re" in o || !("op" in o)) return { kind: "reply", json: o };
  return { kind: "request", json: o };
}

/** A read request: `v` 1 (none on the wire) or 2; when malformed, `re` is its op if it has a string one, else "invalid". */
export type ReadRequest = { v: 1; request: RemoteRequestV1 } | { v: 2; request: RemoteRequestV2 } | { v: 1 | 2; re: string; error: string };

/**
 * The request in a message body, or null for anything else (a plain message, a reply, an event).
 * `v: 2` parses as the new; without `v`, as today's; any other `v` is today's request with an
 * unknown key. A bad key is named by its path, or `body` at the root.
 */
export function readRemoteRequest(body: string, inReplyTo: string | null = null): ReadRequest | null {
  const c = classifyRemote(body, inReplyTo);
  return c?.kind === "request" ? parseRemoteRequest(c.json) : null;
}

/** Any JSON value as a request, by its `v`; what isn't an object fails at `body`. */
export function parseRemoteRequest(json: unknown): ReadRequest {
  const o = typeof json === "object" && json !== null && !Array.isArray(json) ? (json as Record<string, unknown>) : null;
  const re = typeof o?.["op"] === "string" ? (o["op"] as string) : "invalid";
  if (!o) return { v: 1, re, error: "bad request: body must be one JSON object" };
  if (o["v"] === 2) {
    const p = RemoteRequestV2.safeParse(o);
    return p.success ? { v: 2, request: p.data } : { v: 2, re, error: badRequest(p.error) };
  }
  const p = RemoteRequestV1.safeParse(o);
  return p.success ? { v: 1, request: p.data } : { v: 1, re, error: badRequest(p.error) };
}

/** "bad request: " and each issue by its key path; zod puts unknown keys in `keys`, at the object's path. */
function badRequest(error: z.ZodError): string {
  const at = (path: PropertyKey[]) => (path.length ? path.map(String).join(".") : "body");
  return `bad request: ${error.issues
    .map((i) => {
      if (i.code === "unrecognized_keys") return i.keys.map((k) => `${at([...i.path, k])} is not allowed`).join("; ");
      return `${at(i.path)} ${i.message}`;
    })
    .join("; ")}`;
}

/**
 * Orders two supervisor versions, `x.y.z` or `x.y.z-rc.n` (§9): rc numbers numerically, any rc
 * before its release. Null when either is missing or doesn't parse: unknown, not older.
 */
export function compareVersions(a: string | null | undefined, b: string | null | undefined): -1 | 0 | 1 | null {
  const pa = parseVersion(a);
  const pb = parseVersion(b);
  if (!pa || !pb) return null;
  for (let i = 0; i < 4; i++) if (pa[i] !== pb[i]) return pa[i]! < pb[i]! ? -1 : 1;
  return 0;
}

/** [x, y, z, rc], a release's rc as Infinity so it sorts after every rc of its version. */
function parseVersion(s: string | null | undefined): [number, number, number, number] | null {
  const m = typeof s === "string" ? /^v?(\d+)\.(\d+)\.(\d+)(?:-rc\.(\d+))?$/.exec(s.trim()) : null;
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? Infinity : Number(m[4])];
}
