import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { LimitHit } from "../src/limits.ts";
import { grewIn, type Outcome, WorkerRun, ZERO_USAGE } from "../src/worker.ts";
import { fakeQuery, fixture, play, testConfig, tick, until } from "./fakes.ts";

// BOB-188 build A2: a run's limit end, and its onLimit and onModelOk (design §1).

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "bobnet-limit-run-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function run(opts: { longLived?: boolean } = {}) {
  const role = testConfig(dir).projects.get("helix")!.roles.get("bill")!;
  const { queryFn, sessions } = fakeQuery();
  const hits: LimitHit[] = [];
  let oks = 0;
  let outcome: Outcome | null = null;
  const r = new WorkerRun({
    id: "w_limit", role, prompt: "go", systemAppend: "", resumeSession: null, baseline: ZERO_USAGE, logPath: join(dir, "w_limit.jsonl"), queryFn,
    canUseTool: async (_t, input) => ({ behavior: "allow", updatedInput: input }), mcpServers: {},
    ...(opts.longLived ? { longLived: true } : {}),
    onEvent: () => {},
    onLimit: (h) => hits.push(h),
    onModelOk: () => oks++,
    onExit: (o) => (outcome = o),
  });
  r.start();
  return { r, session: sessions[0]!, hits, oks: () => oks, outcome: () => outcome };
}

const answer = (id: string, text = "on it") =>
  ({ type: "assistant", message: { id, model: "claude-opus-5-5", content: [{ type: "text", text }], usage: { input_tokens: 1, output_tokens: 1 } }, parent_tool_use_id: null }) as unknown as SDKMessage;

describe("grewIn (BOB-368, ADR 0022 §3)", () => {
  const NOW = Date.parse("2026-12-24T12:00:00.000Z");
  /** Readings as [minutes ago, context]. */
  const grew = (...r: Array<[number, number]>) => grewIn(r.map(([, c]) => c), r.map(([m]) => NOW - m * 60_000), NOW);

  it("is null with no reading, and until one is 10 minutes old", () => {
    expect(grew()).toBeNull();
    expect(grew([9.9, 20_000], [1, 90_000])).toBeNull();
    expect(grew([10, 20_000], [1, 90_000])).toBe(70_000);
  });

  it("counts from the reading in force when the 10 minutes began, not from older ones", () => {
    expect(grew([30, 10_000], [12, 50_000], [8, 80_000], [1, 95_000])).toBe(45_000);
    // Quiet for the whole window: the latest was in force all along.
    expect(grew([30, 10_000], [12, 50_000])).toBe(0);
  });

  it("counts from the lowest, so growth after a compaction shows, and is never negative", () => {
    expect(grew([15, 180_000], [6, 30_000], [1, 75_000])).toBe(45_000);
    expect(grew([15, 180_000], [1, 30_000])).toBe(0);
  });

  it("passes over a call that carried nothing, as the CLI's own message on a limit does", () => {
    expect(grew([15, 150_000], [12, 0], [1, 152_000])).toBe(2_000);
    expect(grew([15, 150_000], [1, 0])).toBe(0);
    expect(grew([12, 0], [1, 40_000])).toBeNull();
  });

  it("takes another window", () => {
    expect(grewIn([1, 5, 9], [0, 50, 90], 100, 50)).toBe(4);
  });
});

describe("a run that meets a usage limit", () => {
  it("ends failed with outcome.limit, not done, and isn't parked for its background tasks", async () => {
    const t = run();
    t.session.background = true;
    // A long build runs in the background when the limit is met.
    t.session.emit({ type: "system", subtype: "background_tasks_changed", tasks: [{ id: "b1", ambient: false }] } as unknown as SDKMessage);
    play(t.session, fixture("five-hour"));
    await until(() => t.outcome() !== null);
    const o = t.outcome()!;
    expect(o).toEqual({
      state: "failed",
      error: "usage limit: five_hour, resets 2026-11-16T09:00:00.000Z",
      limit: { kind: "five_hour", limitType: "five_hour", resetsAt: "2026-11-16T09:00:00.000Z", subagent: false, known: true },
    });
    expect(t.session.closed).toBe(true);
  });

  it("ends failed on a weekly limit too, its kind kept", async () => {
    const t = run();
    play(t.session, fixture("seven-day"));
    await until(() => t.outcome() !== null);
    expect(t.outcome()).toMatchObject({ state: "failed", limit: { kind: "weekly", resetsAt: "2026-11-26T04:00:00.000Z" } });
  });

  it("is done as before when only a subagent's call met it and the turn ended well", async () => {
    const t = run();
    const [event, sub] = fixture("subagent");
    play(t.session, [event!, sub!]);
    t.session.say("The review agent stopped; I finished it myself.");
    t.session.finish("done anyway");
    await until(() => t.outcome() !== null);
    expect(t.outcome()).toEqual({ state: "done", result: "done anyway" });
    expect(t.hits).toHaveLength(1);
  });

  it("leaves a lead idle, not ended: the supervisor parks it", async () => {
    const t = run({ longLived: true });
    play(t.session, fixture("five-hour"));
    await until(() => t.r.idle);
    await tick(20);
    expect(t.outcome()).toBeNull();
    expect(t.hits.map((h) => h.kind)).toEqual(["five_hour"]);
    await t.r.stop("test over");
  });
});

describe("onLimit and onModelOk", () => {
  it("fire once per hit, its event and synthetic answer being one, and a bare answer takes the event's reset", async () => {
    const t = run({ longLived: true });
    play(t.session, fixture("subagent"));
    await until(() => t.r.idle);
    expect(t.hits).toHaveLength(1);
    expect(t.hits[0]).toMatchObject({ kind: "five_hour", resetsAt: "2026-11-21T06:50:00.000Z" });
    // The next turn's hit is another: told again. Its answer has no rate_limit_info; the event fills it.
    t.r.inject("again");
    const [event, synthetic, result] = fixture("five-hour");
    const bare = { ...(synthetic as unknown as Record<string, unknown>) };
    delete bare["api_error_params"];
    play(t.session, [event!, bare as unknown as SDKMessage, result!]);
    await until(() => t.hits.length === 2);
    expect(t.hits[1]).toMatchObject({ kind: "five_hour", resetsAt: "2026-11-16T09:00:00.000Z", known: true });
    await t.r.stop("test over");
  });

  it("fire onModelOk once per real answer, never for the synthetic one", async () => {
    const t = run();
    t.session.emit(answer("msg_1"));
    // The SDK repeats a response's message on every content block.
    t.session.emit(answer("msg_1", "second block"));
    t.session.emit(answer("msg_2"));
    play(t.session, fixture("five-hour"));
    await until(() => t.outcome() !== null);
    expect(t.oks()).toBe(2);
    expect(t.hits).toHaveLength(1);
  });
});
