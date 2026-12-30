import { z } from "zod";
import { LIBRARY_BLOB_MAX, LIBRARY_PROBLEMS_MAX, LIBRARY_STANDARD, LibraryIndex, LibraryPath, LibraryProblem, LibrarySectionId } from "./library.ts";
import { SEGMENT } from "./address.ts";
import type { UsageWeight } from "./weights.ts";

// The board service (ADR 0001): every operation once, as `BoardOp`, with the
// records and results it returns. The socket carries it in a `board_op` frame;
// the broker calls its `Board` object with the caller it verified.

// ---------- Closed lists (ADR 0001 §2) ----------

export const ItemKind = z.enum(["feature", "task", "backlog"]);
export type ItemKind = z.infer<typeof ItemKind>;

export const ItemType = z.enum(["increment", "task", "spike", "bug", "chore"]);
export type ItemType = z.infer<typeof ItemType>;

export const ItemStatus = z.enum(["Draft", "Ready", "In Progress", "In Review", "Done"]);
export type ItemStatus = z.infer<typeof ItemStatus>;

export const ReleaseStatus = z.enum(["planned", "open", "closed"]);
export type ReleaseStatus = z.infer<typeof ReleaseStatus>;

/** A session record's kind. "Other work" is a run with no session, never a kind (§9). */
export const BoardSessionKind = z.enum(["design", "build", "review", "retro"]);
export type BoardSessionKind = z.infer<typeof BoardSessionKind>;

export const CriterionSection = z.enum(["ac", "dod"]);
export type CriterionSection = z.infer<typeof CriterionSection>;

export const BugWhere = z.enum(["staging", "production"]);
export type BugWhere = z.infer<typeof BugWhere>;

/** Which items a grant covers (§5). */
export const GrantItems = z.enum(["all", "open_feature", "any_open_feature", "not_open_feature", "none"]);
export type GrantItems = z.infer<typeof GrantItems>;

/** Which fields a grant may write: `content` is title, description, notes, plan, type, labels, dependencies and parent. */
export const GrantField = z.enum(["status", "order", "content", "criteria", "triage", "create", "release"]);
export type GrantField = z.infer<typeof GrantField>;

// ---------- Values ----------

export const ProjectKey = z.string().regex(/^[a-z][a-z0-9-]{0,31}$/);
const prefix = z.string().regex(/^[A-Z][A-Z0-9]{0,9}$/);
/** A ref the caller means as the item's own, `LAND-49`, or dotted when imported, `LAND-49.14` (§2, §8). */
export const ItemRef = z.string().regex(/^[A-Z][A-Z0-9]{0,9}-\d{1,6}(\.\d{1,4})*$/);
/** Any id an item has had: its ref, or an old one it was renumbered from. Same pattern as `ItemRef`; only `get` takes one, and a reply names the ref. */
export const ItemAlias = z.string().regex(/^[A-Z][A-Z0-9]{0,9}-\d{1,6}(\.\d{1,4})*$/);
/** A question's id, `Q-258`, or an action's, `A-17`: no project has prefix Q or A. */
export const QuestionRef = z.string().regex(/^[QA]-\d{1,6}$/);
/** A release's id within its project, `R1`. */
export const ReleaseRef = z.string().regex(/^R\d{1,4}$/);
const segment = SEGMENT.source.slice(1, -1);
const name = z.string().regex(SEGMENT);
const laptop = z.string().regex(new RegExp(`^(\\*|${segment})$`));
/** Where a project's answers go (§7): an agent's `name@laptop`, never a bare name or the board's own laptop. */
export const PeerAddress = z
  .string()
  .regex(new RegExp(`^${segment}@${segment}$`), "is not name@laptop")
  .refine((a) => a.slice(a.indexOf("@") + 1).toLowerCase() !== BOARD_SENDER.laptop, "is the board's own laptop");
const title = z.string().trim().min(1).max(300);
const text = z.string().max(16 * 1024);
const reason = z.string().trim().min(1).max(500);
const at = z.string().datetime({ offset: true });
const count = z.number().int().nonnegative();
/** How many days a usage read covers (ADR 0014 §3), to today. */
const usageDays = z.number().int().min(1).max(90);
/** An IANA time zone, `Europe/Copenhagen`: the calendar a usage read's days follow. The board refuses one it doesn't know. */
const timeZone = z.string().min(1).max(60);
/** A run's id: the supervisor's worker id. */
const runId = z.string().regex(/^[A-Za-z0-9_./-]{1,60}$/);
/** A run's Remote Control link: a claude.ai page, as the snapshot's (frames.ts), since the dashboard renders it as an href. */
const remoteUrl = z.string().url().startsWith("https://claude.ai/").max(500);
const sha = z.string().regex(/^[0-9a-f]{7,40}$/);
const fullSha = z.string().regex(/^[0-9a-f]{40}$/);

/** A session by what a spawn declares: the feature, the kind and a label ("3"). */
export const SessionRef = z.object({ feature: ItemRef, kind: BoardSessionKind, label: z.string().trim().min(1).max(40) });
export type SessionRef = z.infer<typeof SessionRef>;

/** A session of a feature's plan (ADR 0022 §1): the kind and label its spawn will declare. */
export const PlannedSession = SessionRef.omit({ feature: true });
export type PlannedSession = z.infer<typeof PlannedSession>;

/** What a supervisor says about the worker it speaks for (§4): the board stamps it on every event. */
export const BoardCtx = z.object({
  worker: z.string().min(1).max(40),
  role: z.string().min(1).max(40),
  project: ProjectKey,
  session: SessionRef.nullable(),
  tasks: z.array(ItemRef).max(50),
});
export type BoardCtx = z.infer<typeof BoardCtx>;

/**
 * Who makes an operation, as the broker verified it (§4). `supervisor`: the connection hosts the
 * laptop's pinned supervisor peer, which alone may say `ctx` and make the supervisor's own operations.
 */
export type BoardCaller =
  | { kind: "owner"; email: string }
  | {
      kind: "agent";
      name: string;
      laptop: string;
      supervisor: boolean;
      ctx: BoardCtx | null;
      /** The supervisor's projects on the service, as it registered them (§10); set only when `supervisor`. */
      serves?: string[];
      /** Whom this name runs BobNet's tools for (ADR 0023 §2), as it registered; set only for such a name. */
      tools_for?: string;
    };

const NewCriterion = z.object({
  text: z.string().trim().min(1).max(1000),
  section: CriterionSection.default("ac"),
  /** Only Casper's acceptance checks it (§2). */
  casper_gate: z.boolean().default(false),
});

/**
 * Casper's ruling, as an agent cites it to carry out one of his gates (ADR 0018): a question he answered
 * or an action he marked done, or his words verbatim with where and when he said them (these need the
 * questions right, as `record_answer` does). One form or the other, never both.
 */
export const Ruling = z.union([
  z.object({ ref: QuestionRef }).strict(),
  z
    .object({ words: z.string().trim().min(1).max(4000), where: z.string().trim().min(1).max(200), when: z.string().trim().min(1).max(100) })
    .strict(),
]);
export type Ruling = z.infer<typeof Ruling>;

/** Fields an item's create or update may set. A task's release is its feature's: set a feature's with `set_release`. */
const ItemFields = z.object({
  type: ItemType,
  title,
  status: ItemStatus,
  description: text.nullable(),
  notes: text.nullable(),
  plan: text.nullable(),
  /** A task's feature. */
  parent: ItemRef,
  /** A backlog item's release, a triage field (board-writes 4). */
  release: ReleaseRef.nullable(),
  labels: z.array(z.string().trim().min(1).max(60)).max(20),
  deps: z.array(ItemRef).max(40),
  /** A backlog item's hint at its feature. */
  parent_hint: ItemRef.nullable(),
  bug_where: BugWhere.nullable(),
  blocks_use: z.boolean(),
  found_in: ItemRef.nullable(),
});

/** Tokens, never money (§9). */
export const TokenTotals = z.object({ input: count, output: count, cache_read: count, cache_write: count });
export type TokenTotals = z.infer<typeof TokenTotals>;

/** How a run ended (ADR 0005 §3): the supervisor's exit states, and `lost` for a run it didn't see end. */
export const RunOutcome = z.enum(["done", "failed", "stopped", "lost"]);
export type RunOutcome = z.infer<typeof RunOutcome>;

/** The most models a run's end reports its tokens by (ADR 0014 §2), and the longest model name. */
export const RUN_MODELS_MAX = 10;
export const RUN_MODEL_MAX = 100;

export const CiStatus = z.enum(["queued", "running", "passed", "failed", "cancelled"]);
export type CiStatus = z.infer<typeof CiStatus>;

/** The most context-per-call points a run keeps (§9). */
export const RUN_CTX_MAX = 2000;
/**
 * At most `max` points of a run's context per call, evenly taken, first and last kept (§9): the
 * supervisor's rule, which a usage read's lines follow too.
 */
export function downsample(points: number[], max = RUN_CTX_MAX): number[] {
  if (points.length <= max) return points;
  const out: number[] = [];
  for (let i = 0; i < max; i++) out.push(points[Math.round((i * (points.length - 1)) / (max - 1))]!);
  return out;
}
/** A run's end reason as the board keeps it (ADR 0005 §3): the supervisor cuts a longer one. */
export const RUN_REASON_MAX = 300;
/** A handoff's text as a close stores it (§6). */
export const HANDOFF_MAX = 64 * 1024;

/** A question's options, what it holds up and what it is needed before (§7): as asked, and as edited. */
const QuestionOptions = z
  .array(z.object({ key: z.string().trim().min(1).max(20), text: z.string().trim().min(1).max(1000), recommended: z.boolean().default(false) }))
  .max(10);
const QuestionHolds = z.array(ItemRef).max(20);
const QuestionHoldsSessions = z.array(SessionRef).max(10);
const QuestionHoldsReleases = z.array(ReleaseRef).max(10);
const NeededBefore = z.union([z.object({ item: ItemRef }), z.object({ release: ReleaseRef }), z.object({ text: z.string().trim().min(1).max(100) })]);

const project = { project: ProjectKey };
const item = { project: ProjectKey, ref: ItemRef };
/** One of an item's criteria, by section and number. */
const criterion = { section: CriterionSection.default("ac"), n: z.number().int().positive() };

// ---------- Operations (§8) ----------

export const BoardOp = z.discriminatedUnion("op", [
  // Reads
  z.object({ op: z.literal("projects") }),
  z.object({
    op: z.literal("list"),
    ...project,
    /** releases: the project's; features: a release's (or none: `release` null), or all; tasks: a feature's; backlog: the triage list. */
    of: z.enum(["releases", "features", "tasks", "backlog"]),
    release: ReleaseRef.nullable().optional(),
    feature: ItemRef.optional(),
    status: ItemStatus.optional(),
    type: ItemType.optional(),
    label: z.string().max(60).optional(),
    text: z.string().min(1).max(200).optional(),
    archived: z.boolean().optional(),
    cursor: z.string().max(20).optional(),
  }),
  /** One record by `ref` (an item, release, question or action), or a session by `session`. */
  z.object({
    op: z.literal("get"),
    ...project,
    ref: z.union([QuestionRef, ItemAlias, ReleaseRef]).optional(),
    session: SessionRef.optional(),
    history: z.boolean().optional(),
    /** With `history`, a feature's history includes its tasks' events, merged in order (spec: History, With its tasks). */
    with_tasks: z.boolean().optional(),
    /** A session's runs with their context per call (§9): the dashboard's chart asks; an agent's read leaves it out. */
    ctx: z.boolean().optional(),
  }),
  z.object({ op: z.literal("grants"), ...project }),
  /**
   * What waits on Casper (§7), across every project the caller reads, or one: derived on read, never
   * stored. `since` starts "answered from here today" (his day, which only the dashboard knows; UTC
   * midnight by default).
   */
  z.object({ op: z.literal("waits"), project: ProjectKey.optional(), since: at.optional() }),
  /** One row per project the caller reads, or one: its release, open features, next Ready feature and backlog. */
  z.object({ op: z.literal("overview"), project: ProjectKey.optional() }),
  /**
   * What happened over a span (ADR 0005 §2), across every project the caller reads, or one: derived on
   * read, never stored. `since` is clamped to the last 31 days, and the reply says what it used.
   */
  z.object({ op: z.literal("status"), project: ProjectKey.optional(), since: at }),
  /**
   * Usage per project over the last `days` days to today in `tz`'s calendar (ADR 0014 §3, §3a), raw and
   * weighted by model: one series per project the caller reads, or one. Derived on read, never stored;
   * the dashboard's, not the agents' tools'.
   */
  z.object({ op: z.literal("usage"), project: ProjectKey.optional(), days: usageDays.default(30), tz: timeZone.default("UTC") }),
  /**
   * A project's page (ADR 0014 §3): its current release, waits, backlog health, CI, recent sessions
   * with their runs, other work, and usage over the last `days` to today in `tz`. Derived on read; the
   * dashboard's, not the agents' tools'.
   */
  z.object({ op: z.literal("project"), ...project, days: usageDays.default(14), tz: timeZone.default("UTC") }),
  /**
   * One day of a project's usage in detail (ADR 0014 §3a): its runs' context per call, and the period's
   * median call by call as the baseline. The period is the usage read's (the last `days` to today in
   * `tz`), and `day` is in it. The dashboard's, on a tap; not the agents' tools'.
   */
  z.object({ op: z.literal("usage_day"), ...project, day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), days: usageDays.default(30), tz: timeZone.default("UTC") }),
  /**
   * What each set-up's work cost and what its reviews found (ADR 0022 §5), over the reviews closed in the
   * last `days`, across every project the caller reads, or one. Derived on read; the dashboard's, not the
   * agents' tools'.
   */
  z.object({ op: z.literal("efficiency"), project: ProjectKey.optional(), days: usageDays.default(90) }),
  /** A project's library (ADR 0015 §4, 0017 §4): its index and problems, without the texts. */
  z.object({ op: z.literal("library"), ...project }),
  /** A section's texts at the library's commit: every `.c4` file, the DBML, the overview or glossary, or the card at `path`. */
  z.object({ op: z.literal("library_page"), ...project, section: LibrarySectionId, path: LibraryPath.optional() }),

  // Writes
  z.object({
    op: z.literal("create_project"),
    key: ProjectKey,
    name: title,
    prefix,
    draft_prefix: prefix.nullable().optional(),
    lead: PeerAddress.nullable().optional(),
    po: PeerAddress.nullable().optional(),
    repos: z.array(z.string().min(1).max(200)).max(10).optional(),
  }),
  z.object({
    op: z.literal("create_release"),
    ...project,
    title,
    goal: text.nullable().optional(),
    spec_url: z.string().url().max(500).nullable().optional(),
  }),
  z.object({
    op: z.literal("create"),
    ...project,
    kind: ItemKind,
    ...ItemFields.partial().shape,
    type: ItemType,
    title,
    criteria: z.array(NewCriterion).max(40).optional(),
    reason: reason.optional(),
  }),
  /** `set` names only fields an operation may set: the open feature, for one, is the session operations'. */
  z.object({ op: z.literal("update"), ...item, set: ItemFields.partial().strict(), reason: reason.optional() }),
  z.object({
    op: z.literal("criteria"),
    ...item,
    change: z.discriminatedUnion("action", [
      z.object({ action: z.literal("add"), ...NewCriterion.shape }),
      z.object({ action: z.literal("edit"), ...criterion, text: NewCriterion.shape.text }),
      z.object({ action: z.literal("check"), ...criterion, evidence: z.string().trim().min(1).max(1000), ruling: Ruling.optional() }),
      z.object({ action: z.literal("uncheck"), ...criterion, reason, ruling: Ruling.optional() }),
      /** Gating needs only the criteria right; ungating a gated one is Casper's, or on his ruling (ADR 0018). */
      z.object({ action: z.literal("gate"), ...criterion, casper_gate: z.boolean(), reason, ruling: Ruling.optional() }),
      /** A criterion is never deleted: dropped, it keeps its number, its state and its reason. */
      z.object({ action: z.literal("drop"), ...criterion, reason, ruling: Ruling.optional() }),
      /** Dropped here and added to `to`, an item of the same project, pointing both ways. */
      z.object({ action: z.literal("move"), ...criterion, to: ItemRef, reason, ruling: Ruling.optional() }),
    ]),
  }),
  /** A backlog item into a feature: it becomes a task. */
  z.object({ op: z.literal("slot"), ...item, feature: ItemRef, reason: reason.optional() }),
  /** A backlog item becomes a feature, in no release until Casper puts it in one. */
  z.object({ op: z.literal("promote"), ...item, reason: reason.optional() }),
  z.object({ op: z.literal("archive"), ...item, reason }),
  z.object({ op: z.literal("restore"), ...item, reason: reason.optional() }),
  /** The whole order of one scope: a release's features (`release` null: features in none), or the triage list. */
  z.object({
    op: z.literal("order"),
    ...project,
    scope: z.enum(["features", "backlog"]),
    release: ReleaseRef.nullable().optional(),
    refs: z.array(ItemRef).min(1).max(1000),
  }),
  /** The `release` grant's (ADR 0003, 2026-11-22): a feature's release, release records and the order of releases. */
  z.object({ op: z.literal("set_release"), ...item, release: ReleaseRef.nullable(), reason: reason.optional() }),
  z.object({ op: z.literal("order_releases"), ...project, refs: z.array(ReleaseRef).min(1).max(200) }),
  /** A release's title, goal or spec_url; at least one. A closed release may be edited. */
  z.object({
    op: z.literal("update_release"),
    ...project,
    ref: ReleaseRef,
    set: z
      .object({ title, goal: text.nullable(), spec_url: z.string().url().max(500).nullable() })
      .partial()
      .strict()
      .refine((s) => Object.keys(s).length > 0, "names no field"),
    reason: reason.optional(),
  }),
  /**
   * A closed release reopens to the status it had before its last close, its closed_at and closed_by
   * cleared (the history keeps them). Not an undo: features the close moved stay where they went.
   */
  z.object({ op: z.literal("reopen_release"), ...project, ref: ReleaseRef, reason: reason.optional() }),
  /**
   * A release closes (§5): every feature in it not Done and not archived goes somewhere, to
   * another release that isn't closed or out of any (`to` null), last in its new release. Undo takes
   * the whole close back.
   */
  z.object({
    op: z.literal("close_release"),
    ...project,
    ref: ReleaseRef,
    moves: z.array(z.object({ feature: ItemRef, to: ReleaseRef.nullable() })).max(200).default([]),
  }),
  /** A project's rule for one agent; `project` "*" is every project (owner only). */
  z.object({
    op: z.literal("grant"),
    project: z.union([ProjectKey, z.literal("*")]),
    agent: name,
    laptop: laptop.default("*"),
    role: z.string().trim().min(1).max(40),
    read: z.boolean(),
    items: GrantItems,
    fields: z.array(GrantField).max(GrantField.options.length),
    sessions: z.boolean().default(false),
    questions: z.boolean().default(false),
    admin: z.boolean().default(false),
    /** Answer for Casper by voice (ADR 0023 §4); left out, a rule keeps what it has, and a new one has it not. */
    answers: z.boolean().optional(),
  }),
  z.object({ op: z.literal("revoke"), project: z.union([ProjectKey, z.literal("*")]), agent: name, laptop: laptop.default("*") }),
  /** Anyone's capture into the triage list (§12): `capture_id` is made where it was captured, so a second send stores nothing. */
  z.object({
    op: z.literal("capture"),
    ...project,
    capture_id: z.string().uuid(),
    title,
    description: text.nullable().optional(),
    type: z.enum(["task", "spike", "bug", "chore"]).default("task"),
    /** Kept only for a caller who may triage; otherwise the capture is stored without it, and says so. */
    release: ReleaseRef.nullable().optional(),
    casper_words: text.nullable().optional(),
    bug_where: BugWhere.nullable().optional(),
    blocks_use: z.boolean().optional(),
    found_in: ItemRef.nullable().optional(),
  }),
  /** The structured session close (§6): applies its moves, stores the handoff's text, clears the open feature with the last open session. */
  z.object({
    op: z.literal("close_session"),
    ...project,
    session: SessionRef,
    need: z.enum(["none", "answer", "casper"]),
    waits_on: z.array(QuestionRef).max(20).default([]),
    blockers: z.array(ItemRef).max(50).default([]),
    majors: z.array(ItemRef).max(50).default([]),
    minors_fixed: count.default(0),
    sent_back: z.array(ItemRef).max(50).default([]),
    moves: z.array(z.object({ task: ItemRef, status: ItemStatus })).max(100).default([]),
    summary: z.string().trim().min(1).max(300),
    /** The handoff file, read on the laptop by the tool: its text is stored, never parsed. */
    handoff: z.object({ path: z.string().min(1).max(500), text: z.string().max(HANDOFF_MAX) }),
    commit: sha.optional(),
  }),
  /**
   * A feature's session plan (ADR 0022 §1): its sessions in order, replacing the plan whole; `final` when
   * no more will be added. An empty final one says nothing comes after the sessions declared so far. The
   * `sessions` flag's.
   */
  z.object({
    op: z.literal("plan_sessions"),
    ...project,
    feature: ItemRef,
    sessions: z.array(PlannedSession).max(40),
    final: z.boolean(),
    reason: reason.optional(),
  }),
  /** A question or action only Casper can answer or do (§7). */
  z.object({
    op: z.literal("ask"),
    ...project,
    kind: z.enum(["question", "action"]).default("question"),
    text: z.string().trim().min(1).max(4000),
    context: text.nullable().optional(),
    options: QuestionOptions.default([]),
    /** What it holds up: items (a feature is one), sessions, and releases. */
    holds: QuestionHolds.default([]),
    holds_sessions: QuestionHoldsSessions.default([]),
    holds_releases: QuestionHoldsReleases.default([]),
    /** The asker's mark (ADR 0022 §4): it can't wait, whether or not it holds anything. */
    urgent: z.boolean().default(false),
    needed_before: NeededBefore.optional(),
  }),
  /**
   * Its asker or an admin edits an open question or action (BOB-119): only the fields given change.
   * An option's key stays once set: its text may change and options may be added. An answered or
   * closed one isn't edited. Its history keeps each edit, before and after.
   */
  z.object({
    op: z.literal("edit_question"),
    ...project,
    ref: QuestionRef,
    set: z
      .object({
        text: z.string().trim().min(1).max(4000),
        context: text.nullable(),
        options: QuestionOptions,
        holds: QuestionHolds,
        holds_sessions: QuestionHoldsSessions,
        holds_releases: QuestionHoldsReleases,
        urgent: z.boolean(),
        needed_before: NeededBefore.nullable(),
      })
      .partial()
      .strict(),
    reason: reason.optional(),
  }),
  /**
   * A row on Waits is still current (ADR 0011 §2): an event on its record, so its day starts again.
   * A question's or action's asker or a `questions` holder; for an item, a `status` holder.
   */
  z.object({ op: z.literal("keep"), ...project, ref: ItemRef, reason }),
  /** An open question or action that is moot leaves Waits and holds nothing (ADR 0011 §2): its asker or a `questions` holder. */
  z.object({ op: z.literal("withdraw"), ...project, ref: QuestionRef, reason }),
  /** Casper's answer given in conversation, verbatim (§7): write-once. */
  z.object({
    op: z.literal("record_answer"),
    ...project,
    ref: QuestionRef,
    key: z.string().trim().min(1).max(20).optional(),
    words: z.string().trim().min(1).max(4000),
  }),
  /**
   * Casper's answer or done mark as he spoke it (ADR 0023 §3): from a name that runs BobNet's tools for a voice agent, and
   * nobody else, with the `answers` right. `version` is the question's as he answered it; another one now writes nothing.
   * In its place, `replaces` corrects an answer: the key under which the same name recorded it, while it stands and for 24
   * hours. Exactly one of the two. What code must tell apart is the result's `outcome`, never an error.
   */
  z.object({
    op: z.literal("answer_by_voice"),
    ...project,
    ref: QuestionRef,
    key: z.string().trim().min(1).max(20).optional(),
    words: z.string().trim().min(1).max(4000),
    version: z.number().int().nonnegative().optional(),
    replaces: z.string().min(1).max(40).optional(),
  }),
  /**
   * He takes back, by voice, an answer or done mark that the same name recorded under the key `takes_back` (ADR 0023 §3), within
   * the bounds of `replaces`: the question opens, as by `undo`. `words` is what he said. Always with an operation key.
   */
  z.object({
    op: z.literal("take_back_by_voice"),
    ...project,
    ref: QuestionRef,
    takes_back: z.string().min(1).max(40),
    words: z.string().trim().min(1).max(4000),
  }),
  /** Casper's answer from the dashboard (§7): an option's key, his words verbatim, or both. Write-once, the owner's alone. */
  z.object({
    op: z.literal("answer_question"),
    ...project,
    ref: QuestionRef,
    key: z.string().trim().min(1).max(20).optional(),
    words: z.string().trim().min(1).max(4000).optional(),
  }),
  /** Casper marks an action done from the dashboard (§7), with an optional note. Write-once, the owner's alone. */
  z.object({ op: z.literal("mark_done"), ...project, ref: QuestionRef, note: z.string().trim().min(1).max(4000).optional() }),
  /**
   * The owner takes back one of his own events, as a new event (§5, §7), within two minutes: his
   * dashboard answer or done mark (the question reopens), a feature's release, or a release's close
   * (the release reopens and its features go back). An order of releases is undone by the inverse order.
   * An answer or done mark he gave by voice he may take back for 24 hours (ADR 0023 §4).
   */
  z.object({ op: z.literal("undo"), ...project, seq: z.number().int().positive() }),

  // The supervisor's own (§6, §9, §10): authorised by the connection, idempotent by key. Who the
  // worker is (its id, which is its run's, its role and its session) comes from the verified ctx.
  /** A spawn into a session (§6): creates it if new and opens its feature. */
  z.object({ op: z.literal("session_join"), ...project, session: SessionRef }),
  z.object({
    op: z.literal("run_start"),
    ...project,
    /** The worker's id, as its ctx says. */
    id: runId,
    model: z.string().max(100).nullable().optional(),
    effort: z.string().max(20).nullable().optional(),
    started_at: at,
    resumed: z.boolean().default(false),
    session: SessionRef.nullable(),
    tasks: z.array(ItemRef).max(50).default([]),
    remote_url: remoteUrl.nullable().optional(),
  }),
  /**
   * A run's Remote Control link (§9), once the worker has it, which is after its run_start: set once,
   * on a run that exists; a replay, or a run with a link already, changes nothing.
   */
  z.object({
    op: z.literal("run_remote"),
    ...project,
    id: runId,
    remote_url: remoteUrl,
  }),
  z.object({
    op: z.literal("run_end"),
    ...project,
    id: runId,
    ended_at: at,
    tokens: TokenTotals,
    /** `tokens` by the model that used them, its subagents' too (ADR 0014 §2), adding up to it; left out by an older supervisor, and for a run that ended mid-turn or was lost. */
    models: z.array(z.object({ model: z.string().min(1).max(RUN_MODEL_MAX), tokens: TokenTotals })).max(RUN_MODELS_MAX).optional(),
    calls: count,
    /** Context per call, in order. */
    ctx: z.array(z.number().int().nonnegative().max(0xffffffff)).max(RUN_CTX_MAX).default([]),
    /** How it ended (ADR 0005 §3); left out by a supervisor before it, which reads as unknown. `lost`: tokens unknown, sent as zeros. */
    outcome: RunOutcome.optional(),
    /** The error or the stop reason; none for `done`. */
    reason: z.string().max(RUN_REASON_MAX).nullable().optional(),
  }),
  /**
   * What a land pushed (§10), which ties a CI run on that commit to its worker. `fixes`: the landed
   * commits' `Fixes:` trailers (ADR 0011 §1), each marking an open bug of the project; an older
   * supervisor sends none.
   */
  z.object({
    op: z.literal("push"),
    ...project,
    repo: z.string().min(1).max(200),
    branch: z.string().min(1).max(200),
    sha,
    fixes: z.array(z.object({ ref: ItemRef, sha: fullSha, subject: z.string().max(200) })).max(20).optional(),
  }),
  /**
   * A CI run from anywhere (§10), posted to /v1/runs with a CI token at its start and its end: upserted
   * by the token's source and `external_id`. `project` may be left out when `repo` is one project's.
   * A supervisor's gh adapter sends it too, ctx-less, as source github-actions, for a project it serves.
   */
  z.object({
    op: z.literal("ci_run"),
    project: ProjectKey.optional(),
    external_id: z.string().min(1).max(100),
    name: z.string().trim().min(1).max(200),
    url: z.string().url().max(500).nullable().optional(),
    repo: z.string().min(1).max(200).nullable().optional(),
    branch: z.string().min(1).max(200).nullable().optional(),
    sha: fullSha.nullable().optional(),
    status: CiStatus,
    started_at: at.nullable().optional(),
    ended_at: at.nullable().optional(),
  }),
  /**
   * A release tag the supervisor's upgrade verified (ADR 0011 §1): the fixes landed in its repo and
   * branch up to its push are in it. Like `ci_run`, it has no worker; `project` may be left out when
   * `repo` is one project's.
   */
  z.object({
    op: z.literal("release_tag"),
    project: ProjectKey.optional(),
    repo: z.string().min(1).max(200),
    tag: z.string().min(1).max(100),
    sha: fullSha,
  }),
  /**
   * One file of a project's library (ADR 0015 §1, §2), as git has it at main: kept by its blob id, which the Board checks
   * the text against, written once. A blob it has is `stored: false`. Its frame may be up to 900 KB.
   */
  z.object({ op: z.literal("library_blob"), ...project, blob: fullSha, text: z.string().max(LIBRARY_BLOB_MAX) }),
  /**
   * The library at a commit of the project's ref (ADR 0015 §1, §4; 0017 §4): the `library` op of the ADRs, named apart
   * from the read. `index: null`: main has no `library/`. Kept when its commit is newer than the one kept, and every blob
   * it names is there; else `missing` lists them and nothing changes. An equal commit refreshes `checked_at` only.
   */
  z.object({
    op: z.literal("library_sync"),
    ...project,
    ref: z.string().min(1).max(200),
    commit: fullSha,
    committed_at: at,
    github: z.string().url().max(300).regex(/^https:\/\//).nullable(),
    index: LibraryIndex.nullable(),
    problems: z.array(LibraryProblem).max(LIBRARY_PROBLEMS_MAX).default([]),
  }),
  /**
   * A question or action the supervisor raises on Casper's Waits itself (ADR 0019), such as a usage limit nothing
   * retries: for a project it serves, asked by its address, once per (project, key). A repeated key writes nothing and
   * answers the first row's ref with `existing: true`, whatever its state. Ctx-less, as a CI run is.
   */
  z.object({
    op: z.literal("supervisor_ask"),
    ...project,
    key: z.string().trim().min(1).max(200),
    kind: z.enum(["question", "action"]).default("action"),
    text: z.string().trim().min(1).max(4000),
    context: text.nullable().optional(),
    holds: QuestionHolds.default([]),
    holds_sessions: QuestionHoldsSessions.default([]),
  }),
  /** A run-slot run (§10), reported at its grant and again at its release; external_id is unique to the laptop's run. */
  z.object({
    op: z.literal("slot_run"),
    ...project,
    external_id: z.string().min(1).max(100),
    name: z.string().min(1).max(100),
    status: CiStatus,
    started_at: at.nullable().optional(),
    ended_at: at.nullable().optional(),
  }),
]);
export type BoardOp = z.infer<typeof BoardOp>;
export type BoardOpInput = z.input<typeof BoardOp>;
export type BoardOpName = BoardOp["op"];

export type BoardReadName = "projects" | "list" | "get" | "grants" | "waits" | "overview" | "status" | "usage" | "usage_day" | "efficiency" | "project" | "library" | "library_page";
export const BOARD_READS: readonly BoardOpName[] = ["projects", "list", "get", "grants", "waits", "overview", "status", "usage", "usage_day", "efficiency", "project", "library", "library_page"] satisfies BoardReadName[];
/** The supervisor's own operations, which only its connection makes (§8). */
export const SUPERVISOR_OPS: readonly BoardOpName[] = ["session_join", "run_start", "run_remote", "run_end", "push", "slot_run", "ci_run", "release_tag", "library_blob", "library_sync", "supervisor_ask"];
/** Ops whose frame may reach `boardFrameBytes` (ADR 0015 §2): a library's blobs, and its index. */
export const LARGE_BOARD_OPS: readonly BoardOpName[] = ["library_blob", "library_sync"];

// ---------- Records ----------

export interface Progress {
  /** Acceptance criteria checked, of total: a task's own; a feature's own and its tasks' (BobNet's features carry their own). */
  checked: number;
  total: number;
}

export interface ProjectRecord {
  key: string;
  name: string;
  prefix: string;
  draft_prefix: string | null;
  lead: string | null;
  po: string | null;
  repos: string[];
  /** Its library at a glance (ADR 0015 §4), for the project menu: null when no laptop has sent one. */
  library?: LibrarySummary | null;
}

/** A library as the project menu and page offer it: `written` false when main has no `library/`. */
export interface LibrarySummary {
  commit: string;
  committed_at: string;
  checked_at: string;
  written: boolean;
  title: string | null;
  tagline: string | null;
  /** The problems with the standard, counted. */
  problems: number;
}

/**
 * A project's library as the Board keeps it (ADR 0015 §2, 0017 §4): a cache of main, never edited. `checked_at`: the
 * last sync that found this commit, by the Board's clock; `laptop`: whose.
 */
export interface LibraryRecord {
  project: string;
  ref: string;
  commit: string;
  committed_at: string;
  checked_at: string;
  laptop: string;
  github: string | null;
  index: LibraryIndex | null;
  problems: LibraryProblem[];
}

export interface ReleaseRecord {
  ref: string;
  title: string;
  goal: string | null;
  status: ReleaseStatus;
  ord: number | null;
  spec_url: string | null;
  closed_at: string | null;
  closed_by: string | null;
  features: { done: number; total: number };
  /** Backlog items that name it as their release (roadmap-view's counts line). */
  backlog?: BacklogCounts;
}

/** A project's current release (ADR 0014 §4) and its 1-based place in the board's order of releases. */
export type CurrentRelease = ReleaseRecord & { number: number };

/** A triage list's counts: items neither archived nor Done, the bugs among them, and the oldest's creation. */
export interface BacklogCounts {
  items: number;
  bugs: number;
  oldest: string | null;
}

/**
 * One thing that waits on Casper (§7, waiting-on-casper 1), derived on read. `blocking`: it holds up a
 * named task, session, feature or release (notes 22, 35; ADR 0022 §4): a question or action with holds or a session waiting
 * on it, a review gate (it holds its item), a bug that blocks use. A session closed on a question is
 * folded onto it (`waiting_sessions`, notes 23).
 */
export interface WaitRecord {
  project: string;
  kind: "question" | "action" | "review_gate" | "bug";
  /** The question's or action's ref, or the item's. */
  ref: string;
  feature: string | null;
  /** The question's text, or the item's title. */
  text: string;
  recommended: { key: string; text: string } | null;
  /** The question's or action's context, whole (≤ 16 KB); null when it has none, and for a review gate or a bug. */
  context: string | null;
  /** `releases`: an older broker sends none. */
  holds: { items: string[]; sessions: SessionRef[]; releases?: string[] };
  waiting_sessions: SessionRef[];
  needed_before: QuestionRecord["needed_before"];
  /** Who asked, or who captured the bug; null for a review gate. */
  asked_by: string | null;
  /** Since when it waits: asked, captured, or put In Review. */
  since: string;
  blocking: boolean;
  /** Its asker's mark (ADR 0022 §4); false for a review gate, a bug and an ask from before it, absent from an older broker. */
  urgent?: boolean;
  /** A question's or action's edits since it was asked (BOB-119), oldest first; none for a review gate or a bug. An older broker sends no field. */
  edits: QuestionEdit[];
  /**
   * A bug's latest landed fix (ADR 0011 §3): a bug with one is not `blocking`, and waits on its PO.
   * `tags_known`: its repo has reported a release tag, so a null `release` means not in one yet.
   */
  fix?: { sha: string; subject: string; landed_at: string; release: string | null; tags_known: boolean } | null;
  /** Over a day unchanged on its own record (ADR 0011 §2): its owner, if any, and when they were told since that change. */
  stale?: { changed_at: string; owner: string | null; flagged_at: string | null } | null;
  /** The owner's latest keep since the record's last other change. */
  kept?: { by: string; at: string; reason: string } | null;
  /** A question's or action's, as `QuestionRecord.version`; a review gate and a bug have none, nor does an older broker's. */
  version?: number;
}

/** One edit of an open question or action (BOB-119): the fields it changed, before and after, who, when and why. */
export interface QuestionEdit {
  seq: number;
  at: string;
  /** An agent's `name@laptop`, or the owner's email. */
  by: string;
  reason: string | null;
  changes: Array<{ field: string; old: string | null; new: string | null }>;
}

/** An answer or done mark Casper gave himself: from the dashboard (spec: "Answered today"), or by voice (ADR 0023 §3). */
export interface AnsweredRecord {
  project: string;
  ref: string;
  kind: "question" | "action";
  text: string;
  key: string | null;
  words: string | null;
  at: string;
  /** An older broker sends none of these three, and lists the dashboard's alone. `through`: whom he spoke to, with `voice` only. */
  via?: "dashboard" | "voice";
  through?: string;
  /** What `undo` takes to take it back, and until when; null once it is too late. */
  undo?: { seq: number; until: string } | null;
}

/** A feature's session plan as written (ADR 0022 §1), for its lead to edit: `by` and `at` are its last change's. */
export interface SessionPlan {
  sessions: PlannedSession[];
  final: boolean;
  by: string;
  at: string;
}

/** A session on a feature's track: declared (`current` while open, else `done`), or planned and not declared yet, with no times. */
export interface TrackSession {
  kind: BoardSessionKind;
  label: string;
  state: "done" | "current" | "planned";
  started_at: string | null;
  ended_at: string | null;
}

/**
 * How a feature's plan meets its declared sessions (ADR 0022 §1): the declared ones by start, then the
 * planned ones no declared session matches by kind and label, in the plan's order. `plan`: null with none.
 */
export interface FeatureTrack {
  feature: string;
  title: string;
  sessions: TrackSession[];
  plan: { final: boolean; by: string; at: string } | null;
}

/** A project on the overview (spec: Overview, Projects). Who is on a feature now is the snapshot's. */
export interface OverviewRow {
  project: ProjectRecord;
  /** The current release (ADR 0014 §4: the first not closed with work in it), and its number in the board's order (1, 2, 3). */
  release: ReleaseRecord | null;
  release_number: number | null;
  /** The releases before it that are all done and not closed, as the project page's (BOB-179): they wait for Casper's close; an older broker sends none. */
  done_unclosed?: Array<{ ref: string; title: string }>;
  /** Its open features: `open_since` set and not Done (notes 15). */
  open: ItemSummary[];
  /**
   * The track of each open feature, in `open`'s order (ADR 0022 §1); with none open, of the feature of the
   * project's last closed session, if it is in the current release and not Done or archived. An older broker sends none.
   */
  tracks?: FeatureTrack[];
  /** The next Ready feature that isn't open: by release order, then the board's order. */
  next_ready: ItemSummary | null;
  /** The oldest wait that holds work up, if any. */
  waits_on_you: string | null;
  backlog: BacklogCounts;
  /** Backlog items in no release (the roadmap's "Not in a release" counts line). */
  no_release?: BacklogCounts;
  /** Its CI history from the board (ADR 0014 §3a); an older broker sends none. */
  ci?: CiWorkflow[];
  /**
   * What a role usually takes in a session of a kind (ADR 0022 §5): the median of its raw tokens, all four
   * kinds, over the `sessions` closed in the last 30 days; no row where there is none. One where a run of
   * the role was lost or is still going isn't among them. An older broker sends none.
   */
  usual?: Array<{ role: string; kind: BoardSessionKind; sessions: number; tokens: number }>;
  /**
   * What each role has spent in each open session, over its runs there that ended; the running ones' tokens
   * are the snapshots'. `lost`: those of them whose tokens are unknown and not in `tokens`. An older broker sends none.
   */
  spent?: Array<{ session: SessionRef; role: string; tokens: number; lost: number }>;
  /** Its runs without an end, oldest first (ADR 0023 §3); `session` null for work outside one. An older broker sends none. */
  running?: Array<{ agent: string; role: string; laptop: string; session: SessionRef | null; started_at: string }>;
}

/** A CI workflow's latest run and the 5 before it, newest first, passed ones too (ADR 0014 §3a). Slot runs are no workflow. */
export interface CiWorkflow {
  name: string;
  runs: CiHistoryRun[];
  /** How long a run of it usually takes, as a CI run's `usual_ms`, from its latest run's source; absent with fewer than 3 passed runs, or from an older broker. */
  usual_ms?: number;
}

/** `agent`: who landed the commit it ran on, through that land's push; null when no push tied it. */
export interface CiHistoryRun {
  name: string;
  branch: string | null;
  status: CiStatus;
  sha: string | null;
  url: string | null;
  started_at: string | null;
  ended_at: string | null;
  agent: string | null;
}

export interface ItemSummary {
  ref: string;
  kind: ItemKind;
  type: ItemType;
  status: ItemStatus;
  title: string;
  parent: string | null;
  release: string | null;
  ord: number | null;
  labels: string[];
  progress: Progress;
  /** A feature's tasks, Done of total. */
  tasks: { done: number; total: number } | null;
  open_since: string | null;
  archived_at: string | null;
  created_at: string;
  /** A feature's own criteria, AC and DoD, not its tasks' (ADR 0014 §3a); a task's or backlog item's row, or an older broker's, has none. */
  own?: Progress;
  /** When a feature was last moved to Done; null if it isn't Done. As `own`, a feature's only. */
  done_at?: string | null;
  /** A backlog item's triage fields, on the triage list's rows (capture 3, 4; spec: Triage); a feature's or task's has none. */
  captured_by?: string | null;
  casper_words?: string | null;
  bug_where?: BugWhere | null;
  blocks_use?: boolean;
  parent_hint?: string | null;
}

export interface CriterionRecord {
  section: CriterionSection;
  n: number;
  text: string;
  evidence: string | null;
  state: "open" | "checked";
  checked_by: string | null;
  checked_at: string | null;
  casper_gate: boolean;
  /** Set once it was dropped or moved away (ADR 0018); it stays, as history, and counts nowhere. An older broker sends none. */
  dropped?: { at: string; by: string; reason: string; moved_to: string | null } | null;
  /** Where it was moved from, "LAND-232 ac #7". */
  moved_from?: string | null;
  /** The acts done on Casper's ruling, oldest first. */
  rulings?: CriterionRuling[];
}

/**
 * One act on a criterion on Casper's ruling (ADR 0018). `words` is his: the words cited, or a cited
 * question's answer, or a done action's note ("done" without one). `where` and `when` are a quote's.
 * A cited answer is the one the act was made on, also after he took it back (ADR 0023 §4; BOB-262): `answer`
 * then says when he did, and `words` is what he had said, which is no longer his word.
 */
export interface CriterionRuling {
  act: "check" | "uncheck" | "ungate" | "drop" | "move";
  ref: string | null;
  words: string;
  /**
   * Set once the cited answer was undone; absent while it stands, on a quote, and from an older broker. `again_at`: when the
   * answer that the question has now was given, also when it says the same; absent while the question is open or withdrawn.
   */
  answer?: { undone_at: string; again_at?: string };
  where: string | null;
  when: string | null;
  by: string;
  at: string;
}

export interface SessionSummary {
  feature: string;
  kind: BoardSessionKind;
  label: string;
  started_at: string;
  ended_at: string | null;
}

export interface ItemRecord extends ItemSummary {
  description: string | null;
  notes: string | null;
  plan: string | null;
  /** Ids it had before, which still find it. */
  aliases: string[];
  deps: string[];
  criteria: CriterionRecord[];
  archive_reason: string | null;
  parent_hint: string | null;
  bug_where: BugWhere | null;
  blocks_use: boolean;
  found_in: string | null;
  captured_by: string | null;
  casper_words: string | null;
  sessions: SessionSummary[];
  /** A feature's track, and its plan as written, null with none (ADR 0022 §1); any other item, or an older broker's, has neither. */
  track?: FeatureTrack;
  session_plan?: SessionPlan | null;
  created_at: string;
  updated_at: string;
}

export interface RunRecord {
  id: string;
  agent: string;
  role: string;
  laptop: string;
  model: string | null;
  effort: string | null;
  started_at: string;
  ended_at: string | null;
  resumed: boolean;
  tokens: TokenTotals;
  calls: number;
  /** Context per call, in tokens, as its run_end reported it (§9); empty while it runs. Only on a `get` with `ctx`. */
  ctx?: number[];
  /** Its Remote Control session, when it ran with one. */
  remote_url: string | null;
  tasks: string[];
  /** How it ended (ADR 0005 §3); null while it runs, and for a run that ended before outcomes: unknown. */
  outcome?: RunOutcome | null;
  outcome_reason?: string | null;
  /** Its tokens weighed by model (ADR 0014 §1), and those of a model the table doesn't know; an older broker sends neither. */
  weighted?: number;
  unknown?: number;
}

export interface SessionRecord extends SessionSummary {
  imported: boolean;
  close: {
    need: "none" | "answer" | "casper";
    waits_on: string[];
    blockers: string[];
    majors: string[];
    minors_fixed: number;
    sent_back: string[];
    summary: string;
    handoff_path: string | null;
    handoff_text: string | null;
    commit: string | null;
    closed_by: string;
  } | null;
  /** Read from the log (§6): every status event tagged with the session, with the last status each task was left in. */
  tasks_moved: Array<{ task: string; status: ItemStatus }>;
  /** Summed from the session's runs, never declared. */
  tokens: TokenTotals;
  /** Its runs' tokens weighed by model (ADR 0014 §1), and those of a model the table doesn't know; an older broker sends neither. */
  weighted?: number;
  unknown?: number;
  runs: RunRecord[];
  /** CI and run-slot runs tied to it through its workers' pushes or slots (§10), oldest first. */
  ci_runs: CiRunRecord[];
}

/** A CI or run-slot run (§10). `usual_ms`: the median of the last 20 like it that passed, once there are three. */
export interface CiRunRecord {
  source: string;
  external_id: string;
  name: string;
  url: string | null;
  repo: string | null;
  branch: string | null;
  sha: string | null;
  laptop: string | null;
  status: "queued" | "running" | "passed" | "failed" | "cancelled";
  started_at: string | null;
  ended_at: string | null;
  worker: string | null;
  usual_ms: number | null;
}

export interface QuestionRecord {
  ref: string;
  kind: "question" | "action";
  text: string;
  context: string | null;
  asked_by: string;
  session: SessionRef | null;
  needed_before: { item: string } | { release: string } | { text: string } | null;
  options: Array<{ key: string; text: string; recommended: boolean }>;
  holds: string[];
  holds_sessions: SessionRef[];
  /** The releases it holds, and its asker's mark (ADR 0022 §4); an older broker sends neither. */
  holds_releases?: string[];
  urgent?: boolean;
  state: "open" | "answered" | "done" | "withdrawn";
  /** `through`: whom he spoke to, set with `via: "voice"` only (ADR 0023 §4). */
  answer: { key: string | null; words: string | null; by: string; at: string; via: "dashboard" | "conversation" | "voice"; through?: string } | null;
  created_at: string;
  /** The newest event on it that isn't a keep (ADR 0023 §3), 0 for one imported without any; an older broker sends none. */
  version?: number;
}

export interface BoardEvent {
  seq: number;
  at: string;
  actor: { kind: "owner" | "agent" | "ci" | "board"; who: string; role: string | null; worker: string | null; session: SessionRef | null };
  op: string;
  record: { table: string; ref: string | null };
  reason: string | null;
  undo_of: number | null;
  changes: Array<{ field: string; old: string | null; new: string | null }>;
}

export interface GrantRecord {
  project: string;
  agent: string;
  laptop: string;
  role: string;
  read: boolean;
  items: GrantItems;
  fields: GrantField[];
  sessions: boolean;
  questions: boolean;
  admin: boolean;
  /** Answers for Casper by voice (ADR 0023 §4); an older broker sends none. */
  answers?: boolean;
}

/** What a project's status page shows over a span (ADR 0005 §2): derived on read, never stored. */
export interface StatusRow {
  project: string;
  name: string;
  /** The lead's note (BOB-36): null until it ships, and when there is none. */
  note: { text: string; author: string; at: string; newer: { sessions: number; features: number; releases: number } } | null;
  /** waitsOf(p), oldest first: the very list the waits read returns. */
  waits: WaitRecord[];
  done: {
    /** Whole numbers, before any list is cut. */
    counts: { features: number; sessions: number; lands: number; releases: number };
    /** Moved to Done in the span and still Done, newest first. */
    features: Array<{ ref: string; title: string; type: ItemType; release: string | null; at: string }>;
    sessions: Array<{
      session: SessionRef;
      ended_at: string;
      need: "none" | "answer" | "casper";
      summary: string;
      closed_by: string;
      /** All the session's runs; `lost`: those of them that ended `lost`, whose tokens are unknown. */
      tokens: TokenTotals;
      lost: number;
      counts: { blockers: number; majors: number; sent_back: number };
    }>;
    releases: Array<{ ref: string; title: string; closed_at: string }>;
  };
  stuck: {
    runs: StatusStuckRun[];
    ci: StatusStuckCi[];
    idle_sessions: Array<{ session: SessionRef; since: string }>;
    idle_features: Array<{ ref: string; title: string; since: string }>;
    answered_holding: StatusAnsweredHolding[];
    /** Stuck and settled, both in the span, newest settled first; `entry` as its list shows it. */
    settled: Array<
      | { kind: "runs"; entry: StatusStuckRun; settled_at: string }
      | { kind: "ci"; entry: StatusStuckCi; settled_at: string }
      | { kind: "answered_holding"; entry: StatusAnsweredHolding; settled_at: string }
    >;
  };
  /** BOB-35's theme groups: null until it ships. */
  recurring: unknown | null;
  backlog: {
    /** Ready features with criteria, in next_ready's order. */
    ready: Array<{ ref: string; title: string; release: string | null; criteria: number }>;
    sessions_estimate: number | null;
    /** Features not Done, not archived, with no criteria. */
    no_criteria: Array<{ ref: string; title: string }>;
    triage: { count: number; oldest: { ref: string; at: string } | null };
    /** The current release (ADR 0014 §4), as the Overview's: its features not Done, and those Ready with criteria. */
    release: { ref: string; todo: number; ready: number } | null;
    thin: boolean;
  };
  usage: {
    /** Runs that ended in the span, lost ones left out. */
    tokens: TokenTotals;
    by_agent: Array<{ agent: string; role: string; tokens: TokenTotals; runs: number; lost: number }>;
    heavy: Array<{ session: SessionRef; tokens: TokenTotals; usual: TokenTotals }>;
    /** Runs that ended in the span with tokens unknown. */
    lost: number;
  };
  /** How many more each cut list had, by its path ("done.sessions"): only lists past 100. */
  more: Record<string, number>;
}

export interface StatusStuckRun {
  id: string;
  agent: string;
  role: string;
  session: SessionRef | null;
  outcome: "failed" | "stopped" | "lost";
  reason: string | null;
  ended_at: string;
  /** The laptop it ran on (`RunRecord.laptop`); absent from an older broker's. */
  laptop?: string;
}

export interface StatusStuckCi {
  source: string;
  name: string;
  branch: string | null;
  sha: string | null;
  url: string | null;
  worker: string | null;
  session: SessionRef | null;
  ended_at: string;
}

export interface StatusAnsweredHolding {
  ref: string;
  answered_at: string;
  feature: string | null;
}

/** One day of a project's usage (ADR 0014 §3, §3a): its runs' tokens spread over the days they ran, by wall time. */
export interface UsagePoint {
  raw: TokenTotals;
  /** Sonnet-equivalent tokens (§1), summed over kinds; `unknown` counted at ×1. */
  weighted: number;
  /** Raw tokens of a model the weight table doesn't know, the undeclared included. */
  unknown: number;
  /** Per model, by the table's id (`claude-opus-5-5`), else as declared, else `unknown`; the largest 10 by raw. */
  by_model: Array<{ model: string; raw: number; weighted: number }>;
  /** Main-thread model calls, spread as the tokens are. */
  calls: number;
  /** Per role, largest raw first. */
  by_role: Array<{ role: string; calls: number; raw: number; weighted: number }>;
  /** The day's top 3 by raw and the top 3 by weighted (≤ 6), largest raw first; `session` null is the day's work outside any session, as one entry. */
  top: Array<{ session: SessionRef | null; feature_title: string | null; raw: number; weighted: number }>;
}

export interface UsageSeries {
  project: string;
  name: string;
  /** One per day of the read's `days`, oldest first. */
  points: UsagePoint[];
  /** Runs ended in the span with outcome `lost`: their tokens are unknown, never counted as 0. */
  lost: number;
}

/** Context per call over calls 1..`calls`, evenly taken, first and last kept (`downsample`): `pts.length === calls` up to 2000. */
export interface CallLine {
  calls: number;
  pts: number[];
}

/** A day's context per call (ADR 0014 §3a), and the period's median, call by call, to compare it with. */
export interface UsageDay {
  project: string;
  day: string;
  /** The period, as the usage read gives it; `day` is in it. */
  days: string[];
  /**
   * Runs with calls in the day, by start, each with its share of the day: a run across midnight is split
   * by wall time. `first`: the run's own number of the day's first call (1 unless it began the day before).
   */
  runs: Array<{
    id: string;
    agent: string;
    role: string;
    session: SessionRef | null;
    model: string | null;
    started_at: string;
    ended_at: string;
    resumed: boolean;
    first: number;
    ctx: CallLine;
  }>;
  /** Medians over the period, call by call, while 3 or more reach the call; a line is empty when fewer reach call 1. */
  baseline: {
    /** Each day's Total, its runs in start order with their context summed as they go (the session card's "Whole session"); `days`: the days with calls; `calls`: the median day's calls. */
    total: { days: number; calls: number; p50: CallLine };
    /** Per role with calls in the day: its runs in the period, each whole from its own first call; `calls`: the role's median day's calls. */
    roles: Array<{ role: string; runs: number; calls: number; p25: CallLine; p50: CallLine; p75: CallLine }>;
  };
  /** Lost runs that day: no calls, no context. */
  lost: number;
}

/** A run as a project's page lists it (ADR 0014 §3): still going, `ended_at` is null and its tokens zero; its live ones are the laptop report's. */
export interface ProjectRun {
  id: string;
  agent: string;
  role: string;
  laptop: string;
  model: string | null;
  effort: string | null;
  started_at: string;
  ended_at: string | null;
  tokens: TokenTotals;
  weighted: number;
  calls: number;
  /** Null while it runs, and for a run from before outcomes: "ended". */
  outcome: RunOutcome | null;
  outcome_reason: string | null;
}

/** A session as a project's page lists it: its close counted, its runs by start. */
export interface ProjectSession {
  session: SessionRef;
  feature_title: string;
  started_at: string;
  ended_at: string | null;
  close: { need: "none" | "answer" | "casper"; summary: string; blockers: number; majors: number; sent_back: number } | null;
  tokens: TokenTotals;
  weighted: number;
  unknown: number;
  /** Its runs that ended `lost`: their tokens are unknown. */
  lost: number;
  runs: ProjectRun[];
}

/** A project's page (ADR 0014 §3, §3a, §4). Who runs now is the laptop reports'. */
export interface ProjectPage {
  project: ProjectRecord;
  release: CurrentRelease | null;
  /** Releases before it, not closed, with every feature Done: "R1 all done, waiting for your close". */
  done_unclosed: Array<{ ref: string; title: string }>;
  /** waitsOf(p): the list the waits read gives for it. */
  waits: WaitRecord[];
  /** As the Overview's row for it (ADR 0022 §1). */
  tracks?: FeatureTrack[];
  /** The status read's backlog health for it, by the same code. */
  backlog: StatusRow["backlog"];
  ci: CiWorkflow[];
  /** Its lands that ended in the last 24 hours, newest first, ≤ 50; an older broker sends none. */
  lands?: ProjectLand[];
  /** Open sessions and those ended in the span, newest activity first, ≤ 50. */
  sessions: ProjectSession[];
  /** Runs ended in the span outside any session (consults, ad-hoc work), newest first, ≤ 50. */
  other_runs: ProjectRun[];
  /** The usage read's series for it, over the same days. */
  usage: UsageSeries;
  /** How many more each cut list had, by its path ("sessions"), as StatusRow.more. */
  more: Record<string, number>;
}

/** A land of the last 24 hours (ADR 0022 §6): `laptop` is where it ran, `session` its agent's. */
export interface ProjectLand {
  agent: string;
  laptop: string;
  session: SessionRef | null;
  status: "passed" | "failed" | "cancelled";
  ended_at: string;
}

/**
 * A set-up's figures, or several set-ups' together (ADR 0022 §5). `runs`: its builder runs in the sessions
 * the reviews cover; `built`: their raw tokens, less what of them went into fixes; `fixes`: what fixing the
 * findings against it took, whoever fixed them, in `fix_sessions` build sessions. The share spent on fixes
 * is `fixes / (built + fixes)`. A session can fix several set-ups' findings, so `fix_sessions` don't add up.
 */
export interface EfficiencyCounts {
  runs: number;
  built: number;
  fixes: number;
  blockers: number;
  majors: number;
  sent_back: number;
  fix_sessions: number;
}

/** The efficiency read (ADR 0022 §5): the reviews closed since `since`, split four ways, each most tokens first. */
export interface Efficiency {
  since: string;
  reviews: number;
  /** All set-ups together: attributed findings only, so with `unattributed` they are all of them. */
  total: EfficiencyCounts;
  by_role: Array<EfficiencyCounts & { project: string; role: string }>;
  /** `model`: the one that used most of a run's tokens, else the declared one; null for none. */
  by_model: Array<EfficiencyCounts & { model: string | null }>;
  by_effort: Array<EfficiencyCounts & { effort: string | null }>;
  by_setup: Array<EfficiencyCounts & { project: string; role: string; model: string | null; effort: string | null }>;
  /** Findings no set-up could be told for, and what fixing them took. */
  unattributed: { blockers: number; majors: number; sent_back: number; fixes: number };
}

/** The weight table (§1) as the board weighs with it, so a page renders it and weighs a live run alike. */
export interface UsageWeights {
  read_at: string;
  rows: UsageWeight[];
}

// ---------- Results ----------

export interface BoardWritten {
  /** The record written, and the last event the write made. */
  ref: string | null;
  seq: number;
}

/** `note`: this rule no longer gives the right to answer by voice, but the agent still has it, through the rules it names. */
export type BoardRuleWritten = BoardWritten & { note?: string };

/**
 * Whom an answer's message went to (§7, ADR 0009 §5). `told`: every address it was sent to, the
 * project's supervisor included; empty when nobody was. `waiting`: those of them that weren't online
 * when it was sent. `supervisor`: the supervisor told, or null when none runs the project. The broker
 * sets all three; `waiting` and `supervisor` are absent when the board answers without it.
 */
export interface BoardTold {
  told: string[];
  waiting?: string[];
  supervisor?: string | null;
}

/**
 * What `answer_by_voice` answers (ADR 0023 §3). `recorded`: what was written, as it was written, and until when he may undo it.
 * Else nothing was: `question` is as it is now. A repeat under the same operation key gives the first result, a refusal's too,
 * with `repeated`; `stands` then says whether the answer is still the last word on the question. `id_reused`: the key was
 * sent before with something else.
 */
export type VoiceAnswerResult = BoardWritten &
  (
    | (BoardTold & { outcome: "recorded"; recorded: VoiceAnswer; undo_until: string; repeated: boolean; stands: boolean })
    | { outcome: "changed" | "already_answered" | "withdrawn" | "unknown_option"; question: QuestionRecord; repeated: boolean }
    | { outcome: "unknown_ref"; repeated: boolean }
    | { outcome: "id_reused" }
  );

/**
 * What `take_back_by_voice` answers (ADR 0023 §3). `taken_back`: the question is open again, and its `version` is what a new
 * answer needs. Else the board is as it was: `changed` is an open question, with no answer to take back. A repeat is as an
 * answer's; `stands` is false once the question was answered again.
 */
export type VoiceTakeBackResult = BoardWritten &
  (
    | (BoardTold & { outcome: "taken_back"; question: QuestionRecord; at: string; repeated: boolean; stands: boolean })
    | { outcome: "changed" | "already_answered" | "withdrawn"; question: QuestionRecord; repeated: boolean }
    | { outcome: "unknown_ref"; repeated: boolean }
    | { outcome: "id_reused" }
  );

/** An answer as `answer_by_voice` wrote it: `option` is the text of `key` as it read then, `by` the tools name. */
export interface VoiceAnswer {
  project: string;
  ref: string;
  kind: "question" | "action";
  key: string | null;
  option: string | null;
  words: string;
  at: string;
  via: "voice";
  through: string;
  by: string;
}

export interface BoardResults {
  projects: { projects: ProjectRecord[] };
  list: { releases?: ReleaseRecord[]; items?: ItemSummary[]; total: number; cursor: string | null };
  get: { item?: ItemRecord; release?: ReleaseRecord; session?: SessionRecord; question?: QuestionRecord; history?: BoardEvent[] };
  grants: { grants: GrantRecord[] };
  /** Oldest first; `answered` newest first, 50 at most. */
  waits: { waits: WaitRecord[]; answered: AnsweredRecord[] };
  overview: { projects: OverviewRow[] };
  /** `at`: the Board's now; `since`: the span's start as it used it. */
  status: { at: string; since: string; projects: StatusRow[] };
  /** `days`: the read's days, oldest first, `YYYY-MM-DD` in `tz`; `projects` by key. */
  usage: { weights: UsageWeights; tz: string; days: string[]; projects: UsageSeries[] };
  usage_day: UsageDay;
  efficiency: Efficiency;
  project: ProjectPage;
  /** `standard`: the sections as the supervisor read them; `now`: the Board's clock, which staleness is judged by (0015 §5). */
  library: { library: LibraryRecord | null; standard: typeof LIBRARY_STANDARD; now: string };
  /** The section's files at `commit`, in path order; a file over the limit has none. */
  library_page: { commit: string; files: Array<{ path: string; text: string }> };
  create_project: BoardWritten;
  create_release: BoardWritten;
  create: BoardWritten;
  update: BoardWritten;
  criteria: BoardWritten;
  slot: BoardWritten;
  promote: BoardWritten;
  archive: BoardWritten;
  restore: BoardWritten;
  order: BoardWritten;
  set_release: BoardWritten;
  order_releases: BoardWritten;
  close_release: BoardWritten;
  update_release: BoardWritten;
  reopen_release: BoardWritten;
  grant: BoardRuleWritten;
  revoke: BoardRuleWritten;
  capture: BoardWritten & { duplicate: boolean; dropped: string[] };
  close_session: BoardWritten & { tasks_moved: SessionRecord["tasks_moved"]; tokens: TokenTotals };
  plan_sessions: BoardWritten;
  ask: BoardWritten;
  /** `existing`: the key was asked before, and `ref` is that row's. */
  supervisor_ask: BoardWritten & { existing: boolean };
  edit_question: BoardWritten;
  record_answer: BoardWritten & BoardTold;
  answer_by_voice: VoiceAnswerResult;
  take_back_by_voice: VoiceTakeBackResult;
  answer_question: BoardWritten & BoardTold;
  mark_done: BoardWritten & BoardTold;
  undo: BoardWritten & BoardTold;
  session_join: BoardWritten & { created: boolean };
  run_start: BoardWritten & { unknown_tasks: string[] };
  run_remote: BoardWritten;
  run_end: BoardWritten;
  /** `fixed`: the bugs its fixes marked; `fixes_ignored`: refs that aren't an open bug of the project. */
  push: BoardWritten & { fixed: string[]; fixes_ignored: string[] };
  /** `released`: the bugs whose fixes it put in a release. */
  release_tag: BoardWritten & { released: string[] };
  keep: BoardWritten;
  withdraw: BoardWritten;
  /** `tied`: the worker whose push the run ran on, once known. */
  ci_run: BoardWritten & { tied: string | null };
  slot_run: BoardWritten;
  library_blob: BoardWritten & { stored: boolean };
  /** `missing`: blobs it named that the Board lacks; then nothing was kept. */
  library_sync: BoardWritten & { stored: boolean; missing: string[] };
}

export const BoardErrorCode = z.enum(["invalid", "conflict", "forbidden", "unavailable"]);
export type BoardErrorCode = z.infer<typeof BoardErrorCode>;

/** The reserved sender of the board's messages (§7): no laptop may take its laptop id. */
export const BOARD_SENDER = { name: "BobNet", laptop: "board" } as const;

/** Whether a message is the board's (§7): from its reserved laptop, which nobody else may hold, and which takes no reply. */
export function fromBoard(msg: { laptop: string }): boolean {
  return msg.laptop.toLowerCase() === BOARD_SENDER.laptop;
}

/** What `Board` answers the broker: the result, and what changed for the broker to push (§8). An answer's messages are notice rows the broker drains (ADR 0009 §1). */
export type BoardReply =
  | { ok: true; result: unknown; changed: { project: string; seq: number; refs: string[] } | null }
  | { ok: false; code: BoardErrorCode; message: string };
