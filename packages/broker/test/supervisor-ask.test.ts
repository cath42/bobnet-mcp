import type { BoardCaller, BoardOpInput, BoardReply, BoardResults } from "@bobnet/protocol";
import { runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { BOARD_MIGRATIONS } from "../src/board/schema.ts";
import { agent, Client, laptopToken } from "./helpers.ts";

// The supervisor raises Casper's Waits itself (ADR 0019; BOB-188 build B): supervisor_ask, over its own
// connection, for a project it serves, once per (project, key), ever.

const owner: BoardCaller = { kind: "owner", email: "owner@example.com" };
const peer = (name: string): BoardCaller => ({ kind: "agent", name, laptop: "mbp-1", supervisor: false, ctx: null });
/** A laptop's supervisor, ctx-less, serving `serves`. */
const supervisor = (laptop = "mbp-1", serves: string[] = ["bobnet"]): BoardCaller => ({ kind: "agent", name: "supervisor", laptop, supervisor: true, ctx: null, serves });
const board = () => env.BOARD.getByName("board");

const WEEKLY = "usage-limit:weekly:2026-12-05T09:00:00.000Z";
const weekly = { op: "supervisor_ask" as const, project: "bobnet", key: WEEKLY, text: "Weekly usage limit reached (resets Sat 2026-12-05 09:00). Nothing resumes by itself.", context: "Laptop mbp-1. Stopped by it: Luigi w_a." };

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

async function bobnet(): Promise<void> {
  await ok(owner, { op: "create_project", key: "bobnet", name: "BobNet", prefix: "BOB", lead: "Mario@mbp-1" });
  await ok(owner, { op: "create", project: "bobnet", kind: "feature", type: "increment", title: "Usage limits" });
  await ok(owner, { op: "grant", project: "bobnet", agent: "Mario", role: "lead", read: true, items: "none", fields: [], questions: true });
}

const rows = () =>
  runInDurableObject(board(), (_, state) => state.storage.sql.exec("SELECT ref, kind, asked_by, ask_key, state FROM questions ORDER BY pk").toArray());
const events = () => runInDurableObject(board(), (_, state) => state.storage.sql.exec<{ n: number }>("SELECT count(*) AS n FROM events").one().n);

describe("board migration 11: questions.ask_key (ADR 0019 §3; BOB-272)", () => {
  it("takes a board at 10, with questions, to 11 with its rows intact and ask_key null, unique per project where set", async () => {
    await bobnet();
    await ok(peer("Mario"), { op: "ask", project: "bobnet", text: "Accept ADR 0019?" });
    await ok(peer("Mario"), { op: "ask", project: "bobnet", kind: "action", text: "Log in on ubu1" });
    const got = await runInDurableObject(board(), (_, state) => {
      const sql = state.storage.sql;
      // questions as migration 10 left them, then migration 11 over them.
      sql.exec("DROP INDEX questions_ask_key; ALTER TABLE questions DROP COLUMN ask_key;");
      const before = sql.exec("SELECT name FROM pragma_table_info('questions') ORDER BY cid").toArray().map((r) => r["name"]);
      sql.exec(BOARD_MIGRATIONS[10]!);
      const insert = (ref: string, key: string | null) =>
        sql.exec("INSERT INTO questions (project, ref, kind, text, asked_by, created_at, ask_key) VALUES (1, ?, 'action', 'x', 'supervisor@mbp-1', '2026-11-29T10:00:00.000Z', ?)", ref, key);
      insert("A-10", "k");
      insert("A-11", null);
      insert("A-12", null);
      let duplicate = "";
      try {
        insert("A-13", "k");
      } catch (err) {
        duplicate = (err as Error).message;
      }
      return {
        before,
        after: sql.exec("SELECT name FROM pragma_table_info('questions') ORDER BY cid").toArray().map((r) => r["name"]),
        rows: sql.exec("SELECT ref, ask_key FROM questions WHERE ref IN ('Q-1', 'A-1') ORDER BY pk").toArray(),
        index: sql.exec("SELECT sql FROM sqlite_master WHERE type = 'index' AND name = 'questions_ask_key'").one()["sql"],
        duplicate,
      };
    });
    expect(got.before).not.toContain("ask_key");
    expect(got.after.at(-1)).toBe("ask_key");
    expect(got.rows).toEqual([
      { ref: "Q-1", ask_key: null },
      { ref: "A-1", ask_key: null },
    ]);
    expect(got.index).toMatch(/UNIQUE INDEX questions_ask_key ON questions \(project, ask_key\) WHERE ask_key IS NOT NULL/);
    expect(got.duplicate).toMatch(/UNIQUE constraint failed/);
  });
});

describe("supervisor_ask (ADR 0019; BOB-273, BOB-275)", () => {
  it("makes one ordinary action on Waits, asked by the supervisor's address, with its key", async () => {
    await bobnet();
    expect(await ok(supervisor(), { ...weekly, holds: ["BOB-1"] })).toEqual({ ref: "A-1", seq: expect.any(Number), existing: false });
    expect(await rows()).toEqual([{ ref: "A-1", kind: "action", asked_by: "supervisor@mbp-1", ask_key: WEEKLY, state: "open" }]);
    const { waits } = await ok(owner, { op: "waits" });
    expect(waits).toEqual([expect.objectContaining({ project: "bobnet", ref: "A-1", kind: "action", text: weekly.text, asked_by: "supervisor@mbp-1" })]);
    const { question, history } = await ok(owner, { op: "get", project: "bobnet", ref: "A-1", history: true });
    expect(question).toMatchObject({ ref: "A-1", kind: "action", asked_by: "supervisor@mbp-1", context: weekly.context, state: "open" });
    expect(history).toEqual([
      expect.objectContaining({
        op: "supervisor_ask",
        actor: expect.objectContaining({ kind: "agent", who: "supervisor@mbp-1" }),
        changes: expect.arrayContaining([{ field: "ask_key", old: null, new: WEEKLY }, { field: "holds", old: null, new: "BOB-1" }]),
      }),
    ]);
    // An action is the default; a question it may ask too, and Casper answers it as any other.
    expect((await ok(supervisor(), { ...weekly, key: "sandbox:mbp-1", kind: "question", text: "Sandbox can't run on mbp-1. Reinstall?" })).ref).toBe("Q-1");
    await ok(owner, { op: "mark_done", project: "bobnet", ref: "A-1" });
    expect((await rows()).map((r) => r["state"])).toEqual(["done", "open"]);
  });

  it("twice with one key gives one row and the same ref, and writes no event, whatever the row's state", async () => {
    await bobnet();
    const first = await ok(supervisor(), weekly);
    const seen = await events();
    expect(await ok(supervisor(), weekly)).toEqual({ ref: first.ref, seq: expect.any(Number), existing: true });
    // Another text under the same key is the same limit: still the first row.
    expect(await ok(supervisor(), { ...weekly, text: "Weekly limit, again" })).toMatchObject({ ref: first.ref, existing: true });
    expect(await events()).toBe(seen);
    await ok(owner, { op: "mark_done", project: "bobnet", ref: first.ref! });
    const done = await events();
    expect(await ok(supervisor(), weekly)).toMatchObject({ ref: first.ref, existing: true });
    expect(await events()).toBe(done);
    expect(await rows()).toHaveLength(1);
    // Another key is another limit.
    expect(await ok(supervisor(), { ...weekly, key: "usage-limit-exhausted:mbp-1:2026-11-30T03:00:00.000Z" })).toMatchObject({ ref: "A-2", existing: false });
  });

  it("from two laptops with the same weekly key makes one row, the first laptop's", async () => {
    await bobnet();
    const one = await ok(supervisor("mbp-1"), weekly);
    const two = await ok(supervisor("ubu1"), { ...weekly, context: "Laptop ubu1. Stopped by it: Toad w_b." });
    expect(two).toEqual({ ref: one.ref, seq: expect.any(Number), existing: true });
    expect(await rows()).toEqual([expect.objectContaining({ ref: "A-1", asked_by: "supervisor@mbp-1" })]);
    // The key is per project: another project's Waits gets its own row.
    await ok(owner, { op: "create_project", key: "helix", name: "Helix", prefix: "LAND" });
    expect(await ok(supervisor("ubu1", ["bobnet", "helix"]), { ...weekly, project: "helix" })).toMatchObject({ ref: "A-1", existing: false });
    expect(await rows()).toHaveLength(2);
  });

  it("is refused for a project the connection doesn't serve, from an agent's connection, and from the owner", async () => {
    await bobnet();
    await ok(owner, { op: "create_project", key: "helix", name: "Helix", prefix: "LAND" });
    expect(await refused(supervisor("mbp-1", ["helix"]), weekly)).toMatchObject({ code: "forbidden", message: expect.stringContaining("didn't register bobnet") });
    expect(await refused(supervisor("mbp-1", []), weekly)).toMatchObject({ code: "forbidden" });
    // An agent with the questions grant asks with ask, never by key.
    expect(await refused(peer("Mario"), weekly)).toMatchObject({ code: "forbidden", message: expect.stringContaining("an agent asks with ask") });
    expect(await refused(owner, weekly)).toMatchObject({ code: "forbidden" });
    expect(await rows()).toEqual([]);
    // ask is unchanged: no key, a new row each time.
    await ok(peer("Mario"), { op: "ask", project: "bobnet", kind: "action", text: weekly.text });
    await ok(peer("Mario"), { op: "ask", project: "bobnet", kind: "action", text: weekly.text });
    expect((await rows()).map((r) => [r["ref"], r["ask_key"]])).toEqual([
      ["A-1", null],
      ["A-2", null],
    ]);
  });

  it("goes over the wire from each laptop's registered supervisor, and not from an agent's connection", async () => {
    await bobnet();
    const sup = async (n: 1 | 2) => {
      const c = await Client.open(await laptopToken(n));
      await c.request({ t: "register", name: "poe", supervisor: true, projects: ["bobnet"] });
      return c;
    };
    const [one, two] = [await sup(1), await sup(2)];
    await expect(one.request({ t: "board_op", as: "poe", op: weekly })).resolves.toEqual({ ref: "A-1", seq: expect.any(Number), existing: false });
    await expect(two.request({ t: "board_op", as: "poe", op: weekly })).resolves.toEqual({ ref: "A-1", seq: expect.any(Number), existing: true });
    const mario = await agent(1, "Mario");
    await expect(mario.request({ t: "board_op", as: "Mario", op: { ...weekly, key: "other" } })).rejects.toMatchObject({ code: "forbidden" });
    expect(await rows()).toEqual([expect.objectContaining({ ref: "A-1", asked_by: "poe@mbp-1", ask_key: WEEKLY })]);
  });
});
