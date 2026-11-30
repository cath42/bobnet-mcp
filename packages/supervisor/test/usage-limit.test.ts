import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import { BrokerError } from "@bobnet/client/connection";
import { BoardOp, type BoardOpInput } from "@bobnet/protocol";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { callTool, handlers } from "../src/mcp.ts";
import { Policy } from "../src/policy.ts";
import { Store } from "../src/store.ts";
import type { SupervisorConfig } from "../src/config.ts";
import type { LimitHit } from "../src/limits.ts";
import { Supervisor, whenOf } from "../src/supervisor.ts";
import { FakeBroker, type FakeSession, fakeQuery, fixture, play, quiet, testConfig, tick, until } from "./fakes.ts";

// BOB-188 build A (design A §11): a usage limit, end to end through the supervisor, on fixtures cut
// from the real logs, its clock and sleeps the test's.

const POLICY = new Policy(`
rules:
  - { id: read, tools: [Read], decision: allow }
`);

const BOBNET = `
  bobnet:
    path: /work/bobnet
    priority: 2
    board: service
    consult: [toad]
    roles:
      mario: { dir: /work/bobnet-mario/lead, name: Marius, lead: true }
      luigi: { dir: /work/bobnet-luigi/packages, name: Luigi }
      toad: { dir: /work/bobnet-toad/architecture, name: Toad }
      daisy: { dir: /work/bobnet-daisy/design, name: Daisy }
`;

const HIT = Date.parse("2026-11-29T01:12:00.000Z");
const RESET = Date.parse("2026-11-29T03:00:00.000Z");
const WAKE = RESET + 60_000;
const WEEKLY_RESET = Date.parse("2026-12-05T15:00:00.000Z");

/** A fixture's limit with its reset moved to `resetsAt`. */
const limit = (name: "five-hour" | "seven-day", resetsAt: number): SDKMessage[] =>
  fixture(name).map((m) => JSON.parse(JSON.stringify(m).replace(/"resetsAt":\d+/g, `"resetsAt":${Math.floor(resetsAt / 1000)}`)) as SDKMessage);

const job = (role: string, task = `Build ${role}`, extra: Record<string, unknown> = {}) => ({
  project: "bobnet",
  role,
  task,
  tasks: ["BOB-264"],
  session: { feature: "BOB-188", kind: "build" as const, label: "A" },
  ...extra,
});

const pushMsg = (to: string, body: string, id = `m_${Math.random().toString(36).slice(2, 7)}`) =>
  ({
    t: "message",
    to,
    wake: true,
    msg: { id, type: "message", from: "Peach@mbp-1", to: [to], team: null, laptop: "mbp-1", in_reply_to: null, urgent: false, body, created_at: "2026-11-29T01:00:00Z", expires_at: "2026-12-29T00:00:00Z" },
  }) as never;

let dir: string;
let store: Store;
let running: Supervisor[] = [];
let clock = HIT;
let sleeps: number[] = [];
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "bobnet-limit-"));
  store = new Store(join(dir, "supervisor.db"));
  clock = HIT;
  sleeps = [];
});
afterEach(async () => {
  await Promise.all(running.splice(0).map((s) => s.shutdown()));
  await tick(20);
  store.close();
  rmSync(dir, { recursive: true, force: true });
});

/** gate: held before each fake sleep returns, for a test that needs a state reached first. */
async function setup(opts: { store?: Store; broker?: FakeBroker; config?: SupervisorConfig; gate?: (ms: number) => Promise<void> } = {}) {
  const broker = opts.broker ?? new FakeBroker();
  const { queryFn, sessions } = fakeQuery();
  const sup = new Supervisor({
    config: opts.config ?? testConfig(dir, BOBNET),
    policy: POLICY,
    store: opts.store ?? store,
    broker,
    queryFn,
    log: quiet,
    sandboxCheck: async () => null,
    ownerCheck: async () => false,
    now: () => clock,
    sleep: async (ms) => {
      sleeps.push(ms);
      await tick(15);
      await opts.gate?.(ms);
    },
  });
  await sup.start();
  running.push(sup);
  const view = () => sup.usageHold() as { state?: string; attempt?: number; waits_ref?: string | null; parked?: Array<{ unit: string; state: string; resumed_as: string | null; note: string | null; worker_id: string }> };
  return { sup, broker, sessions, view };
}

const toPoe = (b: FakeBroker) => b.toOrchestrator();
const asks = (b: FakeBroker) => b.boardOps.filter((o) => (o.op as { op: string }).op === "supervisor_ask");

type Setup = Awaited<ReturnType<typeof setup>>;

/** A worker running: its row, its session. Before the hit, since a spawn during a hold queues. */
async function startWorker(s: Setup, role = "luigi", extra: Record<string, unknown> = {}) {
  const w = s.sup.spawn(job(role, `Build ${role}`, extra));
  await until(() => s.sup.status(w.id).state === "running");
  return { w, session: s.sessions[s.sessions.length - 1]! };
}

/** The limit ending a running worker: its row after. */
async function hit(s: Setup, r: { w: { id: string }; session: FakeSession }, resetsAt = RESET) {
  play(r.session, limit("five-hour", resetsAt));
  await until(() => s.sup.status(r.w.id).state === "failed");
  return s.sup.status(r.w.id);
}

/** A worker running, and the limit ending it: its row, its session. */
async function workerHit(s: Setup, role = "luigi", resetsAt = RESET, extra: Record<string, unknown> = {}) {
  const r = await startWorker(s, role, extra);
  return { w: await hit(s, r, resetsAt), session: r.session };
}

/** The lead running and idle after a turn. */
async function leadUp(s: Awaited<ReturnType<typeof setup>>) {
  const lead = s.sup.spawn({ ...job("mario", "Lead BOB-188"), as: "lead" });
  await until(() => s.sessions.length === 1);
  const session = s.sessions[0]!;
  session.turnDone("ready");
  await tick(20);
  return { lead, session };
}

describe("a worker's limit end (BOB-188 §4)", () => {
  it("is failed and parked, not done, and its exit notice says when it resumes", async () => {
    const s = await setup();
    const { w } = await workerHit(s);
    expect(w).toMatchObject({ state: "failed", error: "usage limit: five_hour, resets 2026-11-29T03:00:00.000Z" });
    expect(s.view()).toMatchObject({ state: "holding", attempt: 0, parked: [{ unit: `worker:${w.id}`, worker_id: w.id, state: "parked" }] });
    await until(() => toPoe(s.broker).some((b) => b.includes(`Luigi (${w.id}`)));
    expect(toPoe(s.broker).find((b) => b.includes(`Luigi (${w.id}`))).toContain(`failed: usage limit (5-hour), resets ${whenOf(new Date(RESET).toISOString())}; resumed then (attempt 1 of 2)`);
  });
});

describe("the hold (BOB-188 §3)", () => {
  it("queues a spawn during a 5-hour hold with the reason and the time, and launches nothing, leads included", async () => {
    const s = await setup();
    await workerHit(s);
    const before = s.sessions.length;
    const toad = s.sup.spawn(job("toad"));
    expect(toad.state).toBe("queued");
    expect(toad.note).toBe(`queued: usage limit (5-hour) until ${whenOf(new Date(WAKE).toISOString())}; it starts after the reset`);
    const lead = s.sup.spawn({ ...job("mario"), as: "lead" });
    expect(lead.state).toBe("queued");
    await tick(30);
    expect(s.sessions.length).toBe(before);
  });

  it("refuses a remote spawn and a consult during a 5-hour hold, saying when it ends", async () => {
    const s = await setup();
    const daisy = s.sup.spawn(job("daisy"));
    await until(() => s.sessions.length === 1);
    await workerHit(s);
    await expect(s.sup.spawnNow(job("toad"))).rejects.toThrow(`Toad isn't spawned: usage limit (5-hour) on mbp-1 until ${whenOf(new Date(WAKE).toISOString())}; it resumes by itself then`);
    expect(() => s.sup.consult(daisy.id, "toad", "which ADR?")).toThrow(/^Toad isn't consulted: usage limit \(5-hour\) on mbp-1 until .*Put the question under Open questions in your handoff$/);
  });

  it("refuses a local spawn, a remote spawn and a consult during a weekly hold, naming its reset; running workers go on", async () => {
    const s = await setup();
    const daisy = s.sup.spawn(job("daisy"));
    await until(() => s.sessions.length === 1);
    const luigi = s.sup.spawn(job("luigi"));
    await until(() => s.sessions.length === 2);
    play(s.sessions[1]!, limit("seven-day", WEEKLY_RESET));
    await until(() => s.sup.status(luigi.id).state === "failed");
    expect(s.view()).toMatchObject({ state: "waits" });
    const until_ = `until ${whenOf(new Date(WEEKLY_RESET).toISOString())}; it is on Casper's Waits`;
    expect(() => s.sup.spawn(job("toad"))).toThrow(`Toad isn't spawned: usage limit (weekly) on mbp-1 ${until_}`);
    await expect(s.sup.spawnNow(job("toad"))).rejects.toThrow(until_);
    expect(() => s.sup.consult(daisy.id, "toad", "q")).toThrow(until_);
    // Daisy hasn't met it yet: she isn't stopped.
    expect(s.sup.status(daisy.id).state).toBe("running");
    expect(s.sessions[0]!.interrupted).toBe(false);
  });

  it("stores a lead's message during the hold without injecting it, and parks the lead", async () => {
    const s = await setup();
    const { lead, session } = await leadUp(s);
    await workerHit(s);
    const inputs = session.inputs.length;
    s.sup.onPush(pushMsg("Marius@mbp-1", "BOB-266 is ready for review", "m_held"));
    await tick(30);
    expect(session.inputs.length).toBe(inputs);
    expect(store.waiting("bobnet", "mario").map((m) => m.id)).toEqual(["m_held"]);
    expect(s.broker.updates).toContain(`Marius: message from Peach@mbp-1 waits in my inbox until the usage limit resets at ${whenOf(new Date(WAKE).toISOString())}`);
    expect(s.view().parked!.map((u) => u.unit)).toEqual(["worker:" + s.view().parked![0]!.worker_id, "lead:bobnet/mario"]);
    expect(s.view().parked![1]!.worker_id).toBe(lead.id);
  });
});

describe("the wake (BOB-188 §5)", () => {
  it("runs once at resets_at plus a minute: a lead gets one turn with its waiting messages, by ref, then the worker is respawned, 5 s apart", async () => {
    const s = await setup();
    const { lead, session } = await leadUp(s);
    const luigi = await startWorker(s);
    // The lead met it itself: its run stays alive and idle, parked at the hit.
    play(session, limit("five-hour", RESET));
    await until(() => s.view().state === "holding");
    s.sup.onPush(pushMsg("Marius@mbp-1", "status?", "m_wait"));
    const w = await hit(s, luigi);
    const sessionsBefore = s.sessions.length;
    clock = WAKE - 1000;
    await s.sup.limitTick();
    expect(s.view()).toMatchObject({ state: "holding", attempt: 0 });
    expect(s.sessions.length).toBe(sessionsBefore);
    clock = WAKE;
    sleeps = [];
    await s.sup.limitTick();
    await s.sup.limitTick();
    expect(s.view()).toMatchObject({ state: "woken", attempt: 1 });
    // The lead first: exactly one turn, carrying the message that waited, by ref.
    const turns = session.inputs.filter((i) => i.startsWith("[BobNet] The 5-hour usage limit reset"));
    expect(turns).toHaveLength(1);
    expect(turns[0]).toContain("status?");
    expect(session.uuids[session.inputs.length - 1]).toBeDefined();
    // Then the worker, 5 s later.
    expect(sleeps).toContain(5_000);
    expect(s.sessions.length).toBe(sessionsBefore + 1);
    const parked = s.view().parked!;
    expect(parked.find((u) => u.unit === "lead:bobnet/mario")).toMatchObject({ state: "resumed", resumed_as: lead.id, note: "one turn" });
    expect(parked.find((u) => u.unit === `worker:${w.id}`)).toMatchObject({ state: "resumed" });
    expect(toPoe(s.broker).at(-1)).toMatch(new RegExp(`^Usage limit reset on mbp-1 \\(attempt 1 of 2\\): woke Marius; respawned Luigi ${w.id}→w_\\w+\\.$`));
    // The lead's answer gets through: the limit is over.
    session.say("Back at it.");
    await until(() => s.view().state === undefined);
    expect(store.lastHold()).toMatchObject({ state: "closed" });
  });

  it("is armed on a timer for the wake", async () => {
    const s = await setup();
    // Real time: the wake a moment from now.
    clock = Date.now();
    const resetsAt = Math.ceil((Date.now() - 60_000) / 1000) * 1000 + 1000;
    await workerHit(s, "luigi", resetsAt);
    const before = s.sessions.length;
    clock = Date.now() + 5_000;
    await until(() => s.sessions.length === before + 1, 4000);
    expect(s.view()).toMatchObject({ state: "woken", attempt: 1 });
  });

  it("respawns a worker on its session, its task, tasks, handoff, model, effort and spawner kept, ahead of what the hold queued", async () => {
    const s = await setup();
    const { w } = await workerHit(s, "luigi", RESET, { model: "claude-opus-5-5", effort: "high", spawnedBy: "w_mario", handoff: "/tmp/h/luigi.md" });
    const toad = s.sup.spawn(job("toad"));
    clock = WAKE;
    await s.sup.limitTick();
    const fresh = store.workers({ project: "bobnet" }).find((r) => r.limit_root === w.id)!;
    expect(fresh).toMatchObject({
      role: "luigi",
      resume_session: w.session_id,
      tasks: JSON.stringify(["BOB-264"]),
      declared_session: w.declared_session,
      handoff: "/tmp/h/luigi.md",
      model: "claude-opus-5-5",
      effort: "high",
      spawned_by: "w_mario",
      priority: 1,
      run_as: "worker",
    });
    expect(fresh.task).toBe(`The 5-hour usage limit stopped you at ${whenOf(w.ended_at)}; it reset at ${whenOf(new Date(RESET).toISOString())}. Continue your task from where you stopped. Your handoff: /tmp/h/luigi.md.`);
    await until(() => store.worker(toad.id)!.state === "running");
    // Luigi's respawn started first: its session was made before Toad's.
    expect(s.sessions.at(-2)!.options.resume).toBe(w.session_id);
    expect(s.sessions.at(-1)!.options.resume).toBeUndefined();
  });

  it("starts a worker with no session afresh from its brief", async () => {
    const s = await setup();
    const { w } = await workerHit(s);
    store.updateWorker(w.id, { session_id: null });
    clock = WAKE;
    await s.sup.limitTick();
    const fresh = store.workers({ project: "bobnet" }).find((r) => r.limit_root === w.id)!;
    expect(fresh.resume_session).toBeNull();
    expect(fresh.task).toMatch(/^The 5-hour usage limit stopped you at .*Your handoff: .*\n\nBuild luigi$/);
    await until(() => s.sessions.length === 2);
    expect(s.sessions[1]!.inputs[0]).toContain("Build luigi");
  });

  it("skips a unit stopped or reset after the hit, one whose session a later worker resumed, one whose role left the config, and a lead whose role has another run, telling each spawner", async () => {
    const s = await setup();
    const { lead } = await leadUp(s);
    // Three at once, within the laptop's limit of two workers and a lead.
    (s.sup as unknown as { config: { concurrency: number } }).config.concurrency = 3;
    const [a, b, c] = [await startWorker(s, "luigi", { spawnedBy: lead.id }), await startWorker(s, "toad"), await startWorker(s, "daisy")];
    const reset = await hit(s, a!);
    const resumed = await hit(s, b!);
    const gone = await hit(s, c!);
    const h = store.openHold()!;
    // An older lead run of Marius's parked: Marius now has another run.
    const oldLead = store.createWorker({ project: "bobnet", role: "mario", task: "Lead", handoff: null, priority: 2, resume_session: null, run_as: "lead" });
    store.updateWorker(oldLead.id, { state: "failed", session_id: "sess-old-lead" });
    store.park(h.id, "lead:bobnet/mario", oldLead.id);
    await s.sup.reset(reset.id);
    store.createWorker({ project: "bobnet", role: "toad", task: "answered", handoff: null, priority: 2, resume_session: resumed.session_id });
    (s.sup as unknown as { config: { projects: Map<string, { roles: Map<string, unknown> }> } }).config.projects.get("bobnet")!.roles.delete("daisy");
    clock = WAKE;
    await s.sup.limitTick();
    const notes = Object.fromEntries(s.view().parked!.map((u) => [u.worker_id, [u.state, u.note]]));
    expect(notes).toEqual({
      [oldLead.id]: ["skipped", `the role already has another run (${lead.id})`],
      [reset.id]: ["skipped", "stopped or reset after the hit"],
      [resumed.id]: ["skipped", "a later worker resumed its session"],
      [gone.id]: ["skipped", "its role is no longer in the config"],
    });
    // Luigi's spawner is the running lead: told as Marius; the others' is the orchestrator.
    expect(s.broker.sent.find((m) => m.to.includes("Marius") && m.body.includes(`Luigi (${reset.id}`))?.body).toContain("isn't resumed after the usage limit: stopped or reset after the hit");
    expect(toPoe(s.broker).some((b) => b.includes(`Toad (${resumed.id}`) && b.includes("a later worker resumed its session"))).toBe(true);
    expect(toPoe(s.broker).at(-1)).toContain("not resumed: Marius (lead)");
  });

  it("sends a v: 2 worker's spawner the resumed event for its respawn", async () => {
    const s = await setup();
    const { w } = await workerHit(s, "luigi", RESET, { spawnedBy: "supervisor@ubu1", remoteBy: "Bob", spawnReq: "m_spawn1" });
    clock = WAKE;
    await s.sup.limitTick();
    const fresh = store.workers({ project: "bobnet" }).find((r) => r.limit_root === w.id)!;
    expect(fresh).toMatchObject({ spawned_by: "supervisor@ubu1", remote_by: "Bob", spawn_req: "m_spawn1" });
    await until(() => s.broker.sent.some((m) => m.to.includes("supervisor@ubu1") && m.body.includes('"event":"resumed"')));
    const body = JSON.parse(s.broker.sent.find((m) => m.body.includes('"event":"resumed"'))!.body) as Record<string, unknown>;
    expect(body).toMatchObject({ v: 2, event: "resumed", worker: fresh.id, spawn_req: "m_spawn1", previous: w.id });
  });

  it("never parks or wakes a consult, or a lead idle all through", async () => {
    const s = await setup();
    const { session: leadSession } = await leadUp(s);
    const daisy = s.sup.spawn(job("daisy"));
    await until(() => s.sessions.length === 2);
    void s.sup.consult(daisy.id, "toad", "which ADR?").catch(() => {});
    await until(() => s.sessions.length === 3);
    const consult = store.workers({ project: "bobnet" }).find((r) => r.role === "toad")!;
    play(s.sessions[2]!, limit("five-hour", RESET));
    await until(() => store.worker(consult.id)!.state === "failed");
    expect(s.view()).toMatchObject({ state: "holding", parked: [] });
    const leadInputs = leadSession.inputs.length;
    clock = WAKE;
    await s.sup.limitTick();
    expect(leadSession.inputs.length).toBe(leadInputs);
    expect(store.workers({ project: "bobnet" }).some((r) => r.limit_root !== null)).toBe(false);
    expect(toPoe(s.broker).at(-1)).toBe("Usage limit reset on mbp-1 (attempt 1 of 2): nothing was parked.");
  });
});

describe("telling poe and Casper's Waits (BOB-188 §7)", () => {
  it("tells poe it paused, once, with what is parked, then the reset", async () => {
    const s = await setup();
    const toad = await startWorker(s, "toad");
    const { w } = await workerHit(s);
    await until(() => toPoe(s.broker).some((b) => b.startsWith("Usage limit (5-hour) hit")));
    // A second run meeting the same limit joins: no second paused line.
    await hit(s, toad);
    await tick(40);
    const paused = toPoe(s.broker).filter((b) => b.startsWith("Usage limit (5-hour) hit"));
    expect(paused).toEqual([`Usage limit (5-hour) hit on mbp-1 at ${whenOf(new Date(HIT).toISOString())}; paused until ${whenOf(new Date(WAKE).toISOString())}. Parked: Luigi ${w.id}. New spawns queue until then.`]);
    clock = WAKE;
    await s.sup.limitTick();
    expect(toPoe(s.broker).filter((b) => b.startsWith("Usage limit reset"))).toHaveLength(1);
  });

  it("puts a weekly limit on Waits once, no retry: the ask goes through the board outbox and, refused by a broker before ADR 0019, to poe once", async () => {
    const broker = new FakeBroker();
    broker.board = (op) => {
      if ((op as { op: string }).op === "supervisor_ask") throw new BrokerError("bad_frame", 'Invalid option: expected one of "create"|"update"|…');
      return { ref: null, seq: 1 };
    };
    const s = await setup({ broker });
    const luigi = s.sup.spawn(job("luigi"));
    await until(() => s.sessions.length === 1);
    play(s.sessions[0]!, limit("seven-day", WEEKLY_RESET));
    await until(() => s.sup.status(luigi.id).state === "failed");
    await until(() => toPoe(broker).some((b) => b.startsWith("Please put this on Casper's Waits")));
    const key = `usage-limit:weekly:${new Date(WEEKLY_RESET).toISOString()}`;
    expect(asks(broker)).toHaveLength(1);
    expect(asks(broker)[0]).toMatchObject({
      as: "supervisor",
      op: {
        op: "supervisor_ask",
        project: "bobnet",
        key,
        kind: "action",
        text: `Weekly usage limit reached (resets ${whenOf(new Date(WEEKLY_RESET).toISOString())}). Nothing resumes by itself.`,
        holds_sessions: [{ feature: "BOB-188", kind: "build", label: "A" }],
      },
    });
    expect((asks(broker)[0]!.op as unknown as { context: string }).context).toContain(`Luigi ${luigi.id}, handoff `);
    expect(toPoe(broker).find((b) => b.includes("not resumable"))).toBe(
      `Usage limit (weekly) hit on mbp-1 at ${whenOf(new Date(HIT).toISOString())}, not resumable (resets ${whenOf(new Date(WEEKLY_RESET).toISOString())}): nothing retries. Spawns are refused until then. Stopped by it: Luigi ${luigi.id}. Asking for it on Casper's Waits.`,
    );
    // A second run meeting it, a tick and a flush: nothing is asked or retried again.
    clock = WEEKLY_RESET - 1000;
    await s.sup.limitTick();
    s.sup.onConnected();
    await tick(40);
    expect(asks(broker)).toHaveLength(1);
    expect(toPoe(broker).filter((b) => b.startsWith("Please put this on Casper's Waits"))).toHaveLength(1);
    expect(toPoe(broker).find((b) => b.startsWith("Please put"))).toContain(`(Key ${key}: once only`);
    expect(s.view()).toMatchObject({ state: "waits", waits_ref: "poe" });
    expect(store.workers({ project: "bobnet" }).some((r) => r.limit_root !== null)).toBe(false);
    // At the reset the hold lifts, with nothing resumed.
    clock = WEEKLY_RESET;
    await s.sup.limitTick();
    expect(s.view().state).toBeUndefined();
    expect(s.sup.spawn(job("toad")).state).not.toBe("queued");
  });

  it("keeps the ref when the board takes the ask (build B's broker), and tells poe", async () => {
    const broker = new FakeBroker();
    broker.board = (op) => ((op as { op: string }).op === "supervisor_ask" ? { ref: "A-31", existing: false } : { ref: null, seq: 1 });
    const s = await setup({ broker });
    s.sup.spawn(job("luigi"));
    await until(() => s.sessions.length === 1);
    play(s.sessions[0]!, limit("seven-day", WEEKLY_RESET));
    await until(() => s.view().waits_ref === "A-31");
    expect(toPoe(broker).at(-1)).toBe("Usage limit on mbp-1: on Casper's Waits as A-31.");
    expect(toPoe(broker).some((b) => b.startsWith("Please put"))).toBe(false);
  });

  it("sends ADR 0019's op as the protocol has it, and keeps the first ref a replay or the other laptop gets back (BOB-274)", async () => {
    // The board as the broker keeps it: one row per key, whoever asks it again.
    const rows = new Map<string, string>();
    const keyed = (op: BoardOpInput) => {
      if (op.op !== "supervisor_ask") return { ref: null, seq: 1 };
      const had = rows.get(op.key);
      if (!had) rows.set(op.key, `A-${rows.size + 31}`);
      return { ref: rows.get(op.key)!, seq: 1, existing: had !== undefined };
    };
    const first = new FakeBroker();
    first.board = keyed;
    const one = await setup({ broker: first });
    one.sup.spawn(job("luigi"));
    await until(() => one.sessions.length === 1);
    play(one.sessions[0]!, limit("seven-day", WEEKLY_RESET));
    await until(() => one.view().waits_ref === "A-31");
    expect(BoardOp.safeParse(asks(first)[0]!.op)).toMatchObject({ success: true, data: { op: "supervisor_ask", kind: "action", holds: [] } });
    // The other laptop, its own store, meets the same weekly limit: the same key, the first row's ref.
    const second = new FakeBroker();
    second.board = keyed;
    const otherStore = new Store(join(dir, "other.db"));
    try {
      const two = await setup({ broker: second, store: otherStore });
      two.sup.spawn(job("toad"));
      await until(() => two.sessions.length === 1);
      play(two.sessions[0]!, limit("seven-day", WEEKLY_RESET));
      await until(() => two.view().waits_ref === "A-31");
      expect((asks(second)[0]!.op as { key: string }).key).toBe(`usage-limit:weekly:${new Date(WEEKLY_RESET).toISOString()}`);
      expect(rows.size).toBe(1);
      expect(otherStore.lastAudit("limit:asked")).toMatchObject({ ref: "A-31", existing: true });
      expect(store.lastAudit("limit:asked")).toMatchObject({ ref: "A-31", existing: false });
      for (const b of [first, second]) {
        expect(toPoe(b).filter((m) => m.includes("on Casper's Waits as"))).toEqual(["Usage limit on mbp-1: on Casper's Waits as A-31."]);
        expect(toPoe(b).some((m) => m.startsWith("Please put"))).toBe(false);
      }
    } finally {
      await Promise.all(running.splice(1).map((r) => r.shutdown()));
      otherStore.close();
    }
  });

  it("resumes twice, and after the third hit goes to Waits with one ask and no third resume", async () => {
    const s = await setup();
    const first = (await workerHit(s)).w;
    clock = WAKE;
    await s.sup.limitTick();
    await until(() => s.sessions.length === 2);
    // The resume meets it again: attempt 2 at the next reset.
    const reset2 = RESET + 5 * 3_600_000;
    play(s.sessions[1]!, limit("five-hour", reset2));
    await until(() => s.view().state === "holding" && s.view().parked?.[0]?.state === "parked");
    expect(s.view()).toMatchObject({ attempt: 1, parked: [{ unit: `worker:${first.id}`, state: "parked" }] });
    await until(() => toPoe(s.broker).some((b) => b.startsWith("Usage limit (5-hour) hit again on mbp-1 after resume 1 of 2")));
    clock = reset2 + 60_000;
    await s.sup.limitTick();
    await until(() => s.sessions.length === 3);
    expect(toPoe(s.broker).at(-1)).toMatch(/^Usage limit reset on mbp-1 \(attempt 2 of 2\): respawned Luigi/);
    // And again: nothing more resumes; Waits gets it, once.
    play(s.sessions[2]!, limit("five-hour", reset2 + 5 * 3_600_000));
    await until(() => s.view().state === "waits");
    await until(() => toPoe(s.broker).some((b) => b.startsWith("Please put this on Casper's Waits")));
    expect(asks(s.broker)).toHaveLength(1);
    expect((asks(s.broker)[0]!.op as unknown as { key: string }).key).toBe(`usage-limit-exhausted:mbp-1:${new Date(RESET).toISOString()}`);
    expect(toPoe(s.broker).some((b) => b.startsWith("Usage limit (5-hour) on mbp-1 hit again after 2 resumes: nothing more retries."))).toBe(true);
    clock = reset2 + 5 * 3_600_000 + 60_000;
    await s.sup.limitTick();
    expect(s.sessions.length).toBe(3);
    expect(store.workers({ project: "bobnet" }).filter((r) => r.limit_root === first.id)).toHaveLength(2);
  });
});

describe("the Waits ask's sessions (BOB-188 review B M1, BOB-287)", () => {
  /**
   * The board as the broker keeps it: the op parsed as the protocol has it (bad_frame if not), its sessions
   * resolved in the ask's project (invalid if another project's), then one row.
   */
  const brokerRules = (op: BoardOpInput) => {
    if (op.op !== "supervisor_ask") return { ref: null, seq: 1 };
    const parsed = BoardOp.safeParse(op);
    if (!parsed.success) throw new BrokerError("bad_frame", parsed.error.message);
    const foreign = (op.holds_sessions ?? []).find((r) => !r.feature.startsWith("BOB-"));
    if (foreign) throw new BrokerError("invalid", `no session ${foreign.feature} ${foreign.kind} ${foreign.label} in ${op.project}`);
    return { ref: "A-40", seq: 1, existing: false };
  };
  const ACME = `
  acme:
    path: /work/acme
    priority: 3
    board: service
    roles:
      data: { dir: /work/acme-data/data, name: Data }
`;
  const sessionsOf = (b: FakeBroker) => (asks(b)[0]!.op as unknown as { holds_sessions?: Array<{ feature: string; kind: string; label: string }> }).holds_sessions;

  it("keeps out another project's session, names its unit in context, and the board takes it with no fall-back to poe", async () => {
    const broker = new FakeBroker();
    broker.board = brokerRules;
    const s = await setup({ broker, config: testConfig(dir, BOBNET + ACME) });
    const luigi = await startWorker(s);
    const data = s.sup.spawn({ project: "acme", role: "data", task: "Build LAND-232", tasks: ["LAND-232"], session: { feature: "LAND-232", kind: "build", label: "A" } });
    await until(() => s.sup.status(data.id).state === "running");
    const dataSession = s.sessions[s.sessions.length - 1]!;
    play(luigi.session, limit("seven-day", WEEKLY_RESET));
    play(dataSession, limit("seven-day", WEEKLY_RESET));
    await until(() => s.view().waits_ref === "A-40");
    expect(asks(broker)).toHaveLength(1);
    expect(asks(broker)[0]!.op).toMatchObject({ op: "supervisor_ask", project: "bobnet" });
    expect(sessionsOf(broker)).toEqual([{ feature: "BOB-188", kind: "build", label: "A" }]);
    const context = (asks(broker)[0]!.op as unknown as { context: string }).context;
    expect(context).toContain(`Luigi ${luigi.w.id}, handoff `);
    expect(context).toContain(`Data ${data.id}, handoff `);
    expect(store.lastAudit("limit:ask-via-poe")).toBeFalsy();
    expect(toPoe(broker).some((b) => b.startsWith("Please put"))).toBe(false);
    expect(toPoe(broker)).toContain("Usage limit on mbp-1: on Casper's Waits as A-40.");
  });

  it("caps holds_sessions at the protocol's 10: with 11 sessions the ask still parses and the board takes it", async () => {
    const roles = Array.from({ length: 11 }, (_, i) => `      w${i}: { dir: /work/bobnet-w${i}/packages, name: W${i} }`).join("\n");
    const config = { ...testConfig(dir, `${BOBNET}${roles}\n`), concurrency: 12 };
    const broker = new FakeBroker();
    broker.board = brokerRules;
    // The settle sleep (§7, 5 s) holds until all eleven are parked, as the real one gives them time to.
    const s: Setup = await setup({ broker, config, gate: (ms) => (ms === 5_000 ? until(() => s.view().parked?.filter((u) => u.state === "parked").length === 11) : Promise.resolve()) });
    const runs: Awaited<ReturnType<typeof startWorker>>[] = [];
    for (let i = 0; i < 11; i++) runs.push(await startWorker(s, `w${i}`, { session: { feature: `BOB-${300 + i}`, kind: "build", label: "A" } }));
    for (const r of runs) play(r.session, limit("seven-day", WEEKLY_RESET));
    await until(() => s.view().waits_ref === "A-40");
    expect(s.view().parked).toHaveLength(11);
    expect(sessionsOf(broker)).toHaveLength(10);
    // The first ten parked, each once.
    const parkedFeatures = s.view().parked!.map((u) => `BOB-${300 + runs.findIndex((r) => r.w.id === u.worker_id)}`);
    expect(sessionsOf(broker)!.map((r) => r.feature)).toEqual(parkedFeatures.slice(0, 10));
    expect(BoardOp.safeParse(asks(broker)[0]!.op).success).toBe(true);
    const context = (asks(broker)[0]!.op as unknown as { context: string }).context;
    for (const r of runs) expect(context).toContain(`${r.w.id}, handoff `);
    expect(toPoe(broker).some((b) => b.startsWith("Please put"))).toBe(false);
  });
});

describe("one Waits ask per limit, not per episode (BOB-188 review A M2)", () => {
  const weeklyIso = new Date(WEEKLY_RESET).toISOString();
  const weeklyKey = `usage-limit:weekly:${weeklyIso}`;
  const keys = (b: FakeBroker) => asks(b).map((o) => (o.op as unknown as { key: string }).key);

  it("asks again for a weekly limit after an exhausted 5-hour one, tells poe it isn't resumable, and keeps the latest ask", async () => {
    const broker = new FakeBroker();
    broker.board = (op) => {
      const o = op as { op: string; key?: string };
      return o.op === "supervisor_ask" ? { ref: o.key === weeklyKey ? "A-32" : "A-31", existing: false } : { ref: null, seq: 1 };
    };
    const s = await setup({ broker });
    const toad = await startWorker(s, "toad");
    // Luigi's run and both its respawns meet the 5-hour limit: Waits, exhausted.
    const first = (await workerHit(s)).w;
    clock = WAKE;
    await s.sup.limitTick();
    await until(() => s.sessions.length === 3);
    const reset2 = RESET + 5 * 3_600_000;
    play(s.sessions[2]!, limit("five-hour", reset2));
    await until(() => s.view().state === "holding" && s.view().parked?.[0]?.state === "parked");
    clock = reset2 + 60_000;
    await s.sup.limitTick();
    await until(() => s.sessions.length === 4);
    play(s.sessions[3]!, limit("five-hour", reset2 + 5 * 3_600_000));
    await until(() => s.view().waits_ref === "A-31");
    const exhaustedKey = `usage-limit-exhausted:mbp-1:${new Date(RESET).toISOString()}`;
    expect(keys(broker)).toEqual([exhaustedKey]);
    // Toad, still running, meets the weekly limit: its own ask, its own poe line, naming the weekly reset.
    play(toad.session, limit("seven-day", WEEKLY_RESET));
    await until(() => s.view().waits_ref === "A-32");
    expect(keys(broker)).toEqual([exhaustedKey, weeklyKey]);
    expect((asks(broker)[1]!.op as unknown as { text: string }).text).toBe(`Weekly usage limit reached (resets ${whenOf(weeklyIso)}). Nothing resumes by itself.`);
    const line = toPoe(broker).find((b) => b.startsWith("Usage limit (weekly) hit on mbp-1"))!;
    expect(line).toContain(`not resumable (resets ${whenOf(weeklyIso)}): nothing retries. Spawns are refused until then.`);
    expect(line).toContain("Sat 5 Dec");
    expect(store.openHold()).toMatchObject({ state: "waits", kind: "weekly", resets_at: weeklyIso, waits_why: "not_resumable", waits_key: weeklyKey, waits_ref: "A-32" });
    expect(toPoe(broker).filter((b) => b.startsWith("Usage limit on mbp-1: on Casper's Waits as"))).toEqual([
      "Usage limit on mbp-1: on Casper's Waits as A-31.",
      "Usage limit on mbp-1: on Casper's Waits as A-32.",
    ]);
    // Toad's unit is parked with Luigi's; nothing resumes at the 5-hour reset, the hold lasts to the weekly one.
    expect(s.view().parked!.map((u) => [u.unit, u.state])).toEqual([[`worker:${first.id}`, "parked"], [`worker:${toad.w.id}`, "parked"]]);
    clock = reset2 + 5 * 3_600_000 + 60_000;
    await s.sup.limitTick();
    expect(s.view().state).toBe("waits");
    expect(s.sessions.length).toBe(4);
  });

  it("makes no second ask when the same limit is met again after a restart, nor for one resetting before the hold", async () => {
    const file = join(dir, "replay.db");
    const first = new Store(file);
    const broker = new FakeBroker();
    const a = await setup({ store: first, broker });
    a.sup.spawn(job("luigi"));
    await until(() => a.sessions.length === 1);
    play(a.sessions[0]!, limit("seven-day", WEEKLY_RESET));
    await until(() => keys(broker).length === 1);
    await until(() => first.openHold()?.waits_ref === "poe");
    await running.splice(running.indexOf(a.sup), 1)[0]!.shutdown();
    first.close();
    const again = new Store(file);
    const b = await setup({ store: again, broker });
    const replay = (h: Omit<LimitHit, "subagent" | "known">) => (b.sup as unknown as { onLimitHit(id: string, hit: LimitHit): void }).onLimitHit("w_gone", { ...h, subagent: false, known: true });
    replay({ kind: "weekly", limitType: "seven_day", resetsAt: weeklyIso });
    // A weekly limit of another type resetting before the hold's: the hold as it is.
    replay({ kind: "weekly", limitType: "seven_day_opus", resetsAt: new Date(WEEKLY_RESET - 2 * 86_400_000).toISOString() });
    await tick(40);
    expect(keys(broker)).toEqual([weeklyKey]);
    expect(toPoe(broker).filter((m) => m.includes("not resumable"))).toHaveLength(1);
    expect(again.openHold()).toMatchObject({ state: "waits", kind: "weekly", limit_type: "seven_day", resets_at: weeklyIso, waits_key: weeklyKey, waits_ref: "poe" });
    await b.sup.shutdown();
    running.splice(running.indexOf(b.sup), 1);
    again.close();
  });
});

describe("a wake's respawn still queued when the episode goes to Waits (BOB-188 review A M1)", () => {
  const concurrency = (s: Setup, n: number) => ((s.sup as unknown as { config: { concurrency: number } }).config.concurrency = n);

  /** Luigi and Toad parked by the 5-hour limit, the laptop down to one worker, and the wake: Luigi's respawn runs, Toad's queues. */
  async function wakeWithOneQueued(s: Setup) {
    const luigi = await startWorker(s, "luigi");
    const toad = await startWorker(s, "toad");
    await hit(s, luigi);
    await hit(s, toad);
    concurrency(s, 1);
    clock = WAKE;
    await s.sup.limitTick();
    await until(() => s.sessions.length === 3);
    const queued = store.workers({ project: "bobnet" }).find((r) => r.limit_root === toad.w.id)!;
    expect(queued.state).toBe("queued");
    expect(s.view().parked!.find((u) => u.unit === `worker:${toad.w.id}`)).toMatchObject({ state: "resumed", resumed_as: queued.id });
    return { luigi: luigi.w, toad: toad.w, queued };
  }

  it("stops it when a weekly limit follows the wake, parks its unit again, and starts nothing at the lift", async () => {
    const s = await setup();
    const { luigi, toad, queued } = await wakeWithOneQueued(s);
    play(s.sessions[2]!, limit("seven-day", WEEKLY_RESET));
    await until(() => s.view().state === "waits");
    expect(store.worker(queued.id)).toMatchObject({ state: "stopped", error: "usage limit went to Casper's Waits" });
    await until(() => s.view().parked!.every((u) => u.state === "parked"));
    expect(s.view().parked!.map((u) => [u.unit, u.state])).toEqual([[`worker:${luigi.id}`, "parked"], [`worker:${toad.id}`, "parked"]]);
    const holdId = store.openHold()!.id;
    clock = WEEKLY_RESET + 1000;
    await s.sup.limitTick();
    await tick(40);
    expect(s.view().state).toBeUndefined();
    expect(s.sessions.length).toBe(3);
    expect(store.workers({ project: "bobnet" }).filter((r) => r.state === "running" || r.state === "queued")).toEqual([]);
    expect(store.parked(holdId).map((u) => u.state)).toEqual(["parked", "parked"]);
  });

  it("stops it when the third 5-hour hit goes to Waits after the second wake: no third start at its reset", async () => {
    const s = await setup();
    const { luigi, toad, queued } = await wakeWithOneQueued(s);
    // Luigi's respawn meets it again. The second wake respawns Luigi behind Toad's older respawn: Toad's runs, Luigi's queues.
    const reset2 = RESET + 5 * 3_600_000;
    play(s.sessions[2]!, limit("five-hour", reset2));
    await until(() => s.view().state === "holding" && s.view().parked?.[0]?.state === "parked");
    clock = reset2 + 60_000;
    await s.sup.limitTick();
    await until(() => s.sessions.length === 4);
    expect(store.worker(queued.id)!.state).toBe("running");
    const luigi2 = store.workers({ project: "bobnet" }).filter((r) => r.limit_root === luigi.id).at(-1)!;
    expect(luigi2.state).toBe("queued");
    // The third hit, on Toad's respawn: Waits.
    const reset3 = reset2 + 5 * 3_600_000;
    play(s.sessions[3]!, limit("five-hour", reset3));
    await until(() => s.view().state === "waits");
    expect(store.worker(luigi2.id)).toMatchObject({ state: "stopped", error: "usage limit went to Casper's Waits" });
    await until(() => s.view().parked!.every((u) => u.state === "parked"));
    expect(s.view().parked!.map((u) => u.unit)).toEqual([`worker:${luigi.id}`, `worker:${toad.id}`]);
    const holdId = store.openHold()!.id;
    clock = reset3 + 60_000;
    await s.sup.limitTick();
    await tick(40);
    expect(s.view().state).toBeUndefined();
    expect(s.sessions.length).toBe(4);
    expect(store.workers({ project: "bobnet" }).filter((r) => r.limit_root === luigi.id).map((r) => r.state)).toEqual(["failed", "stopped"]);
    expect(store.workers({ project: "bobnet" }).filter((r) => r.limit_root === toad.id).map((r) => r.state)).toEqual(["failed"]);
    expect(store.parked(holdId).map((u) => u.state)).toEqual(["parked", "parked"]);
  });
});

describe("usage_hold and a restart (BOB-188 §2, §9)", () => {
  const call = async (h: ReturnType<typeof handlers>, args: Record<string, unknown> = {}) => {
    const r = await callTool(h, "usage_hold", args);
    if (r.isError) throw new Error(r.content[0]!.text);
    return JSON.parse(r.content[0]!.text) as Record<string, unknown>;
  };

  it("shows the open episode, and clear closes it and lifts the hold without resuming anything; status.json carries it", async () => {
    const s = await setup();
    const { w } = await workerHit(s);
    const toad = s.sup.spawn(job("toad"));
    expect(await call(handlers(s.sup))).toMatchObject({
      kind: "five_hour",
      state: "holding",
      resets_at: new Date(RESET).toISOString(),
      wake_at: new Date(WAKE).toISOString(),
      attempt: 0,
      max_attempts: 2,
      waits_ref: null,
      parked: [{ unit: `worker:${w.id}`, name: "Luigi", worker_id: w.id, state: "parked", resumed_as: null }],
    });
    const status = JSON.parse(readFileSync(join(dir, "status.json"), "utf8")) as { usage_hold: Record<string, unknown> };
    expect(status.usage_hold).toMatchObject({ kind: "five_hour", state: "holding" });
    await expect(call(handlers(s.sup, { lead: "w_lead" }), { clear: true })).rejects.toThrow("Clearing the usage hold is the laptop's orchestrator's");
    expect(await call(handlers(s.sup), { clear: true })).toMatchObject({ cleared: true, state: "closed" });
    // The queue runs; nothing parked is resumed.
    await until(() => store.worker(toad.id)!.state === "running");
    expect(store.workers({ project: "bobnet" }).some((r) => r.limit_root !== null)).toBe(false);
    expect(await call(handlers(s.sup))).toMatchObject({ hold: null, last: { state: "closed" } });
    expect(JSON.parse(readFileSync(join(dir, "status.json"), "utf8")).usage_hold).toBeNull();
  });

  it("survives a restart: a new supervisor on the same store re-arms, wakes, and respawns the lead whose run died on its session", async () => {
    const file = join(dir, "restart.db");
    const first = new Store(file);
    const a = await setup({ store: first });
    const { lead, session } = await leadUp(a);
    const luigi = await startWorker(a);
    play(session, limit("five-hour", RESET));
    await until(() => a.view().state === "holding");
    const w = await hit(a, luigi);
    const leadSession = first.worker(lead.id)!.session_id;
    await running.splice(running.indexOf(a.sup), 1)[0]!.shutdown();
    first.close();
    // The supervisor comes back after the wake: the tables were kept, and the episode with them.
    const again = new Store(file);
    expect(again.openHold()).toMatchObject({ state: "holding", attempt: 0 });
    clock = WAKE + 10 * 60_000;
    const b = await setup({ store: again });
    await until(() => again.lastHold()?.state === "woken", 3000);
    await until(() => b.sessions.length === 2);
    const leadAgain = again.workers({ project: "bobnet" }).find((r) => r.role === "mario" && r.limit_root === lead.id)!;
    expect(leadAgain).toMatchObject({ run_as: "lead", resume_session: leadSession });
    expect(leadAgain.task).toMatch(/^\[BobNet\] The 5-hour usage limit reset at .*\n\nLead BOB-188$/);
    expect(again.workers({ project: "bobnet" }).find((r) => r.limit_root === w.id)).toMatchObject({ resume_session: w.session_id });
    expect(b.view().parked!.map((u) => u.state)).toEqual(["resumed", "resumed"]);
    await b.sup.shutdown();
    running.splice(running.indexOf(b.sup), 1);
    again.close();
  });

  it("spends no model call from the hit to the wake: nothing starts in between", async () => {
    const s = await setup();
    await workerHit(s);
    const n = s.sessions.length;
    s.sup.spawn(job("toad"));
    s.sup.spawn(job("daisy"));
    await s.sup.limitTick();
    await tick(40);
    expect(s.sessions.length).toBe(n);
  });
});

describe("the store's tables (BOB-188 §2)", () => {
  it("adds limit_root to an older workers table, and keeps an episode and its parked units across a reopen", async () => {
    const { DatabaseSync } = await import("node:sqlite");
    const file = join(dir, "old.db");
    const old = new DatabaseSync(file);
    old.exec("CREATE TABLE workers (id TEXT PRIMARY KEY, project TEXT NOT NULL, role TEXT NOT NULL, task TEXT NOT NULL, handoff TEXT, state TEXT NOT NULL, priority INTEGER NOT NULL, resume_session TEXT, session_id TEXT, checkpoint TEXT, error TEXT, created_at TEXT NOT NULL, started_at TEXT, ended_at TEXT, last_event_at TEXT)");
    old.close();
    const a = new Store(file);
    const w = a.createWorker({ project: "bobnet", role: "luigi", task: "x", handoff: null, priority: 2, resume_session: null, limit_root: "w_root" });
    expect(a.worker(w.id)!.limit_root).toBe("w_root");
    const h = a.addHold({ kind: "five_hour", limit_type: "five_hour", resets_at: "2026-11-29T03:00:00.000Z", wake_at: "2026-11-29T03:01:00.000Z", attempt: 0, state: "holding", hit_at: "2026-11-29T01:12:00.000Z", closed_at: null, first_resets_at: "2026-11-29T03:00:00.000Z", waits_why: null });
    a.park(h.id, "worker:w_1", "w_1");
    a.park(h.id, "lead:bobnet/mario", "w_2");
    // Parked again after a resume: its place is kept.
    a.settleParked(h.id, "worker:w_1", { state: "resumed", resumed_as: "w_3" });
    a.park(h.id, "worker:w_1", "w_3");
    a.close();
    const b = new Store(file);
    expect(b.openHold()).toMatchObject({ id: h.id, state: "holding", attempt: 0, told_paused: 0, waits_key: null, waits_ref: null });
    expect(b.parked(h.id).map((u) => [u.unit, u.worker_id, u.state, u.resumed_as])).toEqual([
      ["worker:w_1", "w_3", "parked", null],
      ["lead:bobnet/mario", "w_2", "parked", null],
    ]);
    b.updateHold(h.id, { state: "closed", closed_at: "2026-11-29T03:02:00.000Z" });
    expect(b.openHold()).toBeNull();
    expect(b.lastHold()).toMatchObject({ id: h.id, state: "closed" });
    b.close();
  });
});
