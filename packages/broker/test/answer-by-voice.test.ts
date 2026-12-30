import { type BoardAnswerEvent, type BoardOpInput, BoardExportV1, type BoardResults, type QuestionRecord, type ServerFrame, type VoiceAnswerResult, type VoiceTakeBackResult } from "@bobnet/protocol";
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

describe("taking the right away where another rule gives it (BOB-365 review 1)", () => {
  const AT_MBP1 = "guppy-tools@mbp-1 on helix";
  const base = { op: "grant" as const, agent: "guppy-tools", role: "voice", read: true, items: "none" as const, fields: [] };
  const rules = async (o: Client) => (await op(o, { op: "grants", project: "helix" })).grants;
  const says = (name: string) => `guppy-tools may still answer for Casper by voice, through ${name}. To take that away, name that rule's laptop and project`;
  const answer = async (o: Client, g: Client) => voice(g, { project: "helix", ref: "Q-1", words: "The tour", version: (await read(o)).version! });

  it("without the laptop it is refused, names the rule that gives it and changes nothing", async () => {
    const { o, g } = await helix();
    const was = await rules(o), before = await counts();
    const no = { code: "conflict", message: `Nothing changed: ${says(AT_MBP1)}` };
    expect(await refusal(op(o, { ...base, project: "helix", answers: false }))).toEqual(no);
    // For every project, and for another spelling of the name, the same.
    expect(await refusal(op(o, { ...base, project: "*", agent: "Guppy-Tools", answers: false }))).toMatchObject({ code: "conflict", message: expect.stringContaining(AT_MBP1) });
    expect([await rules(o), await counts()]).toEqual([was, before]);
    // A rule for every laptop that doesn't give it: removing it takes nothing away either.
    await op(o, { ...base, project: "helix" });
    expect(await refusal(op(o, { op: "revoke", project: "helix", agent: "guppy-tools" }))).toEqual(no);
    expect(await rules(o)).toHaveLength(was.length + 1);
    await expect(answer(o, g)).resolves.toMatchObject({ outcome: "recorded" });
  });

  it("where two rules give it, the first to go says that the other still does; an ok without a note means that none does", async () => {
    for (const take of ["grant", "revoke"] as const) {
      const { o, g } = await helix();
      await op(o, { ...base, project: "*", laptop: "*", answers: true });
      const away = (project: string, laptop: string) => op(o, take === "revoke" ? { op: "revoke", project, agent: "guppy-tools", laptop } : { ...base, project, laptop, answers: false });
      expect((await away("helix", "mbp-1")).note).toBe(says("guppy-tools@* on *"));
      await expect(answer(o, g)).resolves.toMatchObject({ outcome: "recorded" });
      expect(await away("*", "*")).not.toHaveProperty("note");
      const a = await read(o, "A-1");
      expect(await refusal(voice(g, { project: "helix", ref: "A-1", words: "Done", version: a.version! }))).toMatchObject({ code: "forbidden" });
      await reset();
    }
  });

  it("a rule for another laptop or another project is no hindrance", async () => {
    const { o } = await helix();
    await op(o, { op: "create_project", key: "arcade", name: "Arcade", prefix: "ARC" });
    await op(o, { ...base, project: "helix", laptop: "mbp-2", answers: true });
    await op(o, { ...base, project: "arcade", laptop: "mbp-1", answers: true });
    expect(await grant(o, "helix", { answers: false })).not.toHaveProperty("note");
    expect(await op(o, { op: "revoke", project: "helix", agent: "guppy-tools", laptop: "mbp-1" })).not.toHaveProperty("note");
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

describe("undo of a voice answer (ADR 0023 §4, §7 test 6; BOB-443 AC 1)", () => {
  /** Q-1 and A-1 answered by voice, their notices taken by the lead and the asker. */
  async function answered() {
    const h = await helix();
    const say = async (ref: string, key?: string) =>
      (await voice(h.g, { project: "helix", ref, ...(key ? { key } : {}), words: "As I said", version: (await read(h.o, ref)).version! }, `id-${ref}`)) as Recorded;
    const [q, a] = [await say("Q-1", "A"), await say("A-1")];
    for (const c of [h.mario, h.picard]) for (let i = 0; i < 2; i++) await c.next(deliver);
    return { ...h, q, a };
  }
  const later = (ms: number) => vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + ms });

  it("test 6: the owner takes back a voice answer and a voice done mark, hours later; the lead and the asker hear it, and a second undo is refused", async () => {
    const { o, mario, picard, q, a } = await answered();
    // A minute short of the 24 hours.
    later(DAY_MS - 60_000);
    const undone = await op(o, { op: "undo", project: "helix", seq: q.seq });
    expect(undone.told).toEqual(["Mario@mbp-2", "Picard@mbp-1"]);
    for (const c of [mario, picard]) {
      const { msg } = await c.next(deliver);
      expect(msg.body).toBe("Casper withdrew his answer to Q-1 (helix), given by voice, through Guppy; it is open again: Which tour?\nWithdrawn option: A\nWithdrawn words: As I said");
    }
    expect(await read(o)).toMatchObject({ state: "open", answer: null, version: undone.seq });
    expect((await history(o)).at(-1)).toMatchObject({
      op: "undo",
      undo_of: q.seq,
      changes: expect.arrayContaining([{ field: "answered_via", old: "voice", new: null }, { field: "voice_through", old: "Guppy", new: null }]),
    });
    expect(await refusal(op(o, { op: "undo", project: "helix", seq: q.seq }))).toEqual({ code: "conflict", message: `Event ${q.seq} on Q-1 is undone already` });

    await op(o, { op: "undo", project: "helix", seq: a.seq });
    for (const c of [mario, picard]) expect((await c.next(deliver)).msg.body).toContain("Casper withdrew his done mark on A-1 (helix), given by voice, through Guppy; it is open again");
    expect((await read(o, "A-1")).state).toBe("open");

    // Answered anew, by another way: it has nothing of the voice answer, and the old event stays undone.
    await op(o, { op: "answer_question", project: "helix", ref: "Q-1", key: "B" });
    expect((await read(o)).answer).toEqual({ key: "B", words: null, by: expect.any(String), at: expect.any(String), via: "dashboard" });
    expect(await refusal(op(o, { op: "undo", project: "helix", seq: q.seq }))).toMatchObject({ code: "conflict" });
  });

  it("test 6: nobody else can: not the lead with every right, nor the tools name", async () => {
    const { o, picard, g, q } = await answered();
    await op(o, { op: "grant", project: "helix", agent: "Picard", role: "lead", read: true, items: "all", fields: ["criteria"], sessions: true, questions: true, admin: true, answers: true });
    const undo = { op: "undo", project: "helix", seq: q.seq } as const;
    expect(await refusal(op(picard, undo, "Picard"))).toMatchObject({ code: "forbidden", message: expect.stringContaining("only the owner may") });
    expect(await refusal(op(g, undo, "guppy-tools"))).toMatchObject({ code: "forbidden", message: expect.stringContaining("isn't taken from it") });
    expect((await read(o)).state).toBe("answered");
  });

  it("test 6: not after 24 hours, while his dashboard answer keeps its two minutes", async () => {
    const { o, picard, q, a } = await answered();
    await op(picard, { op: "ask", project: "helix", text: "On the dashboard?" }, "Picard");
    const typed = await op(o, { op: "answer_question", project: "helix", ref: "Q-2", words: "Yes" });
    later(121_000);
    expect(await refusal(op(o, { op: "undo", project: "helix", seq: typed.seq }))).toMatchObject({ code: "conflict", message: expect.stringContaining("two minutes") });
    await op(o, { op: "undo", project: "helix", seq: a.seq });
    vi.useRealTimers();
    later(DAY_MS + 1000);
    expect(await refusal(op(o, { op: "undo", project: "helix", seq: q.seq }))).toEqual({ code: "conflict", message: "Too late to undo Q-1's answer: Undo lasts 24 hours for an answer by voice; ask the lead to reopen it" });
    expect((await read(o)).state).toBe("answered");
  });

  it("test 6: whoever was told hears it, also when the project's lead is another by then", async () => {
    const { o, mario, q } = await answered();
    const riker = await agent(2, "Riker");
    await runInDurableObject(board(), (_, state) => void state.storage.sql.exec("UPDATE projects SET lead = 'Riker@mbp-2'"));
    expect((await op(o, { op: "undo", project: "helix", seq: q.seq })).told).toEqual(["Riker@mbp-2", "Picard@mbp-1", "Mario@mbp-2"]);
    for (const c of [mario, riker]) expect((await c.next(deliver)).msg.body).toContain("Casper withdrew his answer to Q-1");
  });

  it("a repeat of the answer's id says that it no longer stands, and writes nothing", async () => {
    const { o, g, q } = await answered();
    const said = { project: "helix", ref: "Q-1", key: "A", words: "As I said", version: (await history(o)).at(-2)!.seq };
    await expect(voice(g, said, "id-Q-1")).resolves.toMatchObject({ outcome: "recorded", repeated: true, stands: true });
    await op(o, { op: "undo", project: "helix", seq: q.seq });
    const before = await counts();
    await expect(voice(g, said, "id-Q-1")).resolves.toEqual({ ...q, repeated: true, stands: false });
    // Nor does it stand when he has answered otherwise since.
    await op(o, { op: "answer_question", project: "helix", ref: "Q-1", key: "B" });
    await expect(voice(g, said, "id-Q-1")).resolves.toMatchObject({ repeated: true, stands: false });
    expect((await counts()).events).toBe(before.events + 1);
  });

  it("the notice names the criteria ticked on the answer, which stay ticked, where they are now", async () => {
    const { o, mario, picard, q } = await answered();
    const poe = await Client.open(await laptopToken(1));
    await poe.request({ t: "register", name: "poe", supervisor: true, projects: ["helix"] });
    const criteria = ["one", "two", "three", "four", "five"].map((text) => ({ text, casper_gate: true }));
    await op(o, { op: "create", project: "helix", kind: "feature", type: "increment", title: "Tour", criteria });
    await op(o, { op: "create", project: "helix", kind: "feature", type: "increment", title: "Later" });
    const change = (c: object) => op(picard, { op: "criteria", project: "helix", ref: "LAND-1", change: c } as never, "Picard");
    const ruling = { ref: "Q-1" };
    for (const n of [1, 2, 3, 4]) await change({ action: "check", n, evidence: "seen", ruling });
    await change({ action: "uncheck", n: 2, reason: "not yet", ruling });
    await change({ action: "move", n: 3, to: "LAND-2", reason: "belongs there", ruling });
    // Ticked again on something else he said: it no longer rests on this answer.
    await change({ action: "check", n: 4, evidence: "seen again", ruling: { words: "Four is fine", where: "a call", when: "today" } });
    await change({ action: "check", n: 5, evidence: "seen", ruling: { ref: "A-1" } });

    await op(o, { op: "undo", project: "helix", seq: q.seq });
    const line = "Ticked on that answer, and still ticked until someone unticks it: LAND-1 AC 1, LAND-2 AC 1";
    for (const c of [mario, picard]) expect((await c.next(deliver)).msg.body.split("\n")).toContain(line);
    const json = JSON.parse((await poe.next(deliver)).msg.body) as BoardAnswerEvent;
    expect(json).toMatchObject({ state: "withdrawn", ref: "Q-1", ticked: ["LAND-1 AC 1", "LAND-2 AC 1"] });
    const first = async (ref: string) => (await op(o, { op: "get", project: "helix", ref })).item!.criteria[0]!;
    // They stay ticked, each saying on its ruling that the answer was undone, until somebody unticks them (BOB-262 AC 2).
    const undoneAt = (await history(o)).at(-1)!.at;
    expect(await first("LAND-1")).toMatchObject({ n: 1, state: "checked", rulings: [{ act: "check", ref: "Q-1", words: "As I said", answer: { undone_at: undoneAt } }] });
    // The moved one's acts are on the criterion that it came from.
    expect(await first("LAND-2")).toMatchObject({ n: 1, state: "checked", moved_from: "LAND-1 ac #3", rulings: [] });
    await op(o, { op: "criteria", project: "helix", ref: "LAND-1", change: { action: "uncheck", n: 1, reason: "He took the answer back" } });
    expect(await first("LAND-1")).toMatchObject({ n: 1, state: "open" });
    expect(await first("LAND-2")).toMatchObject({ n: 1, state: "checked" });

    // Answered and undone again: what was ticked on the first answer isn't named as ticked on the second.
    const typed = await op(o, { op: "answer_question", project: "helix", ref: "Q-1", key: "B" });
    for (const c of [mario, picard]) await c.next(deliver);
    await op(o, { op: "undo", project: "helix", seq: typed.seq });
    expect((await mario.next(deliver)).msg.body).not.toContain("Ticked on that answer");
  });
});

describe("a voice answer as a ruling (ADR 0023 §6, §7 test 7; BOB-443 AC 2)", () => {
  it("test 7: a Casper-gated criterion is ticked with one made under the right, and stays so after the right is taken away; without the right there is none to cite", async () => {
    const { o, picard, g } = await helix();
    await op(o, { op: "create", project: "helix", kind: "feature", type: "increment", title: "Tour", criteria: [{ text: "Casper likes it", casper_gate: true }, { text: "Casper has it", casper_gate: true }] });
    const tick = (n: number, ref: string) => op(picard, { op: "criteria", project: "helix", ref: "LAND-1", change: { action: "check", n, evidence: "his answer", ruling: { ref } } }, "Picard");
    const first = async () => (await op(o, { op: "get", project: "helix", ref: "LAND-1" })).item!.criteria[0]!;

    await voice(g, { project: "helix", ref: "Q-1", key: "A", words: "The tour", version: (await read(o)).version! });
    await tick(1, "Q-1");
    const ticked = await first();
    expect(ticked).toMatchObject({ state: "checked", checked_by: "Picard@mbp-1", rulings: [{ act: "check", ref: "Q-1", words: "The tour" }] });
    await grant(o, "helix", { answers: false });
    expect(await first()).toEqual(ticked);

    expect(await refusal(voice(g, { project: "helix", ref: "A-1", words: "Done", version: (await read(o, "A-1")).version! }))).toMatchObject({ code: "forbidden" });
    expect(await refusal(tick(2, "A-1"))).toMatchObject({ code: "invalid", message: "A-1 is open: only an answered question or a done action is a ruling" });
    // The answer given while the right was there still serves for another criterion.
    await expect(tick(2, "Q-1")).resolves.toMatchObject({ ref: "LAND-1" });
  });
});

describe("a ruling whose cited answer was undone or given again (ADR 0023 §4; BOB-262 AC 1)", () => {
  const later = (ms: number) => vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + ms });
  const gated = (n: number) => Array.from({ length: n }, (_, i) => ({ text: `Casper accepts ${i + 1}`, casper_gate: true }));
  const rulings = async (o: Client) => (await op(o, { op: "get", project: "helix", ref: "LAND-1" })).item!.criteria.map((c) => c.rulings!);
  const lastAt = async (o: Client, ref = "Q-1") => (await history(o, ref)).at(-1)!.at;

  it("says when it was undone and when it was given again, keeps what he had said, and never shows the answer of now; the same after an export and an import", async () => {
    const { o, picard, g } = await helix();
    await op(o, { op: "create", project: "helix", kind: "feature", type: "increment", title: "Tour", criteria: gated(3) });
    const tick = (n: number, ruling: object) => op(picard, { op: "criteria", project: "helix", ref: "LAND-1", change: { action: "check", n, evidence: "his answer", ruling } } as never, "Picard");
    const say = async (key: string, words: string) => (await voice(g, { project: "helix", ref: "Q-1", key, words, version: (await read(o)).version! })) as Recorded;

    // While the answer stands: his words, and nothing more.
    const one = await say("A", "The tour");
    await tick(1, { ref: "Q-1" });
    await tick(2, { words: "Two is fine", where: "a call", when: "today" });
    const stands = { act: "check", ref: "Q-1", words: "The tour", where: null, when: null, by: "Picard@mbp-1", at: expect.any(String) };
    expect((await rulings(o))[0]).toEqual([stands]);

    // Undone, hours later: the words he had said, never "done", and when he took them back. The criterion stays ticked.
    later(3 * 60 * 60 * 1000);
    await op(o, { op: "undo", project: "helix", seq: one.seq });
    const undone = await lastAt(o);
    expect(undone).not.toBe(one.recorded.at);
    expect((await read(o)).state).toBe("open");
    expect((await rulings(o))[0]).toEqual([{ ...stands, answer: { undone_at: undone } }]);
    expect((await op(o, { op: "get", project: "helix", ref: "LAND-1" })).item!.criteria[0]).toMatchObject({ state: "checked" });
    // A quote isn't an answer on the board: it never has the field.
    expect((await rulings(o))[1]).toEqual([{ act: "check", ref: null, words: "Two is fine", where: "a call", when: "today", by: "Picard@mbp-1", at: expect.any(String) }]);

    // Given again, with other words: still what he had said then, with when he answered again. An act on the new answer has its words.
    later(60_000);
    const two = await op(o, { op: "answer_question", project: "helix", ref: "Q-1", key: "B", words: "No tour after all" });
    const again = await lastAt(o);
    expect((await rulings(o))[0]).toEqual([{ ...stands, answer: { undone_at: undone, again_at: again } }]);
    await tick(3, { ref: "Q-1" });
    expect((await rulings(o))[2]).toEqual([{ ...stands, words: "No tour after all" }]);

    // Undone again: no answer stands, so none was given again; each ruling has the undo of its own answer.
    later(60_000);
    await op(o, { op: "undo", project: "helix", seq: two.seq });
    const undone2 = await lastAt(o);
    expect(await rulings(o)).toMatchObject([[{ words: "The tour", answer: { undone_at: undone } }], [{ words: "Two is fine" }], [{ words: "No tour after all", answer: { undone_at: undone2 } }]]);
    expect((await rulings(o))[0]![0]!.answer).not.toHaveProperty("again_at");

    // Given again with the very same words: it is another answer all the same.
    later(60_000);
    const three = await say("A", "The tour");
    const all = await rulings(o);
    expect(all).toMatchObject([[{ words: "The tour", answer: { undone_at: undone, again_at: three.recorded.at } }], [{}], [{ words: "No tour after all", answer: { undone_at: undone2, again_at: three.recorded.at } }]]);
    for (const r of all.flat()) expect(typeof r.words).toBe("string");

    // Exported and imported: the events come over in their order, and each ruling reads the same.
    const by = { kind: "owner", email: "owner@example.com" } as const;
    const doc = await exportDoc(board(), by);
    await reset();
    expect(await importDoc(board(), by, doc)).toMatchObject({ ok: true });
    expect(await rulings(await Client.open(await ownerToken(), { origin: ORIGIN }))).toEqual(all);
  });

  it("an undone done mark and an undone pick keep what they were; an option's text edited since isn't shown as his pick; withdrawn after the undo is undone, not given again", async () => {
    const { o, picard } = await helix();
    await op(o, { op: "create", project: "helix", kind: "feature", type: "increment", title: "Tour", criteria: gated(2) });
    const act = (change: object) => op(picard, { op: "criteria", project: "helix", ref: "LAND-1", change } as never, "Picard");
    const pick = await op(o, { op: "answer_question", project: "helix", ref: "Q-1", key: "A" });
    const mark = await op(o, { op: "mark_done", project: "helix", ref: "A-1" });
    await act({ action: "check", n: 1, evidence: "his pick", ruling: { ref: "Q-1" } });
    await act({ action: "check", n: 2, evidence: "his mark", ruling: { ref: "A-1" } });
    await act({ action: "uncheck", n: 2, reason: "not yet", ruling: { ref: "A-1" } });
    expect(await rulings(o)).toMatchObject([[{ ref: "Q-1", words: "A: The guided tour" }], [{ act: "check", ref: "A-1", words: "done" }, { act: "uncheck", ref: "A-1", words: "done" }]]);
    for (const r of (await rulings(o)).flat()) expect(r).not.toHaveProperty("answer");

    await op(o, { op: "undo", project: "helix", seq: pick.seq });
    const undone = await lastAt(o);
    await op(o, { op: "undo", project: "helix", seq: mark.seq });
    const unmarked = await lastAt(o, "A-1");
    // The pick as it was, and a mark without a note is still "done": the field says that neither is his word now.
    expect(await rulings(o)).toEqual([
      [expect.objectContaining({ words: "A: The guided tour", answer: { undone_at: undone } })],
      [expect.objectContaining({ act: "check", words: "done", answer: { undone_at: unmarked } }), expect.objectContaining({ act: "uncheck", words: "done", answer: { undone_at: unmarked } })],
    ]);

    // The option now says something he never picked: the key alone.
    await op(picard, { op: "edit_question", project: "helix", ref: "Q-1", set: { options: [{ key: "A", text: "No tour at all" }, { key: "B", text: "None" }] } }, "Picard");
    expect((await rulings(o))[0]).toEqual([expect.objectContaining({ words: "A", answer: { undone_at: undone } })]);
    // He picks B: what stands now is never shown on the act made on A.
    await op(o, { op: "answer_question", project: "helix", ref: "Q-1", key: "B" });
    expect((await rulings(o))[0]).toEqual([expect.objectContaining({ words: "A", answer: { undone_at: undone, again_at: await lastAt(o) } })]);

    await op(picard, { op: "withdraw", project: "helix", ref: "A-1", reason: "No longer needed" }, "Picard");
    expect((await read(o, "A-1")).state).toBe("withdrawn");
    expect((await rulings(o))[1]![0]).toEqual(expect.objectContaining({ words: "done", answer: { undone_at: unmarked } }));
  });
});

describe("what the voice tools' reads need (ADR 0023 §3; BOB-444)", () => {
  const waits = (c: Client, as?: string) => op(c, { op: "waits", since: new Date(Date.now() - 2 * DAY_MS).toISOString() }, as);
  const later = (ms: number) => vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + ms });

  it("a wait has its question's version, which an edit and an undone answer change and a keep doesn't; a bug's has none (AC 1)", async () => {
    const { o, picard, g } = await helix();
    await op(o, { op: "capture", project: "helix", capture_id: crypto.randomUUID(), title: "It stops", type: "bug", bug_where: "production", blocks_use: true });
    const versions = async () => {
      const all = (await waits(g, "guppy-tools")).waits;
      const [w, a, bug] = [all.find((x) => x.ref === "Q-1")!, all.find((x) => x.ref === "A-1")!, all.find((x) => x.kind === "bug")!];
      expect(w.version).toBe((await read(g, "Q-1", "guppy-tools")).version);
      expect(a.version).toBe((await read(g, "A-1", "guppy-tools")).version);
      expect(bug).not.toHaveProperty("version");
      expect(w.version).toBe((await history(o)).filter((e) => e.op !== "keep").at(-1)!.seq);
      return w.version!;
    };
    const asked = await versions();
    await op(picard, { op: "keep", project: "helix", ref: "Q-1", reason: "Still open" }, "Picard");
    expect(await versions()).toBe(asked);
    const edit = await op(picard, { op: "edit_question", project: "helix", ref: "Q-1", set: { text: "Which tour now?" } }, "Picard");
    expect(await versions()).toBe(edit.seq);
    // The version of the wait is one that an answer by voice is taken with.
    const res = await voice(g, { project: "helix", ref: "Q-1", key: "A", words: "The tour", version: edit.seq });
    expect(res.outcome).toBe("recorded");
    const undone = await op(o, { op: "undo", project: "helix", seq: res.seq });
    expect(await versions()).toBe(undone.seq);
  });

  it("the answered list has voice answers too, each with its way, whom he spoke to, and what undoes it until when (AC 3)", async () => {
    const { o, picard, g } = await helix();
    for (const text of ["By hand?", "In a conversation?"]) await op(picard, { op: "ask", project: "helix", text }, "Picard");
    const q1 = (await voice(g, { project: "helix", ref: "Q-1", key: "A", words: "The tour", version: (await read(o)).version! })) as Recorded;
    const a1 = (await voice(g, { project: "helix", ref: "A-1", words: "Installed", version: (await read(o, "A-1")).version! })) as Recorded;
    const q2 = await op(o, { op: "answer_question", project: "helix", ref: "Q-2", words: "Yes" });
    await op(picard, { op: "record_answer", project: "helix", ref: "Q-3", words: "No" }, "Picard");
    const listed = async () => new Map((await waits(o)).answered.map((x) => [x.ref, x]));

    const all = await listed();
    expect([...all.keys()].sort()).toEqual(["A-1", "Q-1", "Q-2"]);
    expect(all.get("Q-1")).toEqual({
      project: "helix", ref: "Q-1", kind: "question", text: "Which tour?", key: "A", words: "The tour", at: q1.recorded.at,
      via: "voice", through: "Guppy", undo: { seq: q1.seq, until: q1.undo_until },
    });
    expect(all.get("A-1")).toMatchObject({ kind: "action", key: null, words: "Installed", via: "voice", through: "Guppy", undo: { seq: a1.seq, until: a1.undo_until } });
    const typed = all.get("Q-2")!;
    expect(typed).toMatchObject({ via: "dashboard", undo: { seq: q2.seq, until: new Date(Date.parse(typed.at) + 120_000).toISOString() } });
    expect(typed).not.toHaveProperty("through");

    // Two minutes on, only the voice answers can be undone, with the seq the list gave; an undone one leaves it.
    later(121_000);
    expect((await listed()).get("Q-2")!.undo).toBeNull();
    await op(o, { op: "undo", project: "helix", seq: (await listed()).get("Q-1")!.undo!.seq });
    expect([...(await listed()).keys()].sort()).toEqual(["A-1", "Q-2"]);
    vi.useRealTimers();
    later(DAY_MS + 1000);
    expect((await listed()).get("A-1")).toMatchObject({ via: "voice", undo: null });
  });

  it("a reader from before the new fields still parses the replies, and sees what it saw (AC 4)", async () => {
    const { o, g } = await helix();
    await op(o, { op: "answer_question", project: "helix", ref: "Q-1", key: "A" });
    await voice(g, { project: "helix", ref: "A-1", words: "Installed", version: (await read(o, "A-1")).version! });
    await op(o, { op: "ask", project: "helix", text: "And now?" });
    // The shapes as they were: every field that a reader had is there with its type, and what it doesn't know it drops.
    const Answered = z.object({ project: z.string(), ref: z.string(), kind: z.enum(["question", "action"]), text: z.string(), key: z.string().nullable(), words: z.string().nullable(), at: z.iso.datetime() });
    const Wait = z.object({
      project: z.string(), kind: z.enum(["question", "action", "review_gate", "bug"]), ref: z.string(), feature: z.string().nullable(), text: z.string(),
      recommended: z.object({ key: z.string(), text: z.string() }).nullable(), context: z.string().nullable(),
      holds: z.object({ items: z.array(z.string()), sessions: z.array(z.unknown()), releases: z.array(z.string()) }), waiting_sessions: z.array(z.unknown()),
      needed_before: z.unknown().nullable(), asked_by: z.string().nullable(), since: z.iso.datetime(), blocking: z.boolean(), urgent: z.boolean(), edits: z.array(z.unknown()),
      fix: z.null(), stale: z.null(), kept: z.null(),
    });
    const Row = z.object({
      project: z.object({ key: z.string() }), release: z.null(), release_number: z.null(), done_unclosed: z.array(z.unknown()), open: z.array(z.unknown()), tracks: z.array(z.unknown()), next_ready: z.null(),
      waits_on_you: z.string().nullable(), backlog: z.object({}), no_release: z.object({}), ci: z.array(z.unknown()), usual: z.array(z.unknown()), spent: z.array(z.unknown()),
    });
    const w = z.object({ waits: z.array(Wait), answered: z.array(Answered) }).parse(await waits(o));
    expect(w.waits.map((x) => x.ref)).toEqual(["Q-2"]);
    expect(w.waits[0]).not.toHaveProperty("version");
    expect(w.answered.map((x) => [x.ref, x.key, x.words]).sort()).toEqual([["A-1", null, "Installed"], ["Q-1", "A", null]]);
    const row = z.object({ projects: z.array(Row) }).parse(await op(o, { op: "overview" })).projects[0]!;
    expect(row.project.key).toBe("helix");
    expect(row).not.toHaveProperty("running");
  });
});

type Back = Omit<Extract<BoardOpInput, { op: "take_back_by_voice" }>, "op">;
type TakenBack = Extract<VoiceTakeBackResult, { outcome: "taken_back" }>;
const back = (g: Client, b: Back, key: string): Promise<VoiceTakeBackResult> => g.request({ t: "board_op", as: "guppy-tools", key, op: { op: "take_back_by_voice", ...b } });

/** Q-1 (option A) and A-1 answered by voice under `first` and `first-a`, the notices taken by the lead, the asker and poe, the project's supervisor. */
async function recorded() {
  const h = await helix();
  const poe = await Client.open(await laptopToken(1));
  await poe.request({ t: "register", name: "poe", supervisor: true, projects: ["helix"] });
  const saidQ: Voice = { project: "helix", ref: "Q-1", key: "A", words: "The tour", version: (await read(h.o)).version! };
  const saidA: Voice = { project: "helix", ref: "A-1", words: "Done", version: (await read(h.o, "A-1")).version! };
  const q = (await voice(h.g, saidQ, "first")) as Recorded;
  const a = (await voice(h.g, saidA, "first-a")) as Recorded;
  const hears = [h.mario, h.picard, poe];
  const quiet = async () => {
    for (const c of hears) expect(await c.never(deliver, 50)).toBe(true);
  };
  for (const c of hears) for (let i = 0; i < 2; i++) await c.next(deliver);
  return { ...h, poe, hears, quiet, saidQ, saidA, q, a };
}
const later = (ms: number) => vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + ms });
const fixB = { project: "helix", ref: "Q-1", key: "B", words: "No, I meant none", replaces: "first" } as const;
const forget = { project: "helix", ref: "Q-1", takes_back: "first", words: "Forget it" } as const;
const keys = () => runInDurableObject(board(), (_, state) => state.storage.sql.exec<{ key: string; op: string; actor: string; at: string; reply: string }>("SELECT * FROM op_keys ORDER BY key").toArray());
const gatedOn = async (o: Client, picard: Client, ref: string) => {
  await op(o, { op: "create", project: "helix", kind: "feature", type: "increment", title: "Tour", criteria: [{ text: "Casper accepts", casper_gate: true }] });
  await op(picard, { op: "criteria", project: "helix", ref: "LAND-1", change: { action: "check", n: 1, evidence: "his answer", ruling: { ref } } }, "Picard");
};
const criterion = async (o: Client) => (await op(o, { op: "get", project: "helix", ref: "LAND-1" })).item!.criteria[0]!;

describe("a correction by voice (ADR 0023 §7 tests 19 to 30; BOB-458 AC 1 to 4)", () => {
  it("test 19: the new answer holds, by voice, for 24 hours of its own; the history has the undo of the first and the new one; an action stays done with the new words", async () => {
    const { o, g, q, a } = await recorded();
    later(60_000);
    const fixed = (await voice(g, fixB, "fix")) as Recorded;
    expect(fixed).toMatchObject({ outcome: "recorded", repeated: false, stands: true, recorded: { key: "B", option: "None", words: "No, I meant none", via: "voice", through: "Guppy", by: TOOLS } });
    expect(Date.parse(fixed.undo_until) - Date.parse(fixed.recorded.at)).toBe(DAY_MS);
    expect(fixed.recorded.at).not.toBe(q.recorded.at);
    expect(await read(o)).toMatchObject({ state: "answered", version: fixed.seq, answer: { key: "B", words: "No, I meant none", at: fixed.recorded.at, via: "voice", through: "Guppy" } });
    const [undo, answer] = (await history(o)).slice(-2);
    expect(undo).toMatchObject({ op: "undo", undo_of: q.seq, at: fixed.recorded.at, actor: { who: TOOLS }, changes: expect.arrayContaining([{ field: "answer_key", old: "A", new: null }, { field: "voice_through", old: "Guppy", new: null }]) });
    expect(answer).toMatchObject({ op: "answer_by_voice", seq: fixed.seq, at: fixed.recorded.at, actor: { who: TOOLS }, changes: expect.arrayContaining([{ field: "answer_key", old: null, new: "B" }, { field: "state", old: "open", new: "answered" }]) });

    const action = (await voice(g, { project: "helix", ref: "A-1", words: "Installed, but it won't open", replaces: "first-a" }, "fix-a")) as Recorded;
    expect(action).toMatchObject({ outcome: "recorded", recorded: { kind: "action", key: null, words: "Installed, but it won't open" } });
    expect(await read(o, "A-1")).toMatchObject({ state: "done", answer: { words: "Installed, but it won't open", via: "voice" } });
    expect((await history(o, "A-1")).slice(-2)).toMatchObject([{ op: "undo", undo_of: a.seq }, { op: "answer_by_voice", seq: action.seq }]);
  });

  it("test 19: when the write fails in the middle, the first answer stands and nobody is told; the same call then replaces once", async () => {
    const { o, g, quiet, q } = await recorded();
    const before = await counts();
    await runInDurableObject(board(), (_, state) =>
      void state.storage.sql.exec("CREATE TRIGGER fails BEFORE INSERT ON events WHEN NEW.op = 'answer_by_voice' BEGIN SELECT RAISE(ABORT, 'no'); END"));
    await refusal(voice(g, fixB, "fix"));
    expect(await counts()).toEqual(before);
    expect(await read(o)).toMatchObject({ state: "answered", version: q.seq, answer: { key: "A", words: "The tour" } });
    await quiet();
    await runInDurableObject(board(), (_, state) => void state.storage.sql.exec("DROP TRIGGER fails"));
    await expect(voice(g, fixB, "fix")).resolves.toMatchObject({ outcome: "recorded", repeated: false });
    expect(await counts()).toEqual({ events: before.events + 2, notices: before.notices + 1 });
  });

  it("test 20: one notice to the lead, the asker and whoever was told of the first: what holds, that the first is withdrawn, and what was ticked on it", async () => {
    const { o, picard, g, mario, poe, quiet, q } = await recorded();
    await gatedOn(o, picard, "Q-1");
    const riker = await agent(2, "Riker");
    await runInDurableObject(board(), (_, state) => void state.storage.sql.exec("UPDATE projects SET lead = 'Riker@mbp-2'"));
    const fixed = (await voice(g, fixB, "fix")) as Recorded;
    expect(fixed.told).toEqual(["Riker@mbp-2", "Picard@mbp-1", "Mario@mbp-2", "poe@mbp-1"]);
    for (const c of [riker, picard, mario]) {
      expect((await c.next(deliver)).msg.body).toBe(
        "Casper answered Q-1 (helix), by voice, through Guppy: Which tour?\nOption B: None\nHis words: No, I meant none\n" +
          `This replaces what he said at ${q.recorded.at}, which is withdrawn.\nWithdrawn option: A\nWithdrawn words: The tour\n` +
          "Ticked on that answer, and still ticked until someone unticks it: LAND-1 AC 1",
      );
    }
    expect(JSON.parse((await poe.next(deliver)).msg.body)).toMatchObject({
      event: "answer", seq: fixed.seq, state: "answered", key: "B", via: "voice", through: "Guppy",
      replaces: { key: "A", option: "The guided tour", words: "The tour", at: q.recorded.at }, ticked: ["LAND-1 AC 1"],
    });
    await quiet();
  });

  it("test 23: with the right taken away it is refused and the first answer stands; one recorded before still gives its result", async () => {
    const { o, g } = await recorded();
    const a = await voice(g, { project: "helix", ref: "A-1", words: "Not yet open", replaces: "first-a" }, "fix-a");
    await grant(o, "helix", { answers: false });
    const before = await counts();
    expect(await refusal(voice(g, fixB, "fix"))).toMatchObject({ code: "forbidden", message: expect.stringContaining("may not answer for Casper by voice on helix") });
    await expect(voice(g, { project: "helix", ref: "A-1", words: "Not yet open", replaces: "first-a" }, "fix-a")).resolves.toEqual({ ...a, repeated: true });
    expect(await counts()).toEqual(before);
    expect((await read(o)).answer).toMatchObject({ key: "A" });
  });

  it("test 24: a correction is corrected by its own id, not by the first's; a second correction of the first is already_answered", async () => {
    const { o, g } = await recorded();
    await voice(g, fixB, "fix");
    await expect(voice(g, { ...fixB, key: "A", words: "The tour after all" }, "fix-2")).resolves.toMatchObject({ outcome: "already_answered", question: { answer: { key: "B" } } });
    later(DAY_MS - 60_000);
    await expect(voice(g, { ...fixB, key: "A", words: "The tour after all", replaces: "fix" }, "fix-3")).resolves.toMatchObject({ outcome: "recorded", recorded: { key: "A" } });
    expect((await read(o)).answer).toMatchObject({ key: "A", words: "The tour after all" });
  });

  it("test 25: the correcting call again, over a new connection too, replaces once; with anything else it is id_reused; the first id gives its result with stands false", async () => {
    const { o, g, saidQ, q } = await recorded();
    const fixed = await voice(g, fixB, "fix");
    const before = await counts();
    g.close();
    const again = await Client.open(await laptopToken(1));
    await again.request({ t: "register", name: "guppy-tools", tools_for: "Guppy" });
    await expect(voice(again, fixB, "fix")).resolves.toEqual({ ...fixed, repeated: true });
    const { replaces: _, ...rest } = fixB;
    for (const other of [{ ...fixB, replaces: "first-a" }, { ...rest, version: saidQ.version! }]) await expect(voice(again, other, "fix")).resolves.toMatchObject({ outcome: "id_reused" });
    await expect(voice(again, saidQ, "first")).resolves.toEqual({ ...q, repeated: true, stands: false });
    expect(await counts()).toEqual(before);
    expect((await read(o)).answer).toMatchObject({ key: "B" });
  });

  it("test 26: version and replaces both, or neither, is invalid and writes nothing", async () => {
    const { g, saidQ } = await recorded();
    const before = await counts();
    const { replaces: _, ...neither } = fixB;
    for (const bad of [{ ...fixB, version: saidQ.version! }, neither]) expect(await refusal(voice(g, bad, "fix"))).toMatchObject({ code: "invalid" });
    expect(await counts()).toEqual(before);
  });

  it("test 27: a ruling that cited the first shows what he had said then, when it was undone and when he answered again, also with the same words; it stays ticked", async () => {
    const { o, picard, g } = await recorded();
    await gatedOn(o, picard, "Q-1");
    later(60_000);
    const fixed = (await voice(g, { ...fixB, words: "The tour" }, "fix")) as Recorded;
    const at = fixed.recorded.at;
    expect(await criterion(o)).toMatchObject({ state: "checked", rulings: [{ ref: "Q-1", words: "The tour", answer: { undone_at: at, again_at: at } }] });
  });

  it("test 28: the dashboard's Undo of a correction opens the question for everyone who was told; the first answer doesn't come back", async () => {
    const { o, mario, picard, g, q } = await recorded();
    const fixed = await voice(g, fixB, "fix");
    for (const c of [mario, picard]) await c.next(deliver);
    expect(await refusal(op(o, { op: "undo", project: "helix", seq: q.seq }))).toMatchObject({ code: "conflict", message: expect.stringContaining("undone already") });
    const riker = await agent(2, "Riker");
    await runInDurableObject(board(), (_, state) => void state.storage.sql.exec("UPDATE projects SET lead = 'Riker@mbp-2'"));
    await op(o, { op: "undo", project: "helix", seq: fixed.seq });
    expect(await read(o)).toMatchObject({ state: "open", answer: null });
    for (const c of [mario, picard, riker]) expect((await c.next(deliver)).msg.body).toContain("Withdrawn option: B");
  });

  it("test 29: exported and imported, the history and the ruling are the same; an answer from before the import can't be named", async () => {
    const { o, picard, g } = await recorded();
    await gatedOn(o, picard, "Q-1");
    await voice(g, fixB, "fix");
    const seen = async (c: Client) => {
      const events = await history(c);
      const nth = new Map(events.map((e, i) => [e.seq, i]));
      return { ruling: (await criterion(c)).rulings, events: events.map((e) => ({ op: e.op, at: e.at, actor: e.actor, changes: e.changes, undoes: e.undo_of === null ? null : nth.get(e.undo_of) })) };
    };
    const was = await seen(o);
    const by = { kind: "owner", email: "owner@example.com" } as const;
    const doc = await exportDoc(board(), by);
    await reset();
    expect(await importDoc(board(), by, doc)).toMatchObject({ ok: true });
    const o2 = await Client.open(await ownerToken(), { origin: ORIGIN });
    const now = await seen(o2);
    expect({ ...now, events: now.events.filter((e) => e.op !== "import") }).toEqual(was);
    const g2 = await Client.open(await laptopToken(1));
    await g2.request({ t: "register", name: "guppy-tools", tools_for: "Guppy" });
    await expect(voice(g2, { ...fixB, key: "A", replaces: "fix" }, "fix-2")).resolves.toMatchObject({ outcome: "already_answered", question: { answer: { key: "B" } } });
  });
});

describe("what a correction and a take-back refuse alike (ADR 0023 §7 tests 21, 22, 23, 33; BOB-458 AC 4)", () => {
  const ways = [
    ["a correction", (g: Client, names: string, key: string, ref = "Q-1") => voice(g, { project: "helix", ref, words: "No, wait", replaces: names }, key)],
    ["a take-back", (g: Client, names: string, key: string, ref = "Q-1") => back(g, { project: "helix", ref, words: "No, wait", takes_back: names }, key)],
  ] as const;

  it.each(ways)("tests 21, 33: %s of what isn't its own standing answer: nothing is written, nobody hears, and the outcome is the question as it is", async (_, tries) => {
    const { o, picard, g, hears, quiet, saidQ, q } = await recorded();
    const refused = async (names: string, key: string, outcome: string, now: object, ref = "Q-1") => {
      const before = await counts();
      const got = await tries(g, names, key, ref);
      expect(got, `${names} on ${ref}`).toMatchObject({ outcome, repeated: false, question: now });
      expect((got as { question: QuestionRecord }).question).toEqual(await read(o, ref));
      expect(await counts()).toEqual(before);
    };
    const first = { state: "answered", answer: { key: "A", words: "The tour" } };
    // The first answer goes on standing: an unknown id, another question's, a refusal's, and another tools name's.
    await refused("nothing", "k1", "already_answered", first);
    await refused("first-a", "k2", "already_answered", first);
    await expect(voice(g, { ...saidQ, key: "B" }, "refusal")).resolves.toMatchObject({ outcome: "already_answered" });
    await refused("refusal", "k3", "already_answered", first);
    await op(o, { op: "grant", project: "helix", agent: "ada-tools", laptop: "mbp-1", role: "voice", read: true, items: "none", fields: [], answers: true });
    const ada = await Client.open(await laptopToken(1));
    await ada.request({ t: "register", name: "ada-tools", tools_for: "Ada" });
    for (const other of [{ op: "answer_by_voice", project: "helix", ref: "Q-1", words: "No", replaces: "first" }, { op: "take_back_by_voice", project: "helix", ref: "Q-1", words: "No", takes_back: "first" }] as const) {
      await expect(ada.request({ t: "board_op", as: "ada-tools", key: `ada-${other.op}`, op: other })).resolves.toMatchObject({ outcome: "already_answered", question: first });
    }
    await expect(tries(g, "first", "k4", "Q-99")).resolves.toMatchObject({ outcome: "unknown_ref" });

    // Undone since; then answered on the dashboard; then that one undone and the question withdrawn.
    await op(o, { op: "undo", project: "helix", seq: q.seq });
    await refused("first", "k5", "changed", { state: "open", answer: null });
    const typed = await op(o, { op: "answer_question", project: "helix", ref: "Q-1", key: "B" });
    await refused("first", "k6", "already_answered", { state: "answered", answer: { key: "B", via: "dashboard" } });
    await op(o, { op: "undo", project: "helix", seq: typed.seq });
    await op(picard, { op: "withdraw", project: "helix", ref: "Q-1", reason: "moot" }, "Picard");
    await refused("first", "k7", "withdrawn", { state: "withdrawn" });

    // Given on the dashboard, or recorded in a conversation: no id names it, its writer's own key neither.
    for (const [i, text] of ["Typed?", "Said?"].entries()) {
      const { ref } = await op(picard, { op: "ask", project: "helix", text }, "Picard");
      if (i === 0) await o.request({ t: "board_op", key: "typed", op: { op: "answer_question", project: "helix", ref: ref!, words: "Yes" } });
      else await picard.request({ t: "board_op", as: "Picard", key: "said", op: { op: "record_answer", project: "helix", ref: ref!, words: "Yes" } });
      await refused(i === 0 ? "typed" : "said", `k8-${i}`, "already_answered", { state: "answered", answer: { words: "Yes", via: i === 0 ? "dashboard" : "conversation" } }, ref!);
    }
    // What was heard is of the three undos and answers, and the two others: nothing of the refusals.
    for (const c of hears) for (let i = 0; i < (c === hears[1] ? 4 : 5); i++) await c.next(deliver);
    await quiet();
  });

  it("test 21: an option that isn't there is unknown_option, and the first answer stands", async () => {
    const { o, g, quiet } = await recorded();
    const before = await counts();
    await expect(voice(g, { ...fixB, key: "Z" }, "fix")).resolves.toMatchObject({ outcome: "unknown_option", question: { state: "answered", answer: { key: "A" } } });
    expect(await counts()).toEqual(before);
    expect((await read(o)).answer).toMatchObject({ key: "A", words: "The tour" });
    await quiet();
  });

  it.each(ways)("tests 22, 33: %s just within the 24 hours goes through; after them it is refused, and the answer that stands has the time of the one named", async (_, tries) => {
    const { o, g, q } = await recorded();
    later(DAY_MS - 60_000);
    await expect(tries(g, "first-a", "k1", "A-1")).resolves.toMatchObject({ outcome: expect.stringMatching(/^(recorded|taken_back)$/) });
    vi.useRealTimers();
    later(DAY_MS + 60_000);
    const before = await counts();
    await expect(tries(g, "first", "k2")).resolves.toMatchObject({ outcome: "already_answered", question: { answer: { key: "A", at: q.recorded.at } } });
    expect(await counts()).toEqual(before);
    expect((await op(o, { op: "waits", since: new Date(Date.now() - 2 * DAY_MS).toISOString() })).answered.find((x) => x.ref === "Q-1")).toMatchObject({ undo: null });
  });

  it("test 22: the age is the event's, also when its key is still there", async () => {
    const { g } = await recorded();
    later(DAY_MS + 60_000);
    await runInDurableObject(board(), (_, state) => void state.storage.sql.exec("UPDATE op_keys SET at = ?", new Date().toISOString()));
    for (const [i, [, tries]] of ways.entries()) await expect(tries(g, "first", `k${i}`)).resolves.toMatchObject({ outcome: "already_answered" });
  });
});

describe("taking an answer back by voice (ADR 0023 §7 tests 30 to 36; BOB-458 AC 4, 6)", () => {
  it("test 31: an answer, a done mark and a correction are taken back: the question is open, its version takes a new answer, and the history has his words", async () => {
    const { o, g, q, a } = await recorded();
    const gone = (await back(g, forget, "back")) as TakenBack;
    expect(gone).toMatchObject({ outcome: "taken_back", ref: "Q-1", repeated: false, stands: true, question: { state: "open", answer: null, version: gone.seq } });
    expect(gone.question).toEqual(await read(o));
    expect((await history(o)).at(-1)).toMatchObject({ seq: gone.seq, op: "undo", undo_of: q.seq, at: gone.at, reason: "Forget it", actor: { who: TOOLS }, changes: expect.arrayContaining([{ field: "voice_through", old: "Guppy", new: null }]) });
    expect((await op(o, { op: "waits" })).waits.map((w) => w.ref)).toContain("Q-1");

    await expect(back(g, { project: "helix", ref: "A-1", takes_back: "first-a", words: "No, I haven't done it" }, "back-a")).resolves.toMatchObject({ outcome: "taken_back", question: { kind: "action", state: "open", answer: null } });
    expect((await history(o, "A-1")).at(-1)).toMatchObject({ op: "undo", undo_of: a.seq, reason: "No, I haven't done it" });

    // Answered with the version it gave, corrected, and that taken back: the first answer doesn't come back.
    await expect(voice(g, { project: "helix", ref: "Q-1", key: "A", words: "The tour", version: gone.question.version! }, "second")).resolves.toMatchObject({ outcome: "recorded" });
    await voice(g, { ...fixB, replaces: "second" }, "fix");
    await expect(back(g, { ...forget, takes_back: "second" }, "back-2")).resolves.toMatchObject({ outcome: "already_answered", question: { answer: { key: "B" } } });
    await expect(back(g, { ...forget, takes_back: "fix" }, "back-3")).resolves.toMatchObject({ outcome: "taken_back", question: { state: "open", answer: null } });
  });

  it("test 32: one notice to whom the dashboard's Undo would tell, by voice, with what was withdrawn, his words and what was ticked; it holds up again what it held", async () => {
    const { o, picard, g, mario, poe, quiet } = await recorded();
    await gatedOn(o, picard, "Q-1");
    await op(picard, { op: "ask", project: "helix", text: "And this?", options: [{ key: "A", text: "Yes" }], holds: ["LAND-1"] }, "Picard");
    const { version } = await read(o, "Q-2");
    await voice(g, { project: "helix", ref: "Q-2", key: "A", words: "Yes", version: version! }, "held");
    for (const c of [mario, picard, poe]) await c.next(deliver);

    const gone = (await back(g, forget, "back")) as TakenBack;
    expect(gone.told).toEqual(["Mario@mbp-2", "Picard@mbp-1", "poe@mbp-1"]);
    for (const c of [mario, picard]) {
      expect((await c.next(deliver)).msg.body).toBe(
        "Casper withdrew his answer to Q-1 (helix), by voice, through Guppy; it is open again: Which tour?\nHis words: Forget it\nWithdrawn option: A\nWithdrawn words: The tour\n" +
          "Ticked on that answer, and still ticked until someone unticks it: LAND-1 AC 1",
      );
    }
    expect(JSON.parse((await poe.next(deliver)).msg.body)).toMatchObject({ state: "withdrawn", key: "A", option: "The guided tour", words: "The tour", via: "voice", through: "Guppy", said: "Forget it", ticked: ["LAND-1 AC 1"] });

    await back(g, { project: "helix", ref: "Q-2", takes_back: "held", words: "Forget that too" }, "back-2");
    expect((await mario.next(deliver)).msg.body).toContain("Holds: LAND-1");
    expect((await op(o, { op: "waits" })).waits.find((w) => w.ref === "Q-2")).toMatchObject({ blocking: true });
    for (const c of [picard, poe]) await c.next(deliver);
    await quiet();
  });

  it("tests 23, 33: with the right taken away it is refused, the answer stands, and no key is used up", async () => {
    const { o, g } = await recorded();
    await grant(o, "helix", { answers: false });
    const [before, was] = [await counts(), await keys()];
    for (const takes_back of ["first", "late"]) expect(await refusal(back(g, { ...forget, takes_back }, "back"))).toMatchObject({ code: "forbidden" });
    expect(await counts()).toEqual(before);
    expect(await keys()).toEqual(was);
    expect((await read(o)).answer).toMatchObject({ key: "A" });
  });

  it("test 34: an answer that arrives after its take-back is id_reused and writes nothing; a key that is there isn't touched, another name's neither", async () => {
    const { o, picard, g } = await helix();
    const said = { project: "helix", ref: "Q-1", key: "A", words: "The tour", version: (await read(o)).version! };
    const before = await counts();
    await expect(back(g, { ...forget, takes_back: "late" }, "back")).resolves.toMatchObject({ outcome: "changed", question: { state: "open" } });
    await expect(voice(g, said, "late")).resolves.toMatchObject({ outcome: "id_reused" });
    // Also on a question that isn't there, and when the take-back names itself.
    await expect(back(g, { ...forget, ref: "Q-99", takes_back: "late-2" }, "back-2")).resolves.toMatchObject({ outcome: "unknown_ref" });
    await expect(voice(g, said, "late-2")).resolves.toMatchObject({ outcome: "id_reused" });
    await expect(back(g, { ...forget, takes_back: "back-3" }, "back-3")).resolves.toMatchObject({ outcome: "changed" });
    expect(await counts()).toEqual(before);
    expect((await read(o)).state).toBe("open");

    await picard.request({ t: "board_op", as: "Picard", key: "his", op: { op: "ask", project: "helix", text: "More?" } });
    await voice(g, said, "mine");
    const rows = async () => (await keys()).filter((k) => k.key === "his" || k.key === "mine");
    const was = await rows();
    await expect(back(g, { ...forget, takes_back: "his" }, "back-4")).resolves.toMatchObject({ outcome: "already_answered" });
    await expect(back(g, { ...forget, takes_back: "mine" }, "back-5")).resolves.toMatchObject({ outcome: "taken_back" });
    expect(await rows()).toEqual(was);
  });

  it("an answer that arrives after its correction is id_reused and writes nothing; a key that is there isn't touched (BOB-365 review 1)", async () => {
    const { o, picard, g } = await helix();
    const said = { project: "helix", ref: "Q-1", key: "A", words: "The tour", version: (await read(o)).version! };
    const before = await counts();
    await expect(voice(g, { ...fixB, replaces: "late" }, "fix")).resolves.toMatchObject({ outcome: "changed", question: { state: "open" } });
    await expect(voice(g, said, "late")).resolves.toMatchObject({ outcome: "id_reused" });
    expect(await counts()).toEqual(before);
    expect((await read(o)).state).toBe("open");
    // What he says now, as an ordinary answer, is recorded.
    await expect(voice(g, { ...said, key: "B", words: "No, I meant none" }, "mine")).resolves.toMatchObject({ outcome: "recorded", recorded: { key: "B" } });

    await picard.request({ t: "board_op", as: "Picard", key: "his", op: { op: "ask", project: "helix", text: "More?" } });
    const rows = async () => (await keys()).filter((k) => k.key === "his" || k.key === "mine");
    const was = await rows();
    await expect(voice(g, { ...fixB, replaces: "his" }, "fix-2")).resolves.toMatchObject({ outcome: "already_answered" });
    await expect(voice(g, { ...fixB, key: "A", replaces: "mine" }, "fix-3")).resolves.toMatchObject({ outcome: "recorded" });
    expect(await rows()).toEqual(was);
  });

  it("test 35: the same take-back again, over a new connection too, takes back once; stands is false after a new answer; anything else under its id, or an answer's, is id_reused", async () => {
    const { o, g, hears, quiet, saidQ, q } = await recorded();
    const gone = (await back(g, forget, "back")) as TakenBack;
    for (const c of hears) await c.next(deliver);
    const before = await counts();
    g.close();
    const again = await Client.open(await laptopToken(1));
    await again.request({ t: "register", name: "guppy-tools", tools_for: "Guppy" });
    await expect(back(again, forget, "back")).resolves.toEqual({ ...gone, repeated: true });
    for (const other of [{ ...forget, words: "Never mind" }, { ...forget, takes_back: "first-a" }, { ...forget, ref: "A-1" }]) await expect(back(again, other, "back")).resolves.toMatchObject({ outcome: "id_reused" });
    await expect(back(again, forget, "first")).resolves.toMatchObject({ outcome: "id_reused" });
    await expect(voice(again, saidQ, "back")).resolves.toMatchObject({ outcome: "id_reused" });
    await expect(voice(again, saidQ, "first")).resolves.toEqual({ ...q, repeated: true, stands: false });
    expect(await counts()).toEqual(before);
    await quiet();
    await voice(again, { ...saidQ, version: gone.question.version! }, "second");
    await expect(back(again, forget, "back")).resolves.toEqual({ ...gone, repeated: true, stands: false });
    expect((await read(o)).state).toBe("answered");
  });

  it("tests 30, 36: it is refused to a name without tools_for, to the owner and without a key, and undo to a tools name; a criterion ticked on the answer stays ticked, its ruling saying when it was undone", async () => {
    const { o, picard, g, q } = await recorded();
    await gatedOn(o, picard, "Q-1");
    await op(o, { op: "grant", project: "helix", agent: "Picard", role: "lead", read: true, items: "all", fields: [], questions: true, admin: true, answers: true });
    const before = await counts();
    const b = { op: "take_back_by_voice", ...forget } as const;
    const no = { code: "forbidden", message: expect.stringContaining("only by a name that runs BobNet's tools") };
    expect(await refusal(picard.request({ t: "board_op", as: "Picard", key: "k", op: b }))).toEqual(no);
    expect(await refusal(o.request({ t: "board_op", key: "k", op: b }))).toEqual(no);
    expect(await refusal(op(g, b, "guppy-tools"))).toMatchObject({ code: "invalid", message: expect.stringContaining("needs an operation key") });
    expect(await refusal(op(g, { op: "undo", project: "helix", seq: q.seq }, "guppy-tools"))).toMatchObject({ code: "forbidden" });
    expect(await counts()).toEqual(before);
    const gone = (await back(g, forget, "back")) as TakenBack;
    const c = await criterion(o);
    expect(c).toMatchObject({ state: "checked", rulings: [{ ref: "Q-1", words: "The tour", answer: { undone_at: gone.at } }] });
    expect(c.rulings![0]!.answer).not.toHaveProperty("again_at");
  });
});
