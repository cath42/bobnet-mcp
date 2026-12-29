import { type BoardAnswerEvent, type BoardOpInput, BoardExportV1, type BoardResults, type QuestionRecord, type ServerFrame, type VoiceAnswerResult } from "@bobnet/protocol";
import { reset, runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { BOARD_MIGRATIONS } from "../src/board/schema.ts";
import { agent, Client, exportDoc, importDoc, laptopToken, ORIGIN, ownerToken } from "./helpers.ts";

// Casper's answer by voice, in the broker (ADR 0023 §3, §4; BOB-442). The numbers are the tests of its §7.

type Deliver = Extract<ServerFrame, { t: "deliver" }>;
const deliver = (f: ServerFrame): f is Deliver => f.t === "deliver";
type Voice = Omit<Extract<BoardOpInput, { op: "answer_by_voice" }>, "op">;
type Recorded = Extract<VoiceAnswerResult, { outcome: "recorded" }>;
const TOOLS = "guppy-tools@mbp-1";
const DAY_MS = 24 * 60 * 60 * 1000;
const board = () => env.BOARD.getByName("board");

const op = <K extends keyof BoardResults>(c: Client, o: BoardOpInput & { op: K }, as?: string): Promise<BoardResults[K]> => c.request({ t: "board_op", ...(as ? { as } : {}), op: o });
const voice = (g: Client, v: Voice, key?: string): Promise<VoiceAnswerResult> => g.request({ t: "board_op", as: "guppy-tools", ...(key ? { key } : {}), op: { op: "answer_by_voice", ...v } });

async function refusal(p: Promise<unknown>): Promise<{ code: string; message: string }> {
  try {
    await p;
  } catch (e) {
    return { code: (e as { code: string }).code, message: (e as Error).message };
  }
  throw new Error("expected a refusal");
}

const grant = (o: Client, project: string, over: { answers?: boolean; read?: boolean } = {}) =>
  op(o, { op: "grant", project, agent: "guppy-tools", laptop: "mbp-1", role: "voice", read: true, items: "none", fields: [], ...over });

/** Helix, led by Mario@mbp-2: Picard@mbp-1 asked Q-1, with options, and A-1. Guppy's tools may answer there. */
async function helix() {
  const o = await Client.open(await ownerToken(), { origin: ORIGIN });
  await op(o, { op: "create_project", key: "helix", name: "Helix", prefix: "LAND", lead: "Mario@mbp-2" });
  await op(o, { op: "grant", project: "helix", agent: "Picard", role: "lead", read: true, items: "all", fields: ["criteria"], questions: true });
  const mario = await agent(2, "Mario");
  const picard = await agent(1, "Picard");
  await op(picard, { op: "ask", project: "helix", text: "Which tour?", options: [{ key: "A", text: "The guided tour", recommended: true }, { key: "B", text: "None" }] }, "Picard");
  await op(picard, { op: "ask", project: "helix", kind: "action", text: "Install it" }, "Picard");
  await grant(o, "helix", { answers: true });
  const g = await Client.open(await laptopToken(1));
  await g.request({ t: "register", name: "guppy-tools", tools_for: "Guppy" });
  return { o, mario, picard, g };
}

const read = async (c: Client, ref = "Q-1", as?: string): Promise<QuestionRecord> => (await op(c, { op: "get", project: "helix", ref }, as)).question!;
const history = async (o: Client, ref = "Q-1") => (await op(o, { op: "get", project: "helix", ref, history: true })).history!;
const counts = () => runInDurableObject(board(), (_, state) => ({
  events: state.storage.sql.exec("SELECT seq FROM events").toArray().length,
  notices: state.storage.sql.exec("SELECT seq FROM notices").toArray().length,
}));

afterEach(() => void vi.useRealTimers());

describe("the right to answer by voice (ADR 0023 §7 tests 1 to 3)", () => {
  it("test 1: with the right on one project it works there, and is refused on another and with read alone (BOB-442 AC 1)", async () => {
    const { o, g } = await helix();
    for (const key of ["arcade", "quiz"]) {
      await op(o, { op: "create_project", key, name: key, prefix: key.toUpperCase() });
      await op(o, { op: "ask", project: key, text: "Go?" });
    }
    await grant(o, "arcade"); // read alone
    // quiz: no rule at all; then the right without read, which isn't enough.
    const { version } = await read(g, "Q-1", "guppy-tools");
    await expect(voice(g, { project: "helix", ref: "Q-1", key: "A", words: "The tour", version: version! })).resolves.toMatchObject({ outcome: "recorded" });
    const before = await counts();
    const go = { ref: "Q-1", words: "Yes", version: 1 };
    expect(await refusal(voice(g, { project: "arcade", ...go }))).toEqual({ code: "forbidden", message: "guppy-tools may not answer for Casper by voice on arcade; only the owner may" });
    expect(await refusal(voice(g, { project: "quiz", ...go }))).toEqual({ code: "forbidden", message: "guppy-tools may not read quiz's board" });
    expect(await counts()).toEqual(before);
    await grant(o, "quiz", { read: false, answers: true });
    expect(await refusal(voice(g, { project: "quiz", ...go }))).toMatchObject({ code: "forbidden", message: "guppy-tools may not read quiz's board" });
    for (const project of ["arcade", "quiz"]) expect((await op(o, { op: "get", project, ref: "Q-1" })).question!.state).toBe("open");
  });

  it("test 2: a name without tools_for is refused answer_by_voice, also with the right, as is the owner (BOB-442 AC 2)", async () => {
    const { o, picard } = await helix();
    await op(o, { op: "grant", project: "helix", agent: "Picard", role: "lead", read: true, items: "all", fields: [], questions: true, admin: true, answers: true });
    const { version } = await read(o);
    const said = { op: "answer_by_voice", project: "helix", ref: "Q-1", words: "Yes", version: version! } as const;
    const no = { code: "forbidden", message: expect.stringContaining("only by a name that runs BobNet's tools") };
    expect(await refusal(op(picard, said, "Picard"))).toEqual(no);
    expect(await refusal(op(o, said))).toEqual(no);
    // Under an operation key too, and for the tools name once it registers as an ordinary one.
    expect(await refusal(picard.request({ t: "board_op", as: "Picard", key: "k1", op: said }))).toEqual(no);
    const g = await Client.open(await laptopToken(1));
    await g.request({ t: "register", name: "guppy-tools-2" });
    expect(await refusal(op(g, said, "guppy-tools-2"))).toEqual(no);
    expect((await read(o)).state).toBe("open");
  });

  it("test 3: after the right is taken away the next call is refused; its old id still has its result (BOB-442 AC 3)", async () => {
    const { o, g } = await helix();
    const q = await read(o);
    const said = { project: "helix", ref: "Q-1", key: "A", words: "The tour", version: q.version! };
    const first = await voice(g, said, "id-1");
    const a = await read(o, "A-1");
    await grant(o, "helix", { answers: false });
    const next = { project: "helix", ref: "A-1", words: "Done", version: a.version! };
    expect(await refusal(voice(g, next, "id-2"))).toMatchObject({ code: "forbidden", message: expect.stringContaining("may not answer for Casper by voice on helix") });
    await expect(voice(g, said, "id-1")).resolves.toEqual({ ...first, repeated: true });
    // The same when the whole rule goes, which the history shows.
    await grant(o, "helix", { answers: true });
    await op(o, { op: "revoke", project: "helix", agent: "guppy-tools", laptop: "mbp-1" });
    expect(await refusal(voice(g, next, "id-3"))).toMatchObject({ code: "forbidden" });
    const revoked = await runInDurableObject(board(), (_, state) =>
      state.storage.sql.exec("SELECT c.old, c.new FROM events e JOIN event_changes c ON c.event = e.seq WHERE e.op = 'revoke' AND c.field = 'answers'").toArray());
    expect(revoked).toEqual([{ old: "true", new: null }]);
    expect((await read(o, "A-1")).state).toBe("open");
  });

  it("test 3: a grant that doesn't say answers leaves it as it is, and a new rule has it not (BOB-442 AC 3)", async () => {
    const { o, g } = await helix();
    const rule = async (name: string) => (await op(o, { op: "grants", project: "helix" })).grants.find((r) => r.agent === name)!;
    expect((await rule("Picard")).answers).toBe(false);
    // What an older client sends, and the dashboard's admin switch: every other field, not this one.
    await op(o, { op: "grant", project: "helix", agent: "guppy-tools", laptop: "mbp-1", role: "ears", read: true, items: "none", fields: [], admin: true });
    expect(await rule("guppy-tools")).toMatchObject({ role: "ears", admin: true, answers: true });
    const { version } = await read(o);
    await expect(voice(g, { project: "helix", ref: "Q-1", words: "The tour", version: version! })).resolves.toMatchObject({ outcome: "recorded" });
    await grant(o, "helix", { answers: false });
    await grant(o, "helix");
    expect((await rule("guppy-tools")).answers).toBe(false);
  });
});

describe("the voice answer (ADR 0023 §3, §4)", () => {
  it("is written as voice: the result, the question, its history, and one notice that says so", async () => {
    const { o, mario, picard, g } = await helix();
    const poe = await Client.open(await laptopToken(1));
    await poe.request({ t: "register", name: "poe", supervisor: true, projects: ["helix"] });
    const { version } = await read(g, "Q-1", "guppy-tools");
    const res = (await voice(g, { project: "helix", ref: "Q-1", key: "A", words: "  The tour, but keep it short. ", version: version! }, "id-1")) as Recorded;
    const at = res.recorded.at;
    expect(res).toEqual({
      outcome: "recorded",
      ref: "Q-1",
      seq: expect.any(Number),
      recorded: { project: "helix", ref: "Q-1", kind: "question", key: "A", option: "The guided tour", words: "The tour, but keep it short.", at, via: "voice", through: "Guppy", by: TOOLS },
      undo_until: new Date(Date.parse(at) + DAY_MS).toISOString(),
      repeated: false,
      stands: true,
      told: ["Mario@mbp-2", "Picard@mbp-1", "poe@mbp-1"],
      waiting: [],
      supervisor: "poe@mbp-1",
    });
    expect(await read(o)).toMatchObject({ state: "answered", version: res.seq, answer: { key: "A", words: "The tour, but keep it short.", by: TOOLS, at, via: "voice", through: "Guppy" } });
    expect((await history(o)).at(-1)).toMatchObject({
      seq: res.seq,
      op: "answer_by_voice",
      actor: { kind: "agent", who: TOOLS },
      changes: expect.arrayContaining([{ field: "answered_via", old: null, new: "voice" }, { field: "voice_through", old: null, new: "Guppy" }]),
    });
    for (const c of [mario, picard]) {
      const { msg } = await c.next(deliver);
      expect(msg.body).toBe("Casper answered Q-1 (helix), by voice, through Guppy: Which tour?\nOption A: The guided tour\nHis words: The tour, but keep it short.");
    }
    const { msg } = await poe.next(deliver);
    expect(JSON.parse(msg.body) as BoardAnswerEvent).toMatchObject({ event: "answer", seq: res.seq, state: "answered", key: "A", by: TOOLS, via: "voice", through: "Guppy" });
    // Another way of answering says no `through`.
    await op(o, { op: "mark_done", project: "helix", ref: "A-1" });
    expect((await read(o, "A-1")).answer).toEqual({ key: null, words: null, by: expect.any(String), at: expect.any(String), via: "dashboard" });
    expect(JSON.parse((await poe.next(deliver)).msg.body)).not.toHaveProperty("through");
  });

  it("marks an action done with his words", async () => {
    const { o, mario, g } = await helix();
    const { version } = await read(o, "A-1");
    await expect(voice(g, { project: "helix", ref: "A-1", words: "Done, I installed it", version: version! })).resolves.toMatchObject({ outcome: "recorded", recorded: { kind: "action", key: null, option: null } });
    expect(await read(o, "A-1")).toMatchObject({ state: "done", answer: { words: "Done, I installed it", via: "voice" } });
    expect((await mario.next(deliver)).msg.body).toBe("Casper marked A-1 done (helix), by voice, through Guppy: Install it\nHis words: Done, I installed it");
  });

  it("test 4: the same id twice writes one event and one notice and gives the same result (BOB-442 AC 4)", async () => {
    const { o, mario, g } = await helix();
    const { version } = await read(o);
    const said = { project: "helix", ref: "Q-1", key: "A", words: "The tour", version: version! };
    const first = await voice(g, said, "id-1");
    await mario.next(deliver);
    const before = await counts();
    // Also over a new connection, as after a restart, and when only the space around his words differs.
    g.close();
    const again = await Client.open(await laptopToken(1));
    await again.request({ t: "register", name: "guppy-tools", tools_for: "Guppy" });
    await expect(voice(again, { ...said, words: " The tour " }, "id-1")).resolves.toEqual({ ...first, repeated: true });
    expect(await counts()).toEqual(before);
    expect((await history(o)).filter((e) => e.op === "answer_by_voice")).toHaveLength(1);
    expect(await mario.never(deliver)).toBe(true);
  });

  it("test 4: the same id for another answer is id_reused, and writes nothing (BOB-442 AC 4)", async () => {
    const { o, g } = await helix();
    const { version } = await read(o);
    const said = { project: "helix", ref: "Q-1", key: "A", words: "The tour", version: version! };
    await voice(g, said, "id-1");
    const before = await counts();
    const { key: _, ...keyless } = said;
    const others: Voice[] = [{ ...said, key: "B" }, keyless, { ...said, words: "No tour" }, { ...said, version: said.version + 1 }, { ...said, ref: "A-1" }, { ...said, project: "arcade" }];
    for (const other of others) expect(await voice(g, other, "id-1"), JSON.stringify(other)).toEqual({ outcome: "id_reused", ref: null, seq: expect.any(Number) });
    expect(await counts()).toEqual(before);
    expect((await read(o)).answer).toMatchObject({ key: "A", words: "The tour" });
  });

  it("test 4: an id the name used for another write is id_reused; one of another name's never gives its reply", async () => {
    const { o, picard, g } = await helix();
    const { version } = await read(o);
    const said = { project: "helix", ref: "Q-1", key: "A", words: "The tour", version: version! };
    await runInDurableObject(board(), (_, state) =>
      void state.storage.sql.exec("INSERT INTO op_keys (key, actor, op, at, reply) VALUES ('id-0', ?, 'capture', ?, '{}')", TOOLS, new Date().toISOString()));
    await expect(voice(g, said, "id-0")).resolves.toMatchObject({ outcome: "id_reused" });
    await picard.request({ t: "board_op", as: "Picard", key: "id-1", op: { op: "ask", project: "helix", text: "More?" } });
    expect(await refusal(voice(g, said, "id-1"))).toMatchObject({ code: "invalid", message: "Operation key id-1 is another write's" });
    expect((await read(o)).state).toBe("open");
  });

  it("test 5: edited, answered, withdrawn, or answered and undone after the read: nothing is written, and the outcome says which (BOB-442 AC 5)", async () => {
    const { o, picard, g } = await helix();
    const ask = (text: string) => op(picard, { op: "ask", project: "helix", text, options: [{ key: "A", text: "Yes" }] }, "Picard");
    const cases: Array<[after: (ref: string) => Promise<unknown>, outcome: string, now: object]> = [
      [(ref) => op(picard, { op: "edit_question", project: "helix", ref, set: { options: [{ key: "A", text: "No" }] } }, "Picard"), "changed", { state: "open", options: [{ key: "A", text: "No", recommended: false }] }],
      [(ref) => op(o, { op: "answer_question", project: "helix", ref, key: "A" }), "already_answered", { state: "answered", answer: { key: "A", via: "dashboard" } }],
      [(ref) => op(picard, { op: "withdraw", project: "helix", ref, reason: "moot" }, "Picard"), "withdrawn", { state: "withdrawn" }],
      [async (ref) => op(o, { op: "undo", project: "helix", seq: (await op(o, { op: "answer_question", project: "helix", ref, key: "A" })).seq }), "changed", { state: "open", answer: null }],
    ];
    for (const [n, [after, outcome, now]] of cases.entries()) {
      const { ref } = await ask(`Ask ${n}?`);
      const { version } = await read(o, ref!);
      await after(ref!);
      const before = await counts();
      const said = { project: "helix", ref: ref!, key: "A", words: "Yes", version: version! };
      const got = await voice(g, said, `id-${n}`);
      expect(got, `case ${n}`).toMatchObject({ outcome, ref, repeated: false, question: { ref, ...now } });
      expect(got).not.toHaveProperty("told");
      const present = await read(o, ref!);
      expect((got as { question: QuestionRecord }).question).toEqual(present);
      expect(present.version).not.toBe(version);
      // A refusal is kept too: that id stays refused, and a new one with the present version is judged anew.
      await expect(voice(g, said, `id-${n}`)).resolves.toEqual({ ...got, repeated: true });
      expect(await counts()).toEqual(before);
      if (outcome === "changed") await expect(voice(g, { ...said, version: present.version! }, `id-${n}b`)).resolves.toMatchObject({ outcome: "recorded" });
    }
  });

  it("test 5: a keep is no change; an unknown ref, an unknown option and an option on an action are told apart", async () => {
    const { o, picard, g } = await helix();
    const { version } = await read(o);
    const said = { project: "helix", ref: "Q-1", words: "Yes", version: version! };
    await expect(voice(g, { ...said, ref: "Q-99" })).resolves.toEqual({ outcome: "unknown_ref", ref: null, seq: expect.any(Number), repeated: false });
    await expect(voice(g, { ...said, key: "C" })).resolves.toMatchObject({ outcome: "unknown_option", question: { ref: "Q-1", state: "open" } });
    const action = await read(o, "A-1");
    await expect(voice(g, { ...said, ref: "A-1", key: "A", version: action.version! })).resolves.toMatchObject({ outcome: "unknown_option" });
    await op(picard, { op: "keep", project: "helix", ref: "Q-1", reason: "still current" }, "Picard");
    expect((await read(o)).version).toBe(version);
    await expect(voice(g, said)).resolves.toMatchObject({ outcome: "recorded" });
  });
});

describe("board migration 14, export and import (ADR 0023 §7 test 9)", () => {
  it("adds its two columns to a board at 13, its rules and answers kept", async () => {
    const { o } = await helix();
    await op(o, { op: "answer_question", project: "helix", ref: "Q-1", key: "A" });
    await runInDurableObject(board(), (_, state) => {
      const sql = state.storage.sql;
      const rows = () => ({ grants: sql.exec("SELECT * FROM grants ORDER BY pk").toArray(), questions: sql.exec("SELECT * FROM questions ORDER BY pk").toArray() });
      sql.exec("ALTER TABLE grants DROP COLUMN answers; ALTER TABLE questions DROP COLUMN voice_through;");
      const was = rows();
      sql.exec(BOARD_MIGRATIONS[13]!);
      expect(rows()).toEqual({ grants: was.grants.map((g) => ({ ...g, answers: 0 })), questions: was.questions.map((q) => ({ ...q, voice_through: null })) });
    });
  });

  it("test 9: a board with a voice answer, exported and imported, keeps it; the present backup check takes the document (BOB-442 AC 6)", async () => {
    const { o, g } = await helix();
    const { version } = await read(o);
    const res = (await voice(g, { project: "helix", ref: "Q-1", key: "A", words: "The tour", version: version! })) as Recorded;
    const { answer } = await read(o);
    const by = { kind: "owner", email: "owner@example.com" } as const;
    const raw = await new Response(await board().exportBoard(by)).json();
    // The check of a supervisor from before this (board-backup.ts): its schema has neither field.
    const p = BoardExportV1.shape.projects.element;
    const older = BoardExportV1.extend({
      grants: z.array(BoardExportV1.shape.grants.element.omit({ answers: true })),
      projects: z.array(p.extend({ grants: z.array(p.shape.grants.element.omit({ answers: true })), questions: z.array(p.shape.questions.element.omit({ voice_through: true })) })),
    });
    const seen = older.parse(raw).projects[0]!;
    expect(seen.questions[0]).toMatchObject({ ref: "Q-1", state: "answered", answered_via: "conversation", answered_by: TOOLS });
    expect(seen.questions[0]).not.toHaveProperty("voice_through");

    const doc = await exportDoc(board(), by);
    expect(doc.projects[0]!.questions.map((q) => [q.ref, q.voice_through])).toEqual([["Q-1", "Guppy"], ["A-1", null]]);
    expect(doc.projects[0]!.grants.map((r) => [r.agent, r.answers])).toEqual([["guppy-tools", true], ["Picard", false]]);

    const answers = async () => {
      const o2 = await Client.open(await ownerToken(), { origin: ORIGIN });
      const { grants } = await op(o2, { op: "grants", project: "helix" });
      return { answer: (await read(o2)).answer, last: (await history(o2)).at(-1)!, right: grants.find((r) => r.agent === "guppy-tools")!.answers };
    };
    await reset();
    expect(await importDoc(board(), by, doc)).toMatchObject({ ok: true });
    expect(await answers()).toMatchObject({ answer, last: { op: "answer_by_voice", at: res.recorded.at }, right: true });
    // An older document, without the two fields, imports as an ordinary answer and no right.
    await reset();
    expect(await importDoc(board(), by, older.parse(raw))).toMatchObject({ ok: true });
    expect(await answers()).toMatchObject({ answer: { key: "A", words: "The tour", via: "conversation" }, right: false });
  });
});
