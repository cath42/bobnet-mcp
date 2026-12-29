import { BoardExportV1, type BoardCaller, type BoardOpInput, type BoardReply, type BoardResults, type EfficiencyCounts, type ExportItem, type SessionRef } from "@bobnet/protocol";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { modelName } from "../src/board/efficiency.ts";
import { importDoc } from "./helpers.ts";

// ADR 0022 §5's reads (BOB-370): what a role usually takes and has spent in a session, and what each
// set-up's work cost and its reviews found. The boards are imported whole, so every time is the test's.

const owner: BoardCaller = { kind: "owner", email: "owner@example.com" };
const board = () => env.BOARD.getByName("board");
async function call(caller: BoardCaller, op: BoardOpInput): Promise<BoardReply> {
  return (await board().apply(caller, op)) as unknown as BoardReply;
}
async function ok<K extends keyof BoardResults>(caller: BoardCaller, op: BoardOpInput & { op: K }): Promise<BoardResults[K]> {
  const reply = await call(caller, op);
  if (!reply.ok) throw new Error(`${op.op} refused: ${reply.code}: ${reply.message}`);
  return reply.result as BoardResults[K];
}

type Project = BoardExportV1["projects"][number];
type Session = Project["sessions"][number];
type Run = Project["runs"][number];
/** A time `h` hours ago. */
const now = Date.now();
const ago = (h: number) => new Date(now - h * 3600_000).toISOString();
const DAY = 24;

/** One project's work, by hours ago. Its features are F1 and F2 (`<prefix>-1`, `-2`), its tasks `<prefix>-11` to `-19`, under F1. */
class Work {
  readonly sessions: Session[] = [];
  readonly runs: Run[] = [];
  readonly pushes: Project["pushes"] = [];
  constructor(readonly key = "bobnet", readonly prefix = "BOB") {}

  /** A session from `from` to `to` hours ago (null: open), with what a review's close found. */
  session(kind: Session["kind"], label: string, from: number, to: number | null, found: Array<[number, "blocker" | "major" | "sent_back"]> = [], feature = 1): SessionRef {
    this.sessions.push({
      feature: `${this.prefix}-${feature}`, kind, label, started_at: ago(from), ended_at: to === null ? null : ago(to), imported: false,
      need: to === null ? null : "none", minors_fixed: to === null ? null : 0, summary: to === null ? null : "Closed", handoff_path: null, handoff_text: null, commit_sha: null,
      closed_by: to === null ? null : "Mario@mbp-1", tasks: found.map(([n, role]) => ({ item: `${this.prefix}-${n}`, role })), waits_on: [],
    });
    return { feature: `${this.prefix}-${feature}`, kind, label };
  }

  /** A run of `tokens` in a session, a quarter of an hour after `from` hours ago; `landed` gives it a push. */
  run(session: SessionRef | null, role: string, tokens: number, from: number, o: { model?: string | null; effort?: string | null; tasks?: number[]; landed?: boolean; outcome?: Run["outcome"]; open?: boolean; models?: Array<[string, number]> } = {}): string {
    const id = `w_${this.key}_${this.runs.length}`;
    const kinds = (n: number) => ({ input: n / 4, output: n / 4, cache_read: n / 4, cache_write: n / 4 });
    this.runs.push({
      id, session, agent: role[0]!.toUpperCase() + role.slice(1), role, laptop: "mbp-1", model: o.model === undefined ? "opus" : o.model, effort: o.effort === undefined ? "high" : o.effort,
      started_at: ago(from - 0.25), ended_at: o.open ? null : ago(from - 0.5), resumed: false, ...kinds(o.open || o.outcome === "lost" ? 0 : tokens), calls: 1, ctx: null, remote_url: null,
      tasks: (o.tasks ?? []).map((n) => `${this.prefix}-${n}`), outcome: o.open ? null : (o.outcome ?? "done"), outcome_reason: null,
      ...(o.models ? { models: o.models.map(([model, n]) => ({ model, ...kinds(n) })) } : {}),
    });
    if (o.landed) this.pushes.push({ repo: `cath42/${this.key}`, branch: "main", sha: String(this.runs.length).padStart(40, "a"), worker: id, run: id, at: ago(from - 0.5) });
    return id;
  }

  project(): Project {
    const item = (n: number, i: Partial<ExportItem>): ExportItem => ({
      ref: `${this.prefix}-${n}`, aliases: [], kind: "task", type: "task", status: "Draft", title: `Item ${n}`, description: null, notes: null, plan: null, parent: `${this.prefix}-1`, release: null, ord: null,
      open_since: null, archived_at: null, archive_reason: null, captured_by: null, captured_session: null, casper_words: null, capture_id: null, parent_hint: null, bug_where: null, blocks_use: false,
      found_in: null, labels: [], deps: [], criteria: [], created_at: ago(200 * DAY), updated_at: ago(200 * DAY), ...i,
    });
    return {
      key: this.key, name: this.key, prefix: this.prefix, draft_prefix: null, lead: null, po: null, repos: [], next: { item: 100, release: 1, question: 1, action: 1 }, created_at: ago(200 * DAY), releases: [],
      items: [...[1, 2].map((n) => item(n, { kind: "feature", type: "increment", parent: null })), ...Array.from({ length: 9 }, (_, t) => item(11 + t, {}))],
      sessions: this.sessions, questions: [], runs: this.runs, pushes: this.pushes, ci_runs: [], grants: [], events: [],
    } as unknown as Project;
  }
}

async function load(...works: Work[]) {
  const doc = BoardExportV1.parse({ format: "bobnet-board", version: 1, exported_at: ago(0), source: "a fixture", last_event_seq: 0, grants: [], events: [], projects: works.map((w) => w.project()) });
  const reply = await importDoc(board(), { kind: "laptop", laptop: "mbp-1" }, doc);
  expect(reply, JSON.stringify(reply)).toMatchObject({ ok: true });
}
const efficiency = (op: { project?: string; days?: number } = {}, caller: BoardCaller = owner) => ok(caller, { op: "efficiency", ...op });
const row = (runs: number, built: number, fixes: number, o: Partial<EfficiencyCounts> = {}): EfficiencyCounts => ({ runs, built, fixes, blockers: 0, majors: 0, sent_back: 0, fix_sessions: 0, ...o });
const OPUS = "claude-opus-5-5";
const SONNET = "claude-sonnet-5-5";

/** ADR 0022 §7's: T1 is 11, T2 is 12, T3 is 13 and the major M1 is 14. */
function adrFixture(w = new Work()): Work {
  const a = w.session("build", "A", 90, 80);
  w.run(a, "luigi", 100_000, 90, { tasks: [11, 12], landed: true });
  w.session("review", "A", 70, 60, [[14, "major"], [12, "sent_back"]]);
  const b = w.session("build", "B", 50, 40);
  w.run(b, "luigi", 40_000, 50, { effort: "medium", tasks: [14, 13], landed: true });
  w.run(b, "mario", 10_000, 49, { model: "sonnet", effort: "low", tasks: [12], landed: true });
  w.session("review", "B", 30, 20);
  return w;
}

describe("Efficiency (ADR 0022 §5, BOB-370 AC 2)", () => {
  it("gives ADR 0022 §7's known split: per set-up, by role, by model, by effort and together", async () => {
    await load(adrFixture());
    const e = await efficiency();
    const high = row(1, 100_000, 30_000, { majors: 1, sent_back: 1, fix_sessions: 1 });
    expect(e.by_setup).toEqual([
      { project: "bobnet", role: "luigi", model: OPUS, effort: "high", ...high },
      { project: "bobnet", role: "luigi", model: OPUS, effort: "medium", ...row(1, 20_000, 0) },
      { project: "bobnet", role: "mario", model: SONNET, effort: "low", ...row(1, 0, 0) },
    ]);
    expect(e.total).toEqual(row(3, 120_000, 30_000, { majors: 1, sent_back: 1, fix_sessions: 1 }));
    expect(e.by_role).toEqual([
      { project: "bobnet", role: "luigi", ...row(2, 120_000, 30_000, { majors: 1, sent_back: 1, fix_sessions: 1 }) },
      { project: "bobnet", role: "mario", ...row(1, 0, 0) },
    ]);
    expect(e.by_model).toEqual([
      { model: OPUS, ...row(2, 120_000, 30_000, { majors: 1, sent_back: 1, fix_sessions: 1 }) },
      { model: SONNET, ...row(1, 0, 0) },
    ]);
    expect(e.by_effort.map((r) => [r.effort, r.runs, r.built, r.fixes])).toEqual([["high", 1, 100_000, 30_000], ["medium", 1, 20_000, 0], ["low", 1, 0, 0]]);
    expect(e.reviews).toBe(2);
    expect(e.unattributed).toEqual({ blockers: 0, majors: 0, sent_back: 0, fixes: 0 });
    expect(Math.abs(Date.parse(e.since) - (Date.now() - 90 * DAY * 3600_000))).toBeLessThan(60_000);
  });

  it("takes the runs that landed as a session's builders, else those that declared tasks: a lead that only ran it is neither", async () => {
    const w = new Work();
    const a = w.session("build", "A", 90, 80);
    w.run(a, "luigi", 8000, 90, { landed: true });
    w.run(a, "daisy", 4000, 90, { tasks: [11] });
    w.run(a, "mario", 2000, 90);
    const b = w.session("build", "B", 89, 80);
    w.run(b, "toad", 1000, 89, { tasks: [12] });
    w.run(b, "mario", 2000, 89);
    w.session("review", "A", 70, 60);
    await load(w);
    expect((await efficiency()).by_role.map((r) => [r.role, r.runs, r.built])).toEqual([["luigi", 1, 8000], ["toad", 1, 1000]]);
  });

  it("covers the builds since the last review that had closed; two reviews side by side cover the same ones, counted once", async () => {
    const w = new Work();
    w.run(w.session("build", "A", 90, 80), "luigi", 1000, 90, { tasks: [11] });
    w.session("review", "A", 70, 60, [[11, "major"]]);
    w.run(w.session("build", "B", 50, 40), "toad", 2000, 50, { tasks: [12] });
    // Side by side: the first is still open when the second starts.
    w.session("review", "B1", 30, 10, [[12, "blocker"]]);
    w.session("review", "B2", 29, 20, [[12, "major"]]);
    await load(w);
    const e = await efficiency();
    expect(e.reviews).toBe(3);
    expect(e.by_role).toEqual([
      { project: "bobnet", role: "toad", ...row(1, 2000, 0, { blockers: 1, majors: 1 }) },
      { project: "bobnet", role: "luigi", ...row(1, 1000, 0, { majors: 1 }) },
    ]);
  });

  it("covers the designs of the span when it has no build", async () => {
    const w = new Work();
    w.run(w.session("design", "A", 90, 80), "daisy", 1000, 90, { tasks: [11] });
    w.session("review", "A", 70, 60, [[15, "major"]]);
    // A second feature, where a build is what the review covers.
    w.run(w.session("design", "A", 90, 80, [], 2), "daisy", 5000, 90, { tasks: [12] });
    w.run(w.session("build", "A", 79, 75, [], 2), "luigi", 3000, 79, { tasks: [12] });
    w.session("review", "A", 70, 60, [], 2);
    await load(w);
    expect((await efficiency()).by_role).toEqual([
      { project: "bobnet", role: "luigi", ...row(1, 3000, 0) },
      { project: "bobnet", role: "daisy", ...row(1, 1000, 0, { majors: 1 }) },
    ]);
  });

  it("counts a finding against who declared its task, else the role that fixed it, else the one role there was; else against no one, its fix too", async () => {
    const w = new Work();
    const a = w.session("build", "A", 90, 80);
    w.run(a, "luigi", 9000, 90, { tasks: [11] });
    w.run(a, "luigi", 1000, 90, { effort: "low", tasks: [12] });
    w.run(a, "daisy", 5000, 90, { tasks: [13] });
    // 12: its own small run's. 15: Luigi fixed it, and his set-up with the most tokens is on high. 16 and 17: two roles, and who fixed 16 wasn't there.
    w.session("review", "A", 70, 60, [[12, "sent_back"], [15, "major"], [16, "major"], [17, "blocker"]]);
    const b = w.session("build", "B", 50, 40);
    w.run(b, "luigi", 600, 50, { tasks: [15] });
    w.run(b, "toad", 700, 50, { tasks: [16] });
    await load(w);
    const e = await efficiency();
    expect(e.by_setup.map(({ role, effort, majors, sent_back, blockers, fixes }) => [role, effort, blockers, majors, sent_back, fixes])).toEqual([
      ["luigi", "high", 0, 1, 0, 600],
      ["daisy", "high", 0, 0, 0, 0],
      ["luigi", "low", 0, 0, 1, 0],
    ]);
    expect(e.unattributed).toEqual({ blockers: 1, majors: 1, sent_back: 0, fixes: 700 });
    expect([e.total.blockers, e.total.majors, e.total.sent_back, e.total.fix_sessions]).toEqual([0, 1, 1, 1]);
  });

  it("charges a fix to the later of two reviews that listed its task, once, and splits a run's tokens evenly over its tasks", async () => {
    const w = new Work();
    w.run(w.session("build", "A", 90, 80), "luigi", 9000, 90, { tasks: [11] });
    w.session("review", "A", 70, 60, [[11, "major"]]);
    // It fixes 11 and does two more: a third of 1,000 is the fix.
    w.run(w.session("build", "B", 50, 40), "toad", 1000, 50, { tasks: [11, 12, 13] });
    w.session("review", "B", 30, 25, [[11, "sent_back"]]);
    const c = w.session("build", "C", 20, 10);
    w.run(c, "mario", 400, 20, { tasks: [11] });
    w.run(c, "mario", 200, 19, { tasks: [11] });
    await load(w);
    const e = await efficiency();
    expect(e.by_role).toEqual([
      { project: "bobnet", role: "luigi", ...row(1, 9000, 333, { majors: 1, fix_sessions: 1 }) },
      { project: "bobnet", role: "toad", ...row(1, 667, 600, { sent_back: 1, fix_sessions: 1 }) },
    ]);
    // A session can fix both's, so the total's are counted, not added up.
    expect(e.total.fix_sessions).toBe(2);
  });

  it("counts a build session that fixes two set-ups' findings once in the total", async () => {
    const w = new Work();
    const a = w.session("build", "A", 90, 80);
    w.run(a, "luigi", 9000, 90, { tasks: [11] });
    w.run(a, "daisy", 5000, 90, { tasks: [12] });
    w.session("review", "A", 70, 60, [[11, "major"], [12, "major"]]);
    w.run(w.session("build", "B", 50, 40), "luigi", 1000, 50, { tasks: [11, 12] });
    await load(w);
    const e = await efficiency();
    expect(e.by_role.map((r) => [r.role, r.fixes, r.fix_sessions])).toEqual([["luigi", 500, 1], ["daisy", 500, 1]]);
    expect([e.total.fixes, e.total.fix_sessions]).toEqual([1000, 1]);
  });

  it("leaves out runs lost or still going, and reviews open or closed before the window", async () => {
    const w = new Work();
    const old = w.session("build", "0", 50 * DAY, 49 * DAY);
    w.run(old, "daisy", 7000, 50 * DAY, { tasks: [13] });
    w.session("review", "0", 48 * DAY, 47 * DAY, [[13, "major"]]);
    const a = w.session("build", "A", 90, 80);
    w.run(a, "luigi", 4000, 90, { tasks: [11] });
    w.run(a, "toad", 0, 90, { tasks: [11], outcome: "lost", landed: true });
    w.run(a, "mario", 0, 90, { tasks: [11], open: true });
    w.session("review", "A", 70, 60, [[11, "major"]]);
    w.session("review", "B", 50, null);
    await load(w);
    const e = await efficiency({ days: 30 });
    expect(e.reviews).toBe(1);
    expect(e.by_role).toEqual([{ project: "bobnet", role: "luigi", ...row(1, 4000, 0, { majors: 1 }) }]);
    expect((await efficiency({ days: 60 })).by_role.map((r) => r.role)).toEqual(["daisy", "luigi"]);
  });

  it("names the model that used most of a run's tokens, else the declared one, an alias as the model it stands for", async () => {
    const w = new Work();
    const a = w.session("build", "A", 90, 80);
    w.run(a, "luigi", 4000, 90, { model: "opus", tasks: [11], models: [["claude-haiku-4-5-20251001", 1000], ["claude-opus-5-6", 3000]] });
    w.run(a, "toad", 2000, 90, { model: "sonnet[1m]", tasks: [11] });
    w.run(a, "daisy", 1000, 90, { model: null, effort: null, tasks: [11] });
    w.session("review", "A", 70, 60);
    await load(w);
    const e = await efficiency();
    expect(e.by_model.map((r) => [r.model, r.built])).toEqual([["claude-opus-5-6", 4000], [SONNET, 2000], [null, 1000]]);
    expect(e.by_effort.map((r) => [r.effort, r.built])).toEqual([["high", 6000], [null, 1000]]);
    expect(["claude-haiku-4-5-20251001", "claude-opus-5-5[1m]", "Opus", "gpt-9", ""].map((m) => modelName(null, m))).toEqual(["claude-haiku-4-5", OPUS, OPUS, "gpt-9", null]);
  });

  it("covers every project the caller reads, or one; its roles are its own, its models everyone's; none is all zeros", async () => {
    await load(adrFixture(), adrFixture(new Work("helix", "LAND")), new Work("empty", "EMP"));
    const all = await efficiency();
    expect(all.by_role.map((r) => `${r.project} ${r.role}`).sort()).toEqual(["bobnet luigi", "bobnet mario", "helix luigi", "helix mario"]);
    expect(all.by_model[0]).toMatchObject({ model: OPUS, runs: 4, built: 240_000, fixes: 60_000, fix_sessions: 2 });
    expect((await efficiency({ project: "helix" })).total).toEqual(row(3, 120_000, 30_000, { majors: 1, sent_back: 1, fix_sessions: 1 }));
    expect(await efficiency({ project: "empty" })).toMatchObject({ reviews: 0, total: row(0, 0, 0), by_role: [], by_model: [], by_effort: [], by_setup: [] });
    await ok(owner, { op: "grant", project: "helix", agent: "Data", role: "reader", read: true, items: "none", fields: [], sessions: false, questions: false, admin: false });
    const data: BoardCaller = { kind: "agent", name: "Data", laptop: "mbp-1", supervisor: false, ctx: null };
    expect((await efficiency({}, data)).by_role.map((r) => r.project)).toEqual(["helix", "helix"]);
    expect(await call(data, { op: "efficiency", project: "bobnet" })).toMatchObject({ ok: false, code: "forbidden" });
  });
});

describe("usual and spent tokens (ADR 0022 §5, BOB-370 AC 1)", () => {
  const overview = async (key = "bobnet") => (await ok(owner, { op: "overview", project: key })).projects[0]!;

  it("gives a role's median over the sessions of a kind closed in 30 days, its runs there added up, and how many it rests on", async () => {
    const w = new Work();
    [1000, 9000, 2000].forEach((n, i) => {
      const s = w.session("build", String(i), 90 - i * 10, 85 - i * 10);
      w.run(s, "luigi", n, 90 - i * 10);
      w.run(s, "luigi", 400, 89 - i * 10, { outcome: "failed" });
      if (i < 2) w.run(s, "mario", 100 + i * 200, 90 - i * 10);
    });
    w.run(w.session("review", "A", 50, 40), "toad", 700, 50);
    // Not in it: closed before the 30 days, still open, and no session at all.
    w.run(w.session("build", "old", 40 * DAY, 31 * DAY), "luigi", 80_000, 40 * DAY);
    w.run(w.session("build", "open", 10, null), "luigi", 80_000, 10);
    w.run(null, "luigi", 80_000, 10);
    const other = new Work("helix", "LAND");
    other.run(other.session("build", "A", 50, 40), "luigi", 4000, 50);
    await load(w, other, new Work("empty", "EMP"));
    expect((await overview()).usual).toEqual([
      { role: "luigi", kind: "build", sessions: 3, tokens: 2400 },
      { role: "mario", kind: "build", sessions: 2, tokens: 200 },
      { role: "toad", kind: "review", sessions: 1, tokens: 700 },
    ]);
    expect((await overview("helix")).usual).toEqual([{ role: "luigi", kind: "build", sessions: 1, tokens: 4000 }]);
    // None rather than a guess.
    expect(await overview("empty")).toMatchObject({ usual: [], spent: [] });
  });

  it("leaves a session out for the role that had a run lost or still going there, and keeps it for the others", async () => {
    const w = new Work();
    const s = w.session("build", "A", 90, 80);
    w.run(s, "luigi", 1000, 90);
    w.run(s, "luigi", 0, 89, { outcome: "lost" });
    w.run(s, "mario", 500, 90);
    w.run(s, "toad", 300, 90);
    w.run(s, "toad", 0, 89, { open: true });
    await load(w);
    expect((await overview()).usual).toEqual([{ role: "mario", kind: "build", sessions: 1, tokens: 500 }]);
  });

  it("gives what each role spent in each open session over its ended runs, and counts the lost ones, whose tokens it doesn't know", async () => {
    const w = new Work();
    const a = w.session("build", "A", 20, null);
    w.run(a, "luigi", 1000, 20);
    w.run(a, "luigi", 200, 15, { outcome: "stopped" });
    w.run(a, "luigi", 0, 12, { outcome: "lost" });
    w.run(a, "luigi", 0, 10, { open: true });
    w.run(a, "mario", 0, 20, { open: true });
    const r = w.session("review", "A", 9, null, [], 2);
    w.run(r, "toad", 0, 9, { outcome: "lost" });
    w.run(w.session("build", "0", 90, 80), "luigi", 5000, 90);
    await load(w);
    expect((await overview()).spent).toEqual([
      { session: a, role: "luigi", tokens: 1200, lost: 1 },
      { session: r, role: "toad", tokens: 0, lost: 1 },
    ]);
  });

  it("gives a project's running runs, oldest first, in a session or outside one, and none that ended (BOB-444 AC 2)", async () => {
    const w = new Work();
    const a = w.session("build", "A", 20, null);
    w.run(a, "luigi", 1000, 20);
    w.run(a, "luigi", 0, 12, { outcome: "lost" });
    w.run(a, "toad", 0, 5, { open: true });
    w.run(null, "mario", 0, 10, { open: true });
    const other = new Work("helix", "LAND");
    other.run(null, "bob", 1000, 3);
    await load(w, other);
    expect((await overview()).running).toEqual([
      { agent: "Mario", role: "mario", laptop: "mbp-1", session: null, started_at: ago(9.75) },
      { agent: "Toad", role: "toad", laptop: "mbp-1", session: a, started_at: ago(4.75) },
    ]);
    expect((await overview("helix")).running).toEqual([]);
  });
});
