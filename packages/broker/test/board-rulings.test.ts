import type { BoardCaller, BoardCtx, BoardOpInput, BoardReply, BoardResults, GrantField, ItemRecord } from "@bobnet/protocol";
import { runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { BOARD_MIGRATIONS } from "../src/board/schema.ts";

// A gated criterion carried out on Casper's recorded ruling; criteria dropped or moved, never deleted
// (ADR 0018; BOB-253, design A). The live case: Helix LAND-232 AC 7, moved to LAND-258 by his ruling.

const owner: BoardCaller = { kind: "owner", email: "owner@example.com" };
const agent = (name: string, ctx: BoardCtx | null = null): BoardCaller => ({ kind: "agent", name, laptop: "mbp-1", supervisor: ctx !== null, ctx });
const board = () => env.BOARD.getByName("board");

async function call(caller: BoardCaller, op: BoardOpInput): Promise<BoardReply> {
  return (await board().apply(caller, op)) as unknown as BoardReply;
}

async function ok<K extends keyof BoardResults>(caller: BoardCaller, op: BoardOpInput & { op: K }): Promise<BoardResults[K]> {
  const reply = await call(caller, op);
  if (!reply.ok) throw new Error(`${op.op} refused: ${reply.code}: ${reply.message}`);
  return reply.result as BoardResults[K];
}

async function refused(caller: BoardCaller, op: BoardOpInput): Promise<{ code: string; message: string }> {
  const reply = await call(caller, op);
  if (reply.ok) throw new Error(`${op.op} was not refused`);
  return reply;
}

describe("board migration 10: criteria dropped and moved, criterion_rulings (ADR 0018; BOB-257)", () => {
  it("takes a board at 9, with criteria, to 10 with its rows intact, the new columns null and the rulings table", async () => {
    await ok(owner, { op: "create_project", key: "helix", name: "Helix", prefix: "LAND" });
    await ok(owner, { op: "create", project: "helix", kind: "feature", type: "increment", title: "Steps", criteria: [{ text: "Drawn" }, { text: "Casper accepts", casper_gate: true }] });
    await ok(owner, { op: "criteria", project: "helix", ref: "LAND-1", change: { action: "check", n: 1, evidence: "seen" } });
    const got = await runInDurableObject(board(), (_, state) => {
      const sql = state.storage.sql;
      // criteria as migration 9 left it, then migration 10 over it.
      sql.exec(`
        DROP TABLE criterion_rulings;
        CREATE TABLE criteria_9 (
          pk          INTEGER PRIMARY KEY,
          item        INTEGER NOT NULL REFERENCES items (pk),
          section     TEXT NOT NULL CHECK (section IN ('ac', 'dod')),
          ord         INTEGER NOT NULL CHECK (ord > 0),
          text        TEXT NOT NULL CHECK (length(text) > 0),
          evidence    TEXT,
          state       TEXT NOT NULL DEFAULT 'open' CHECK (state IN ('open', 'checked')),
          checked_by  TEXT,
          checked_at  TEXT,
          casper_gate INTEGER NOT NULL DEFAULT 0 CHECK (casper_gate IN (0, 1)),
          UNIQUE (item, section, ord),
          CHECK ((state = 'checked') = (checked_at IS NOT NULL))
        );
        INSERT INTO criteria_9 SELECT pk, item, section, ord, text, evidence, state, checked_by, checked_at, casper_gate FROM criteria;
        DROP TABLE criteria;
        ALTER TABLE criteria_9 RENAME TO criteria;
      `);
      const before = sql.exec("SELECT name FROM pragma_table_info('criteria') ORDER BY cid").toArray().map((r) => r["name"]);
      sql.exec(BOARD_MIGRATIONS[9]!);
      return {
        before,
        after: sql.exec("SELECT name FROM pragma_table_info('criteria') ORDER BY cid").toArray().map((r) => r["name"]),
        rows: sql.exec("SELECT ord, text, state, evidence, casper_gate, dropped_at, dropped_by, drop_reason, moved_to, moved_from FROM criteria ORDER BY ord").toArray(),
        rulings: sql.exec("SELECT name FROM pragma_table_info('criterion_rulings') ORDER BY cid").toArray().map((r) => r["name"]),
        triggers: sql.exec("SELECT name FROM sqlite_master WHERE type = 'trigger' AND tbl_name = 'criterion_rulings' ORDER BY name").toArray().map((r) => r["name"]),
      };
    });
    expect(got.before).not.toContain("dropped_at");
    expect(got.after.slice(-5)).toEqual(["dropped_at", "dropped_by", "drop_reason", "moved_to", "moved_from"]);
    expect(got.rows).toEqual([
      { ord: 1, text: "Drawn", state: "checked", evidence: "seen", casper_gate: 0, dropped_at: null, dropped_by: null, drop_reason: null, moved_to: null, moved_from: null },
      { ord: 2, text: "Casper accepts", state: "open", evidence: null, casper_gate: 1, dropped_at: null, dropped_by: null, drop_reason: null, moved_to: null, moved_from: null },
    ]);
    expect(got.rulings).toEqual(["pk", "criterion", "act", "question", "words", "said_where", "said_when", "by", "at", "event"]);
    expect(got.triggers).toEqual(["criterion_rulings_no_delete", "criterion_rulings_no_update"]);
    expect((await ok(owner, { op: "get", project: "helix", ref: "LAND-1" })).item!.progress).toEqual({ checked: 1, total: 2 });
  });

  it("never changes or deletes a ruling, and takes one form of his words or the other", async () => {
    await ok(owner, { op: "create_project", key: "helix", name: "Helix", prefix: "LAND" });
    await ok(owner, { op: "create", project: "helix", kind: "feature", type: "increment", title: "Steps", criteria: [{ text: "Casper accepts", casper_gate: true }] });
    await runInDurableObject(board(), (_, state) => {
      const sql = state.storage.sql;
      const crit = sql.exec<{ pk: number }>("SELECT pk FROM criteria").one().pk;
      const event = sql.exec<{ seq: number }>("SELECT max(seq) AS seq FROM events").one().seq;
      const insert = (words: string | null, where: string | null, when: string | null) =>
        sql.exec("INSERT INTO criterion_rulings (criterion, act, words, said_where, said_when, by, at, event) VALUES (?, 'check', ?, ?, ?, 'Riker@mbp-1', '2026-11-29T10:00:00.000Z', ?)", crit, words, where, when, event);
      insert("Yes", "Riker's session", "2026-11-28 19:56");
      expect(() => sql.exec("UPDATE criterion_rulings SET words = 'No'")).toThrow(/rulings are never changed/);
      expect(() => sql.exec("DELETE FROM criterion_rulings")).toThrow(/rulings are never deleted/);
      expect(() => insert(null, null, null)).toThrow(/CHECK constraint failed/);
      expect(() => insert("Yes", null, "2026-11-28 19:56")).toThrow(/CHECK constraint failed/);
      expect(() => sql.exec("INSERT INTO criterion_rulings (criterion, act, words, said_where, said_when, by, at, event) VALUES (?, 'delete', 'Yes', 'w', 'w', 'x', 'y', ?)", crit, event)).toThrow(
        /CHECK constraint failed/,
      );
      expect(sql.exec("SELECT words FROM criterion_rulings").toArray()).toEqual([{ words: "Yes" }]);
    });
  });
});

// ---------- The store ----------

const WORDS = { words: "Why, I already said so", where: "Riker's session, relayed by poe", when: "2026-11-28 19:56" };
const riker = agent("Riker");
const data = agent("Data");
const poe = agent("poe");

async function item(ref: string, project = "helix"): Promise<ItemRecord & { history: NonNullable<BoardResults["get"]["history"]> }> {
  const got = await ok(owner, { op: "get", project, ref, history: true });
  return { ...got.item!, history: got.history! };
}

/** The changes of an item's last event, field to new value. */
const lastChanges = async (ref: string) => {
  const e = (await item(ref)).history.at(-1)!;
  return { by: e.actor.who, reason: e.reason, changes: Object.fromEntries(e.changes.map((c) => [c.field, c.new])) };
};

const rulingRows = () =>
  runInDurableObject(board(), (_, state) =>
    state.storage.sql
      .exec("SELECT r.act, q.ref AS question, r.words, r.said_where, r.said_when, r.by, r.event, c.ord FROM criterion_rulings r JOIN criteria c ON c.pk = r.criterion LEFT JOIN questions q ON q.pk = r.question ORDER BY r.pk")
      .toArray(),
  );

/**
 * Helix as LAND-232's case: LAND-1 with AC 1 open, AC 2 gated on Casper; LAND-2 with two of its own. Riker is the
 * PO (criteria and questions), Data writes criteria without questions, poe is admin and writes none.
 */
async function helix() {
  await ok(owner, { op: "create_project", key: "helix", name: "Helix", prefix: "LAND", lead: "Picard@mbp-1", po: "Riker@mbp-1" });
  const fields: GrantField[] = ["status", "content", "criteria", "create"];
  await ok(owner, { op: "grant", project: "helix", agent: "Riker", role: "po", read: true, items: "all", fields, questions: true });
  await ok(owner, { op: "grant", project: "helix", agent: "Data", role: "builder", read: true, items: "all", fields });
  await ok(owner, { op: "grant", project: "helix", agent: "poe", role: "admin", read: true, items: "none", fields: [], admin: true });
  await ok(owner, { op: "create", project: "helix", kind: "feature", type: "increment", title: "Steps", criteria: [{ text: "Drawn" }, { text: "Casper accepts", casper_gate: true }] });
  await ok(owner, { op: "create", project: "helix", kind: "feature", type: "increment", title: "Later", criteria: [{ text: "One" }, { text: "Two" }] });
  await ok(riker, { op: "ask", project: "helix", text: "Move AC 2 to LAND-2?" });
  await ok(riker, { op: "ask", project: "helix", kind: "action", text: "Look at the demo" });
  await ok(riker, { op: "ask", project: "helix", text: "Still open?" });
}

describe("rights and rulings for check, uncheck and gate (ADR 0018; BOB-258)", () => {
  it("lets a criteria holder check a gated criterion on an answered question, and uncheck it on a done action (AC 1)", async () => {
    await helix();
    await ok(owner, { op: "answer_question", project: "helix", ref: "Q-1", words: "Yes, it's met" });
    await ok(owner, { op: "mark_done", project: "helix", ref: "A-1", note: "Seen it" });
    await ok(data, { op: "criteria", project: "helix", ref: "LAND-1", change: { action: "check", n: 2, evidence: "Casper's Q-1", ruling: { ref: "Q-1" } } });
    expect((await item("LAND-1")).criteria[1]).toMatchObject({ state: "checked", evidence: "Casper's Q-1", checked_by: "Data@mbp-1" });
    expect(await lastChanges("LAND-1")).toEqual({ by: "Data@mbp-1", reason: null, changes: { "ac #2 state": "checked", "ac #2 evidence": "Casper's Q-1", "ac #2 ruling": "Q-1" } });
    await ok(data, { op: "criteria", project: "helix", ref: "LAND-1", change: { action: "uncheck", n: 2, reason: "He looked again", ruling: { ref: "A-1" } } });
    expect((await item("LAND-1")).criteria[1]!.state).toBe("open");
    expect(await rulingRows()).toEqual([
      { act: "check", question: "Q-1", words: null, said_where: null, said_when: null, by: "Data@mbp-1", event: expect.any(Number), ord: 2 },
      { act: "uncheck", question: "A-1", words: null, said_where: null, said_when: null, by: "Data@mbp-1", event: expect.any(Number), ord: 2 },
    ]);
    // A question answered in conversation, recorded by a questions holder, is as much his.
    await ok(riker, { op: "record_answer", project: "helix", ref: "Q-2", words: "It is" });
    await ok(data, { op: "criteria", project: "helix", ref: "LAND-1", change: { action: "check", n: 2, evidence: "Q-2", ruling: { ref: "Q-2" } } });
  });

  it("refuses without a ruling, naming both ways; words without the questions right; an open or unknown question (AC 2)", async () => {
    await helix();
    const check = (ruling?: object) => ({ op: "criteria" as const, project: "helix", ref: "LAND-1", change: { action: "check" as const, n: 2, evidence: "demo", ...(ruling ? { ruling } : {}) } });
    const none = await refused(riker, check());
    expect(none).toMatchObject({ code: "forbidden" });
    expect(none.message).toBe(
      "LAND-1 AC 2 is Casper's acceptance: the owner, or you with his ruling (ruling: {ref} of a question he answered or an action he marked done, or his words verbatim with where and when)",
    );
    for (const action of [
      { action: "uncheck", n: 2, reason: "r" },
      { action: "gate", n: 2, casper_gate: false, reason: "r" },
      { action: "drop", n: 2, reason: "r" },
      { action: "move", n: 2, to: "LAND-2", reason: "r" },
    ] as const) {
      expect(await refused(riker, { op: "criteria", project: "helix", ref: "LAND-1", change: action })).toMatchObject({ code: "forbidden" });
    }
    expect(await refused(data, check(WORDS))).toMatchObject({ code: "forbidden", message: expect.stringMatching(/^Data may not .* on helix; Riker may$/) });
    expect(await refused(riker, check({ ref: "Q-2" }))).toEqual({ ok: false, code: "invalid", message: "Q-2 is open: only an answered question or a done action is a ruling" });
    expect(await refused(riker, check({ ref: "Q-9" }))).toMatchObject({ code: "invalid", message: "No question Q-9 in helix" });
    // Admin is a right over the rules, not the board: poe without criteria is refused, ruling or not.
    await ok(owner, { op: "answer_question", project: "helix", ref: "Q-1", words: "Yes" });
    expect(await refused(poe, check({ ref: "Q-1" }))).toMatchObject({ code: "forbidden" });
    expect((await item("LAND-1")).criteria[1]!.state).toBe("open");
    expect(await rulingRows()).toEqual([]);
  });

  it("writes one ruling row and the event's ruling change per act; gating needs none; the owner needs none (AC 3)", async () => {
    await helix();
    // Gating tightens: criteria alone, no ruling, and no row.
    await ok(data, { op: "criteria", project: "helix", ref: "LAND-1", change: { action: "gate", n: 1, casper_gate: true, reason: "Casper looks at it too" } });
    expect(await lastChanges("LAND-1")).toEqual({ by: "Data@mbp-1", reason: "Casper looks at it too", changes: { "ac #1 casper_gate": "true" } });
    expect(await refused(data, { op: "criteria", project: "helix", ref: "LAND-1", change: { action: "gate", n: 1, casper_gate: true, reason: "r", ruling: { ref: "Q-1" } } })).toMatchObject({
      code: "invalid",
    });
    // Ending his gate on his words.
    await ok(riker, { op: "criteria", project: "helix", ref: "LAND-1", change: { action: "gate", n: 1, casper_gate: false, reason: "He said so", ruling: WORDS } });
    expect((await item("LAND-1")).criteria[0]!.casper_gate).toBe(false);
    expect(await lastChanges("LAND-1")).toEqual({
      by: "Riker@mbp-1",
      reason: "He said so",
      changes: { "ac #1 casper_gate": "false", "ac #1 ruling": '"Why, I already said so" (Riker\'s session, relayed by poe, 2026-11-28 19:56)' },
    });
    // The owner needs none; a ruling he gives, or one on an ungated criterion, is recorded all the same.
    await ok(owner, { op: "criteria", project: "helix", ref: "LAND-1", change: { action: "check", n: 2, evidence: "Mine" } });
    await ok(riker, { op: "criteria", project: "helix", ref: "LAND-1", change: { action: "check", n: 1, evidence: "Drawn", ruling: WORDS } });
    // No change, no event, no row.
    await ok(riker, { op: "criteria", project: "helix", ref: "LAND-1", change: { action: "check", n: 1, evidence: "Drawn", ruling: WORDS } });
    const rows = await rulingRows();
    expect(rows.map((r) => [r["act"], r["ord"], r["words"], r["said_where"], r["said_when"], r["by"]])).toEqual([
      ["ungate", 1, WORDS.words, WORDS.where, WORDS.when, "Riker@mbp-1"],
      ["check", 1, WORDS.words, WORDS.where, WORDS.when, "Riker@mbp-1"],
    ]);
    const seqs = (await item("LAND-1")).history.filter((e) => e.changes.some((c) => c.field.endsWith("ruling"))).map((e) => e.seq);
    expect(rows.map((r) => r["event"])).toEqual(seqs);
  });
});

describe("drop and move (ADR 0018; BOB-259)", () => {
  /** LAND-1 with AC 7 gated, as LAND-232's was; its ACs 3 to 6 met. */
  async function land232() {
    await helix();
    for (let n = 3; n <= 6; n++) await ok(owner, { op: "criteria", project: "helix", ref: "LAND-1", change: { action: "add", text: `Step ${n}` } });
    await ok(owner, { op: "criteria", project: "helix", ref: "LAND-1", change: { action: "add", text: "Moved to LAND-2 by Casper", casper_gate: true } });
  }
  const crits = (ref: string) =>
    runInDurableObject(board(), (_, state) =>
      state.storage.sql
        .exec("SELECT c.ord, c.text, c.state, c.evidence, c.casper_gate, c.dropped_at IS NOT NULL AS dropped, c.dropped_by, c.drop_reason, c.moved_to, c.moved_from, c.pk FROM criteria c JOIN item_refs r ON r.item = c.item AND r.ref = ? ORDER BY c.ord", ref)
        .toArray(),
    );

  it("moves LAND-232's AC 7 to LAND-258 on his words: text, gate and state kept, pointing both ways, one event on each (AC 1)", async () => {
    await land232();
    await ok(riker, { op: "criteria", project: "helix", ref: "LAND-1", change: { action: "move", n: 7, to: "LAND-2", reason: "Casper moved it to LAND-2", ruling: WORDS } });
    const [from, to] = [(await crits("LAND-1")).at(-1)!, (await crits("LAND-2")).at(-1)!];
    expect(from).toMatchObject({ ord: 7, text: "Moved to LAND-2 by Casper", state: "open", casper_gate: 1, dropped: 1, dropped_by: "Riker@mbp-1", drop_reason: "Casper moved it to LAND-2", moved_to: to["pk"], moved_from: null });
    expect(to).toMatchObject({ ord: 3, text: "Moved to LAND-2 by Casper", state: "open", evidence: null, casper_gate: 1, dropped: 0, moved_to: null, moved_from: from["pk"] });
    expect(await lastChanges("LAND-1")).toEqual({
      by: "Riker@mbp-1",
      reason: "Casper moved it to LAND-2",
      changes: { "ac #7 dropped": "Casper moved it to LAND-2", "ac #7 moved_to": "LAND-2 ac #3", "ac #7 ruling": `"${WORDS.words}" (${WORDS.where}, ${WORDS.when})` },
    });
    expect(await lastChanges("LAND-2")).toEqual({
      by: "Riker@mbp-1",
      reason: "Casper moved it to LAND-2",
      changes: { "ac #3": "Moved to LAND-2 by Casper", "ac #3 moved_from": "LAND-1 ac #7", "ac #3 casper_gate": "true" },
    });
    expect((await rulingRows()).map((r) => [r["act"], r["ord"]])).toEqual([["move", 7]]);
    // A met one moves met, its evidence and who checked it with it.
    await ok(owner, { op: "criteria", project: "helix", ref: "LAND-1", change: { action: "check", n: 1, evidence: "Seen" } });
    await ok(data, { op: "criteria", project: "helix", ref: "LAND-1", change: { action: "move", n: 1, to: "LAND-2", reason: "There" } });
    expect((await crits("LAND-2")).at(-1)).toMatchObject({ ord: 4, text: "Drawn", state: "checked", evidence: "Seen", casper_gate: 0 });
    expect(await lastChanges("LAND-2")).toMatchObject({ changes: { "ac #4": "Drawn", "ac #4 moved_from": "LAND-1 ac #1", "ac #4 state": "checked", "ac #4 evidence": "Seen" } });
  });

  it("keeps a dropped criterion final, its number taken (AC 2)", async () => {
    await land232();
    await ok(owner, { op: "answer_question", project: "helix", ref: "Q-1", words: "Move it" });
    await ok(riker, { op: "criteria", project: "helix", ref: "LAND-1", change: { action: "move", n: 7, to: "LAND-2", reason: "Casper moved it", ruling: { ref: "Q-1" } } });
    await ok(data, { op: "criteria", project: "helix", ref: "LAND-1", change: { action: "drop", n: 3, reason: "Not wanted" } });
    const at = (await crits("LAND-1"))[2]!;
    expect(at).toMatchObject({ ord: 3, dropped: 1, drop_reason: "Not wanted", moved_to: null });
    for (const [n, says] of [
      [7, /^LAND-1 AC 7 was dropped \S+: moved to LAND-2 AC 3$/],
      [3, /^LAND-1 AC 3 was dropped \S+: Not wanted$/],
    ] as const) {
      for (const change of [
        { action: "edit", n, text: "Again" },
        { action: "check", n, evidence: "e" },
        { action: "uncheck", n, reason: "r" },
        { action: "gate", n, casper_gate: true, reason: "r" },
        { action: "gate", n, casper_gate: false, reason: "r" },
        { action: "drop", n, reason: "r" },
        { action: "move", n, to: "LAND-2", reason: "r" },
      ] as const) {
        expect(await refused(owner, { op: "criteria", project: "helix", ref: "LAND-1", change })).toMatchObject({ code: "conflict", message: expect.stringMatching(says) });
      }
    }
    // Owner or not, ruling or not: the owner was refused above too. A new one takes the next number.
    await ok(owner, { op: "criteria", project: "helix", ref: "LAND-1", change: { action: "add", text: "New" } });
    expect((await crits("LAND-1")).map((c) => c["ord"])).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it("refuses a move across projects, to itself, to an archived item or open to a Done one, and a bug's last AC (AC 3)", async () => {
    await land232();
    await ok(owner, { op: "create_project", key: "solo", name: "Solo", prefix: "SOLO" });
    await ok(owner, { op: "create", project: "solo", kind: "feature", type: "increment", title: "Elsewhere" });
    const move = (to: string, n = 1) => refused(riker, { op: "criteria", project: "helix", ref: "LAND-1", change: { action: "move", n, to, reason: "r" } });
    expect(await move("SOLO-1")).toEqual({ ok: false, code: "invalid", message: "SOLO-1 is not an item of helix: links stay in one project" });
    expect(await move("LAND-1")).toMatchObject({ code: "invalid", message: "LAND-1 AC 1 is on LAND-1 already: a move is to another item" });
    const later = (await ok(owner, { op: "create", project: "helix", kind: "feature", type: "increment", title: "Shelved" })).ref!;
    await ok(owner, { op: "archive", project: "helix", ref: later, reason: "Not now" });
    expect(await move(later)).toMatchObject({ code: "invalid", message: `${later} is archived; restore it first` });
    await ok(owner, { op: "update", project: "helix", ref: "LAND-2", set: { status: "Done" } });
    expect(await move("LAND-2")).toMatchObject({ code: "conflict", message: "LAND-2 is Done: a Done item never gets an open criterion" });
    // A met one may go to a Done item.
    await ok(owner, { op: "criteria", project: "helix", ref: "LAND-1", change: { action: "check", n: 1, evidence: "Seen" } });
    await ok(riker, { op: "criteria", project: "helix", ref: "LAND-1", change: { action: "move", n: 1, to: "LAND-2", reason: "r" } });

    // A bug keeps "It no longer happens": its last live AC is neither dropped nor moved.
    const bug = (await ok(owner, { op: "create", project: "helix", kind: "backlog", type: "bug", title: "Crashes" })).ref!;
    await ok(owner, { op: "criteria", project: "helix", ref: bug, change: { action: "add", text: "No crash on save" } });
    await ok(riker, { op: "criteria", project: "helix", ref: bug, change: { action: "drop", n: 2, reason: "Same as AC 1" } });
    for (const change of [
      { action: "drop", n: 1, reason: "r" },
      { action: "move", n: 1, to: "LAND-1", reason: "r" },
    ] as const) {
      expect(await refused(owner, { op: "criteria", project: "helix", ref: bug, change })).toMatchObject({ code: "conflict", message: expect.stringMatching(new RegExp(`^${bug} AC 1 is ${bug}'s last acceptance criterion`)) });
    }
  });
});
