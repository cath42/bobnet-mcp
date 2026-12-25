import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LIBRARY_STANDARD } from "@bobnet/protocol";
import { $, FakeSocket, go, iso, open, project, refuse, report, settle, snapshot, text, texts, view, worker, world, type Op } from "./page.ts";

// What every screen says when the page itself is cut off (BOB-390; design/BOB-359/spec.md, "When the page itself is
// offline"): what it last read and from when, never "now", and never that a laptop stopped. The clock is held: 11:00.

const NOW = new Date(2026, 11, 24, 11, 0).getTime(), H = 60, D = 24 * H;
const BOBNET = { ...project("bobnet", "BobNet", "BOB"), lead: "Mario@mbp-1" };
const release = { ref: "R4", title: "R4 Overview", features: { done: 1, total: 3 } };
const track = { feature: "BOB-359", title: "Overview", plan: null, sessions: [{ kind: "build", label: "A", state: "current" }] };
const row = { project: BOBNET, release, release_number: 4, done_unclosed: [], open: [{ ref: "BOB-359", title: "Overview", release: "R4" }], tracks: [track], next_ready: null, waits_on_you: null, backlog: { items: 1, bugs: 0, oldest: iso(D) }, no_release: null, ci: [], usual: [], spent: [] };
const agent = (over: Record<string, unknown> = {}) => worker({ session: "BOB-359 build A", started_at: iso(61), calls: 3, ctx: [24_000, 60_000, 212_000], ctx_even: true, ctx_at: [60, 1800, 3000], context: 212_000, grew_10m: 52_000, stalled: false, idle: false, ...over });
const ask = { id: "r_1", worker_id: "w_1", name: "Luigi", kind: "approval", tool: "Bash", tier: "human", created_at: iso(6), preview: "git push" };
const wait = (ref: string, over: Record<string, unknown> = {}) => ({ project: "bobnet", ref, kind: "question", text: `${ref} text`, feature: null, since: iso(60), blocking: true, urgent: false, holds: { sessions: [], items: [], releases: [] }, waiting_sessions: [], asked_by: "Mario@mbp-1", recommended: null, context: null, needed_before: null, ...over });
const status = () => ({ project: "bobnet", name: "BobNet", note: null, waits: [], recurring: null, done: { counts: {}, features: [], sessions: [], releases: [] }, stuck: { runs: [], ci: [], idle_sessions: [], idle_features: [], answered_holding: [], settled: [] }, backlog: {}, usage: {}, more: {} });

let waits: unknown[];
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  localStorage.clear();
  sessionStorage.clear();
  waits = [wait("Q-1")];
  world.boards = [];
  world.laptops = [{ laptop: "mbp-1", at: iso(0), snapshot: snapshot([agent()]) }];
  world.reads = {
    projects: () => ({ projects: [BOBNET] }), overview: () => ({ projects: [row] }), waits: () => ({ waits, answered: [] }),
    status: (op: Op) => ({ at: iso(0), since: op["since"], projects: [status()] }), list: () => ({ items: [], releases: [], total: 0, cursor: null }),
    project: () => ({ project: BOBNET, release, done_unclosed: [], waits: [], tracks: [track], ci: [], usage: {}, more: {}, other_runs: [], sessions: [], lands: [], backlog: { ready: [], sessions_estimate: null, no_criteria: [], triage: { count: 0, oldest: null }, release: null, thin: false } }),
    usage: () => refuse("unread"), efficiency: () => refuse("unread"), grants: () => ({ grants: [] }),
    library: () => ({ library: { github: null, ref: "origin/main", commit: "4be01c77aa", committed_at: iso(D), checked_at: iso(4, NOW), laptop: "mbp-1", index: { files: [] }, problems: [] }, standard: LIBRARY_STANDARD, now: iso(0) }),
  };
});
afterEach(() => { vi.useRealTimers(); });

const facts = () => Object.fromEntries([...view().querySelectorAll(".dt dl > div")].map((x) => [text("dt", x), text("dd", x)]));
const cut = () => texts(".banner").filter((x) => x.startsWith("BobNet can’t be reached"));
const THEN = "BobNet can’t be reached. This is from 11:00.";
/** The socket drops, and `min` minutes pass. */
const drop = async (min: number) => {
  FakeSocket.last.dispatchEvent(new Event("close"));
  vi.setSystemTime(NOW + min * 60_000);
  await settle(1100);
  // What the page connects again with isn't answered: it stays cut off.
  $("conn").dataset["state"] = "down";
};
/** A phone that slept: the socket still says it stands, and nothing came. */
const sleep = async (min: number) => { vi.setSystemTime(NOW + min * 60_000); await settle(1400); };

describe("an agent's page (c1)", () => {
  it("live, says now, its growth, and has Stop and Reset; a quiet laptop is named only then", async () => {
    await open("#agent/Luigi@mbp-1");
    expect([cut(), text(".o-st"), text(".dt-c .dt-f")]).toEqual([[], "working", "24kat the start → 212know +188k in 1 h, 52k of it in the last 10 min"]);
    expect(texts(".lc .ax").at(-1)).toBe("now");
    expect(texts(".dt .actions button")).toEqual(["Stop", "Reset"]);
  });

  it.each([["2 minutes", () => drop(2)], ["20 minutes", () => drop(20)], ["20 minutes asleep, its socket not yet closed", () => sleep(20)]])("cut off for %s: from when, not known, no laptop to blame, nothing to press", async (_, away) => {
    await open("#agent/Luigi@mbp-1");
    await away();
    expect(texts(".pg .banner")).toEqual([THEN]);
    expect(view().querySelector('.pg .banner a[href="#laptops"]')).toBeNull();
    expect([text(".o-st"), text(".dt-c .dt-f"), texts(".lc .ax").at(-1), facts()["Waiting request"]]).toEqual(["not known", "24kat the start → 212kat 11:00 +188k in 1 h", "11:00", "Not known"]);
    expect([...view().querySelectorAll<HTMLElement>(".fl")].map((x) => x.dataset["flag"])).toEqual(["context"]);
    expect(view().querySelectorAll(".pg button").length).toBe(0);
    expect(view().querySelector(".lc svg")!.getAttribute("aria-label")).not.toContain("now");
    expect(view().textContent).not.toMatch(/stopped reporting|no report/);
  });

  it("with a request of its own open: neither it nor Allow and Deny; an agent that isn't running may be", async () => {
    world.laptops = [{ laptop: "mbp-1", at: iso(0), snapshot: snapshot([agent()], { pending: [{ ...ask, tier: "lead" }] }) }];
    await open("#agent/Luigi@mbp-1");
    expect(texts(".dt-lead button")).toEqual(["Allow", "Deny"]);
    await drop(2);
    expect(view().querySelector(".dt-lead, .dt-ask")).toBeNull();
    await go("#agent/Toad@mbp-1");
    expect(cut()).toEqual([THEN]);
    expect(text(".empty-card")).toMatch(/^Whether Toad runs isn’t known right now\./);
  });

  it("back again, it is as before", async () => {
    await open("#agent/Luigi@mbp-1");
    await sleep(20);
    report("mbp-1", snapshot([agent()]));
    await settle();
    expect([cut(), text(".o-st")]).toEqual([[], "working"]);
  });
});

describe("a project's page (c2)", () => {
  it.each(["progress", "roadmap", "features", "triage"])("on %s has the banner once, under the tabs, and only while cut off", async (tab) => {
    await open(`#project/bobnet/${tab}`);
    expect(cut()).toEqual([]);
    await drop(20);
    expect(cut()).toEqual([THEN]);
    expect(view().querySelector(".p-tabs")!.nextElementSibling!.className).toBe("banner cut");
    expect(view().textContent).not.toMatch(/stopped reporting|no report/);
    if (tab === "progress") expect(text("#view .ag-s")).toBe("not known");
  });
});

describe("the Overview and the menu (c3, c4)", () => {
  it.each([["2 minutes", 2], ["20 minutes", 20]])("cut off for %s, each part says from when, Projects too, and the menu has no number", async (_, min) => {
    await open("#overview");
    expect([$("needs-n").textContent, text(".ov-proj .ov-say")]).toEqual(["1", null]);
    await drop(min);
    expect([$("needs-n").textContent, text(".ov-proj .ov-say"), text(".ov-agents .ov-say"), text(".ov-prob .ov-say"), text(".ov-done .ov-say")]).toEqual(["", ...Array(4).fill("This is from 11:00.")]);
    expect(text(".of-s b")).toBe("Now build A");
    expect(text(".ov-needs .fresh")).toBe(`Last updated ${min} min ago`);
    expect(cut()).toEqual([]);
  });

  it("the number leaves the menu on any screen, with no frame to say so, and comes back", async () => {
    await open("#usage");
    expect($("needs-n").textContent).toBe("1");
    await sleep(4);
    expect([$("needs-n").textContent, $("conn").textContent]).toEqual(["", "no answer"]);
    report("mbp-1", snapshot([agent()]));
    await settle();
    expect($("needs-n").textContent).toBe("1");
  });

  it("from another day says which", async () => {
    await open("#overview");
    await drop(D);
    expect(text(".ov-proj .ov-say")).toBe("This is from Thu 11:00.");
  });
});

describe("the other screens", () => {
  it.each(["#usage", "#efficiency", "#library/bobnet", "#laptops"])("%s has the banner once", async (hash) => {
    await open(hash);
    expect(cut()).toEqual([]);
    await drop(20);
    expect(cut()).toEqual([THEN]);
  });

  it("Laptops says of no supervisor that it is up or down, nor that reports only just made are stuck", async () => {
    world.laptops = [{ laptop: "mbp-1", at: iso(0), snapshot: snapshot([agent()], { board_outbox: { count: 2, oldest_at: iso(1), code: null } }) }];
    await open("#laptops");
    expect(text("#laptops .badge")).toBe("supervisor up");
    await drop(20);
    expect([text("#laptops .badge"), view().querySelector(".outbox")]).toEqual(["not known", null]);
  });

  it("the library says when it was last checked, not how long ago, nor that it may be behind", async () => {
    await open("#library/bobnet");
    expect(text(".p-title .fresh")).toContain("checked 4 min ago from mbp-1");
    await drop(D);
    expect(text(".p-title .fresh")).toContain("checked at 24 Dec 10:56 from mbp-1");
    expect(view().textContent).not.toContain("This may be behind");
  });

  it("Needs you never says that nothing needs him", async () => {
    waits = [];
    await open("#needs");
    expect(text(".needs-page")).toContain("Nothing needs you.");
    await drop(20);
    expect(text(".needs-page")).toBe("Last updated 20 min ago");
  });

  it("nor, with something there, that there is no more; his permission stays, as it was when last heard", async () => {
    world.laptops = [{ laptop: "mbp-1", at: iso(0), snapshot: snapshot([agent()], { pending: [ask] }) }];
    await open("#needs");
    expect(texts(".ngrp h3")).toEqual(["Holds work up 2", "When you have time"]);
    await drop(20);
    expect(texts(".ngrp h3")).toEqual(["Holds work up 2"]);
    expect(view().querySelector('[data-ref="r_1"]')).not.toBeNull();
  });

  it("Usage's week says the reading's age, and not that there is none once its reset is past", async () => {
    world.laptops = [{ laptop: "mbp-1", at: iso(0), snapshot: snapshot([], { weekly: { used: 0.8, read_at: iso(4), resets_at: iso(-H) } }) }];
    await open("#usage");
    await drop(20);
    expect(text(".wk-age")).toBe("read 24 min ago");
    vi.setSystemTime(NOW + 2 * H * 60_000);
    await go("#usage");
    expect(text(".wk")).toBe("This week Not known BobNet can’t be reached");
  });
});
