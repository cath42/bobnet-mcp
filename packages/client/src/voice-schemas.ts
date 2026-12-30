import { ItemRef, ItemStatus, ProjectKey, QuestionRef, ReleaseRef, ReleaseStatus } from "@bobnet/protocol";
import { z } from "zod";

// What a voice agent's tools take and give (ADR 0023, architecture/bob365/tool-contract.md): the
// program answers with these, and `client/examples/voice-tools` has an example of each.

/** One result, as compact JSON in UTF-8. What isn't cut may pass it: see `fitsSize`. */
export const RESULT_MAX_BYTES = 8192;
/** `poe_replies`: a reply is never cut, so one alone may be larger. */
export const REPLIES_MAX_BYTES = 32768;

const text = z.string().min(1);
const count = z.number().int().nonnegative();
const time = z.iso.datetime();
/** Only there, and true, when something was cut. */
const cut = z.literal(true).optional();
const requestId = z.uuid();
const words = z.string().max(4000).regex(/\S/, "words are empty");

// ---------- Inputs ----------

// A project, a ref or a release that can't be one is answered with a status, which code can read; a refusal by the schema has none.
const project = z.string().describe("Project key, e.g. helix");
const oneOrAll = project.describe("Project key, e.g. helix; left out: all his projects").optional();

const inputs = {
  waiting: z.object({ project: oneOrAll, limit: z.number().int().min(1).max(10).default(5) }),
  question: z.object({ project, ref: z.string().describe("Q-412, or A-9 for an action") }),
  progress: z.object({ project: oneOrAll, release: z.string().describe("A release's ref, e.g. R4; only with project").optional() }),
  running: z.object({ project: oneOrAll }),
  recent: z.object({ project: oneOrAll, hours: z.number().int().min(1).max(168).default(24) }),
  record_answer: z.object({
    request_id: requestId.describe("A UUID, one for each answer; the same one to try again"),
    project,
    ref: z.string().describe("Q-412, or A-9 for an action"),
    // Exactly one of these two. The program judges that: a refusal by the schema has no status.
    version: z.string().describe("From the read that he answers; left out with replaces").optional(),
    replaces: requestId.describe("The request_id of the answer that this one corrects, instead of version").optional(),
    option: z.string().min(1).describe("The option's key; never for an action").optional(),
    words: words.describe("His words as transcribed"),
  }),
  take_back_answer: z.object({
    request_id: requestId.describe("A UUID, one for each take-back; the same one to try again"),
    project,
    ref: z.string().describe("Q-412, or A-9 for an action"),
    takes_back: requestId.describe("The request_id of the answer that he takes back"),
    words: words.describe("His words as transcribed"),
  }),
  ask_poe: z.object({
    request_id: requestId.describe("A UUID, one for each request; the same one to try again"),
    words: words.describe("His words as transcribed"),
    project: z.string().max(60).regex(/\S/, "project is empty").describe("The project as understood, key or name: a label for poe").optional(),
    follows: requestId.describe("The request_id of an earlier request that this one belongs to").optional(),
  }),
  poe_replies: z.object({ told: z.array(z.string()).max(50).describe("The ids of replies he was told: they leave the list").optional() }),
};

// ---------- Results ----------

const Option = z.strictObject({ key: text, text, recommended: z.boolean() });

/** An open question or action in a list: its text at most 300 characters, an option's 120. */
const Waiting = z.strictObject({
  project: ProjectKey,
  project_name: text,
  ref: QuestionRef,
  kind: z.enum(["question", "action"]),
  version: text,
  text: text.max(300),
  text_cut: cut,
  options: z.array(Option.extend({ text: text.max(120) })),
  asked_by: text,
  asked_at: time,
  age: text,
  holds: z.array(text),
  holds_work: z.boolean(),
  urgent: z.boolean(),
});

const Answer = z.strictObject({
  option: text.nullable(),
  option_text: text.nullable(),
  words: text.nullable(),
  at: time,
  via: z.enum(["voice", "dashboard", "conversation"]),
  /** Whom he spoke to; null unless by voice. */
  through: text.nullable(),
  /** Until when he may undo it; null when he can't. */
  undo_until: time.nullable(),
});

/** One question or action whole. `text` and the options are never cut. */
const Question = z.strictObject({
  project: ProjectKey,
  project_name: text,
  ref: QuestionRef,
  kind: z.enum(["question", "action"]),
  version: text,
  state: z.enum(["open", "answered", "done", "withdrawn"]),
  text: text.max(4000),
  context: text.max(3000).nullable(),
  context_cut: cut,
  options: z.array(Option),
  asked_by: text,
  asked_at: time,
  age: text,
  holds: z.array(text),
  holds_work: z.boolean(),
  urgent: z.boolean(),
  answer: Answer.nullable(),
});

const ReleaseCounts = z.strictObject({ ref: ReleaseRef, title: text, features_done: count, features_total: count });
const FeatureCounts = z.strictObject({ ref: ItemRef, title: text, tasks_done: count, tasks_total: count });

const Progress = z.strictObject({
  project: ProjectKey,
  name: text,
  /** The current one, also when another was asked for: that one is among `releases`. */
  release: ReleaseCounts.nullable(),
  /** `step`: its open session, "build 2"; null between two. */
  open: z.array(FeatureCounts.extend({ step: text.nullable() })).max(3),
  next: z.strictObject({ ref: ItemRef, title: text }).nullable(),
  waiting: count,
  // These four only when one project was asked for.
  features: z.array(FeatureCounts.extend({ state: ItemStatus })).max(12).optional(),
  features_more: count.optional(),
  releases: z.array(ReleaseCounts.extend({ state: ReleaseStatus })).max(6).optional(),
  releases_more: count.optional(),
});

/** `on`, `on_title` and `step` are null for work outside a session. */
const Running = z.strictObject({
  project: ProjectKey,
  agent: text,
  role: text,
  laptop: text,
  on: ItemRef.nullable(),
  on_title: text.nullable(),
  step: text.nullable(),
  since: time,
  age: text,
});

const Recent = z.strictObject({
  project: ProjectKey,
  name: text,
  features_done: z.array(z.strictObject({ ref: ItemRef, title: text, at: time })).max(3),
  sessions_closed: z.array(z.strictObject({ on: ItemRef, step: text, summary: text.max(160), at: time })).max(3),
  releases_closed: z.array(z.strictObject({ ref: ReleaseRef, title: text, at: time })).max(3),
  lands: count,
  stuck: z.array(z.strictObject({ what: text, who: text.nullable(), on: ItemRef.nullable(), at: time })).max(3),
  more: count,
});

/** What was recorded, whole, for the caller to tell him from. */
const Recorded = z.strictObject({
  project: ProjectKey,
  ref: QuestionRef,
  kind: z.enum(["question", "action"]),
  option: text.nullable(),
  option_text: text.nullable(),
  words: text.max(4000),
  at: time,
  via: z.literal("voice"),
  through: text,
  by: text,
});

/** `text` is never cut: at most a message's 16,384 characters. */
const Reply = z.strictObject({ id: text, request_id: requestId, at: time, age: text, text: text.max(16384) });

/** A result with nothing but its sentence. */
const bare = <const S extends string>(status: S) => z.strictObject({ status: z.literal(status), message: text });
const refusedWith = <const S extends string>(status: S) => bare(status).extend({ item: Question });
const ok = z.literal("ok");

const NoRight = bare("no_right");
const Unreachable = bare("unreachable").extend({ reason: z.enum(["offline", "name_taken", "settings"]) });
const NotSupported = bare("not_supported");
const Failed = bare("failed");
const UnknownProject = bare("unknown_project").extend({ projects: z.array(z.strictObject({ key: ProjectKey, name: text })) });

/** Each tool's results, one strict object for each status it can give. */
const results = {
  waiting: z.discriminatedUnion("status", [
    z.strictObject({ status: ok, total: count, items: z.array(Waiting).max(10), more: count, elsewhere: count }),
    UnknownProject,
    NoRight,
    Unreachable,
    NotSupported,
    Failed,
  ]),
  question: z.discriminatedUnion("status", [
    z.strictObject({ status: ok, item: Question }),
    bare("unknown_ref"),
    UnknownProject,
    NoRight,
    Unreachable,
    NotSupported,
    Failed,
  ]),
  progress: z.discriminatedUnion("status", [
    z.strictObject({ status: ok, projects: z.array(Progress), more: count }),
    bare("unknown_ref"),
    UnknownProject,
    NoRight,
    Unreachable,
    NotSupported,
    Failed,
  ]),
  running: z.discriminatedUnion("status", [
    z.strictObject({ status: ok, total: count, items: z.array(Running).max(10), more: count }),
    UnknownProject,
    NoRight,
    Unreachable,
    NotSupported,
    Failed,
  ]),
  recent: z.discriminatedUnion("status", [
    z.strictObject({ status: ok, since: time, projects: z.array(Recent), quiet: z.array(ProjectKey) }),
    UnknownProject,
    NoRight,
    Unreachable,
    NotSupported,
    Failed,
  ]),
  record_answer: z.discriminatedUnion("status", [
    z.strictObject({ status: z.literal("recorded"), recorded: Recorded, undo_until: time, repeated: z.boolean(), stands: z.boolean() }),
    refusedWith("changed"),
    refusedWith("already_answered"),
    refusedWith("withdrawn"),
    refusedWith("unknown_option"),
    bare("unknown_ref"),
    bare("id_reused"),
    UnknownProject,
    NoRight,
    Unreachable,
    NotSupported,
    Failed,
  ]),
  take_back_answer: z.discriminatedUnion("status", [
    /** `item` is open again; its `version` is what a new answer needs. */
    z.strictObject({ status: z.literal("taken_back"), at: time, item: Question, repeated: z.boolean(), stands: z.boolean() }),
    refusedWith("changed"),
    refusedWith("already_answered"),
    refusedWith("withdrawn"),
    bare("unknown_ref"),
    bare("id_reused"),
    UnknownProject,
    NoRight,
    Unreachable,
    NotSupported,
    Failed,
  ]),
  ask_poe: z.discriminatedUnion("status", [
    z.strictObject({ status: z.literal("sent"), request_id: requestId, message_id: text, at: time, poe_connected: z.boolean(), repeated: z.boolean() }),
    bare("unknown_request"),
    bare("looks_secret"),
    bare("id_reused"),
    NoRight,
    Unreachable,
    NotSupported,
    Failed,
  ]),
  poe_replies: z.discriminatedUnion("status", [
    z.strictObject({ status: ok, replies: z.array(Reply).max(10), more: count }),
    NoRight,
    Unreachable,
    NotSupported,
    Failed,
  ]),
};

export type VoiceToolName = keyof typeof results;
export type VoiceInput<T extends VoiceToolName> = z.output<(typeof inputs)[T]>;
export type VoiceResult<T extends VoiceToolName> = z.output<(typeof results)[T]>;
export type VoiceStatus = VoiceResult<VoiceToolName>["status"];

/**
 * A tool's results as the one object that MCP lists: the SDK leaves out a schema that isn't an object, and its client
 * checks refusals against it too. `status` is an enum and every other field is optional; its types are the strict ones'.
 */
function listed(result: z.ZodDiscriminatedUnion<readonly z.ZodObject[]>): z.ZodObject {
  const statuses: string[] = [];
  const fields = new Map<string, Set<z.ZodType>>();
  for (const { shape } of result.options) {
    for (const [name, field] of Object.entries(shape) as Array<[string, z.ZodType]>) {
      if (name === "status") statuses.push((field as z.ZodLiteral<string>).value);
      else fields.set(name, (fields.get(name) ?? new Set()).add(field));
    }
  }
  // `projects` is the one name with two shapes: the rows of `progress` and `recent`, and the readable ones of `unknown_project`.
  const either = (types: Set<z.ZodType>) => (types.size === 1 ? [...types][0]! : z.union([...types])).optional();
  return z.strictObject({ status: z.enum(statuses), ...Object.fromEntries([...fields].map(([name, types]) => [name, either(types)])) });
}

/** `input` and `output` are what the server lists; `result` is what the program checks before it answers. */
export const VOICE_SCHEMAS = {
  waiting: { input: inputs.waiting, output: listed(results.waiting), result: results.waiting },
  question: { input: inputs.question, output: listed(results.question), result: results.question },
  progress: { input: inputs.progress, output: listed(results.progress), result: results.progress },
  running: { input: inputs.running, output: listed(results.running), result: results.running },
  recent: { input: inputs.recent, output: listed(results.recent), result: results.recent },
  record_answer: { input: inputs.record_answer, output: listed(results.record_answer), result: results.record_answer },
  take_back_answer: { input: inputs.take_back_answer, output: listed(results.take_back_answer), result: results.take_back_answer },
  ask_poe: { input: inputs.ask_poe, output: listed(results.ask_poe), result: results.ask_poe },
  poe_replies: { input: inputs.poe_replies, output: listed(results.poe_replies), result: results.poe_replies },
};

/** A result's `isError`: true for everything but what was asked for. */
export const isErrorStatus = (status: VoiceStatus): boolean => status !== "ok" && status !== "recorded" && status !== "taken_back" && status !== "sent";

export const resultBytes = (result: unknown): number => Buffer.byteLength(JSON.stringify(result), "utf8");

/**
 * Whether a result is as small as the contract says. Larger only for what is never cut: a question's text and options
 * once its context is down to nothing or "…", what was recorded, and one reply alone.
 */
export function fitsSize(result: VoiceResult<VoiceToolName>): boolean {
  if ("replies" in result) return result.replies.length <= 1 || resultBytes(result) <= REPLIES_MAX_BYTES;
  if (resultBytes(result) <= RESULT_MAX_BYTES || "recorded" in result) return true;
  return "item" in result && (result.item.context === null || result.item.context === "…");
}
