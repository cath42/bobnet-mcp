import type { SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import { describe, expect, it } from "vitest";
import { fixture } from "./fakes.ts";
import { type Episode, holds, isModelOk, limitHit, limitKey, limitKind, MAX_ATTEMPTS, onHit, onOk, onTick } from "../src/limits.ts";

const msg = (m: Record<string, unknown>) => m as unknown as SDKMessage;

describe("limitHit", () => {
  it("reads a 5-hour limit from the event and the synthetic answer, with its reset", () => {
    const [event, synthetic, result] = fixture("five-hour");
    expect(limitHit(event!)).toEqual({ kind: "five_hour", limitType: "five_hour", resetsAt: "2026-11-16T09:00:00.000Z", subagent: false, known: true });
    expect(limitHit(synthetic!)).toEqual({ kind: "five_hour", limitType: "five_hour", resetsAt: "2026-11-16T09:00:00.000Z", subagent: false, known: true });
    expect(limitHit(result!)).toBeNull();
  });

  it("reads a weekly limit whose text says monthly spend: the type decides, never the text", () => {
    const hits = fixture("seven-day").map(limitHit).filter((h) => h !== null);
    expect(hits.map((h) => h.kind)).toEqual(["weekly", "weekly"]);
    expect(hits[0]!.resetsAt).toBe("2026-11-26T04:00:00.000Z");
    expect(JSON.stringify(fixture("seven-day")[1])).toContain("monthly spend limit");
  });

  it("marks a subagent's hit, and the main thread's after it", () => {
    const hits = fixture("subagent").map(limitHit);
    expect(hits.map((h) => h && h.subagent)).toEqual([false, true, false, null]);
    expect(hits[1]!.kind).toBe("five_hour");
  });

  it("is no hit for an allowed_warning event, an allowed one or an api_retry", () => {
    expect(limitHit(msg({ type: "rate_limit_event", rate_limit_info: { status: "allowed_warning", resetsAt: 1795665600, rateLimitType: "seven_day", utilization: 0.8 } }))).toBeNull();
    expect(limitHit(msg({ type: "rate_limit_event", rate_limit_info: { status: "allowed" } }))).toBeNull();
    expect(limitHit(msg({ type: "system", subtype: "api_retry", error: "rate_limit", attempt: 1 }))).toBeNull();
  });

  it("reads a synthetic answer without api_error_params as an unknown hit, for the event to fill", () => {
    const [, synthetic] = fixture("five-hour");
    const bare = { ...(synthetic as unknown as Record<string, unknown>) };
    delete bare["api_error_params"];
    expect(limitHit(msg(bare))).toEqual({ kind: "unknown", limitType: null, resetsAt: null, subagent: false, known: false });
  });

  it("classifies by the kind table", () => {
    const at = "2026-11-16T09:00:00.000Z";
    expect(limitKind("five_hour", at)).toBe("five_hour");
    for (const t of ["seven_day", "seven_day_opus", "seven_day_sonnet", "seven_day_overage_included"]) expect(limitKind(t, at)).toBe("weekly");
    expect(limitKind("overage", at)).toBe("spend");
    expect(limitKind(undefined, at)).toBe("unknown");
    expect(limitKind("five_hour", null)).toBe("unknown");
    expect(limitKind("something_new", at)).toBe("unknown");
  });
});

describe("isModelOk", () => {
  it("is a real answer, never the synthetic zero-token one or a subagent's", () => {
    expect(isModelOk(msg({ type: "assistant", message: { model: "claude-opus-5-5", content: [{ type: "text", text: "on it" }] }, parent_tool_use_id: null }))).toBe(true);
    expect(fixture("five-hour").some(isModelOk)).toBe(false);
    expect(fixture("subagent").some(isModelOk)).toBe(false);
    expect(isModelOk(msg({ type: "assistant", message: { model: "claude-opus-5-5", content: [] }, parent_tool_use_id: "toolu_1" }))).toBe(false);
    expect(isModelOk(msg({ type: "result", subtype: "success" }))).toBe(false);
  });
});

describe("the episode", () => {
  const five = (resetsAt: string) => ({ kind: "five_hour" as const, limitType: "five_hour", resetsAt });
  const weekly = { kind: "weekly" as const, limitType: "seven_day", resetsAt: "2026-12-05T15:00:00.000Z" };

  it("opens holding at attempt 0, its wake a minute past the reset", () => {
    const { episode, change } = onHit(null, five("2026-11-16T09:00:00.000Z"), "2026-11-16T07:43:39.000Z");
    expect(change).toBe("opened");
    expect(episode).toMatchObject({ state: "holding", attempt: 0, resets_at: "2026-11-16T09:00:00.000Z", wake_at: "2026-11-16T09:01:00.000Z", first_resets_at: "2026-11-16T09:00:00.000Z" });
    expect(holds(episode)).toBe(true);
  });

  it("joins a hit while holding: the later reset, the count unchanged", () => {
    const a = onHit(null, five("2026-11-16T09:00:00.000Z"), "t0").episode;
    const { episode, change } = onHit(a, five("2026-11-16T09:05:00.000Z"), "t1");
    expect(change).toBe("joined");
    expect(episode).toMatchObject({ attempt: 0, resets_at: "2026-11-16T09:05:00.000Z", wake_at: "2026-11-16T09:06:00.000Z", state: "holding" });
    expect(onHit(episode, five("2026-11-16T08:00:00.000Z"), "t2").episode.resets_at).toBe("2026-11-16T09:05:00.000Z");
  });

  it("wakes once at wake_at, and a model answer then closes it", () => {
    const a = onHit(null, five("2026-11-16T09:00:00.000Z"), "2026-11-16T07:00:00.000Z").episode;
    expect(onTick(a, "2026-11-16T09:00:59.000Z").wake).toBe(false);
    const t = onTick(a, "2026-11-16T09:01:00.000Z");
    expect(t.wake).toBe(true);
    expect(t.episode).toMatchObject({ state: "woken", attempt: 1 });
    expect(onTick(t.episode, "2026-11-16T09:02:00.000Z").wake).toBe(false);
    expect(holds(t.episode)).toBe(false);
    const ok = onOk(t.episode, "2026-11-16T09:02:00.000Z");
    expect(ok.closed).toBe(true);
    expect(ok.episode).toMatchObject({ state: "closed", closed_at: "2026-11-16T09:02:00.000Z" });
    expect(onOk(a, "x").closed).toBe(false);
  });

  it("holds again after a refused resume, and goes to Waits on the hit after the second", () => {
    let e: Episode = onHit(null, five("2026-11-16T09:00:00.000Z"), "t0").episode;
    e = onTick(e, "2026-11-16T09:01:00.000Z").episode!;
    const again = onHit(e, five("2026-11-16T14:00:00.000Z"), "2026-11-16T09:01:05.000Z");
    expect(again.change).toBe("again");
    expect(again.episode).toMatchObject({ state: "holding", attempt: 1, wake_at: "2026-11-16T14:01:00.000Z", first_resets_at: "2026-11-16T09:00:00.000Z" });
    e = onTick(again.episode, "2026-11-16T14:01:00.000Z").episode!;
    expect(e.attempt).toBe(MAX_ATTEMPTS);
    const third = onHit(e, five("2026-11-16T19:00:00.000Z"), "2026-11-16T14:01:05.000Z");
    expect(third.change).toBe("waits");
    expect(third.episode).toMatchObject({ state: "waits", waits_why: "exhausted", attempt: 2, resets_at: "2026-11-16T19:00:00.000Z", wake_at: null });
    expect(holds(third.episode)).toBe(true);
    // In Waits nothing resumes: the hold lifts at the reset, with no wake.
    expect(onTick(third.episode, "2026-11-16T18:59:00.000Z")).toMatchObject({ wake: false, lifted: false });
    expect(onTick(third.episode, "2026-11-16T19:00:00.000Z")).toMatchObject({ wake: false, lifted: true, episode: { state: "closed" } });
  });

  it("starts a new 5-hour limit after a closed one at attempt 0", () => {
    let e: Episode = onHit(null, five("2026-11-16T09:00:00.000Z"), "t0").episode;
    e = onTick(e, "2026-11-16T09:01:00.000Z").episode!;
    e = onOk(e, "2026-11-16T09:02:00.000Z").episode!;
    const next = onHit(e, five("2026-11-16T14:00:00.000Z"), "2026-11-16T12:00:00.000Z");
    expect(next.change).toBe("opened");
    expect(next.episode).toMatchObject({ state: "holding", attempt: 0, first_resets_at: "2026-11-16T14:00:00.000Z" });
  });

  it("sends a weekly hit to Waits from nothing, from holding and from woken: weekly wins", () => {
    expect(onHit(null, weekly, "t0")).toMatchObject({ change: "waits", episode: { state: "waits", kind: "weekly", waits_why: "not_resumable", wake_at: null } });
    const holding = onHit(null, five("2026-11-16T09:00:00.000Z"), "t0").episode;
    expect(onHit(holding, weekly, "t1")).toMatchObject({ change: "waits", episode: { state: "waits", kind: "weekly", resets_at: weekly.resetsAt } });
    const woken = onTick(holding, "2026-11-16T09:01:00.000Z").episode!;
    expect(onHit(woken, weekly, "t2")).toMatchObject({ change: "waits", episode: { state: "waits", kind: "weekly", attempt: 1 } });
    // A 5-hour hit in Waits changes nothing that is asked.
    const w = onHit(null, weekly, "t0").episode;
    expect(onHit(w, five("2026-11-16T09:00:00.000Z"), "t1")).toMatchObject({ change: "none", episode: { kind: "weekly", resets_at: weekly.resetsAt } });
  });

  it("asks once per limit (its key), not once per episode (review A M2)", () => {
    // Exhausted, then a weekly limit resetting later: Waits again, for the weekly limit's own ask.
    let e: Episode = onHit(null, five("2026-11-16T09:00:00.000Z"), "t0").episode;
    e = onTick(e, "2026-11-16T09:01:00.000Z").episode!;
    e = onHit(e, five("2026-11-16T14:00:00.000Z"), "t1").episode;
    e = onTick(e, "2026-11-16T14:01:00.000Z").episode!;
    const exhausted = { ...onHit(e, five("2026-11-16T19:00:00.000Z"), "t2").episode, waits_key: "usage-limit-exhausted:mbp-1:2026-11-16T09:00:00.000Z" };
    const w = onHit(exhausted, weekly, "t3");
    expect(w).toMatchObject({ change: "waits", episode: { state: "waits", kind: "weekly", limit_type: "seven_day", resets_at: weekly.resetsAt, waits_why: "not_resumable", attempt: 2 } });
    // The same limit again, once asked: nothing new. Before its ask is made, Waits again (toWaits skips the same key).
    expect(onHit({ ...w.episode, waits_key: limitKey("weekly", weekly.resetsAt) }, weekly, "t4")).toMatchObject({ change: "none" });
    expect(onHit({ ...w.episode, waits_key: exhausted.waits_key }, weekly, "t4").change).toBe("waits");
    // A 5-hour hit in Waits only extends the hold.
    const extended = onHit(exhausted, five("2026-11-16T21:00:00.000Z"), "t3");
    expect(extended).toMatchObject({ change: "none", episode: { kind: "five_hour", waits_why: "exhausted", resets_at: "2026-11-16T21:00:00.000Z" } });
    // A limit resetting before the hold already asked: the hold as it is, no ask, kind and reset never mixed.
    const spend = { ...onHit(null, { kind: "spend", limitType: "overage", resetsAt: "2026-12-31T00:00:00.000Z" }, "t0").episode, waits_key: limitKey("spend", "2026-12-31T00:00:00.000Z") };
    const earlier = onHit(spend, weekly, "t1");
    expect(earlier.change).toBe("none");
    expect(earlier.episode).toBe(spend);
  });

  it("holds an unknown limit in Waits until it is cleared: it has no reset", () => {
    const e = onHit(null, { kind: "unknown", limitType: null, resetsAt: null }, "t0").episode;
    expect(e).toMatchObject({ state: "waits", kind: "unknown", resets_at: null });
    expect(onTick(e, "2099-01-01T00:00:00.000Z").lifted).toBe(false);
  });
});
