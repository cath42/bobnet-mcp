import { type ChildProcess, execFileSync, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdirSync, mkdtempSync, readdirSync, renameSync, rmSync, symlinkSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { type BoardCtx, type BoardOpInput, type BoardResults, type Envelope, type Results, type ServerFrame, type SessionRef, toolsAskId } from "@bobnet/protocol";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { WebSocketServer } from "ws";
import { BrokerConnection } from "../src/connection.ts";
import type { Logger } from "../src/log.ts";
import { fitsSize, isErrorStatus, RESULT_MAX_BYTES, resultBytes, VOICE_SCHEMAS, type VoiceResult, type VoiceToolName } from "../src/voice-schemas.ts";
import { type Edge, type LocalBroker, localBroker } from "./local-broker.ts";

// The voice tools' program as Guppy starts it, a real process, against the real broker in another (BOB-445, BOB-452; the numbers
// are the tests of ADR 0023 §7). Each test's program has an agent's name of its own, so its own name on BobNet.

const PROGRAM = new URL("../src/tools.ts", import.meta.url).pathname;
const FAST = new URL("./fixtures/fast-clock.mjs", import.meta.url).href;
const quiet: Logger = { debug() {}, info() {}, warn() {}, error() {} };
const NINE = ["ask_poe", "poe_replies", "progress", "question", "recent", "record_answer", "running", "take_back_answer", "waiting"];
const LONG = "Ein sehr langer Text über „Größe“ und so weiter. ".repeat(90);
/** Of exactly `n` characters: the board trims what ends in a space. */
const long = (n: number, start = "") => `${`${start}${LONG}`.slice(0, n - 2)}..`;

vi.setConfig({ testTimeout: 30_000 });

const cleanup: Array<() => unknown> = [];
afterEach(async () => {
  for (const c of cleanup.splice(0).reverse()) await c();
});
const until = async (cond: () => boolean | Promise<boolean>, ms = 10_000) => {
  const end = Date.now() + ms;
  while (!(await cond())) {
    if (Date.now() > end) throw new Error("condition not met");
    await new Promise((r) => setTimeout(r, 50));
  }
};

let broker: LocalBroker;
let main: Edge;
let owner: BrokerConnection;
const as = (clientId: string, url = main.url) => {
  const c = new BrokerConnection({ url, credentials: { clientId, clientSecret: "s" }, log: quiet, onPush() {} });
  c.start();
  return c;
};
const own = <K extends keyof BoardResults>(op: BoardOpInput & { op: K }): Promise<BoardResults[K]> => owner.request({ t: "board_op", op } as never);

interface Program {
  client: Client;
  pid: number;
  log: Array<Record<string, unknown>>;
  /** What came on stdout and wasn't MCP. */
  noise: Error[];
  ended: Promise<void>;
  call<T extends VoiceToolName>(tool: T, args: Record<string, unknown>): Promise<VoiceResult<T>>;
}

const envFor = (url: string) => ({ BOBNET_URL: url, BOBNET_ACCESS_CLIENT_ID: "mbp-1", BOBNET_ACCESS_CLIENT_SECRET: "s", BOBNET_CONFIG: "/nonexistent" });

/** Starts the program for `agent`, as an MCP client does, and waits until it has joined unless `joined` is false; each result is checked as Guppy's client would, and more strictly. */
async function program(agent: string, o: { url?: string; env?: Record<string, string>; fast?: boolean; node?: string[]; path?: string; joined?: boolean } = {}): Promise<Program> {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [...(o.fast ? ["--import", FAST] : []), ...(o.node ?? []), o.path ?? PROGRAM, "--for", agent],
    env: { HOME: tmpdir(), PATH: process.env["PATH"]!, ...(o.env ?? envFor(o.url ?? main.url)) },
    stderr: "pipe",
  });
  const log: Program["log"] = [];
  createInterface({ input: transport.stderr as unknown as NodeJS.ReadableStream }).on("line", (l) => log.push(JSON.parse(l) as Record<string, unknown>));
  const noise: Error[] = [];
  const client = new Client({ name: "guppy", version: "1" });
  const ended = new Promise<void>((r) => (client.onclose = () => r()));
  client.onerror = (e) => noise.push(e);
  await client.connect(transport);
  cleanup.push(() => client.close());
  await client.listTools(); // the SDK's client checks results against the schemas it has listed
  const p: Program = {
    client, pid: transport.pid!, log, noise, ended,
    async call(tool, args) {
      const r = await client.callTool({ name: tool, arguments: args });
      if (!r.structuredContent) throw new Error(`no structuredContent: ${JSON.stringify(r.content)}`);
      const result = VOICE_SCHEMAS[tool].result.parse(r.structuredContent) as VoiceResult<VoiceToolName>;
      expect(result).toEqual(r.structuredContent);
      expect(r.content).toEqual([{ type: "text", text: JSON.stringify(r.structuredContent) }]);
      expect(r.isError).toBe(isErrorStatus(result.status));
      expect(fitsSize(result), `${tool}: ${resultBytes(result)} bytes`).toBe(true);
      return result as never;
    },
  };
  // One before it by the same name may have ended this moment, and the broker not know yet.
  if (o.joined !== false) await until(async () => (await p.call("running", {})).status !== "unreachable", 20_000);
  return p;
}
const ok = <R extends { status: string }>(r: R): Extract<R, { status: "ok" }> => {
  expect(r).toMatchObject({ status: "ok" });
  return r as never;
};

const grant = (project: string, agent: string, answers: boolean) => own({ op: "grant", project, agent: `${agent.toLowerCase()}-tools`, laptop: "mbp-1", role: "voice", read: true, items: "none", fields: [], answers });
/** A question on helix nobody else's test touches, and its version. */
async function ask(text: string, options = [{ key: "A", text: "Yes, the tour", recommended: true }, { key: "B", text: "No" }]) {
  const { ref } = await own({ op: "ask", project: "helix", text, options });
  return { ref: ref!, version: String((await own({ op: "get", project: "helix", ref: ref! })).question!.version) };
}
const events = async (ref: string) => (await own({ op: "get", project: "helix", ref, history: true })).history!.filter((e) => e.op === "answer_by_voice");

/** Helix, with a release, work, a running agent and long texts; arcade, to read only; quiz, that no tools name may read. */
beforeAll(async () => {
  broker = await localBroker();
  main = await broker.edge();
  owner = as("owner");
  for (const [key, name, prefix] of [["helix", "Helix", "LAND"], ["arcade", "Arcade", "ARC"], ["quiz", "Quiz", "QUIZ"]] as const) await own({ op: "create_project", key, name, prefix, lead: "Bob@mbp-1" });
  for (const agent of ["Guppy", "Ada", "Bea", "Cy", "Dot"]) {
    await grant("helix", agent, true);
    await grant("arcade", agent, false);
  }
  for (const title of ["Onboarding", long(300)]) await own({ op: "create_release", project: "helix", title });
  const features: string[] = [];
  for (let i = 0; i < 14; i++) {
    const { ref } = await own({ op: "create", project: "helix", kind: "feature", type: "increment", title: i === 0 ? "Start page" : long(299, `${i} `) });
    features.push(ref!);
    await own({ op: "set_release", project: "helix", ref: ref!, release: "R1" });
  }
  const { ref: task } = await own({ op: "create", project: "helix", kind: "task", type: "task", title: "Build it", parent: features[0]! });
  await own({ op: "update", project: "helix", ref: features[13]!, set: { status: "Done" } });
  await own({ op: "update", project: "helix", ref: features[1]!, set: { status: "Ready" } });

  // One session closed, one that Riker works in, and a run that failed.
  const laptop = as("mbp-1");
  cleanupAtEnd.push(() => laptop.stop());
  await laptop.register({ name: "supervisor", supervisor: true, projects: ["helix"] });
  for (const name of ["Bob", "Riker"]) await laptop.register({ name });
  await own({ op: "grant", project: "helix", agent: "Bob", laptop: "mbp-1", role: "lead", read: true, items: "all", fields: ["status"], sessions: true, questions: true });
  const session = (label: string): SessionRef => ({ feature: features[0]!, kind: "build", label });
  const ctx = (worker: string, s: SessionRef | null): BoardCtx => ({ worker, role: "builder", project: "helix", session: s, tasks: [] });
  const at = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
  const tokens = { input: 0, output: 0, cache_read: 0, cache_write: 0 };
  await laptop.boardOp("Riker", { op: "session_join", project: "helix", session: session("1") }, ctx("w_1", session("1")));
  await laptop.boardOp("Riker", { op: "run_start", project: "helix", id: "w_1", started_at: at(90), session: session("1") }, ctx("w_1", session("1")));
  await laptop.boardOp("Riker", { op: "run_end", project: "helix", id: "w_1", ended_at: at(80), tokens, calls: 1, outcome: "done" }, ctx("w_1", session("1")));
  await laptop.boardOp("Bob", { op: "close_session", project: "helix", session: session("1"), need: "none", summary: long(300), handoff: { path: "/x", text: "x" } });
  await laptop.boardOp("Riker", { op: "session_join", project: "helix", session: session("2") }, ctx("w_2", session("2")));
  await laptop.boardOp("Riker", { op: "run_start", project: "helix", id: "w_2", started_at: at(60), session: session("2") }, ctx("w_2", session("2")));
  await laptop.boardOp("Bob", { op: "run_start", project: "helix", id: "w_3", started_at: at(50), session: null }, ctx("w_3", null));
  await laptop.boardOp("Bob", { op: "run_end", project: "helix", id: "w_3", ended_at: at(40), tokens, calls: 1, outcome: "failed", reason: "x" }, ctx("w_3", null));

  // The longest question that can be asked, one that holds work, an urgent one, and an action.
  await own({ op: "ask", project: "helix", text: long(4000), context: LONG, options: Array.from({ length: 10 }, (_, i) => ({ key: `K${i}`, text: long(999, `${i} `) })) });
  await own({ op: "ask", project: "helix", text: "Which colour?", urgent: true });
  await own({ op: "ask", project: "helix", text: "Which start page?", context: LONG, options: [{ key: "A", text: "The tour", recommended: true }], holds: [task!], holds_sessions: [session("2")], holds_releases: ["R2"] });
  await own({ op: "ask", project: "arcade", kind: "action", text: "Install it" });
}, 120_000);
const cleanupAtEnd: Array<() => unknown> = [];
afterAll(async () => {
  for (const c of cleanupAtEnd) await c();
  owner?.stop();
  await broker?.stop();
});

describe("the voice tools against a local broker (BOB-445 AC 1)", () => {
  it("lists the nine tools as the contract has them", async () => {
    const { client } = await program("Guppy");
    expect(client.getServerVersion()).toMatchObject({ name: "bobnet", version: expect.stringMatching(/^\d+\.\d+\.\d+/) });
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(NINE);
    for (const t of tools) {
      const writes = { record_answer: { destructiveHint: true }, take_back_answer: { destructiveHint: true }, ask_poe: { destructiveHint: true }, poe_replies: { destructiveHint: false } }[t.name];
      expect(t.annotations, t.name).toEqual(writes ? { readOnlyHint: false, ...writes, idempotentHint: true, openWorldHint: false } : { readOnlyHint: true, openWorldHint: false });
      expect(t.outputSchema, t.name).toMatchObject({ type: "object" });
    }
  });

  it("their texts ask for no read-back and no confirmation, and say how to correct and take back; his words as transcribed and one id each stay (BOB-458 AC 5)", async () => {
    const { client } = await program("Guppy");
    const { tools } = await client.listTools();
    expect(JSON.stringify(tools)).not.toMatch(/read(ing)?[ -]?(it )?back|confirm|repeat (it|his|them)/i);
    const text = (name: string) => tools.find((t) => t.name === name)!.description;
    const field = (name: string, f: string) => (tools.find((t) => t.name === name)!.inputSchema.properties![f] as { description: string }).description;
    expect(text("record_answer")).toBe(
      "Records Casper's own answer to one question, or that he did one action, on the board. Agents act on it at once. Call it only when it is clear which question he answers and what his answer is; " +
        "if it isn't, ask him first. When he corrects an answer recorded here in the last 24 hours, name that one in replaces. Then tell him from the result what was recorded.",
    );
    expect(text("take_back_answer")).toBe(
      "Takes back Casper's own answer to one question, or his word that he did one action, when it was recorded here in the last 24 hours. The question is open again, and whoever was told hears that it is withdrawn. " +
        "Call it only when he says that this answer shouldn't stand. If he gives another answer to the same question instead, that is record_answer with replaces. Then tell him from the result whether it was taken back.",
    );
    expect(text("ask_poe")).toMatch(/Call it only when it is clear what he wants asked; if it isn't, ask him first\. Then tell him from the result whether it was sent\.$/);
    for (const [name, each] of [["record_answer", "answer"], ["take_back_answer", "take-back"], ["ask_poe", "request"]] as const) {
      expect(field(name, "request_id")).toBe(`A UUID, one for each ${each}; the same one to try again`);
      expect(field(name, "words")).toBe("His words as transcribed");
    }
    expect(field("record_answer", "version")).toBe("From the read that he answers; left out with replaces");
    expect(field("record_answer", "replaces")).toBe("The request_id of the answer that this one corrects, instead of version");
    expect(field("take_back_answer", "takes_back")).toBe("The request_id of the answer that he takes back");
  });

  it("reads: waiting, question, progress, running and recent, over all projects and one", async () => {
    const p = await program("Guppy");
    const all = ok(await p.call("waiting", { limit: 10 }));
    // What holds work, then what is urgent, then the oldest.
    expect(all.items.map((i) => i.text).slice(0, 2)).toEqual(["Which start page?", "Which colour?"]);
    expect(all.items[0]).toMatchObject({ project: "helix", project_name: "Helix", kind: "question", holds_work: true, urgent: false, options: [{ key: "A", text: "The tour", recommended: true }] });
    expect(all.items[0]!.holds).toEqual(["LAND-15", "session LAND-1 build 2", "release R2"]);
    expect(all.items.at(-1)).toMatchObject({ project: "arcade", ref: "A-1", kind: "action", options: [] });
    expect(all.items.length + all.more).toBe(all.total);
    expect(ok(await p.call("waiting", { project: " Arcade " }))).toMatchObject({ total: 1, more: 0, elsewhere: 0 });
    expect(ok(await p.call("waiting", { limit: 1 }))).toMatchObject({ total: all.total, more: all.total - 1 });

    const { ref, version } = all.items[0]!;
    const { item } = ok(await p.call("question", { project: "HELIX", ref: ref.toLowerCase() }));
    expect(item).toMatchObject({ ref, version, state: "open", context_cut: true, holds: all.items[0]!.holds, holds_work: true, answer: null });
    expect(item.context!.length).toBeGreaterThan(2990);
    expect(await p.call("question", { project: "helix", ref: "Q-999" })).toEqual({ status: "unknown_ref", message: "Helix has no Q-999." });
    expect(await p.call("question", { project: "helix", ref: "the first one" })).toMatchObject({ status: "unknown_ref" });

    const both = ok(await p.call("progress", {}));
    expect(both.projects.map((r) => r.project)).toEqual(["arcade", "helix"]);
    expect(both.projects[0]).toEqual({ project: "arcade", name: "Arcade", release: null, open: [], next: null, waiting: 1 });
    const one = ok(await p.call("progress", { project: "helix" })).projects[0]!;
    expect(one).toMatchObject({ release: { ref: "R1", features_done: 1, features_total: 14 }, open: [{ ref: "LAND-1", tasks_done: 0, tasks_total: 1, step: "build 2" }], next: { ref: "LAND-2" }, releases: [{ ref: "R1" }, { ref: "R2" }], releases_more: 0 });
    expect(one.features!.length + one.features_more!).toBe(14);
    expect(ok(await p.call("progress", { project: "helix", release: "r2" })).projects[0]).toMatchObject({ release: { ref: "R1" }, features: [], features_more: 0 });
    expect(await p.call("progress", { project: "helix", release: "R99" })).toEqual({ status: "unknown_ref", message: "Helix has no release R99." });
    expect(await p.call("progress", { release: "R1" })).toMatchObject({ status: "failed" });

    expect(ok(await p.call("running", {}))).toMatchObject({ total: 1, more: 0, items: [{ project: "helix", agent: "Riker", role: "builder", laptop: "mbp-1", on: "LAND-1", on_title: "Start page", step: "build 2", age: "1 h" }] });
    expect(ok(await p.call("running", { project: "arcade" }))).toEqual({ status: "ok", total: 0, items: [], more: 0 });

    const lately = ok(await p.call("recent", {}));
    expect(lately).toMatchObject({ quiet: ["arcade"], projects: [{ project: "helix", features_done: [{ ref: "LAND-14" }], sessions_closed: [{ on: "LAND-1", step: "build 1" }], releases_closed: [], lands: 0, stuck: [{ what: "a run failed", who: "Bob", on: null }], more: 0 }] });
    expect(p.noise).toEqual([]);
  });

  it("record_answer: recorded, and each refusal with the question as it is", async () => {
    const p = await program("Guppy");
    const q = await ask("The tour?");
    const say = (o: Record<string, unknown>) => p.call("record_answer", { request_id: randomUUID(), project: "helix", ref: q.ref, version: q.version, words: "The tour, short.", ...o });
    expect(await say({ option: "Z" })).toMatchObject({ status: "unknown_option", item: { ref: q.ref, state: "open" } });
    expect(await say({ option: "a key that is far too long for one" })).toMatchObject({ status: "unknown_option", item: { ref: q.ref } });
    expect(await say({ version: "1" })).toMatchObject({ status: "changed", item: { version: q.version } });
    expect(await say({ version: "latest" })).toMatchObject({ status: "changed", item: { version: q.version } });
    expect(await say({ ref: "Q-999" })).toEqual({ status: "unknown_ref", message: "Helix has no Q-999." });
    expect(await events(q.ref)).toEqual([]);

    const done = await say({ option: "A", words: "  The tour, short. " });
    expect(done).toMatchObject({ status: "recorded", repeated: false, stands: true, recorded: { project: "helix", ref: q.ref, kind: "question", option: "A", option_text: "Yes, the tour", words: "The tour, short.", via: "voice", through: "Guppy", by: "guppy-tools@mbp-1" } });
    const { undo_until, recorded } = done as Extract<typeof done, { status: "recorded" }>;
    expect(Date.parse(undo_until) - Date.parse(recorded.at)).toBe(24 * 3600_000);
    expect(ok(await p.call("question", { project: "helix", ref: q.ref })).item).toMatchObject({ state: "answered", answer: { option: "A", option_text: "Yes, the tour", via: "voice", through: "Guppy", undo_until } });
    expect(await say({ option: "B" })).toMatchObject({ status: "already_answered", message: `${q.ref} was answered already, by voice, through Guppy.`, item: { answer: { option: "A", undo_until } } });

    const gone = await ask("Moot?");
    await own({ op: "withdraw", project: "helix", ref: gone.ref, reason: "moot" });
    expect(await say({ ref: gone.ref })).toMatchObject({ status: "withdrawn", item: { state: "withdrawn", answer: null } });
    expect(await say({ project: "arcade", ref: "A-1", version: "1" })).toEqual({ status: "no_right", message: "Guppy may read Arcade but not record answers on it." });
    // Input that doesn't fit the schema is the SDK's to refuse, without structuredContent.
    expect(await p.client.callTool({ name: "record_answer", arguments: { project: "helix" } })).toMatchObject({ isError: true, content: [{ type: "text" }] });
    expect(JSON.stringify(p.log)).not.toMatch(/tour|short/i);
  });
});

describe("correcting and taking back against a local broker (ADR 0023 §7 tests 19 to 36; BOB-458 AC 1, 4, 6)", () => {
  /** An answer or done mark recorded by `p`, with its request_id. */
  async function given(p: Program, kind: "question" | "action" = "question") {
    const { ref } = await own({ op: "ask", project: "helix", kind, text: "Now?", ...(kind === "question" ? { options: [{ key: "A", text: "Yes" }, { key: "B", text: "No" }] } : {}) });
    const { item } = ok(await p.call("question", { project: "helix", ref: ref! }));
    const on = { project: "helix", ref: ref! };
    const args = { ...on, request_id: randomUUID(), version: item.version, words: "Yes, do it", ...(kind === "question" ? { option: "A" } : {}) };
    const first = await p.call("record_answer", args);
    if (first.status !== "recorded") throw new Error(first.status);
    return { on, id: args.request_id, args, first };
  }
  const say = (words: string) => ({ request_id: randomUUID(), words });

  it("record_answer with replaces: the new one holds, for a question and an action, and is replaced in turn; the id's capitals don't matter", async () => {
    const p = await program("Guppy");
    const { on, id, args } = await given(p);
    const b = { ...on, ...say("No, I meant B"), option: "B" };
    const fixed = await p.call("record_answer", { ...b, replaces: id.toUpperCase() });
    expect(fixed).toMatchObject({ status: "recorded", repeated: false, stands: true, recorded: { option: "B", option_text: "No", words: "No, I meant B", via: "voice", through: "Guppy" } });
    const { undo_until, recorded } = fixed as Extract<typeof fixed, { status: "recorded" }>;
    expect(ok(await p.call("question", on)).item).toMatchObject({ state: "answered", answer: { option: "B", at: recorded.at, undo_until } });
    expect(await p.call("record_answer", args)).toMatchObject({ status: "recorded", recorded: { option: "A" }, repeated: true, stands: false });
    expect(await p.call("record_answer", { ...on, ...say("A after all"), option: "A", replaces: b.request_id })).toMatchObject({ status: "recorded", recorded: { option: "A" } });
    expect(await events(on.ref)).toHaveLength(3);

    const act = await given(p, "action");
    expect(await p.call("record_answer", { ...act.on, ...say("Done, but it was slow"), replaces: act.id })).toMatchObject({ status: "recorded", recorded: { kind: "action", option: null, words: "Done, but it was slow" } });
    expect(ok(await p.call("question", act.on)).item).toMatchObject({ state: "done", answer: { words: "Done, but it was slow" } });
    expect(p.noise).toEqual([]);
  });

  it("take_back_answer: open again, for a question and an action, with the version that a new answer needs; words of his aren't logged", async () => {
    const p = await program("Guppy");
    const { on, id } = await given(p);
    const gone = await p.call("take_back_answer", { ...on, ...say("Forget the giraffe"), takes_back: id.toUpperCase() });
    if (gone.status !== "taken_back") throw new Error(gone.status);
    expect(gone).toMatchObject({ repeated: false, stands: true, item: { ref: on.ref, state: "open", answer: null } });
    expect(ok(await p.call("question", on)).item).toEqual(gone.item);
    expect(await p.call("record_answer", { ...on, ...say("B then"), option: "B", version: gone.item.version })).toMatchObject({ status: "recorded" });
    const act = await given(p, "action");
    expect(await p.call("take_back_answer", { ...act.on, ...say("No, I haven't done it"), takes_back: act.id })).toMatchObject({ status: "taken_back", item: { kind: "action", state: "open" } });
    expect(JSON.stringify(p.log)).not.toContain("giraffe");
  });

  it("each refusal says why, for both, and the board stays as it is", async () => {
    const p = await program("Guppy");
    const both = async (o: { project: string; ref: string }, id: string) => [
      await p.call("record_answer", { ...o, ...say("No"), replaces: id }),
      await p.call("take_back_answer", { ...o, ...say("No"), takes_back: id }),
    ];
    const { on, id, first, args } = await given(p);
    const seq = async () => (await own({ op: "get", project: "helix", ref: on.ref })).question!.version;
    const was = await seq();
    for (const bad of [{ ...args, replaces: id }, { ...on, ...say("No") }]) {
      expect(await p.call("record_answer", bad)).toEqual({ status: "failed", message: "An answer needs either version or replaces, and not both; nothing was recorded." });
    }
    for (const option of ["Z", "a key that is far too long for one"]) expect(await p.call("record_answer", { ...on, ...say("No"), option, replaces: id })).toMatchObject({ status: "unknown_option", item: { state: "answered", answer: { option: "A" } } });
    for (const r of await both(on, randomUUID())) expect(r).toMatchObject({ status: "already_answered", item: { answer: { option: "A", at: first.recorded.at } } });
    for (const r of await both({ ...on, ref: "Q-999" }, id)) expect(r).toEqual({ status: "unknown_ref", message: "Helix has no Q-999." });
    for (const r of await both({ ...on, project: "nowhere" }, id)) expect(r).toMatchObject({ status: "unknown_project" });
    expect(await p.call("take_back_answer", { ...on, request_id: id, words: "No", takes_back: id })).toEqual({ status: "id_reused", message: "This request_id was used for something else; nothing was taken back now." });
    await grant("helix", "Guppy", false);
    try {
      const [record, back] = await both(on, id);
      expect(record).toEqual({ status: "no_right", message: "Guppy may read Helix but not record answers on it." });
      expect(back).toEqual({ status: "no_right", message: "Guppy may read Helix but not take back answers on it." });
    } finally {
      await grant("helix", "Guppy", true);
    }
    expect(await seq()).toBe(was);

    // He undid it, then answered on the dashboard.
    await own({ op: "undo", project: "helix", seq: was! });
    const open = await both(on, id);
    expect(open[0]).toMatchObject({ status: "changed", message: `${on.ref} is open: there is no answer to replace.`, item: { state: "open" } });
    expect(open[1]).toMatchObject({ status: "changed", message: `${on.ref} is open: there is no answer to take back.`, item: { state: "open" } });
    await own({ op: "answer_question", project: "helix", ref: on.ref, key: "B" });
    for (const r of await both(on, id)) expect(r).toMatchObject({ status: "already_answered", message: `${on.ref} was answered already, on the dashboard.`, item: { answer: { option: "B", via: "dashboard" } } });
  });

  it("the same request again from a new process, after the first was killed in the middle of the write: replaces once, takes back once (tests 25, 35; AC 2, 6)", async () => {
    const edge = await broker.edge();
    const undone = async (ref: string) => (await own({ op: "get", project: "helix", ref, history: true })).history!.filter((e) => e.op === "undo").length;
    const cases = await (async () => {
      const p = await program("Bea");
      const [one, two] = [await given(p), await given(p)];
      await p.client.close();
      await p.ended;
      return [
        { tool: "record_answer", ref: one.on.ref, args: { ...one.on, ...say("No, B"), option: "B", replaces: one.id }, status: "recorded" },
        { tool: "take_back_answer", ref: two.on.ref, args: { ...two.on, ...say("Forget it"), takes_back: two.id }, status: "taken_back" },
      ] as const;
    })();
    for (const { tool, ref, args, status } of cases) {
      const first = await program("Bea", { url: edge.url });
      edge.holdAnswers();
      const lost = first.client.callTool({ name: tool, arguments: args }).catch(() => "killed");
      await until(async () => (await undone(ref)) === 1);
      process.kill(first.pid, "SIGKILL");
      await first.ended;
      expect(await lost).toBe("killed");
      edge.heal();
      const second = await program("Bea", { url: edge.url });
      expect(await second.call(tool, args)).toMatchObject({ status, repeated: true, stands: true });
      expect(await second.call(tool, { ...args, words: "Something else" })).toMatchObject({ status: "id_reused" });
      expect(await undone(ref)).toBe(1);
      expect(await events(ref)).toHaveLength(tool === "record_answer" ? 2 : 1);
      await second.client.close();
      await second.ended;
    }
  }, 90_000);
});

describe("the same request_id (ADR 0023 §7 test 4, BOB-445 AC 2)", () => {
  it("records once, also from a new process after the first was killed in the middle of the write", async () => {
    const edge = await broker.edge();
    // Asked by an agent, who gets the notice.
    const notices: string[] = [];
    const asker = new BrokerConnection({ url: main.url, credentials: { clientId: "mbp-2", clientSecret: "s" }, log: quiet, onPush: (f) => void (f.t === "deliver" && notices.push(JSON.stringify(f))) });
    asker.start();
    cleanup.push(() => asker.stop());
    await asker.register({ name: "Asker" });
    await own({ op: "grant", project: "helix", agent: "Asker", laptop: "mbp-2", role: "lead", read: true, items: "none", fields: [], questions: true });
    const { ref } = await asker.boardOp("Asker", { op: "ask", project: "helix", text: "Killed in between?", options: [{ key: "A", text: "Yes" }, { key: "B", text: "No" }] });
    const q = { ref: ref! };
    const version = String((await own({ op: "get", project: "helix", ref: q.ref })).question!.version);
    const args = { request_id: randomUUID(), project: "helix", ref: q.ref, version, option: "A", words: "Yes" };

    const first = await program("Ada", { url: edge.url });
    ok(await first.call("running", {}));
    edge.holdAnswers();
    const lost = first.client.callTool({ name: "record_answer", arguments: args }).catch(() => "killed");
    await until(async () => (await events(q.ref)).length === 1); // written, and the program doesn't know
    process.kill(first.pid, "SIGKILL");
    await first.ended;
    expect(await lost).toBe("killed");
    edge.heal();

    const second = await program("Ada", { url: edge.url });
    const again = await second.call("record_answer", args);
    expect(again).toMatchObject({ status: "recorded", repeated: true, stands: true, recorded: { option: "A", words: "Yes", through: "Ada" } });
    const capitals = await second.call("record_answer", { ...args, request_id: args.request_id.toUpperCase() });
    expect(capitals).toEqual(again);
    expect(await events(q.ref)).toHaveLength(1);
    for (const other of [{ words: "No" }, { option: "B" }, { version: "3" }, { ref: "Q-1" }]) {
      expect(await second.call("record_answer", { ...args, ...other })).toEqual({ status: "id_reused", message: expect.any(String) });
    }
    expect(await events(q.ref)).toHaveLength(1);
    expect(notices.filter((n) => n.includes(q.ref))).toHaveLength(1);
  }, 60_000);
});

describe("results' sizes (ADR 0023 §7 test 10, BOB-445 AC 3)", () => {
  it("fit on a board with long texts; `call` checks each, refusals too", async () => {
    const p = await program("Guppy");
    const longest = (await own({ op: "waits", project: "helix" })).waits.find((w) => w.text.length === 4000)!;
    const { item } = ok(await p.call("question", { project: "helix", ref: longest.ref }));
    // Its text and options alone pass 8 KB: they are whole, and the context has made way.
    expect([item.text.length, item.options.length, item.options[0]!.text.length, item.context, item.context_cut]).toEqual([4000, 10, 999, "…", true]);
    expect(await p.call("record_answer", { request_id: randomUUID(), project: "helix", ref: longest.ref, version: "1", words: "x".repeat(4000) })).toMatchObject({ status: "changed", item: { text: item.text } });
    for (const [tool, args] of [["waiting", { limit: 10 }], ["progress", {}], ["progress", { project: "helix" }], ["running", {}], ["recent", { hours: 168 }], ["waiting", { project: LONG }]] as const) {
      expect(resultBytes(await p.call(tool, args)), tool).toBeLessThanOrEqual(RESULT_MAX_BYTES);
    }
    const { ref, version } = await ask("Long words?");
    expect(await p.call("record_answer", { request_id: randomUUID(), project: "helix", ref, version, words: "ü".repeat(4000) })).toMatchObject({ status: "recorded", recorded: { words: "ü".repeat(4000) } });
  });
});

describe("an unknown project (ADR 0023 §7 test 11, BOB-445 AC 4)", () => {
  it("and one that may not be read end the same way on every tool, with the readable ones", async () => {
    const p = await program("Guppy");
    const calls: Array<[VoiceToolName, Record<string, unknown>]> = [["waiting", {}], ["question", { ref: "Q-1" }], ["progress", {}], ["progress", { release: "R1" }], ["running", {}], ["recent", {}], ["record_answer", { request_id: randomUUID(), ref: "Q-1", version: "1", words: "Yes" }], ["take_back_answer", { request_id: randomUUID(), ref: "Q-1", takes_back: randomUUID(), words: "No" }]];
    for (const [tool, args] of calls) {
      for (const project of ["quiz", "nowhere", "no such project!"]) {
        const result = await p.call(tool, { ...args, project });
        expect(result, `${tool} ${project}`).toEqual({ status: "unknown_project", message: `No project "${project}" that Guppy may read.`, projects: [{ key: "arcade", name: "Arcade" }, { key: "helix", name: "Helix" }] });
      }
    }
  });

  it("is no_right for an agent that may read none", async () => {
    const p = await program("Nobody");
    for (const [tool, args] of [["waiting", {}], ["question", { project: "helix", ref: "Q-1" }], ["progress", {}], ["running", {}], ["recent", {}], ["record_answer", { request_id: randomUUID(), project: "helix", ref: "Q-1", version: "1", words: "Yes" }], ["take_back_answer", { request_id: randomUUID(), project: "helix", ref: "Q-1", takes_back: randomUUID(), words: "No" }]] as const) {
      expect(await p.call(tool, args), tool).toEqual({ status: "no_right", message: "Nobody may not read any project." });
    }
  });
});

describe("the program as a process (ADR 0023 §7 test 12, BOB-445 AC 5)", () => {
  const timed = async <R>(f: Promise<R>): Promise<[R, number]> => {
    const from = performance.now();
    return [await f, performance.now() - from];
  };

  it("lists its tools without a broker, and says that its settings can't be read", async () => {
    const away = await program("Guppy", { url: "ws://127.0.0.1:9/v1/ws", joined: false });
    expect((await away.client.listTools()).tools.map((t) => t.name).sort()).toEqual(NINE);
    const none = await program("Guppy", { env: { BOBNET_CONFIG: "/nonexistent" }, joined: false });
    expect((await none.client.listTools()).tools).toHaveLength(9);
    expect(await none.call("waiting", {})).toMatchObject({ status: "unreachable", reason: "settings" });
    expect(none.noise).toEqual([]);
  });

  it("answers within 8 s when the broker is away or silent, and is well again without a restart", async () => {
    const edge = await broker.edge();
    edge.cut();
    const p = await program("Bea", { url: edge.url, fast: true, joined: false });
    const [away, ms] = await timed(p.call("waiting", {}));
    expect(away).toMatchObject({ status: "unreachable", reason: "offline" });
    expect(ms).toBeLessThan(8000);
    edge.heal();
    await until(async () => (await p.call("running", {})).status === "ok", 60_000);

    edge.silence();
    const q = await ask("Silent?");
    const args = { request_id: randomUUID(), project: "helix", ref: q.ref, version: q.version, words: "Yes" };
    for (const call of [timed<{ status: string }>(p.call("progress", {})), timed<{ status: string }>(p.call("record_answer", args))]) {
      const [silent, took] = await call;
      expect(silent).toMatchObject({ status: "unreachable", reason: "offline" });
      expect(took).toBeLessThan(8000);
    }
    edge.heal();
    await until(async () => (await p.call("running", {})).status === "ok", 60_000);
    expect(await p.call("record_answer", args)).toMatchObject({ status: "recorded" });
    expect(await events(q.ref)).toHaveLength(1);
    expect(p.noise).toEqual([]);
  }, 180_000);

  it("says name_taken while another program has its name, and joins once that has ended", async () => {
    const first = await program("Cy");
    ok(await first.call("running", {}));
    const second = await program("Cy", { joined: false });
    const [taken, ms] = await timed(second.call("running", {}));
    expect(taken).toMatchObject({ status: "unreachable", reason: "name_taken" });
    expect(ms).toBeLessThan(8000);
    ok(await first.call("running", {}));
    await first.client.close();
    await until(async () => (await second.call("running", {})).status === "ok", 15_000);
  }, 60_000);

  it("says not_supported on a broker older than the tools, and leaves it", async () => {
    const wss = new WebSocketServer({ port: 0 });
    let left = false;
    wss.on("connection", (ws) => {
      const send = (f: ServerFrame) => ws.send(JSON.stringify(f));
      send({ t: "welcome", v: 1, identity: { kind: "laptop", laptop: "mbp-1" } });
      ws.on("message", (raw) => {
        const f = JSON.parse(raw.toString()) as { t: string; rid: string; name: string };
        if (f.t === "register") send({ t: "ok", rid: f.rid, result: { address: `${f.name}@mbp-1`, queued: 0 } });
      }).on("close", () => (left = true));
    });
    cleanup.push(() => new Promise<void>((r) => wss.close(() => r())));
    const p = await program("Guppy", { url: `ws://127.0.0.1:${(wss.address() as AddressInfo).port}`, joined: false });
    for (const tool of ["waiting", "running"] as const) expect(await p.call(tool, {})).toEqual({ status: "not_supported", message: "BobNet's broker is older than these tools." });
    await until(() => left);
  });

  it("ends with 0 when its stdin closes, also in the middle of a call, and when its parent is killed", async () => {
    const child = spawn(process.execPath, [PROGRAM, "--for", "Dot"], { env: { HOME: tmpdir(), PATH: process.env["PATH"]!, ...envFor("ws://127.0.0.1:9/v1/ws") }, stdio: ["pipe", "pipe", "ignore"] });
    talk(child);
    await once(child.stdout!, "data");
    child.stdin!.end();
    const [code] = (await once(child, "exit")) as [number];
    expect(code).toBe(0);

    // A parent that starts it over pipes, says its pid, and is killed.
    const parent = spawn(process.execPath, ["-e", `const c = require("node:child_process").spawn(process.execPath, [${JSON.stringify(PROGRAM)}, "--for", "Dot"], { stdio: ["pipe", "pipe", "ignore"] }); console.log(c.pid); setInterval(() => {}, 1000);`], { env: { HOME: tmpdir(), PATH: process.env["PATH"]!, ...envFor(main.url) }, stdio: ["ignore", "pipe", "ignore"] });
    const pid = Number(String((await once(parent.stdout!, "data"))[0]));
    const alive = () => {
      try {
        return process.kill(pid, 0);
      } catch {
        return false;
      }
    };
    await new Promise((r) => setTimeout(r, 1000));
    expect(alive()).toBe(true);
    parent.kill("SIGKILL");
    await until(() => !alive(), 5000);
  }, 30_000);

  it("ends when current leads to another release, but not during a call", async () => {
    // Two releases that are links to this checkout's packages, with `current` leading to one, as an upgrade leaves it.
    const root = mkdtempSync(join(tmpdir(), "releases-"));
    const packages = new URL("../..", import.meta.url).pathname;
    const point = (tag: string) => {
      symlinkSync(join(root, tag), join(root, "next"));
      renameSync(join(root, "next"), join(root, "current"));
    };
    // The files' real path is the checkout's for both, so the second one's program is another file.
    mkdirSync(join(root, "a"));
    symlinkSync(packages, join(root, "a/packages"));
    mkdirSync(join(root, "b/packages/client/src"), { recursive: true });
    symlinkSync(new URL("../src/bin.ts", import.meta.url).pathname, join(root, "b/packages/client/src/tools.ts"));
    point("a");
    const edge = await broker.edge();
    const p = await program("Dot", { path: join(root, "current/packages/client/src/tools.ts"), url: edge.url, fast: true });
    ok(await p.call("running", {}));
    await new Promise((r) => setTimeout(r, 4000)); // a minute and more of its clock
    ok(await p.call("running", {}));
    edge.silence();
    const during = p.call("waiting", {});
    point("b");
    // It has seen the move after 3 s, and the call takes 7.5: it is answered first.
    expect(await during).toMatchObject({ status: "unreachable" });
    await p.ended;
    expect(p.log.at(-1)).toMatchObject({ msg: "ending", why: "another release" });
  }, 40_000);
});

describe("a broker gone silent (ADR 0023 §7 test 13, BOB-416 AC 1)", () => {
  it("is found again by the same program within 2 minutes, also when the next attempt gets no welcome", async () => {
    const edge = await broker.edge();
    const p = await program("Ada", { url: edge.url, fast: true });
    ok(await p.call("running", {}));
    edge.silence();
    // 3 s are a minute of its clock: the ping goes unanswered, and one attempt or more after it.
    await until(() => p.log.some((l) => l["reason"] === "keepalive timeout"));
    await until(() => p.log.some((l) => l["reason"] === "no welcome"));
    edge.heal();
    const from = Date.now();
    await until(async () => (await p.call("running", {})).status === "ok", 60_000);
    // An attempt under way lasts 0.75 s more on this clock; a pause under 10 s isn't shortened, one from 10 s is.
    expect(Date.now() - from).toBeLessThan(20_000);
    expect(p.pid).toBeGreaterThan(0);
    expect(() => process.kill(p.pid, 0)).not.toThrow();
  }, 90_000);
});

/** poe on BobNet, as its client is today: it acks what it gets, and replies with in_reply_to. */
async function poeOn() {
  const got: Envelope[] = [];
  const c: BrokerConnection = new BrokerConnection({
    url: main.url, credentials: { clientId: "mbp-1", clientSecret: "s" }, log: quiet,
    onPush(f) {
      if (f.t !== "deliver") return;
      got.push(f.msg);
      c.sendRaw({ t: "ack", as: "poe", ids: [f.msg.id] });
    },
  });
  c.start();
  cleanup.push(() => c.stop());
  // The one of the test before may have gone this moment.
  await until(() => c.register({ name: "poe" }).then(() => true, () => false));
  return {
    got,
    /** What came of the request `id`. */
    of: (id: string) => got.filter((m) => m.id === toolsAskId(id)),
    off: () => c.stop(),
    async reply(id: string, body: string): Promise<string> {
      await new Promise((r) => setTimeout(r, 5)); // the queue's order is by the millisecond
      return (await c.request<Results["send"]>({ t: "send", as: "poe", to: ["guppy-tools@mbp-1"], body, in_reply_to: toolsAskId(id) })).id;
    },
  };
}
const replies = async (p: Program, told?: string[]) => ok(await p.call("poe_replies", told ? { told } : {}));
/** The replies once `n` wait; they come a moment after the program has joined. */
async function waitingFor(p: Program, n: number) {
  await until(async () => (await replies(p)).replies.length >= n);
  return (await replies(p)).replies;
}
/** An ack isn't answered, but the broker takes a connection's frames in their order: once it answers a read, it has the ack. */
const acked = async (p: Program) => void ok(await p.call("running", {}));
const close = async (p: Program) => {
  await p.client.close();
  await p.ended;
};

describe("asking poe against a local broker (BOB-452 AC 1)", () => {
  it("ask_poe: sent, to a poe that is there and one that isn't, and each refusal", async () => {
    const p = await program("Guppy");
    const [first, second, third] = [randomUUID(), randomUUID(), randomUUID()];
    const words = "Tell Bob to hold the release.";
    let poe = await poeOn();
    const sent = await p.call("ask_poe", { request_id: first.toUpperCase(), words, project: "helix" });
    expect(sent).toEqual({ status: "sent", request_id: first.toUpperCase(), message_id: toolsAskId(first), at: expect.any(String), poe_connected: true, repeated: false });
    await until(() => poe.of(first).length === 1);
    expect(poe.of(first)[0]).toMatchObject({ from: "guppy-tools@mbp-1", to: ["poe@mbp-1"], ask: { through: "Guppy", words, project: "helix", follows: null } });
    expect(await p.call("ask_poe", { request_id: second, words: "And the import?", follows: first.toUpperCase() })).toMatchObject({ status: "sent" });
    await until(() => poe.of(second).length === 1);
    expect(poe.of(second)[0]).toMatchObject({ ask: { project: null, follows: first } });

    poe.off();
    await until(async () => {
      const again = await p.call("ask_poe", { request_id: first, words, project: "helix" });
      expect(again).toMatchObject({ status: "sent", repeated: true });
      return again.status === "sent" && !again.poe_connected;
    });
    expect(await p.call("ask_poe", { request_id: third, words: "x".repeat(4000), project: "y".repeat(60) })).toMatchObject({ status: "sent", poe_connected: false, repeated: false });

    const none = randomUUID();
    expect(await p.call("ask_poe", { request_id: none, words: "And then?", follows: randomUUID() })).toMatchObject({ status: "unknown_request" });
    expect(await p.call("ask_poe", { request_id: none, words: "The password=hunter2hunter2 is new" })).toMatchObject({ status: "looks_secret" });
    for (const bad of [{ words: "x".repeat(4001) }, { words: " " }, { words, project: "y".repeat(61) }, { words, follows: "the first" }, { words, request_id: "1" }]) {
      const r = await p.client.callTool({ name: "ask_poe", arguments: { request_id: none, ...bad } });
      expect(r).toMatchObject({ isError: true });
      expect(r.structuredContent).toBeUndefined();
    }
    // A refusal doesn't use up the id, and what waited comes when poe is back.
    expect(await p.call("ask_poe", { request_id: none, words: "And then?" })).toMatchObject({ status: "sent", repeated: false });
    poe = await poeOn();
    await until(() => poe.of(none).length === 1);
    expect(poe.got.map((m) => m.id)).toEqual([toolsAskId(third), toolsAskId(none)]);

    const ada = await program("Ada");
    expect(await ada.call("ask_poe", { request_id: randomUUID(), words })).toEqual({ status: "no_right", message: "Ada may not ask poe." });
    expect(JSON.stringify([p.log, ada.log])).not.toMatch(/release|import|hunter/i);
  }, 60_000);

  it("poe_replies: at most ten a call and 32 KB, each whole; more come as these are told; no line in the log for a call", async () => {
    const p = await program("Guppy");
    const poe = await poeOn();
    const id = randomUUID();
    await p.call("ask_poe", { request_id: id, words: "How is it?" });
    for (let i = 0; i < 12; i++) await poe.reply(id, `Step ${i}`);
    for (let i = 0; i < 2; i++) await poe.reply(id, `${i}${"é".repeat(16_383)}`);
    await until(async () => (await replies(p)).more === 4);
    const ten = await replies(p);
    expect(ten.replies.map((r) => r.text)).toEqual(Array.from({ length: 10 }, (_, i) => `Step ${i}`));
    expect(ten.replies[0]).toEqual({ id: expect.stringMatching(/^m_/), request_id: id, at: expect.any(String), age: "0 min", text: "Step 0" });
    const two = await replies(p, ten.replies.map((r) => r.id));
    expect([two.replies.map((r) => r.text), two.more]).toEqual([["Step 10", "Step 11"], 2]);
    const one = await replies(p, two.replies.map((r) => r.id));
    expect([one.replies.map((r) => r.text), one.more]).toEqual([[`0${"é".repeat(16_383)}`], 1]);
    const last = await replies(p, one.replies.map((r) => r.id));
    expect([last.replies.map((r) => r.text), last.more]).toEqual([[`1${"é".repeat(16_383)}`], 0]);
    expect(await replies(p, last.replies.map((r) => r.id))).toEqual({ status: "ok", replies: [], more: 0 });
    expect(await p.client.callTool({ name: "poe_replies", arguments: { told: Array.from({ length: 51 }, () => "m_1") } })).toMatchObject({ isError: true });
    expect(p.log.filter((l) => l["tool"] === "poe_replies")).toEqual([]);
    expect(JSON.stringify(p.log)).not.toMatch(/Step|é|How is it/);
    expect(p.noise).toEqual([]);
  }, 60_000);

  it("without a connection: ask_poe says that it may have been sent, poe_replies says so at once and keeps what it has", async () => {
    const away = await program("Guppy", { url: "ws://127.0.0.1:9/v1/ws", joined: false });
    const from = performance.now();
    expect(await away.call("poe_replies", {})).toMatchObject({ status: "unreachable", reason: "offline" });
    expect(performance.now() - from).toBeLessThan(1000);
    expect(await away.call("ask_poe", { request_id: randomUUID(), words: "Anything new?" })).toMatchObject({ status: "unreachable", reason: "offline", message: expect.stringContaining("may have been sent") });
    expect(performance.now() - from).toBeLessThan(9000);
    await close(away);

    const edge = await broker.edge();
    const p = await program("Guppy", { url: edge.url });
    const poe = await poeOn();
    const id = randomUUID();
    await p.call("ask_poe", { request_id: id, words: "Anything new?" });
    const told = [await poe.reply(id, "Nothing.")];
    expect((await waitingFor(p, 1)).map((r) => r.id)).toEqual(told);
    edge.cut();
    await until(async () => (await p.call("poe_replies", {})).status === "unreachable");
    expect(await p.call("poe_replies", { told })).toMatchObject({ status: "unreachable", reason: "offline" });
    edge.heal();
    await until(async () => (await p.call("running", {})).status === "ok", 20_000);
    expect((await replies(p)).replies.map((r) => r.id)).toEqual(told);
    expect(await replies(p, told)).toEqual({ status: "ok", replies: [], more: 0 });
    await acked(p);
  }, 60_000);
});

describe("the same request to poe (ADR 0023 §7 test 15, BOB-452 AC 2)", () => {
  it("is one message, also from a new process after the first was killed in the middle of the send; with anything else it is id_reused", async () => {
    const edge = await broker.edge();
    const poe = await poeOn();
    const [earlier, id, later] = [randomUUID(), randomUUID(), randomUUID()];
    const first = await program("Guppy", { url: edge.url });
    await first.call("ask_poe", { request_id: earlier, words: "Is the import running?" });
    const args = { request_id: id, words: "Then hold the release.", project: "helix", follows: earlier };
    edge.holdAnswers();
    const lost = first.client.callTool({ name: "ask_poe", arguments: args }).catch(() => "killed");
    await until(() => poe.of(id).length === 1); // sent, and the program doesn't know
    process.kill(first.pid, "SIGKILL");
    await first.ended;
    expect(await lost).toBe("killed");
    edge.heal();

    const second = await program("Guppy", { url: edge.url });
    expect(await second.call("ask_poe", args)).toEqual({ status: "sent", request_id: id, message_id: toolsAskId(id), at: poe.of(id)[0]!.created_at, poe_connected: true, repeated: true });
    for (const other of [{ words: "Then hold it." }, { project: "arcade" }, { project: undefined }, { follows: undefined }, { follows: later }]) {
      expect(await second.call("ask_poe", { ...args, ...other })).toEqual({ status: "id_reused", message: expect.any(String) });
    }
    // One more, so that whatever was sent before it is there too.
    await second.call("ask_poe", { request_id: later, words: "Thanks." });
    await until(() => poe.of(later).length === 1);
    expect(poe.got.map((m) => m.id)).toEqual([earlier, id, later].map(toolsAskId));
  }, 60_000);
});

describe("poe's replies (ADR 0023 §7 test 17, BOB-452 AC 3)", () => {
  it("come under their request, in order, over restarts until they were told, and not after that", async () => {
    const poe = await poeOn();
    const [a, b] = [randomUUID(), randomUUID()];
    const seen = (list: Array<{ request_id: string; text: string }>) => list.map((r) => [r.request_id, r.text]);
    let p = await program("Guppy");
    await p.call("ask_poe", { request_id: a, words: "Hold the release." });
    await p.call("ask_poe", { request_id: b, words: "Is the import running?" });
    const ids = [await poe.reply(a, "Bob holds it."), await poe.reply(b, "Yes, since noon.")];
    expect(seen(await waitingFor(p, 2))).toEqual([[a, "Bob holds it."], [b, "Yes, since noon."]]);
    await close(p);
    ids.push(await poe.reply(a, "The page is ready.")); // while the program is off
    const all = [[a, "Bob holds it."], [b, "Yes, since noon."], [a, "The page is ready."]];

    p = await program("Guppy");
    expect(seen(await waitingFor(p, 3))).toEqual(all);
    process.kill(p.pid, "SIGKILL");
    await p.ended;

    p = await program("Guppy");
    const again = await waitingFor(p, 3);
    expect(seen(again)).toEqual(all);
    expect(again.map((r) => r.id)).toEqual(ids);
    expect(seen((await replies(p, [ids[1]!, "m_nobody_knows"])).replies)).toEqual([all[0], all[2]]);
    await acked(p);
    await close(p);

    p = await program("Guppy");
    expect(seen(await waitingFor(p, 2))).toEqual([all[0], all[2]]);
    expect((await replies(p, ids)).replies).toEqual([]);
    await acked(p);
    await close(p);

    p = await program("Guppy");
    const last = await poe.reply(b, "It has ended."); // after whatever waited
    expect(seen(await waitingFor(p, 1))).toEqual([[b, "It has ended."]]);
    await replies(p, [last]);
    await acked(p);
  }, 90_000);

  it("are acked again when the ack was lost with the network, and don't come once more", async () => {
    const edge = await broker.edge();
    const poe = await poeOn();
    const id = randomUUID();
    let p = await program("Guppy", { url: edge.url, fast: true });
    await p.call("ask_poe", { request_id: id, words: "Hold the release." });
    const told = [await poe.reply(id, "Bob holds it.")];
    await waitingFor(p, 1);
    edge.silence();
    expect((await replies(p, told)).replies).toEqual([]); // it doesn't know yet that nobody hears the ack
    await until(() => p.log.some((l) => l["reason"] === "keepalive timeout"));
    edge.heal();
    await until(async () => (await p.call("running", {})).status === "ok", 60_000);
    expect((await replies(p)).replies).toEqual([]);
    await acked(p);
    await close(p);

    p = await program("Guppy", { url: edge.url });
    const last = await poe.reply(id, "It is out.");
    expect((await waitingFor(p, 1)).map((r) => r.id)).toEqual([last]);
    await replies(p, [last]);
    await acked(p);
  }, 120_000);
});

/** What `ps` and, on a Mac, `footprint` say of a process: `ps` falls when macOS moves pages out, the footprint doesn't. */
function memory(pid: number): string {
  const ps = `${(Number(execFileSync("ps", ["-o", "rss=", "-p", String(pid)], { encoding: "utf8" })) / 1024).toFixed(0)} MB by ps`;
  if (process.platform !== "darwin") return ps;
  const footprint = /Footprint: (.+?) \(/.exec(execFileSync("footprint", ["-p", String(pid)], { encoding: "utf8" }))?.[1];
  return `${ps}, footprint ${footprint ?? "not read"}`;
}

describe("the figures (BOB-445 AC 6, BOB-457 AC 2)", () => {
  // Started as the contract's entry does ("The two settings"). Node writes the compile cache when the program ends, so the aim, under
  // 100 MB by ps, is for the second start. It is printed and not asserted: ps moves with the machine, and a land mustn't fail on that.
  it("are printed: each read's time against the local broker, and the program's memory, without and with the compile cache", async () => {
    const cache = mkdtempSync(join(tmpdir(), "voice-cache-"));
    cleanup.push(() => rmSync(cache, { recursive: true, force: true }));
    const reads: Array<[VoiceToolName, Record<string, unknown>]> = [["waiting", {}], ["waiting", { limit: 10 }], ["question", { project: "helix", ref: "Q-1" }], ["progress", {}], ["progress", { project: "helix" }], ["running", {}], ["recent", {}]];
    for (const start of ["first", "second"]) {
      const p = await program("Guppy", { node: ["--max-semi-space-size=2"], env: { ...envFor(main.url), NODE_COMPILE_CACHE: cache } });
      ok(await p.call("running", {}));
      for (const [tool, args] of reads) {
        const ms: number[] = [];
        for (let i = 0; i < 20; i++) {
          const from = performance.now();
          ok(await p.call(tool, args));
          ms.push(performance.now() - from);
        }
        ms.sort((a, b) => a - b);
        if (start === "second") console.log(`${tool} ${JSON.stringify(args)}: median ${ms[10]!.toFixed(1)} ms, slowest ${ms[19]!.toFixed(1)} ms`);
      }
      console.log(`memory after ${reads.length * 20 + 1} calls, ${start} start: ${memory(p.pid)}`);
      await p.client.close(); // closes its stdin, and waits for its end
      expect(readdirSync(cache), "the compile cache").not.toEqual([]);
    }
  }, 60_000);
});

/** The first words of an MCP client, for a child that no SDK client holds. */
function talk(child: ChildProcess): void {
  const say = (m: object) => child.stdin!.write(`${JSON.stringify({ jsonrpc: "2.0", ...m })}\n`);
  say({ id: 1, method: "initialize", params: { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "x", version: "1" } } });
  say({ method: "notifications/initialized" });
  say({ id: 2, method: "tools/call", params: { name: "waiting", arguments: {} } });
}
