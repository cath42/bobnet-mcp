import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { callTool, handlers } from "../src/mcp.ts";
import { parseSupervisorConfig, type SupervisorConfig } from "../src/config.ts";
import { type Episode, onCrossing, onHit, onReading, onTick, percentOf, usageReadings } from "../src/limits.ts";
import { Policy } from "../src/policy.ts";
import { Store } from "../src/store.ts";
import { Supervisor, whenOf } from "../src/supervisor.ts";
import { FakeBroker, fakeQuery, fixture, play, quiet, testConfig, tick, until } from "./fakes.ts";

// BOB-321 build A (design A): the supervisor holds at a usage percentage, read from every
// rate_limit_event, on fixtures cut from the real logs, its clock and sleeps the test's.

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

const NOW = Date.parse("2026-12-01T00:01:00.000Z");
const FIVE_RESET = Date.parse("2026-12-01T03:00:00.000Z");
const WEEKLY_RESET = Date.parse("2026-12-03T04:00:00.000Z");
const WEEKLY_WAKE = WEEKLY_RESET + 60_000;
const iso = (t: number) => new Date(t).toISOString();

/** The fixture readings, in order: allowed (5h 0.71, weekly 0.6), allowed_warning 5h 0.9, weekly 0.93, weekly 0.97. */
const READINGS = fixture("readings");

/** A fixture reading with its windows' resets moved to the test's. */
const reading = (i: number, resets: { five_hour?: number; seven_day?: number } = {}): SDKMessage => {
  const m = JSON.parse(JSON.stringify(READINGS[i])) as { rate_limit_info: { unifiedWindows: Record<string, { resetsAt: number }> } };
  const w = m.rate_limit_info.unifiedWindows;
  w["five_hour"]!.resetsAt = Math.floor((resets.five_hour ?? FIVE_RESET) / 1000);
  w["seven_day"]!.resetsAt = Math.floor((resets.seven_day ?? WEEKLY_RESET) / 1000);
  return m as unknown as SDKMessage;
};

const job = (role: string, task = `Build ${role}`, extra: Record<string, unknown> = {}) => ({
  project: "bobnet",
  role,
  task,
  tasks: ["BOB-324"],
  session: { feature: "BOB-321", kind: "build" as const, label: "A" },
  ...extra,
});

describe("usage_hold_at in supervisor.yaml (BOB-322)", () => {
  const parse = (text: string) => parseSupervisorConfig(`${text}\norchestrator: Bob\nprojects:\n  bobnet:\n    path: /work/bobnet\n    roles: { luigi: { dir: /work/bobnet/packages } }\n`, (d) => d);

  it("parses either window, both, or neither (off)", () => {
    expect(parse("").usageHoldAt).toEqual({});
    expect(parse("usage_hold_at: { weekly: 97 }").usageHoldAt).toEqual({ weekly: 97 });
    expect(parse("usage_hold_at: { five_hour: 90 }").usageHoldAt).toEqual({ five_hour: 90 });
    expect(parse("usage_hold_at: { weekly: 100, five_hour: 1 }").usageHoldAt).toEqual({ weekly: 100, five_hour: 1 });
  });

  it("refuses 0, 101, a fraction, a string, an unknown window and a non-object", () => {
    for (const bad of ["{ weekly: 0 }", "{ weekly: 101 }", "{ weekly: 97.5 }", '{ weekly: "97" }', "{ five_hour: -5 }", "{ seven_day: 97 }", "97"]) {
      expect(() => parse(`usage_hold_at: ${bad}`), bad).toThrow();
    }
  });
});

describe("the readings (BOB-323)", () => {
  const now = "2026-11-23T00:00:00.000Z";

  it("reads both windows from every status of event cut from the logs: allowed, allowed_warning at 0.93 and 0.97, rejected", () => {
    const pct = (m: SDKMessage) => Object.fromEntries(usageReadings(m).map((r) => [r.window, percentOf(r.utilization)]));
    expect(READINGS.map(pct)).toEqual([
      { five_hour: 71, weekly: 60 },
      { five_hour: 90, weekly: 61 },
      { five_hour: 89, weekly: 93 },
      { five_hour: 0, weekly: 97 },
    ]);
    expect(usageReadings(READINGS[3]!)).toContainEqual({ window: "weekly", utilization: 0.97, resets_at: "2026-11-26T04:00:00.000Z" });
    // The rejected weekly hit carries them too.
    expect(pct(fixture("seven-day")[0]!)).toEqual({ five_hour: 35, weekly: 100 });
    // Nothing else reads: an assistant message, a result.
    expect(usageReadings(fixture("seven-day")[1]!)).toEqual([]);
    expect(usageReadings(fixture("seven-day")[2]!)).toEqual([]);
  });

  it("ignores an unknown window key, and one missing its numbers", () => {
    const m = { type: "rate_limit_event", rate_limit_info: { status: "allowed", unifiedWindows: { seven_day_opus: { utilization: 0.99, resetsAt: 1795665600 }, five_hour: { utilization: 0.5 }, seven_day: { utilization: 0.4, resetsAt: 1795665600 } } } } as unknown as SDKMessage;
    expect(usageReadings(m)).toEqual([{ window: "weekly", utilization: 0.4, resets_at: "2026-11-26T04:00:00.000Z" }]);
  });

  it("keeps the latest per window, and ignores a stale one (its window has reset)", () => {
    const [five, weekly] = usageReadings(READINGS[2]!);
    let { readings, fresh } = onReading({}, five!, now);
    expect(fresh).toBe(true);
    ({ readings } = onReading(readings, weekly!, now));
    expect(readings).toEqual({ five_hour: { ...five, at: now }, weekly: { ...weekly, at: now } });
    const after = "2026-11-27T00:00:00.000Z";
    expect(onReading(readings, weekly!, after)).toEqual({ readings, fresh: false });
  });
});

describe("the crossing, as a pure transition (BOB-324, BOB-325)", () => {
  const weekly = (u: number, resets = iso(WEEKLY_RESET)) => ({ window: "weekly" as const, utilization: u, resets_at: resets });
  const now = iso(NOW);

  it("opens a holding episode at or above the threshold, resumable at the window's reset plus a minute; below it, nothing", () => {
    expect(onCrossing(null, weekly(0.96), 97, now)).toEqual({ episode: null, change: "none" });
    const { episode, change } = onCrossing(null, weekly(0.97), 97, now);
    expect(change).toBe("opened");
    expect(episode).toMatchObject({ kind: "weekly", limit_type: "seven_day", state: "holding", resets_at: iso(WEEKLY_RESET), wake_at: iso(WEEKLY_WAKE), threshold: 97, pct: 97, attempt: 0 });
    expect(onTick(episode, iso(WEEKLY_WAKE))).toMatchObject({ wake: true, episode: { state: "woken", attempt: 1 } });
  });

  it("takes a later reset while holding, holds again once woken, leaves a limit on Waits as it is, and is suppressed until the cleared reset", () => {
    const five = onCrossing(null, { window: "five_hour", utilization: 0.9, resets_at: iso(FIVE_RESET) }, 90, now).episode!;
    expect(onCrossing(five, weekly(0.97), 97, now)).toMatchObject({ change: "joined", episode: { kind: "weekly", resets_at: iso(WEEKLY_RESET), wake_at: iso(WEEKLY_WAKE) } });
    const held = onCrossing(null, weekly(0.97), 97, now).episode!;
    expect(onCrossing(held, { window: "five_hour", utilization: 0.95, resets_at: iso(FIVE_RESET) }, 90, now).change).toBe("none");
    expect(onCrossing({ ...held, state: "woken", attempt: 1 }, weekly(0.98), 97, now)).toMatchObject({ change: "again", episode: { state: "holding", attempt: 1 } });
    const waits = onHit(held, { kind: "weekly", limitType: "seven_day", resetsAt: iso(WEEKLY_RESET) }, now).episode;
    expect(waits).toMatchObject({ state: "waits", threshold: null });
    expect(onCrossing(waits, weekly(1.01), 97, now)).toEqual({ episode: waits, change: "none" });
    expect(onCrossing(null, weekly(0.98), 97, now, iso(WEEKLY_RESET)).change).toBe("none");
    expect(onCrossing(null, weekly(0.98, iso(WEEKLY_RESET + 7 * 86_400_000)), 97, now, iso(WEEKLY_RESET)).change).toBe("opened");
  });

  it("a real 5-hour hit while a threshold holds joins it; one after its wake makes it a limit's episode", () => {
    const held = onCrossing(null, weekly(0.97), 97, now).episode!;
    expect(onHit(held, { kind: "five_hour", limitType: "five_hour", resetsAt: iso(FIVE_RESET) }, now)).toMatchObject({ change: "joined", episode: { threshold: 97, resets_at: iso(WEEKLY_RESET) } });
    const woken: Episode = { ...held, state: "woken", attempt: 1 };
    expect(onHit(woken, { kind: "five_hour", limitType: "five_hour", resetsAt: iso(FIVE_RESET) }, now)).toMatchObject({ change: "again", episode: { kind: "five_hour", threshold: null } });
  });
});

let dir: string;
let store: Store;
let running: Supervisor[] = [];
let clock = NOW;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "bobnet-threshold-"));
  store = new Store(join(dir, "supervisor.db"));
  clock = NOW;
});
afterEach(async () => {
  await Promise.all(running.splice(0).map((s) => s.shutdown()));
  await tick(20);
  store.close();
  rmSync(dir, { recursive: true, force: true });
});

const config = (at: SupervisorConfig["usageHoldAt"]) => ({ ...testConfig(dir, BOBNET), usageHoldAt: at });

async function setup(opts: { store?: Store; broker?: FakeBroker; at?: SupervisorConfig["usageHoldAt"] } = {}) {
  const broker = opts.broker ?? new FakeBroker();
  const { queryFn, sessions } = fakeQuery();
  const sup = new Supervisor({
    config: config(opts.at ?? { weekly: 97 }),
    policy: POLICY,
    store: opts.store ?? store,
    broker,
    queryFn,
    log: quiet,
    sandboxCheck: async () => null,
    ownerCheck: async () => false,
    now: () => clock,
    sleep: async () => {
      await tick(15);
    },
  });
  await sup.start();
  running.push(sup);
  const view = () => sup.usageHold() as { state?: string; threshold?: number | null; threshold_cleared?: boolean; hold?: null; usage: Record<string, Record<string, unknown>>; parked?: Array<{ unit: string; state: string; resumed_as: string | null; worker_id: string }> };
  return { sup, broker, sessions, view };
}

type Setup = Awaited<ReturnType<typeof setup>>;
const toPoe = (b: FakeBroker) => b.toOrchestrator();
const status = () => JSON.parse(readFileSync(join(dir, "status.json"), "utf8")) as { usage_hold: Record<string, unknown> | null; usage: Record<string, Record<string, unknown>> };

async function startWorker(s: Setup, role = "luigi") {
  const w = s.sup.spawn(job(role));
  await until(() => s.sup.status(w.id).state === "running");
  return { w, session: s.sessions[s.sessions.length - 1]! };
}

/** The lead mid-turn: its first turn hasn't ended. */
async function leadBusy(s: Setup) {
  const lead = s.sup.spawn({ ...job("mario", "Lead BOB-321"), as: "lead" });
  await until(() => s.sup.status(lead.id).state === "running");
  return { lead, session: s.sessions[s.sessions.length - 1]! };
}

describe("a crossing holds the laptop (BOB-324)", () => {
  it("at 0.97 with weekly 97: the worker stops and parks, the lead's turn is interrupted and parked, a spawn queues; at 0.93 nothing; poe told once; no model call, no Waits", async () => {
    const s = await setup();
    const { lead, session: leadSession } = await leadBusy(s);
    const luigi = await startWorker(s);
    play(luigi.session, [reading(2)]);
    await tick(40);
    expect(s.view()).toMatchObject({ hold: null });
    expect(s.sup.status(luigi.w.id).state).toBe("running");
    expect(status().usage["weekly"]).toMatchObject({ hold_at: 97, pct: 93, resets_at: iso(WEEKLY_RESET) });

    play(luigi.session, [reading(3)]);
    await until(() => s.sup.status(luigi.w.id).state === "stopped");
    expect(leadSession.interrupted).toBe(true);
    expect(s.sup.status(lead.id).state).toBe("running");
    const toad = s.sup.spawn(job("toad"));
    expect(s.sup.status(toad.id).state).toBe("queued");
    expect(s.view()).toMatchObject({ kind: "weekly", state: "holding", threshold: 97, pct: 97, wake_at: iso(WEEKLY_WAKE) });
    expect(s.view().parked!.map((u) => [u.unit, u.state])).toEqual([["lead:bobnet/mario", "parked"], [`worker:${luigi.w.id}`, "parked"]]);
    await until(() => toPoe(s.broker).some((b) => b.startsWith("Usage at")));
    // A second reading at 0.97 tells nothing more.
    play(leadSession, [reading(3)]);
    await tick(60);
    expect(toPoe(s.broker).filter((b) => b.startsWith("Usage at"))).toEqual([
      `Usage at 97% of weekly on mbp-1 (hold at 97); paused until ${whenOf(iso(WEEKLY_WAKE))}. Parked: Marius (lead), Luigi ${luigi.w.id}. New spawns queue until then; usage_hold clear resumes now.`,
    ]);
    expect(s.broker.boardOps.filter((o) => (o.op as { op: string }).op === "supervisor_ask")).toHaveLength(0);
    // Nothing new ran: two sessions, the lead's and Luigi's.
    expect(s.sessions).toHaveLength(2);
  });

  it("holds a lead's turn that started after the crossing at the next reading over the threshold", async () => {
    const s = await setup();
    const { lead, session: leadSession } = await leadBusy(s);
    const luigi = await startWorker(s);
    const runs = (s.sup as unknown as { runs: Map<string, { idle: boolean }> }).runs;
    runs.get(lead.id)!.idle = true;
    play(luigi.session, [reading(3)]);
    await until(() => s.sup.status(luigi.w.id).state === "stopped");
    expect(leadSession.interrupted).toBeFalsy();
    // A turn started without inject: the lead is busy again under the hold.
    runs.get(lead.id)!.idle = false;
    play(leadSession, [reading(3)]);
    await until(() => leadSession.interrupted === true);
    expect(s.view().parked!.map((u) => [u.unit, u.state])).toContainEqual(["lead:bobnet/mario", "parked"]);
  });

  it("lets a worker's land in the slot finish, then parks it", async () => {
    const s = await setup();
    const luigi = await startWorker(s);
    let landed!: () => void;
    const internals = s.sup as unknown as { landing: Map<string, Promise<unknown>> };
    internals.landing.set(luigi.w.id, new Promise<void>((r) => (landed = r)));
    play(luigi.session, [reading(3)]);
    await until(() => s.view().state === "holding");
    await tick(40);
    expect(s.sup.status(luigi.w.id).state).toBe("running");
    landed();
    internals.landing.delete(luigi.w.id);
    await until(() => s.sup.status(luigi.w.id).state === "stopped");
    expect(s.view().parked!.map((u) => u.unit)).toEqual([`worker:${luigi.w.id}`]);
  });

  it("holds on five_hour at its own threshold; weekly unset doesn't hold at 0.97; neither set is today's behaviour", async () => {
    const s = await setup({ at: { five_hour: 90 } });
    const luigi = await startWorker(s);
    play(luigi.session, [reading(3)]);
    await tick(40);
    expect(s.view()).toMatchObject({ hold: null });
    play(luigi.session, [reading(1)]);
    await until(() => s.sup.status(luigi.w.id).state === "stopped");
    expect(s.view()).toMatchObject({ kind: "five_hour", threshold: 90, pct: 90, resets_at: iso(FIVE_RESET), wake_at: iso(FIVE_RESET + 60_000) });
    await s.sup.shutdown();
    running.splice(running.indexOf(s.sup), 1);

    const off = await setup({ at: {}, store: new Store(join(dir, "off.db")) });
    const toad = await startWorker(off, "toad");
    play(toad.session, [reading(1), reading(3)]);
    await tick(40);
    expect(off.view()).toMatchObject({ hold: null, usage: { weekly: { hold_at: null, pct: 97 }, five_hour: { hold_at: null, pct: 0 } } });
    expect(off.sup.status(toad.w.id).state).toBe("running");
  });
});

describe("the week in the snapshot (BOB-368, ADR 0022 §2)", () => {
  it("is null before a first reading, then the latest one; kept across a restart, which opens no hold: only a new reading does", async () => {
    const file = join(dir, "week.db");
    const first = new Store(file);
    const a = await setup({ store: first, at: {} });
    expect(a.sup.snapshot().weekly).toBeNull();
    const luigi = await startWorker(a);
    play(luigi.session, [reading(2), reading(3)]);
    const week = { used: 0.97, resets_at: iso(WEEKLY_RESET), read_at: iso(NOW) };
    await until(() => a.sup.snapshot().weekly?.used === 0.97);
    expect(a.sup.snapshot().weekly).toEqual(week);
    await running.splice(running.indexOf(a.sup), 1)[0]!.shutdown();
    first.close();

    // Started again with a threshold the kept reading is at: shown, and nothing held.
    const again = new Store(file);
    clock = NOW + 60_000;
    const b = await setup({ store: again, at: { weekly: 97 } });
    expect(b.sup.snapshot().weekly).toEqual(week);
    expect(b.view()).toMatchObject({ hold: null, usage: { weekly: { pct: 97, read_at: iso(NOW) }, five_hour: { pct: 0 } } });
    const daisy = await startWorker(b, "daisy");
    await b.sup.limitTick();
    expect(again.openHold()).toBeNull();
    expect(b.sup.status(daisy.w.id).state).toBe("running");
    play(daisy.session, [reading(3)]);
    await until(() => again.openHold() !== null);
    expect(b.sup.snapshot().weekly).toEqual({ ...week, read_at: iso(NOW + 60_000) });
    await until(() => b.sup.status(daisy.w.id).state === "stopped");
    await running.splice(running.indexOf(b.sup), 1)[0]!.shutdown();
    again.close();
  });
});

describe("the wake (BOB-325)", () => {
  it("lifts at the weekly reset plus a minute: the lead takes one turn, the worker is respawned on its session; poe told once", async () => {
    const s = await setup();
    const { lead, session: leadSession } = await leadBusy(s);
    const luigi = await startWorker(s);
    play(luigi.session, [{ type: "system", subtype: "init", session_id: "sess-luigi" } as unknown as SDKMessage, reading(3)]);
    await until(() => s.sup.status(luigi.w.id).state === "stopped");
    clock = WEEKLY_WAKE - 1000;
    await s.sup.limitTick();
    expect(s.view().state).toBe("holding");
    clock = WEEKLY_WAKE;
    await s.sup.limitTick();
    expect(store.lastHold()).toMatchObject({ state: "woken", attempt: 1 });
    expect(leadSession.inputs.at(-1)).toBe("[BobNet] The usage hold at 97% of the weekly window is over. Continue from where you stopped.");
    const fresh = store.workers({ project: "bobnet" }).find((r) => r.limit_root === luigi.w.id)!;
    expect(fresh).toMatchObject({ resume_session: "sess-luigi" });
    expect(fresh.task).toMatch(/^A usage hold at 97% of the weekly window stopped you at .*; it is over\. Continue your task/);
    expect(toPoe(s.broker).filter((b) => b.startsWith("Usage hold at"))).toEqual([`Usage hold at 97% of weekly on mbp-1 over, the window reset: woke Marius; respawned Luigi ${luigi.w.id}→${fresh.id}.`]);
    expect(s.sup.status(lead.id).state).toBe("running");
  });

  it("survives a restart: a new supervisor on the same store wakes at the reset and respawns the lead and the worker", async () => {
    const file = join(dir, "restart.db");
    const first = new Store(file);
    const a = await setup({ store: first });
    const { lead } = await leadBusy(a);
    const luigi = await startWorker(a);
    play(luigi.session, [reading(3)]);
    await until(() => a.sup.status(luigi.w.id).state === "stopped");
    await running.splice(running.indexOf(a.sup), 1)[0]!.shutdown();
    first.close();
    const again = new Store(file);
    expect(again.openHold()).toMatchObject({ state: "holding", kind: "weekly", threshold: 97 });
    clock = WEEKLY_WAKE + 10 * 60_000;
    const b = await setup({ store: again });
    await until(() => again.lastHold()?.state === "woken", 3000);
    await until(() => b.sessions.length === 2);
    expect(again.workers({ project: "bobnet" }).find((r) => r.role === "mario" && r.limit_root === lead.id)!.task).toMatch(/^\[BobNet\] The usage hold at 97% of the weekly window is over/);
    expect(again.workers({ project: "bobnet" }).some((r) => r.limit_root === luigi.w.id)).toBe(true);
    await b.sup.shutdown();
    running.splice(running.indexOf(b.sup), 1);
    again.close();
  });

  it("a real weekly limit during a threshold hold goes to Waits once and resumes nothing at the reset", async () => {
    const s = await setup();
    const { session: leadSession } = await leadBusy(s);
    const luigi = await startWorker(s);
    play(luigi.session, [reading(3)]);
    await until(() => s.view().state === "holding");
    // The lead, parked alive, meets the limit itself on its next call.
    play(leadSession, fixture("seven-day").map((m) => JSON.parse(JSON.stringify(m).replace(/"resetsAt":\d+/g, `"resetsAt":${Math.floor(WEEKLY_RESET / 1000)}`)) as SDKMessage));
    await until(() => s.view().state === "waits");
    expect(s.view()).toMatchObject({ kind: "weekly", threshold: null });
    await until(() => s.broker.boardOps.some((o) => (o.op as { op: string }).op === "supervisor_ask"));
    clock = WEEKLY_RESET + 1000;
    await s.sup.limitTick();
    expect(store.lastHold()).toMatchObject({ state: "closed" });
    await tick(40);
    expect(store.workers({ project: "bobnet" }).some((r) => r.limit_root !== null)).toBe(false);
    expect(s.broker.boardOps.filter((o) => (o.op as { op: string }).op === "supervisor_ask")).toHaveLength(1);
  });
});

describe("usage_hold clear on a threshold hold (BOB-326)", () => {
  const call = async (s: Setup, args: Record<string, unknown> = {}) => {
    const r = await callTool(handlers(s.sup), "usage_hold", args);
    if (r.isError) throw new Error(r.content[0]!.text);
    return JSON.parse(r.content[0]!.text) as Record<string, unknown>;
  };

  it("resumes now; the same window's next reading doesn't hold again before its reset; after it, it can", async () => {
    const s = await setup();
    const luigi = await startWorker(s);
    play(luigi.session, [reading(3)]);
    await until(() => s.sup.status(luigi.w.id).state === "stopped");
    expect(await call(s, { clear: true })).toMatchObject({ cleared: true, resumed: true, state: "woken", usage: { weekly: { suppressed_until: iso(WEEKLY_RESET) } } });
    await until(() => store.workers({ project: "bobnet" }).some((r) => r.limit_root === luigi.w.id && r.state === "running"));
    await until(() => toPoe(s.broker).some((b) => b.startsWith("Usage hold at 97% of weekly on mbp-1 cleared: respawned Luigi")));
    expect(status().usage["weekly"]).toMatchObject({ suppressed_until: iso(WEEKLY_RESET), pct: 97 });

    const resumed = s.sessions.at(-1)!;
    const fresh = store.workers({ project: "bobnet" }).find((r) => r.limit_root === luigi.w.id)!;
    play(resumed, [reading(3)]);
    await tick(60);
    expect(s.sup.status(fresh.id).state).toBe("running");
    expect(store.openHold()).toMatchObject({ state: "woken" });

    // The next week's window: a new reset, and 0.97 holds again.
    const NEXT = WEEKLY_RESET + 7 * 86_400_000;
    clock = WEEKLY_RESET + 3600_000;
    play(resumed, [reading(3, { seven_day: NEXT, five_hour: clock + 3600_000 })]);
    await until(() => s.sup.status(fresh.id).state === "stopped");
    expect(s.view()).toMatchObject({ state: "holding", resets_at: iso(NEXT), threshold_cleared: false, usage: { weekly: { suppressed_until: null } } });
  });
});
