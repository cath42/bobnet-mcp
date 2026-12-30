import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import type { BoardOpInput, BoardResults, Envelope, OverviewRow, ProjectRecord, QuestionRecord, StatusRow, WaitRecord } from "@bobnet/protocol";
import { afterEach, describe, expect, it, vi } from "vitest";
import { loadConfig, loadConfigLater } from "../src/config.ts";
import { BrokerError } from "../src/connection.ts";
import { Replies, type WaitingReply } from "../src/replies.ts";
import { ageOf, cut, pressing, progressResult, questionItem, recentResult, runningResult, waitingResult } from "../src/voice-reads.ts";
import { fitsSize, REPLIES_MAX_BYTES, RESULT_MAX_BYTES, resultBytes, VOICE_SCHEMAS } from "../src/voice-schemas.ts";
import { type AskPoe, AwayError, callVoiceTool, repliesResult, type VoiceDeps } from "../src/voice-tools.ts";

// The voice tools' shaping and their failures, without a process or a broker (BOB-445, BOB-452): voice-program.test.ts has both.

const NOW = Date.parse("2026-12-28T21:00:00.000Z");
const ago = (h: number) => new Date(NOW - h * 3600_000).toISOString();
/** The largest texts the board takes, in characters of up to four bytes, and one that JSON writes as six. */
const huge = (n: number) => "\u0001😀ü".repeat(n).slice(0, n);

const project = (key = "helix", name = "Helix"): ProjectRecord => ({ key, name, prefix: "LAND", draft_prefix: null, lead: null, po: null, repos: [] });
const question = (o: Partial<QuestionRecord> = {}): QuestionRecord => ({
  ref: "Q-1", kind: "question", text: "Which?", context: null, asked_by: "Bob@mbp-1", session: null, needed_before: null, options: [], holds: [], holds_sessions: [], holds_releases: [], urgent: false,
  state: "open", answer: null, created_at: ago(5), version: 7, ...o,
});
const wait = (o: Partial<WaitRecord> = {}): WaitRecord => ({
  project: "helix", kind: "question", ref: "Q-1", feature: null, text: "Which?", recommended: null, context: null, holds: { items: [], sessions: [], releases: [] }, waiting_sessions: [], needed_before: null,
  asked_by: "Bob@mbp-1", since: ago(5), blocking: false, urgent: false, edits: [], version: 7, ...o,
});
const item = (n: number, title: string, status = "Draft") => ({ ref: `LAND-${n}`, kind: "feature", type: "increment", status, title, parent: null, release: "R1", ord: n, labels: [], progress: { checked: 0, total: 0 }, tasks: { done: 1, total: 2 }, open_since: null, archived_at: null, created_at: ago(9) }) as OverviewRow["open"][number];
const release = (n: number, title: string, status = "planned") => ({ ref: `R${n}`, title, goal: null, status, ord: n, spec_url: null, closed_at: null, closed_by: null, features: { done: 1, total: 2 } }) as NonNullable<OverviewRow["release"]>;
const overview = (o: Partial<OverviewRow> = {}): OverviewRow => ({ project: project(), release: null, release_number: null, open: [], next_ready: null, waits_on_you: null, backlog: { items: 0, bugs: 0, oldest: null }, running: [], ...o });
const none = { waits: [], answered: [] };

describe("words made by code", () => {
  it("cuts at a limit with …, and never through a character of two", () => {
    expect(cut("abc", 3)).toBe("abc");
    expect(cut("abcd", 3)).toBe("ab…");
    expect(cut("ab cd", 4)).toBe("ab…");
    expect(cut("a😀b", 3)).toBe("a…");
  });

  it("says an age as minutes, hours, then days", () => {
    expect([0, 0.5, 1, 34, 47.9, 48, 72].map((h) => ageOf(ago(h), NOW))).toEqual(["0 min", "30 min", "1 h", "34 h", "47 h", "2 days", "3 days"]);
    expect(ageOf(ago(-1), NOW)).toBe("0 min");
  });
});

describe("what a result says", () => {
  it("waiting: what holds work first, urgent ones first among them, then urgent, then the oldest; reviews and blocking bugs are elsewhere", () => {
    const waits = [
      wait({ ref: "Q-1", since: ago(9) }),
      wait({ ref: "Q-2", since: ago(8), urgent: true }),
      wait({ ref: "Q-3", since: ago(7), blocking: true }),
      wait({ ref: "Q-4", since: ago(6), blocking: true, urgent: true }),
      wait({ ref: "Q-5", since: ago(99) }),
    ];
    expect(pressing(waits).map((w) => w.ref)).toEqual(["Q-4", "Q-3", "Q-2", "Q-5", "Q-1"]);
    const all = [...waits, wait({ kind: "review_gate", ref: "LAND-1", blocking: true }), wait({ kind: "bug", ref: "LAND-2", blocking: true }), wait({ kind: "bug", ref: "LAND-3", blocking: false })];
    expect(waitingResult(all, 5, [], new Map(), NOW)).toEqual({ status: "ok", total: 5, items: [], more: 5, elsewhere: 2 });
  });

  it("question: an answer's undo time from the list, or a day after a voice answer that isn't in it", () => {
    const answered = question({ state: "answered", options: [{ key: "A", text: "The tour", recommended: true }], answer: { key: "A", words: null, by: "guppy-tools@mbp-1", at: ago(3), via: "voice", through: "Guppy" } });
    expect(questionItem(answered, project(), none, NOW).answer).toEqual({ option: "A", option_text: "The tour", words: null, at: ago(3), via: "voice", through: "Guppy", undo_until: ago(-21) });
    const listed = { project: "helix", ref: "Q-1", kind: "question" as const, text: "", key: "A", words: null, at: ago(3) };
    expect(questionItem(answered, project(), { waits: [], answered: [{ ...listed, undo: null }] }, NOW).answer!.undo_until).toBeNull();
    expect(questionItem(answered, project(), { waits: [], answered: [{ ...listed, undo: { seq: 1, until: "2026-12-29T01:00:00.000+01:00" } }] }, NOW).answer!.undo_until).toBe("2026-12-29T00:00:00.000Z");
    const old = { ...answered, answer: { ...answered.answer!, at: ago(25) } };
    expect(questionItem(old, project(), none, NOW).answer!.undo_until).toBeNull();
    // A session closed on it holds too, and only the waits say so.
    const waiting = wait({ blocking: true, waiting_sessions: [{ feature: "LAND-1", kind: "build", label: "2" }] });
    expect(questionItem(question(), project(), { waits: [waiting], answered: [] }, NOW)).toMatchObject({ holds: ["session LAND-1 build 2"], holds_work: true });
  });

  it("progress: features not Done first, closed releases last, and the one asked for always among them", () => {
    const features = [item(1, "a", "Done"), item(2, "b"), item(3, "c")];
    const releases = [release(1, "old", "closed"), release(2, "older", "closed"), ...[3, 4, 5, 6, 7, 8].map((n) => release(n, `r${n}`))];
    const one = progressResult([overview()], [wait(), wait({ kind: "review_gate" })], { named: "R1", features, releases }).projects[0]!;
    expect(one.waiting).toBe(1);
    expect(one.features!.map((f) => f.ref)).toEqual(["LAND-2", "LAND-3", "LAND-1"]);
    expect(one.releases!.map((r) => r.ref)).toEqual(["R3", "R4", "R5", "R6", "R7", "R1"]);
    expect(one.releases_more).toBe(2);
  });

  it("recent: features and not bugs, a project where nothing happened as quiet, and what was left out", () => {
    const row = (key: string, o: Partial<StatusRow["done"]> = {}, runs: StatusRow["stuck"]["runs"] = []) => ({
      project: key, name: key, note: null, waits: [], done: { counts: { features: 0, sessions: 0, lands: 0, releases: 0 }, features: [], sessions: [], releases: [], ...o },
      stuck: { runs, ci: [{ source: "slot", name: "test", branch: null, sha: null, url: null, worker: "w_1", session: null, ended_at: ago(1) }].slice(0, runs.length ? 1 : 0), idle_sessions: [], idle_features: [], answered_holding: [], settled: [] }, more: { "done.features": 2 },
    }) as unknown as StatusRow;
    const done = (n: number, type = "increment") => ({ ref: `LAND-${n}`, title: `F${n}`, type, release: null, at: ago(n) }) as StatusRow["done"]["features"][number];
    const run = { id: "w_1", agent: "Riker", role: "builder", session: null, outcome: "failed" as const, reason: null, ended_at: ago(2) };
    const r = recentResult({ at: ago(0), since: ago(24), projects: [row("arcade"), row("helix", { features: [done(1), done(2, "bug"), done(3), done(4), done(5)] }, [run])] });
    expect(r.quiet).toEqual(["arcade"]);
    expect(r.projects[0]!.features_done.map((f) => f.ref)).toEqual(["LAND-1", "LAND-3", "LAND-4"]);
    expect(r.projects[0]!.more).toBe(3);
    expect(r.projects[0]!.stuck).toEqual([{ what: 'the CI run "test" failed', who: null, on: null, at: ago(1) }, { what: "a run failed", who: "Riker", on: null, at: ago(2) }]);
  });
});

describe("results' sizes on the largest texts (BOB-445 AC 3)", () => {
  const fits = (tool: keyof typeof VOICE_SCHEMAS, result: object) => {
    const parsed = VOICE_SCHEMAS[tool].result.parse(result);
    expect(parsed).toEqual(result);
    expect(fitsSize(parsed as never), `${tool}: ${resultBytes(result)} bytes`).toBe(true);
    return resultBytes(result);
  };
  const sessions = Array.from({ length: 10 }, (_, i) => ({ feature: `LAND-${i + 1}`, kind: "build" as const, label: huge(40) }));
  const options = Array.from({ length: 10 }, (_, i) => ({ key: `${i}${huge(19)}`, text: huge(1000), recommended: false }));

  it("fit", () => {
    const q = question({ text: huge(4000), context: huge(16_000), options, holds: Array.from({ length: 20 }, (_, i) => `LAND-${i + 100}`), holds_sessions: sessions, holds_releases: ["R1", "R2"] });
    const w = wait({ blocking: true, holds: { items: q.holds, sessions, releases: ["R1"] } });
    const names = new Map([["helix", huge(300)]]);
    for (const n of [1, 5, 10]) expect(fits("waiting", waitingResult(Array.from({ length: n }, () => w), n, Array.from({ length: n }, () => ({ wait: w, question: q })), names, NOW))).toBeLessThanOrEqual(RESULT_MAX_BYTES);
    fits("question", { status: "ok", item: questionItem(q, project("helix", huge(300)), none, NOW) });
    // Just too much context: it takes the room there is.
    const some = questionItem(question({ text: "ü".repeat(3000), context: "ü".repeat(3000) }), project(), none, NOW);
    expect(some.context_cut).toBe(true);
    expect(some.context!.length).toBeGreaterThan(500);
    expect(fits("question", { status: "ok", item: some })).toBeGreaterThan(RESULT_MAX_BYTES - 400);

    const many = Array.from({ length: 40 }, (_, i) => overview({
      project: project(`p${i}`, huge(300)), release: release(1, huge(300)), open: [1, 2, 3].map((n) => item(n, huge(300))), next_ready: item(9, huge(300)),
      running: [{ agent: "Riker", role: "builder", laptop: "mbp-1", session: sessions[0]!, started_at: ago(1) }],
    }));
    const progress = progressResult(many, []);
    expect(progress.projects.length + progress.more).toBe(40);
    expect(fits("progress", progress)).toBeLessThanOrEqual(RESULT_MAX_BYTES);
    const detail = { named: "R200", features: Array.from({ length: 150 }, (_, i) => item(i, huge(300))), releases: Array.from({ length: 200 }, (_, i) => release(i + 1, huge(300))) };
    const one = progressResult(many.slice(0, 1), [], detail);
    expect(one.projects[0]!.releases!.at(-1)!.ref).toBe("R200");
    expect(fits("progress", one)).toBeLessThanOrEqual(RESULT_MAX_BYTES);
    expect(fits("running", runningResult(many, NOW))).toBeLessThanOrEqual(RESULT_MAX_BYTES);

    const day = (key: string) => ({
      project: key, name: huge(300), note: null, waits: [], more: {},
      done: { counts: { features: 9, sessions: 9, lands: 9, releases: 9 }, features: [1, 2, 3, 4].map((n) => ({ ref: `LAND-${n}`, title: huge(300), type: "increment", release: null, at: ago(n) })), sessions: sessions.map((session) => ({ session, ended_at: ago(1), summary: huge(300) })), releases: [1, 2, 3].map((n) => ({ ref: `R${n}`, title: huge(300), closed_at: ago(n) })) },
      stuck: { runs: [], ci: [1, 2, 3].map(() => ({ source: "slot", name: huge(200), branch: null, sha: null, url: null, worker: null, session: null, ended_at: ago(1) })) },
    }) as unknown as StatusRow;
    for (const n of [1, 3, 8, 40]) expect(fits("recent", recentResult({ at: ago(0), since: ago(24), projects: Array.from({ length: n }, (_, i) => day(`p${i}`)) }))).toBeLessThanOrEqual(RESULT_MAX_BYTES);
  });
});

describe("poe's replies in memory (BOB-452)", () => {
  const A = "0b6e2a52-6f0e-4a0e-9d4e-1f0c1b1f7a11";
  const reply = (id: string, o: Partial<Envelope> = {}): Envelope => ({ id, type: "message", from: "poe@mbp-1", to: ["guppy-tools@mbp-1"], team: null, laptop: "mbp-1", in_reply_to: `m_ask_${A}`, urgent: false, body: `text of ${id}`, created_at: ago(1), expires_at: ago(-1), ...o });

  it("are kept once, in order, until told; a told one that comes again is to be acked again", () => {
    const r = new Replies();
    expect(["m_1", "m_2", "m_1"].map((id) => r.receive(reply(id)))).toEqual(["new", "new", "known"]);
    expect(r.list(NOW)).toEqual(["m_1", "m_2"].map((id) => ({ id, request_id: A, at: ago(1), text: `text of ${id}` })));
    expect(r.tell(["m_1", "m_9"])).toEqual(["m_1"]);
    expect(r.tell(["m_1"])).toEqual([]);
    // m_9 was told to the program before this one, and only now does the broker bring it.
    expect(["m_1", "m_9"].map((id) => r.receive(reply(id)))).toEqual(["told", "told"]);
    expect(r.list(NOW).map((x) => x.id)).toEqual(["m_2"]);
  });

  it("go when they expire, and what is no reply to a request isn't among them", () => {
    const r = new Replies();
    for (const in_reply_to of [null, "m_1", "m_ask_the-first"]) expect(r.receive(reply("m_3", { in_reply_to }))).toBe("other");
    r.receive(reply("m_4", { expires_at: ago(0) }));
    expect(r.list(NOW - 1)).toHaveLength(1);
    expect(r.list(NOW)).toEqual([]);
  });

  it("fit 32 KB, or are one alone", () => {
    const some = (n: number, text: string): WaitingReply[] => Array.from({ length: n }, (_, i) => ({ id: `m_${i}`, request_id: A, at: ago(1), text }));
    for (const [waiting, shown] of [[some(0, ""), 0], [some(13, "x"), 10], [some(13, "x".repeat(8000)), 4], [some(2, huge(16_384)), 1]] as const) {
      const result = repliesResult(waiting, NOW);
      expect([result.replies.length, result.more]).toEqual([shown, waiting.length - shown]);
      expect(VOICE_SCHEMAS.poe_replies.result.parse(result)).toEqual(result);
      expect(fitsSize(result)).toBe(true);
      if (shown > 1) expect(resultBytes(result)).toBeLessThanOrEqual(REPLIES_MAX_BYTES);
    }
  });
});

describe("a call that can't be made", () => {
  const logged: unknown[] = [];
  const say = (_: string, f?: object) => void logged.push(f);
  const unused = () => {
    throw new Error("not in this test");
  };
  const deps = (op: (op: BoardOpInput, key?: string) => Promise<unknown>, poe: Partial<Pick<VoiceDeps, "ask" | "replies">> = {}): VoiceDeps => ({ agent: "Guppy", name: "guppy-tools", op: op as VoiceDeps["op"], ask: unused, replies: unused, ...poe, log: { debug: say, info: say, warn: say, error: say } });
  const fails = (err: unknown) => deps(async () => Promise.reject(err));
  const record = { request_id: "0B6E2A52-6F0E-4A0E-9D4E-1F0C1B1F7A11", project: "helix", ref: "Q-1", version: "7", words: "Yes" };

  it("says which status each failure is", async () => {
    for (const code of ["disconnected", "timeout", "unavailable", "internal"] as const) expect(await callVoiceTool(fails(new BrokerError(code, "x")), "running", {})).toMatchObject({ status: "unreachable", reason: "offline" });
    for (const away of ["offline", "name_taken", "settings"] as const) expect(await callVoiceTool(fails(new AwayError(away)), "running", {})).toMatchObject({ status: "unreachable", reason: away });
    for (const err of [new AwayError("not_supported"), new BrokerError("unsupported", "x")]) expect(await callVoiceTool(fails(err), "running", {})).toMatchObject({ status: "not_supported" });
    expect(await callVoiceTool(fails(new BrokerError("bad_frame", "his secret words")), "record_answer", record)).toEqual({ status: "failed", message: "BobNet refused this (bad_frame)." });
    expect(await callVoiceTool(fails(new TypeError("his secret words")), "record_answer", record)).toMatchObject({ status: "failed" });
    expect(await callVoiceTool(fails(new BrokerError("timeout", "x")), "record_answer", record)).toMatchObject({ message: expect.stringContaining("may have been recorded") });
    const { version: _, ...rest } = record;
    expect(await callVoiceTool(fails(new BrokerError("timeout", "x")), "take_back_answer", { ...rest, takes_back: record.request_id })).toMatchObject({ status: "unreachable", message: expect.stringContaining("may have been taken back") });
    expect(JSON.stringify(logged)).not.toContain("secret");
  });

  it("ask_poe: each failure and refusal, one form of the ids, and nothing of his words in a message or the log", async () => {
    logged.length = 0;
    const sent: AskPoe[] = [];
    const asked = (what: unknown) => callVoiceTool(deps(unused, { ask: async (r) => (sent.push(r), what instanceof Error ? Promise.reject(what) : (what as never)) }), "ask_poe", { request_id: record.request_id, words: " his secret words ", project: "Helix", follows: record.request_id });
    for (const err of [new BrokerError("unavailable", "x"), new BrokerError("internal", "x"), new AwayError("offline"), new AwayError("name_taken")]) expect(await asked(err)).toMatchObject({ status: "unreachable", message: expect.stringContaining("may have been sent") });
    expect(await asked(new AwayError("settings"))).toMatchObject({ status: "unreachable", reason: "settings" });
    expect(await asked(new BrokerError("unsupported", "x"))).toMatchObject({ status: "not_supported" });
    expect(await asked(new BrokerError("forbidden", "his secret words"))).toEqual({ status: "no_right", message: "Guppy may not ask poe." });
    expect(await asked(new BrokerError("bad_frame", "his secret words"))).toEqual({ status: "failed", message: "BobNet refused this (bad_frame)." });
    for (const outcome of ["id_reused", "unknown_request", "looks_secret"] as const) expect(await asked({ outcome })).toEqual({ status: outcome, message: expect.stringMatching(/nothing was sent/) });
    const id = record.request_id.toLowerCase();
    expect(await asked({ outcome: "sent", id: `m_ask_${id}`, at: ago(0), poe_connected: false, repeated: true })).toEqual({ status: "sent", request_id: record.request_id, message_id: `m_ask_${id}`, at: ago(0), poe_connected: false, repeated: true });
    for (const r of sent) expect(r).toEqual({ id, words: " his secret words ", project: "Helix", follows: id });
    expect(JSON.stringify(logged)).not.toContain("secret words");
  });

  it("poe_replies: says at once why it can't, and logs no call", async () => {
    logged.length = 0;
    for (const [away, status] of [["offline", "unreachable"], ["name_taken", "unreachable"], ["settings", "unreachable"], ["not_supported", "not_supported"]] as const) {
      const d = deps(unused, { replies: () => { throw new AwayError(away); } });
      expect(await callVoiceTool(d, "poe_replies", {})).toMatchObject({ status, ...(status === "unreachable" ? { reason: away } : {}) });
    }
    const told: Array<readonly string[]> = [];
    const d = deps(unused, { replies: (t) => (told.push(t), []) });
    expect(await callVoiceTool(d, "poe_replies", {})).toEqual({ status: "ok", replies: [], more: 0 });
    await callVoiceTool(d, "poe_replies", { told: ["m_1"] });
    expect(told).toEqual([[], ["m_1"]]);
    expect(logged).toEqual([]);
  });

  it("answers in time when nothing else does, and says failed for what doesn't fit the schema", async () => {
    vi.useFakeTimers();
    const late = callVoiceTool(deps(() => new Promise(() => {})), "waiting", { limit: 5 });
    await vi.advanceTimersByTimeAsync(7_999);
    expect(await late).toMatchObject({ status: "unreachable", reason: "offline" });
    vi.useRealTimers();
    const odd = deps(async (op) => (op.op === "projects" ? { projects: [project()] } : { projects: [{ ...overview(), running: [{ agent: "", role: "x", laptop: "y", session: null, started_at: ago(1) }] }] }));
    expect(await callVoiceTool(odd, "running", {})).toMatchObject({ status: "failed" });
  });

  it("takes a broker without the fields it needs for an older one", async () => {
    const { running: _, ...older } = overview();
    const old = deps(async (op) => (op.op === "projects" ? { projects: [project()] } : op.op === "overview" ? { projects: [older] } : op.op === "waits" ? { waits: [wait()], answered: [] } : { question: { ...question(), version: undefined } }));
    for (const [tool, input] of [["running", {}], ["waiting", { limit: 5 }], ["question", { project: "helix", ref: "Q-1" }]] as const) expect(await callVoiceTool(old, tool, input as never), tool).toMatchObject({ status: "not_supported" });
  });

  it("leaves out what was answered between two reads, and sends a write's id in one form", async () => {
    const sent: Array<[BoardOpInput, string | undefined]> = [];
    const d = deps(async (op, key) => {
      sent.push([op, key]);
      if (op.op === "projects") return { projects: [project()] };
      if (op.op === "waits") return { waits: [wait(), wait({ ref: "Q-2" })], answered: [] };
      if (op.op === "get") return { question: question({ ref: op.ref!, state: op.ref === "Q-1" ? "withdrawn" : "open" }) };
      return { outcome: "id_reused", ref: null, seq: 1 } satisfies BoardResults["answer_by_voice"];
    });
    expect(await callVoiceTool(d, "waiting", { limit: 5 })).toMatchObject({ total: 1, more: 0, items: [{ ref: "Q-2" }] });
    sent.length = 0;
    expect(await callVoiceTool(d, "record_answer", { ...record, project: "Helix", ref: "q-1", option: " A " })).toMatchObject({ status: "id_reused" });
    expect(sent).toEqual([[{ op: "answer_by_voice", project: "helix", ref: "Q-1", key: "A", words: "Yes", version: 7 }, record.request_id.toLowerCase()]]);
  });
});

describe("the settings, read without holding up the process", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("are the same as loadConfig's, from the environment and from the Keychain, and fail alike", async () => {
    const dir = mkdtempSync(join(tmpdir(), "settings-"));
    // A stand-in for macOS's `security`, which prints the name of the item it is asked for.
    writeFileSync(join(dir, "security"), '#!/bin/sh\n[ "$5" = missing ] && exit 44\necho "of $5"\n');
    chmodSync(join(dir, "security"), 0o755);
    vi.stubEnv("PATH", `${dir}${delimiter}${process.env["PATH"]}`);
    const file = (o: object) => {
      writeFileSync(join(dir, "config.json"), JSON.stringify(o));
      return { BOBNET_CONFIG: join(dir, "config.json"), BOBNET_NAME: "Bill" };
    };
    const good = file({ url: "wss://x", keychain: { clientId: "id", clientSecret: "secret" } });
    expect(await loadConfigLater(good)).toEqual({ url: "wss://x", credentials: { clientId: "of id", clientSecret: "of secret" }, identity: { name: "Bill" } });
    expect(await loadConfigLater(good)).toEqual(loadConfig(good));
    const env = { ...good, BOBNET_URL: "ws://y", BOBNET_ACCESS_CLIENT_ID: "a", BOBNET_ACCESS_CLIENT_SECRET: "b" };
    expect(await loadConfigLater(env)).toEqual(loadConfig(env));
    for (const bad of [{ keychain: { clientId: "id", clientSecret: "secret" } }, { url: "wss://x" }, { url: "wss://x", keychain: { clientId: "id", clientSecret: "missing" } }]) {
      const e = file(bad);
      const why = (() => {
        try {
          return loadConfig(e), "";
        } catch (err) {
          return (err as Error).message;
        }
      })();
      expect(why).not.toBe("");
      await expect(loadConfigLater(e)).rejects.toThrow(why);
    }
  });
});
