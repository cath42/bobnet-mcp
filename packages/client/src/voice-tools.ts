import { type BoardResults, ProjectKey, type ProjectRecord, type QuestionRecord, QuestionRef, ReleaseRef, type ToolsAskFrame, type ToolsAskResult } from "@bobnet/protocol";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { z } from "zod";
import { BrokerError } from "./connection.ts";
import type { Logger } from "./log.ts";
import type { WaitingReply } from "./replies.ts";
import { ageOf, asks, type BoardOpFn, cut, pressing, progressResult, type QuestionItem, questionItem, recentResult, runningResult, shortName, waitingResult } from "./voice-reads.ts";
import { fitsSize, isErrorStatus, REPLIES_MAX_BYTES, RESULT_MAX_BYTES, resultBytes, VOICE_SCHEMAS, type VoiceInput, type VoiceResult, type VoiceToolName } from "./voice-schemas.ts";

// The tools a voice agent's program serves (ADR 0023 §3 and §9, architecture/bob365/tool-contract.md). They need only the
// functions of `VoiceDeps`, which throw `AwayError` when they can't, so another host than tools.ts can serve them too.

/** A call answers within 8 s, whatever the connection does; this leaves the answer itself its time. */
export const ANSWER_WITHIN_MS = 7_500;

/** Why no operation can be made now. `offline` also stands for a broker that doesn't answer in time. */
export type Away = "offline" | "name_taken" | "settings" | "not_supported";

/** Thrown by an operation that can't be made. */
export class AwayError extends Error {
  readonly away: Away;

  constructor(away: Away) {
    super(away);
    this.away = away;
  }
}

/** A request to poe, as the broker takes it: whom it goes to is the broker's to know. */
export type AskPoe = Pick<z.infer<typeof ToolsAskFrame>, "id" | "words" | "project" | "follows">;

export interface VoiceDeps {
  /** The agent the tools are for, as it is shown: "Guppy". */
  agent: string;
  /** The name they run under: "guppy-tools". */
  name: string;
  /** One board operation as that name. A write's `key` is its caller's own, for a repeat. */
  op: BoardOpFn;
  ask: (request: AskPoe) => Promise<ToolsAskResult>;
  /** poe's replies that wait, oldest first, after those in `told` have left. From memory: it returns at once. */
  replies: (told: readonly string[]) => WaitingReply[];
  log: Logger;
}

/** A result that ends a call early, from any depth of it. */
class Refused extends Error {
  readonly result: unknown;

  constructor(result: unknown) {
    super("refused");
    this.result = result;
  }
}

interface Tool<T extends VoiceToolName> {
  description: string;
  annotations: { readOnlyHint: boolean; destructiveHint?: boolean; idempotentHint?: boolean; openWorldHint: false };
  run(deps: VoiceDeps, input: VoiceInput<T>): Promise<VoiceResult<T>>;
}

const READ = { readOnlyHint: true, openWorldHint: false } as const;
/** `poe_replies` gives at most so many a call. */
const REPLIES_MAX = 10;
/** Answers since then tell until when each can be undone: a day, and what the clocks may differ. */
const UNDO_LOOKBACK_MS = 25 * 3600_000;

// ---------- Projects ----------

/** What a caller wrote as a project or a ref, in a sentence: never more than a name's length of it. */
const quoted = (said: string): string => `"${cut(said.trim(), 60)}"`;

const unknownProject = (deps: VoiceDeps, said: string, known: ProjectRecord[]) => {
  const result = { status: "unknown_project" as const, message: `No project ${quoted(said)} that ${deps.agent} may read.`, projects: known.map((p) => ({ key: p.key, name: shortName(p) })) };
  while (resultBytes(result) > RESULT_MAX_BYTES) result.projects.pop();
  return result;
};

const mayRead = async (deps: VoiceDeps): Promise<ProjectRecord[]> => {
  const { projects } = await deps.op({ op: "projects" });
  if (projects.length === 0) throw new Refused({ status: "no_right", message: `${deps.agent} may not read any project.` });
  return projects;
};

/**
 * The projects that may be read, the one asked for among them, and `read` of it, at the same time. An unknown project
 * and one that may not be read end the same way (ADR 0023 §3): which of the two isn't said.
 */
async function reading<R>(deps: VoiceDeps, said: string | undefined, read: (key: string | undefined) => Promise<R>): Promise<{ known: ProjectRecord[]; project: ProjectRecord | undefined; got: R }> {
  const key = said?.trim().toLowerCase();
  const valid = key === undefined || ProjectKey.safeParse(key).success;
  const [projects, got] = await Promise.allSettled([mayRead(deps), valid ? read(key) : Promise.reject(new Error("no such key"))]);
  if (projects.status === "rejected") throw projects.reason;
  const project = projects.value.find((p) => p.key === key);
  if (said !== undefined && !project) throw new Refused(unknownProject(deps, said, projects.value));
  if (got.status === "rejected") throw got.reason;
  return { known: projects.value, project, got: got.value };
}

const allWaits = (deps: VoiceDeps, project?: string, sinceMs = 0) => deps.op({ op: "waits", ...(project ? { project } : {}), since: new Date(Date.now() - sinceMs).toISOString() });
const names = (known: ProjectRecord[]) => new Map(known.map((p) => [p.key, p.name]));
/** What only a broker as new as these tools sends. */
const needs = (there: boolean) => {
  if (!there) throw new AwayError("not_supported");
};

// ---------- The tools ----------

const unknownRef = (p: ProjectRecord, what: string) => ({ status: "unknown_ref" as const, message: `${shortName(p)} has no ${what}.` });

/** The question as it is now, and what the board says of it elsewhere; null when there is none by that ref. */
async function questionNow(deps: VoiceDeps, project: string, ref: string) {
  const none = (err: unknown) => {
    if (err instanceof BrokerError && err.code === "invalid") return null;
    throw err;
  };
  const [question, waits] = await Promise.all([deps.op({ op: "get", project, ref }).then((r) => r.question ?? null, none), allWaits(deps, project, UNDO_LOOKBACK_MS)]);
  if (question) needs(question.version !== undefined);
  return { question, waits };
}

const HOW = { voice: "by voice", dashboard: "on the dashboard", conversation: "in a conversation" } as const;

type NotWritten = "changed" | "already_answered" | "withdrawn" | "unknown_option";

/** Why an answer wasn't recorded, or taken back, and the question as it is now. */
function refusedAnswer<S extends NotWritten>(status: S, item: QuestionItem, input: { version?: string | undefined; option?: string | undefined; takes_back?: string }) {
  const done = item.kind === "action" ? "marked done" : "answered";
  const answer = item.answer;
  const message = {
    changed: input.version === undefined ? `${item.ref} is open: there is no answer to ${input.takes_back === undefined ? "replace" : "take back"}.` : `${item.ref} has changed since version ${cut(input.version, 20)}.`,
    already_answered: `${item.ref} was ${done} already${answer ? `, ${HOW[answer.via]}` : ""}${answer?.through ? `, through ${answer.through}` : ""}.`,
    withdrawn: `${item.ref} was withdrawn.`,
    unknown_option: item.kind === "action" ? `${item.ref} is an action: it has no options.` : `${item.ref} has no option ${cut((input.option ?? "").trim(), 20) || "without a key"}.`,
  }[status];
  return { status, message, item };
}

/** What the two writes on a question share: its project and ref as the board knows them, and how each says why nothing was written. */
function questionWrite(deps: VoiceDeps, input: { project: string; ref: string; version?: string | undefined; option?: string | undefined; takes_back?: string }, may: string) {
  const key = input.project.trim().toLowerCase();
  const ref = input.ref.trim().toUpperCase();
  const project = async () => {
    const known = await mayRead(deps);
    const p = known.find((k) => k.key === key);
    if (!p) throw new Refused(unknownProject(deps, input.project, known));
    return p;
  };
  return {
    key,
    ref,
    project,
    /** What can't be a ref is one that isn't there: the board would refuse the call itself. */
    noRef: async () => (ProjectKey.safeParse(key).success && QuestionRef.safeParse(ref).success ? null : unknownRef(await project(), cut(ref, 20) || "question without a ref")),
    refused: async <S extends NotWritten>(status: S, question?: QuestionRecord) => {
      const [p, now] = await Promise.all([project(), questionNow(deps, key, ref)]);
      return refusedAnswer(status, questionItem(question ?? now.question!, p, now.waits, Date.now()), input);
    },
    /** The board's own refusal: a project that isn't known, or no right. Anything else is thrown on. */
    noRight: async (err: unknown) => {
      if (!(err instanceof BrokerError) || (err.code !== "forbidden" && err.code !== "invalid")) throw err;
      const p = await project();
      if (err.code === "invalid") throw err;
      return { status: "no_right" as const, message: `${deps.agent} may read ${shortName(p)} but not ${may} on it.` };
    },
  };
}

const TOOLS: { [T in VoiceToolName]: Tool<T> } = {
  waiting: {
    description:
      "What is waiting for Casper: open questions he should answer and actions only he can do, on all his projects or one. Most pressing first. " +
      "Use it for \"what's waiting for me?\" or \"does Helix need anything?\". It doesn't include permission requests from agents; those are on his dashboard.",
    annotations: READ,
    async run(deps, input) {
      const { known, got } = await reading(deps, input.project, (key) => allWaits(deps, key));
      const all = pressing(asks(got.waits));
      // A wait has only the recommended option, so what is shown is read whole.
      const read = await Promise.all(
        all.slice(0, input.limit).map(async (wait) => ({ wait, question: (await deps.op({ op: "get", project: wait.project, ref: wait.ref })).question! })),
      );
      needs(read.every((r) => r.question.version !== undefined));
      // Answered in between: it waits no more.
      const shown = read.filter((r) => r.question.state === "open");
      return waitingResult(got.waits, all.length - (read.length - shown.length), shown, names(known), Date.now());
    },
  },

  question: {
    description:
      "One question or action in full, by project and ref: its text, background, options, and what it holds up. If it was answered, what the answer was, when, and how. " +
      "Use it before he answers, and when he asks for more about one item.",
    annotations: READ,
    async run(deps, input) {
      const ref = input.ref.trim().toUpperCase();
      const { project, got } = await reading(deps, input.project, async (key) => (QuestionRef.safeParse(ref).success ? questionNow(deps, key!, ref) : null));
      if (!got?.question) return unknownRef(project!, cut(ref, 20) || "question without a ref");
      return { status: "ok", item: questionItem(got.question, project!, got.waits, Date.now()) };
    },
  },

  progress: {
    description:
      "How his projects stand: the current release of each, how much of it is done, and what is being worked on. With a project, also the features of its current release, " +
      "or of the release he names. Use it for \"how is Helix doing?\" or \"what's left in release 4?\".",
    annotations: READ,
    async run(deps, input) {
      const release = input.release?.trim().toUpperCase();
      if (release !== undefined && input.project === undefined) return { status: "failed", message: "A release needs its project: another one may have the same." };
      const { project, got } = await reading(deps, input.project, async (key) => {
        const [overview, waits, releases] = await Promise.all([deps.op({ op: "overview", ...(key ? { project: key } : {}) }), allWaits(deps, key), key ? everyPage(deps, { project: key, of: "releases" }) : null]);
        return { rows: overview.projects, waits: waits.waits, releases: releases?.releases ?? [] };
      });
      if (!project) return progressResult(got.rows, got.waits);
      if (release !== undefined && !got.releases.some((r) => r.ref === release)) return unknownRef(project, `release ${cut(release, 20) || "without a ref"}`);
      const named = release ?? got.rows[0]?.release?.ref ?? null;
      const features = named === null ? [] : (await everyPage(deps, { project: project.key, of: "features", release: ReleaseRef.parse(named) })).items;
      return progressResult(got.rows, got.waits, { named, features, releases: got.releases });
    },
  },

  running: {
    description: "Which agents are working right now, on what, and since when, on all his projects or one.",
    annotations: READ,
    async run(deps, input) {
      const { got } = await reading(deps, input.project, (key) => deps.op({ op: "overview", ...(key ? { project: key } : {}) }));
      needs(got.projects.every((r) => r.running !== undefined));
      return runningResult(got.projects, Date.now());
    },
  },

  recent: {
    description:
      "What happened lately: features finished, work sessions closed, releases closed, and what went wrong and is still open. " +
      "Use it for \"what happened today?\" or \"anything new on Helix?\".",
    annotations: READ,
    async run(deps, input) {
      const since = new Date(Date.now() - input.hours * 3600_000).toISOString();
      const { got } = await reading(deps, input.project, (key) => deps.op({ op: "status", ...(key ? { project: key } : {}), since }));
      return recentResult(got);
    },
  },

  record_answer: {
    description:
      "Records Casper's own answer to one question, or that he did one action, on the board. Agents act on it at once. " +
      "Call it only when it is clear which question he answers and what his answer is; if it isn't, ask him first. When he corrects an answer " +
      "recorded here in the last 24 hours, name that one in replaces. Then tell him from the result what was recorded.",
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
    async run(deps, input) {
      if ((input.version === undefined) === (input.replaces === undefined)) return { status: "failed", message: "An answer needs either version or replaces, and not both; nothing was recorded." };
      const { key, ref, project, noRef, refused, noRight } = questionWrite(deps, input, "record answers");
      const option = input.option?.trim();
      const none = await noRef();
      if (none) return none;
      const version = input.version === undefined ? undefined : /^(0|[1-9]\d{0,14})$/.test(input.version) ? Number(input.version) : Number.MAX_SAFE_INTEGER;
      // Nor is an option's key that can't be one sent.
      if (option !== undefined && (option === "" || option.length > 20)) {
        await project();
        const { question } = await questionNow(deps, key, ref);
        if (!question) return unknownRef(await project(), ref);
        const { state } = question;
        if (state === "withdrawn") return refused("withdrawn", question);
        if (version === undefined) return refused(state === "open" ? "changed" : "unknown_option", question);
        return refused(state !== "open" ? "already_answered" : question.version !== version ? "changed" : "unknown_option", question);
      }
      let r: BoardResults["answer_by_voice"];
      try {
        // A UUID is the same in capitals; the board's key wouldn't be.
        const on = version === undefined ? { replaces: input.replaces!.toLowerCase() } : { version };
        r = await deps.op({ op: "answer_by_voice", project: key, ref, ...(option === undefined ? {} : { key: option }), words: input.words, ...on }, input.request_id.toLowerCase());
      } catch (err) {
        return noRight(err);
      }
      switch (r.outcome) {
        case "recorded": {
          const { key: chosen, option: text, ...what } = r.recorded;
          return { status: "recorded", recorded: { ...what, option: chosen, option_text: text }, undo_until: r.undo_until, repeated: r.repeated, stands: r.stands };
        }
        case "id_reused":
          return { status: "id_reused", message: "This request_id was used for something else; nothing was recorded now." };
        case "unknown_ref":
          return unknownRef(await project(), ref);
        default:
          return refused(r.outcome, r.question);
      }
    },
  },

  take_back_answer: {
    description:
      "Takes back Casper's own answer to one question, or his word that he did one action, when it was recorded here in the last 24 hours. The question is " +
      "open again, and whoever was told hears that it is withdrawn. Call it only when he says that this answer shouldn't stand. If he gives another " +
      "answer to the same question instead, that is record_answer with replaces. Then tell him from the result whether it was taken back.",
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
    async run(deps, input) {
      const { key, ref, project, noRef, refused, noRight } = questionWrite(deps, input, "take back answers");
      const none = await noRef();
      if (none) return none;
      let r: BoardResults["take_back_by_voice"];
      try {
        r = await deps.op({ op: "take_back_by_voice", project: key, ref, takes_back: input.takes_back.toLowerCase(), words: input.words }, input.request_id.toLowerCase());
      } catch (err) {
        return noRight(err);
      }
      switch (r.outcome) {
        case "taken_back": {
          const [p, now] = await Promise.all([project(), allWaits(deps, key, UNDO_LOOKBACK_MS)]);
          return { status: "taken_back", at: r.at, item: questionItem(r.question, p, now, Date.now()), repeated: r.repeated, stands: r.stands };
        }
        case "id_reused":
          return { status: "id_reused", message: "This request_id was used for something else; nothing was taken back now." };
        case "unknown_ref":
          return unknownRef(await project(), ref);
        default:
          return refused(r.outcome, r.question);
      }
    },
  },

  ask_poe: {
    description:
      "Sends Casper's own words to poe, the agent that looks after all his projects, and returns at once; poe's reply comes later. Only for a question " +
      "or request about his projects that no other tool fits. First try waiting, question, progress, running and recent. An answer to an open " +
      "question or a finished action is never for poe: that is record_answer. Not for small talk, nor for anything outside his projects. Call it " +
      "only when it is clear what he wants asked; if it isn't, ask him first. Then tell him from the result whether it was sent.",
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
    async run(deps, input) {
      const { request_id, words, project, follows } = input;
      let r: ToolsAskResult;
      try {
        // A UUID is the same in capitals; the broker's id wouldn't be.
        r = await deps.ask({ id: request_id.toLowerCase(), words, ...(project === undefined ? {} : { project }), ...(follows === undefined ? {} : { follows: follows.toLowerCase() }) });
      } catch (err) {
        if (err instanceof BrokerError && err.code === "forbidden") return { status: "no_right", message: `${deps.agent} may not ask poe.` };
        throw err;
      }
      switch (r.outcome) {
        case "sent":
          return { status: "sent", request_id, message_id: r.id, at: r.at, poe_connected: r.poe_connected, repeated: r.repeated };
        case "id_reused":
          return { status: "id_reused", message: "This request_id was used for something else; nothing was sent now." };
        case "unknown_request":
          return { status: "unknown_request", message: `BobNet has no request ${follows} for this one to follow; nothing was sent.` };
        case "looks_secret":
          return { status: "looks_secret", message: "The words look like a password or a key, which BobNet never stores; nothing was sent." };
      }
    },
  },

  poe_replies: {
    description: "poe's replies to Casper's requests that he hasn't been told yet, oldest first. For Guppy's code, which also says here which ones he was told.",
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    async run(deps, input) {
      return repliesResult(deps.replies(input.told ?? []), Date.now());
    },
  },
};

/** As many of the oldest as fit, each whole, and at least one, which alone may be larger. */
export function repliesResult(waiting: WaitingReply[], now: number): Extract<VoiceResult<"poe_replies">, { status: "ok" }> {
  const replies = waiting.slice(0, REPLIES_MAX).map((r) => ({ id: r.id, request_id: r.request_id, at: r.at, age: ageOf(r.at, now), text: r.text }));
  const result = () => ({ status: "ok" as const, replies, more: waiting.length - replies.length });
  while (replies.length > 1 && resultBytes(result()) > REPLIES_MAX_BYTES) replies.pop();
  return result();
}

/** A list with all its pages: a project's releases, or a release's features. */
async function everyPage(deps: VoiceDeps, list: { project: string; of: "releases" } | { project: string; of: "features"; release: string }) {
  const all = { releases: [] as NonNullable<BoardResults["list"]["releases"]>, items: [] as NonNullable<BoardResults["list"]["items"]> };
  let cursor: string | null = null;
  do {
    const page: BoardResults["list"] = await deps.op({ op: "list", ...list, ...(cursor ? { cursor } : {}) });
    all.releases.push(...(page.releases ?? []));
    all.items.push(...(page.items ?? []));
    cursor = page.cursor;
  } while (cursor);
  return all;
}

// ---------- One call ----------

/** What an `unreachable` write may have done all the same: its answer was lost, also when the name was taken before it was sent again. */
const MAYBE: Partial<Record<VoiceToolName, string>> = {
  record_answer: " The answer may have been recorded: call again with the same request_id.",
  take_back_answer: " The answer may have been taken back: call again with the same request_id.",
  ask_poe: " The request may have been sent: call again with the same request_id.",
};
/** Failures after which a call may be made again as it is; what it wrote is then known by its id. */
const AGAIN: readonly string[] = ["disconnected", "timeout", "unavailable", "internal"];

function awayResult(deps: VoiceDeps, tool: VoiceToolName, away: Away) {
  if (away === "not_supported") return { status: "not_supported", message: "BobNet's broker is older than these tools." };
  const message = {
    offline: tool === "poe_replies" ? "The program isn't connected to BobNet now." : `BobNet didn't answer in 8 s.${MAYBE[tool] ?? ""}`,
    name_taken: `Another program is on BobNet as ${deps.name}; after a lost network this can last 90 s.${MAYBE[tool] ?? ""}`,
    // It was never connected, so nothing was sent.
    settings: "BobNet's settings on this Mac can't be read; start the program again once they can.",
  }[away];
  return { status: "unreachable", reason: away, message };
}

function failure(deps: VoiceDeps, tool: VoiceToolName, err: unknown): unknown {
  if (err instanceof Refused) return err.result;
  if (err instanceof AwayError) return awayResult(deps, tool, err.away);
  if (err instanceof BrokerError) {
    if (AGAIN.includes(err.code)) return awayResult(deps, tool, "offline");
    if (err.code === "unsupported") return awayResult(deps, tool, "not_supported");
    // Its text may quote what was sent, so only its code is told.
    deps.log.warn("the broker refused", { tool, code: err.code });
    return { status: "failed", message: `BobNet refused this (${err.code}).` };
  }
  deps.log.error("a tool failed", { tool, err: err instanceof Error ? err.name : typeof err });
  return { status: "failed", message: "BobNet gave an answer that this program can't read." };
}

/** One call: a result of the contract within 8 s, whatever happens. */
export async function callVoiceTool<T extends VoiceToolName>(deps: VoiceDeps, tool: T, input: VoiceInput<T>, withinMs = ANSWER_WITHIN_MS): Promise<VoiceResult<T>> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new AwayError("offline")), withinMs);
  });
  const started = performance.now();
  const answer = await Promise.race([TOOLS[tool].run(deps, input), late]).catch((err: unknown) => failure(deps, tool, err)).finally(() => clearTimeout(timer));
  const checked = VOICE_SCHEMAS[tool].result.safeParse(answer);
  if (!checked.success) deps.log.error("a result doesn't fit its schema", { tool, at: checked.error.issues.slice(0, 5).map((i) => i.path.join(".")) });
  const result = (checked.success ? checked.data : failure(deps, tool, null)) as VoiceResult<T>;
  if (!fitsSize(result)) deps.log.warn("a result is larger than its limit", { tool, bytes: resultBytes(result) });
  // Asked every few seconds: what comes and what was told is logged where it happens.
  if (tool !== "poe_replies") deps.log.info("call", { tool, status: result.status, ms: Math.round(performance.now() - started) });
  return result;
}

/** Lists the tools on `server`. `around` runs each call: the program counts those that go on. */
export function serveVoiceTools(server: McpServer, deps: VoiceDeps, around: <R>(call: () => Promise<R>) => Promise<R> = (call) => call()): void {
  const serve = <T extends VoiceToolName>(name: T) => {
    const { description, annotations } = TOOLS[name];
    server.registerTool(name, { description, annotations, inputSchema: VOICE_SCHEMAS[name].input, outputSchema: VOICE_SCHEMAS[name].output }, (async (input: VoiceInput<T>) => {
      const result = await around(() => callVoiceTool(deps, name, input));
      return { structuredContent: result, content: [{ type: "text", text: JSON.stringify(result) }], isError: isErrorStatus(result.status) };
    }) as never);
  };
  for (const name of Object.keys(TOOLS) as VoiceToolName[]) serve(name);
}
