import type { BoardCaller, BoardCtx, BoardOpInput, BoardReply, BoardResults, PlannedSession, SessionRef, WaitRecord } from "@bobnet/protocol";
import { runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { BOARD_MIGRATIONS } from "../src/board/schema.ts";
import type { NoticeRow } from "../src/board/store.ts";
import { migrate } from "../src/schema.ts";

// The records behind the Overview (ADR 0022 §1, §4; BOB-362): a feature's session plan and its track, the
// urgent mark and the releases an ask holds, and migration 13, which brings them to a board in use.

const owner: BoardCaller = { kind: "owner", email: "owner@example.com" };
const agent = (name: string): BoardCaller => ({ kind: "agent", name, laptop: "mbp-1", supervisor: false, ctx: null });
const picard = agent("Picard");
const sup = (session: BoardCtx["session"]): BoardCaller => ({
  kind: "agent", name: "Sup", laptop: "mbp-1", supervisor: true, ctx: { worker: "w_bill", role: "engineer", project: "helix", session, tasks: [] },
});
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
  return { code: reply.code, message: reply.message };
}

const p = { project: "helix" } as const;
const build = (label: string) => ({ kind: "build" as const, label });
const review = (label: string) => ({ kind: "review" as const, label });

/** Helix: Picard leads it and may close sessions and ask; Bill only reads. Two releases, and features in the first. */
async function helix() {
  await ok(owner, { op: "create_project", key: "helix", name: "Helix", prefix: "LAND", lead: "Picard@mbp-1" });
  await ok(owner, { op: "grant", ...p, agent: "Picard", role: "lead", read: true, items: "none", fields: [], sessions: true, questions: true });
  await ok(owner, { op: "grant", ...p, agent: "Bill", role: "engineer", read: true, items: "none", fields: [] });
  const r1 = (await ok(owner, { op: "create_release", ...p, title: "Release 1" })).ref!;
  const r2 = (await ok(owner, { op: "create_release", ...p, title: "Release 2" })).ref!;
  return { r1, r2, f1: await feature("Roadmap", r1), f2: await feature("Search", r1) };
}
const feature = async (title: string, release: string) => (await ok(owner, { op: "create", ...p, kind: "feature", type: "increment", title, release })).ref!;
const join = (session: SessionRef) => ok(sup(session), { op: "session_join", ...p, session });
const close = (session: SessionRef) => ok(picard, { op: "close_session", ...p, session, need: "none", summary: "Done", handoff: { path: "/h.md", text: "" } });
/** A session's times, set apart: two joins in one test can share a millisecond. */
const times = (label: string, started: string, ended: string | null) =>
  runInDurableObject(board(), (_, state) => void state.storage.sql.exec("UPDATE sessions SET started_at = ?, ended_at = CASE WHEN ended_at IS NULL THEN NULL ELSE ? END WHERE label = ?", started, ended, label));
const item = async (ref: string) => (await ok(owner, { op: "get", ...p, ref })).item!;
const row = async () => (await ok(owner, { op: "overview", ...p })).projects[0]!;
const page = () => ok(owner, { op: "project", ...p });
const history = async (ref: string) => (await ok(owner, { op: "get", ...p, ref, history: true })).history!;
const shown = (t: { sessions: Array<{ kind: string; label: string; state: string }> }) => t.sessions.map((s) => `${s.kind} ${s.label} ${s.state}`);

describe("a feature's session plan (ADR 0022 §1; BOB-362 AC 1)", () => {
  it("is set and replaced whole, read back as written, each change in the feature's history", async () => {
    const { f1 } = await helix();
    expect(await item(f1)).toMatchObject({ session_plan: null, track: { feature: f1, title: "Roadmap", sessions: [], plan: null } });

    const first = await ok(picard, { op: "plan_sessions", ...p, feature: f1, sessions: [build("A"), review("A")], final: false });
    expect(first.ref).toBe(f1);
    expect((await item(f1)).session_plan).toEqual({ sessions: [build("A"), review("A")], final: false, by: "Picard@mbp-1", at: expect.any(String) });

    await ok(owner, { op: "plan_sessions", ...p, feature: f1, sessions: [build("A"), review("A"), build("B")], final: true, reason: "Review A sends work back" });
    expect((await item(f1)).session_plan).toMatchObject({ sessions: [build("A"), review("A"), build("B")], final: true, by: "owner@example.com" });

    // An empty plan is a plan: nothing after what was declared.
    await ok(picard, { op: "plan_sessions", ...p, feature: f1, sessions: [], final: true });
    expect(await item(f1)).toMatchObject({ session_plan: { sessions: [], final: true }, track: { sessions: [], plan: { final: true } } });

    const events = (await history(f1)).filter((e) => e.op === "plan_sessions");
    expect(events.map((e) => [e.actor.who, e.reason, e.record, e.changes])).toEqual([
      ["Picard@mbp-1", null, { table: "items", ref: f1 }, [{ field: "session_plan", old: null, new: "build A, review A; more may be added" }]],
      ["owner@example.com", "Review A sends work back", { table: "items", ref: f1 }, [{ field: "session_plan", old: "build A, review A; more may be added", new: "build A, review A, build B; final" }]],
      ["Picard@mbp-1", null, { table: "items", ref: f1 }, [{ field: "session_plan", old: "build A, review A, build B; final", new: "no sessions; final" }]],
    ]);
  });

  it("writes nothing when the plan is already so, and keeps who set it", async () => {
    const { f1 } = await helix();
    const plan = { op: "plan_sessions" as const, ...p, feature: f1, sessions: [build("A")], final: false };
    const { seq } = await ok(picard, plan);
    const reply = await call(owner, plan);
    expect(reply).toMatchObject({ ok: true, result: { ref: f1, seq }, changed: null });
    expect((await item(f1)).session_plan!.by).toBe("Picard@mbp-1");
    expect((await history(f1)).filter((e) => e.op === "plan_sessions")).toHaveLength(1);
  });

  it("is refused without the sessions right, for what isn't a feature or is archived, and for a session named twice", async () => {
    const { f1, f2 } = await helix();
    const plan = (caller: BoardCaller, ref: string, sessions: PlannedSession[] = [build("A")]) => refused(caller, { op: "plan_sessions", ...p, feature: ref, sessions, final: false });
    expect(await plan(agent("Bill"), f1)).toEqual({ code: "forbidden", message: "Bill may not plan or close sessions on helix; Picard may" });
    const task = (await ok(owner, { op: "create", ...p, kind: "task", type: "task", title: "Draw it", parent: f1 })).ref!;
    expect(await plan(picard, task)).toMatchObject({ code: "invalid", message: expect.stringContaining("not a feature") });
    expect(await plan(picard, "LAND-99")).toMatchObject({ code: "invalid" });
    await ok(owner, { op: "archive", ...p, ref: f2, reason: "Not now" });
    expect(await plan(picard, f2)).toMatchObject({ code: "invalid", message: `${f2} is archived` });
    expect(await plan(picard, f1, [build("A"), review("A"), build(" A ")])).toMatchObject({ code: "invalid", message: expect.stringContaining("build A twice") });
    // Refused whole: no plan, and no field of it on a task.
    expect((await item(f1)).session_plan).toBeNull();
    const t = await item(task);
    expect("track" in t || "session_plan" in t).toBe(false);
  });
});

describe("a feature's track: its plan against the sessions declared (ADR 0022 §1; BOB-362 AC 1)", () => {
  it("gives the declared ones by start, then the planned ones not declared, the same on every read", async () => {
    const { f1 } = await helix();
    const a = { feature: f1, ...build("A") }, ra = { feature: f1, ...review("A") }, ui = { feature: f1, kind: "design" as const, label: "UI" };
    await ok(picard, { op: "plan_sessions", ...p, feature: f1, sessions: [build("A"), review("A"), build("B"), { kind: "retro", label: "1" }], final: false });
    expect(shown((await item(f1)).track!)).toEqual(["build A planned", "review A planned", "build B planned", "retro 1 planned"]);

    // An unplanned design first, then build A; the plan's own review A is still to come.
    await join(ui);
    await close(ui);
    await times("UI", "2026-12-01T10:00:00.000Z", "2026-12-01T11:00:00.000Z");
    await join(a);
    await runInDurableObject(board(), (_, state) => void state.storage.sql.exec("UPDATE sessions SET started_at = '2026-12-01T12:00:00.000Z' WHERE kind = 'build'"));
    const track = (await item(f1)).track!;
    expect(track).toEqual({
      feature: f1,
      title: "Roadmap",
      sessions: [
        { kind: "design", label: "UI", state: "done", started_at: "2026-12-01T10:00:00.000Z", ended_at: "2026-12-01T11:00:00.000Z" },
        { kind: "build", label: "A", state: "current", started_at: "2026-12-01T12:00:00.000Z", ended_at: null },
        { kind: "review", label: "A", state: "planned", started_at: null, ended_at: null },
        { kind: "build", label: "B", state: "planned", started_at: null, ended_at: null },
        { kind: "retro", label: "1", state: "planned", started_at: null, ended_at: null },
      ],
      plan: { final: false, by: "Picard@mbp-1", at: expect.any(String) },
    });
    expect((await row()).tracks).toEqual([track]);
    expect((await page()).tracks).toEqual([track]);

    // Two open at once are both current; a plan of only what is left reads the same.
    await join(ra);
    await ok(picard, { op: "plan_sessions", ...p, feature: f1, sessions: [build("B")], final: true });
    expect(shown((await row()).tracks![0]!)).toEqual(["design UI done", "build A current", "review A current", "build B planned"]);
  });

  it("matches kind and label exactly: another spelling shows twice", async () => {
    const { f1 } = await helix();
    await ok(picard, { op: "plan_sessions", ...p, feature: f1, sessions: [build("a"), review("A")], final: true });
    await join({ feature: f1, ...build("A") });
    expect(shown((await item(f1)).track!)).toEqual(["build A current", "build a planned", "review A planned"]);
  });

  it("gives each open feature in the board's order, one without a plan with plan null", async () => {
    const { f1, f2 } = await helix();
    await join({ feature: f2, ...build("1") });
    await join({ feature: f1, ...build("2") });
    await ok(picard, { op: "plan_sessions", ...p, feature: f2, sessions: [build("1"), review("1")], final: true });
    const { open, tracks } = await row();
    expect(tracks!.map((t) => t.feature)).toEqual(open.map((f) => f.ref));
    expect(tracks).toMatchObject([{ feature: f1, plan: null }, { feature: f2, plan: { final: true } }]);
    expect(shown(tracks![0]!)).toEqual(["build 2 current"]);
  });

  it("keeps the last closed session's feature between two sessions, while it is in the current release and not Done or archived", async () => {
    const { f1, f2, r1, r2 } = await helix();
    expect((await row()).tracks).toEqual([]);
    const a = { feature: f1, ...build("A") }, other = { feature: f2, ...build("Z") };
    await ok(picard, { op: "plan_sessions", ...p, feature: f1, sessions: [build("A"), review("A")], final: true });
    await join(other);
    await close(other);
    await times("Z", "2026-12-01T08:00:00.000Z", "2026-12-01T09:00:00.000Z");
    await join(a);
    await close(a);
    const between = await row();
    expect(between.open).toEqual([]);
    expect(between.tracks!.map((t) => [t.feature, shown(t)])).toEqual([[f1, ["build A done", "review A planned"]]]);
    expect((await page()).tracks).toEqual(between.tracks);

    // Out of the current release (R1 still has f2 to do), Done, or archived: none, and never the one before it.
    await ok(owner, { op: "set_release", ...p, ref: f1, release: r2 });
    expect((await row()).tracks).toEqual([]);
    await ok(owner, { op: "set_release", ...p, ref: f1, release: null });
    expect((await row()).tracks).toEqual([]);
    await ok(owner, { op: "set_release", ...p, ref: f1, release: r1 });
    expect((await row()).tracks).toHaveLength(1);
    await ok(owner, { op: "update", ...p, ref: f1, set: { status: "Done" } });
    expect((await row()).tracks).toEqual([]);
    await ok(owner, { op: "update", ...p, ref: f1, set: { status: "In Review" } });
    expect((await row()).tracks).toHaveLength(1);
    await ok(owner, { op: "archive", ...p, ref: f1, reason: "Not now" });
    expect((await row()).tracks).toEqual([]);
  });
});

describe("an ask's urgent mark and the releases it holds (ADR 0022 §4; BOB-362 AC 3)", () => {
  const waits = async () => (await ok(owner, { op: "waits", ...p })).waits;
  const wait = async (ref: string): Promise<WaitRecord> => (await waits()).find((w) => w.ref === ref)!;
  const asked = async (ref: string) => (await ok(owner, { op: "get", ...p, ref })).question!;

  it("holds work with a release alone; urgent alone holds nothing; unsaid, it is neither", async () => {
    const { f1, r1, r2 } = await helix();
    const session = { feature: f1, ...build("A") };
    await join(session);
    await ok(picard, { op: "ask", ...p, text: "Ship R2 with search?", holds_releases: [r2, r1, r2] });
    await ok(picard, { op: "ask", ...p, kind: "action", text: "Renew the domain", urgent: true });
    await ok(picard, { op: "ask", ...p, text: "Which blue?", needed_before: { release: r1 } });
    await ok(picard, { op: "ask", ...p, text: "All three?", holds: [f1], holds_sessions: [session], holds_releases: [r1], urgent: true });

    expect(await wait("Q-1")).toMatchObject({ blocking: true, urgent: false, holds: { items: [], sessions: [], releases: [r2, r1] } });
    expect(await wait("A-1")).toMatchObject({ blocking: false, urgent: true, holds: { items: [], sessions: [], releases: [] } });
    expect(await wait("Q-2")).toMatchObject({ blocking: false, urgent: false, holds: { releases: [] } });
    expect(await wait("Q-3")).toMatchObject({ blocking: true, urgent: true, holds: { items: [f1], sessions: [session], releases: [r1] } });
    expect(await asked("Q-1")).toMatchObject({ urgent: false, holds_releases: [r2, r1] });
    expect((await page()).waits).toEqual(await waits());
    // The Overview's one line for it follows the same rule: the oldest that holds work.
    expect((await row()).waits_on_you).toBe("Q-1");

    const changes = async (ref: string) => (await history(ref))[0]!.changes.filter((c) => c.field === "urgent" || c.field === "holds_releases");
    expect(await changes("Q-1")).toEqual([{ field: "holds_releases", old: null, new: `${r2}, ${r1}` }]);
    expect(await changes("A-1")).toEqual([{ field: "urgent", old: null, new: "true" }]);
    expect(await changes("Q-2")).toEqual([]);
  });

  it("refuses a release the project doesn't have, or a closed one, asked or edited", async () => {
    const { r1, r2 } = await helix();
    await ok(picard, { op: "ask", ...p, text: "Hold both?", holds_releases: [r1, r2] });
    expect(await refused(picard, { op: "ask", ...p, text: "Ship it?", holds_releases: ["R9"] })).toMatchObject({ code: "invalid", message: "No release R9 in helix" });
    await ok(owner, { op: "close_release", ...p, ref: r2 });
    expect(await refused(picard, { op: "ask", ...p, text: "Ship it?", holds_releases: [r1, r2] })).toMatchObject({ code: "conflict", message: expect.stringContaining(`${r2} is closed`) });
    expect(await refused(picard, { op: "edit_question", ...p, ref: "Q-1", set: { holds_releases: [r2] } })).toMatchObject({ code: "conflict", message: expect.stringContaining(`${r2} is closed`) });
    // An edit that doesn't name them leaves them, the closed one too.
    await ok(picard, { op: "edit_question", ...p, ref: "Q-1", set: { text: "Hold both still?" } });
    expect((await wait("Q-1")).holds.releases).toEqual([r1, r2]);
    // The refused asks took no number.
    expect((await waits()).map((w) => w.ref)).toEqual(["Q-1"]);
  });

  it("follows an edit at once, with before and after in the history, and an edit that changes nothing writes nothing", async () => {
    const { r1, r2 } = await helix();
    await ok(picard, { op: "ask", ...p, text: "Ship it?", holds_releases: [r1] });
    await ok(picard, { op: "edit_question", ...p, ref: "Q-1", set: { urgent: true, holds_releases: [r1, r2] }, reason: "R2 waits on it too" });
    expect(await wait("Q-1")).toMatchObject({ blocking: true, urgent: true, holds: { releases: [r1, r2] } });
    await ok(picard, { op: "edit_question", ...p, ref: "Q-1", set: { urgent: true, holds_releases: [r1, r2] } });
    await ok(picard, { op: "edit_question", ...p, ref: "Q-1", set: { urgent: false, holds_releases: [] } });
    const w = await wait("Q-1");
    expect(w).toMatchObject({ blocking: false, urgent: false, holds: { releases: [] } });
    expect(w.edits.map((e) => e.changes)).toEqual([
      [{ field: "holds_releases", old: r1, new: `${r1}, ${r2}` }, { field: "urgent", old: "false", new: "true" }],
      [{ field: "holds_releases", old: `${r1}, ${r2}`, new: null }, { field: "urgent", old: "true", new: "false" }],
    ]);
  });

  it("names the releases it held in the answer's notice, never as still held", async () => {
    const { f1, r2 } = await helix();
    await ok(picard, { op: "ask", ...p, text: "Ship it?", holds: [f1], holds_releases: [r2] });
    await ok(picard, { op: "ask", ...p, text: "And this?", holds_releases: [r2] });
    await ok(owner, { op: "answer_question", ...p, ref: "Q-1", words: "Yes" });
    const [n] = (await board().notices()) as unknown as NoticeRow[];
    expect(n!.text.split("\n")).toContain(`Holds: ${f1}; release ${r2}`);
    expect(n!.text).not.toContain("Still held by");
    expect(n!.notice).toMatchObject({ holds: { items: [f1], sessions: [], releases: [r2] }, still_held: [] });
  });

  it("gives a review gate and a bug that blocks use as holding work, not urgent; the supervisor's own ask carries no mark", async () => {
    const { f1 } = await helix();
    await ok(owner, { op: "criteria", ...p, ref: f1, change: { action: "add", text: "Casper likes it", casper_gate: true } });
    await ok(owner, { op: "update", ...p, ref: f1, set: { status: "In Review" } });
    const bug = (await ok(owner, { op: "capture", ...p, capture_id: "00000000-0000-4000-8000-000000000001", title: "It crashes", type: "bug", blocks_use: true })).ref!;
    await ok({ kind: "agent", name: "poe", laptop: "mbp-1", supervisor: true, ctx: null, serves: ["helix"] }, { op: "supervisor_ask", ...p, key: "limit:1", text: "Usage limit reached" });
    expect(await wait(f1)).toMatchObject({ blocking: true, urgent: false, holds: { items: [f1], sessions: [], releases: [] } });
    expect(await wait(bug)).toMatchObject({ blocking: true, urgent: false });
    expect(await wait("A-1")).toMatchObject({ blocking: false, urgent: false, holds: { releases: [] } });
  });
});

describe("board migration 13: session_plans, planned_sessions, questions.urgent, question_releases (ADR 0022 §7; BOB-362)", () => {
  it("takes a board in use from 12 to 13 with every row as it was: older asks read not urgent, features have no plan", async () => {
    // A board with something in each kind of record, made through its operations.
    const { f1, r1 } = await helix();
    const session = { feature: f1, ...build("A") };
    const task = (await ok(owner, { op: "create", ...p, kind: "task", type: "task", title: "Draw it", parent: f1, labels: ["ui"], criteria: [{ text: "Drawn" }] })).ref!;
    await join(session);
    await ok(sup(session), { op: "run_start", ...p, id: "w_bill", started_at: "2026-12-01T10:00:00.000Z", session, tasks: [task] });
    await ok(sup(session), { op: "push", ...p, repo: "helix", branch: "v2", sha: "a".repeat(40) });
    await ok(picard, { op: "ask", ...p, text: "Which chart?", options: [{ key: "a", text: "Bars" }], holds: [task], holds_sessions: [session] });
    await ok(picard, { op: "ask", ...p, kind: "action", text: "Renew the domain", needed_before: { release: r1 } });
    await ok(picard, { op: "ask", ...p, text: "Which blue?" });
    await ok(owner, { op: "answer_question", ...p, ref: "Q-2", words: "Navy" });
    const NEW = ["session_plans", "planned_sessions", "question_releases"];
    // The columns that came with 13 and, after it, with 14.
    const LATER: Record<string, string[]> = { questions: ["urgent", "voice_through"], grants: ["answers"] };

    const { before, after, version } = await runInDurableObject(board(), (_, state) => {
      const sql = state.storage.sql;
      const tables = () =>
        sql.exec<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '\\_cf\\_%' ESCAPE '\\' ORDER BY name").toArray().map((t) => t.name);
      const dump = () => Object.fromEntries(tables().map((t) => [t, sql.exec(`SELECT * FROM ${t} ORDER BY rowid`).toArray()]));
      return state.storage.transactionSync(() => {
        sql.exec("PRAGMA defer_foreign_keys = ON");
        const rows = dump();
        // The board made again by the first 12 migrations, with those rows in it as 12 keeps them.
        for (const t of tables()) sql.exec(`DROP TABLE ${t}`);
        migrate(sql, BOARD_MIGRATIONS.slice(0, 12));
        for (const [table, list] of Object.entries(rows)) {
          if (table === "meta" || NEW.includes(table)) continue;
          for (const r of list) {
            const cols = Object.keys(r).filter((c) => !LATER[table]?.includes(c));
            sql.exec(`INSERT INTO ${table} (${cols.map((c) => `"${c}"`).join(", ")}) VALUES (${cols.map(() => "?").join(", ")})`, ...cols.map((c) => r[c]!));
          }
        }
        const before = dump();
        expect(before["questions"]![0]).not.toHaveProperty("urgent");
        expect(tables()).not.toContain("session_plans");
        // The Board's own start at 13: only 13 is left to run. A second start runs nothing.
        migrate(sql, BOARD_MIGRATIONS.slice(0, 13));
        migrate(sql, BOARD_MIGRATIONS.slice(0, 13));
        const at13 = { before, after: dump(), version: sql.exec<{ value: string }>("SELECT value FROM meta WHERE key = 'schema_version'").one().value };
        // The rest, for the operations below.
        migrate(sql, BOARD_MIGRATIONS);
        return at13;
      });
    });
    expect(version).toBe("13");
    expect(before["questions"]).toHaveLength(3);
    for (const [table, list] of Object.entries(before)) {
      if (table === "meta") continue;
      expect(after[table], table).toEqual(table === "questions" ? list.map((q) => ({ ...q, urgent: 0 })) : list);
    }
    for (const t of NEW) expect(after[t], t).toEqual([]);

    const waits = (await ok(owner, { op: "waits", ...p })).waits;
    expect(Object.fromEntries(waits.map((w) => [w.ref, [w.urgent, w.blocking, w.holds]]))).toEqual({
      "A-1": [false, false, { items: [], sessions: [], releases: [] }],
      "Q-1": [false, true, { items: [task], sessions: [session], releases: [] }],
    });
    expect((await ok(owner, { op: "get", ...p, ref: "Q-2" })).question).toMatchObject({ state: "answered", urgent: false, holds_releases: [] });
    expect(await item(f1)).toMatchObject({ session_plan: null, track: { sessions: [{ label: "A", state: "current" }], plan: null } });

    // And it takes the new records.
    await ok(picard, { op: "plan_sessions", ...p, feature: f1, sessions: [build("A"), review("A")], final: true });
    await ok(picard, { op: "edit_question", ...p, ref: "A-1", set: { urgent: true, holds_releases: [r1] } });
    expect(shown((await row()).tracks![0]!)).toEqual(["build A current", "review A planned"]);
    expect((await ok(owner, { op: "waits", ...p })).waits.find((w) => w.ref === "A-1")).toMatchObject({ urgent: true, blocking: true, holds: { releases: [r1] } });
  });
});
