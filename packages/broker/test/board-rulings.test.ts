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
