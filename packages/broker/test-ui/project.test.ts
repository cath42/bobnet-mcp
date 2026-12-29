import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { $, changed, click, go, iso, open, project, refuse, report, sent, settle, snapshot, text, texts, tok, view, worker, world, type Op } from "./page.ts";

// A project's page (BOB-182; BOB-121 AC6, AC13), on a fake broker's `project`, `usage`, `overview` and `list`.

const BOBNET = project("bobnet", "BobNet", "BOB"), HELIX = project("helix", "Helix", "LAND");
const PROJECTS = [BOBNET, HELIX];
// The clock is set to mid-morning: a worker's tokens from before local midnight aren't today's, so by the real clock the page's figures differ in the first half hour of a day.
const NOW = new Date(2026, 11, 24, 11, 0).getTime();
const pad = (n: number) => String(n).padStart(2, "0");
const dayOf = (back: number) => {
  const d = new Date();
  d.setDate(d.getDate() - back);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const weights = { read_at: "2026-11-22", rows: [{ model: "claude-opus-5-5", alias: "opus", input: 2, output: 2, cache_read: 2, cache_write: 2 }, { model: "claude-sonnet-5-5", alias: "sonnet", input: 1, output: 1, cache_read: 1, cache_write: 1 }] };
const point = (m: number) => ({ raw: tok(m * 1e6), weighted: m * 2e6, unknown: 0, calls: 10, by_model: [{ model: "claude-opus-5-5", raw: m * 1e6, weighted: m * 2e6 }], by_role: [], top: [] });
const usage = (op: Op) => {
  const n = op["days"] as number;
  return { weights, tz: op["tz"], days: Array.from({ length: n }, (_, i) => dayOf(n - 1 - i)), projects: PROJECTS.filter((p) => !op["project"] || op["project"] === p.key).map((p) => ({ project: p.key, name: p.name, lost: 0, points: Array.from({ length: n }, () => point(2)) })) };
};
const release = (ref: string, title: string, done: number, total: number) => ({ ref, title, goal: null, status: "open", ord: 1, spec_url: null, closed_at: null, closed_by: null, features: { done, total }, backlog: { items: 0, bugs: 0, oldest: null } });
const feat = (ref: string, status: string, title: string, over: Record<string, unknown> = {}) => ({ ref, kind: "feature", type: "increment", status, title, parent: null, release: "R2", ord: 1, labels: [], progress: { checked: 0, total: 0 }, tasks: { done: 0, total: 0 }, own: { checked: 0, total: 0 }, done_at: null, open_since: null, archived_at: null, ...over });
const ss = (feature: string, kind: string, label: string) => ({ feature, kind, label });
const run = (id: string, agent: string, over: Record<string, unknown> = {}) => ({ id, agent, role: agent.toLowerCase(), laptop: "mbp-1", model: "opus", effort: "high", started_at: iso(300), ended_at: iso(200), tokens: tok(1e6), weighted: 2e6, calls: 9, outcome: "done", outcome_reason: null, ...over });
const ciRun = (status: string, min: number) => ({ name: "test", branch: "v2", status, sha: "4be01c77aa", url: "https://github.com/example/r/actions/runs/1", started_at: iso(min + 5), ended_at: iso(min), agent: "Toad@mbp-1" });
const wait = (ref: string, over: Record<string, unknown> = {}) => ({ project: "bobnet", ref, kind: "question", text: `${ref} text`, feature: null, since: iso(60), blocking: false, holds: { sessions: [], items: [] }, waiting_sessions: [], asked_by: "Mario@mbp-1", recommended: null, context: null, needed_before: null, edits: [], ...over });

let page: Record<string, Record<string, unknown>>;
let features: Record<string, unknown[]>;
let waits: unknown[];
afterEach(() => { vi.useRealTimers(); });
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  localStorage.clear();
  sessionStorage.clear();
  world.laptops = [];
  waits = [];
  features = {
    bobnet: [feat("BOB-6", "Draft", "Start a session from the UI"), feat("BOB-1", "Done", "Central backlog", { release: "R1" })],
    helix: [
      feat("LAND-45", "Done", "Build and CI", { done_at: "2026-11-21T10:00:00Z" }),
      feat("LAND-50", "In Progress", "Edit a recorded tract", { open_since: iso(300), own: { checked: 5, total: 11 }, tasks: { done: 9, total: 14 } }),
      feat("LAND-38", "Ready", "Agents self-register", { own: { checked: 0, total: 6 } }),
      feat("LAND-53", "Draft", "Undo a change", { own: { checked: 0, total: 4 } }),
      feat("LAND-54", "Draft", "Rehearsal", { own: { checked: 6, total: 11 } }),
      feat("LAND-99", "Ready", "Another release's", { release: "R3" }),
    ],
  };
  const base = (p: unknown, over: Record<string, unknown>) => ({ project: p, release: null, done_unclosed: [], waits: [], backlog: { ready: [], sessions_estimate: null, no_criteria: [{ ref: "BOB-6", title: "x" }], triage: { count: 10, oldest: { ref: "DRAFT-1", at: iso(8 * 24 * 60) } }, release: { ref: "R2", todo: 1, ready: 0 }, thin: true }, ci: [], sessions: [], other_runs: [], usage: {}, more: {}, ...over });
  page = {
    // BobNet's R1 shape: all done and not closed, R2 current with nothing Ready; nobody runs.
    bobnet: base(BOBNET, {
      release: { ...release("R2", "R2 Start a session from the UI", 0, 1), number: 2 }, done_unclosed: [{ ref: "R1", title: "R1 Central backlog view" }],
      sessions: [
        { session: ss("BOB-48", "review", "A"), feature_title: "A laptop that stops reporting", started_at: iso(3000), ended_at: iso(2900), close: { need: "none", summary: "Reviewed on phone and desktop.", blockers: 0, majors: 0, sent_back: 0 }, tokens: tok(1.8e6), weighted: 3.6e6, unknown: 0, lost: 1, runs: [run("w_1", "Daisy", { tokens: tok(1.8e6), weighted: 3.6e6, started_at: iso(3000), ended_at: iso(2900) }), run("w_2", "Toad", { tokens: tok(0), weighted: 0, outcome: "lost", outcome_reason: "ubu1 restarted mid-run", model: null, effort: null, started_at: iso(3000), ended_at: iso(2950) })] },
        { session: ss("BOB-48", "build", "B"), feature_title: "A laptop that stops reporting", started_at: iso(4000), ended_at: iso(3900), close: { need: "casper", summary: "Two majors.", blockers: 0, majors: 2, sent_back: 2 }, tokens: tok(0), weighted: 0, unknown: 0, lost: 1, runs: [run("w_3", "Luigi", { tokens: tok(0), weighted: 0, outcome: "lost", outcome_reason: "no heartbeat", started_at: iso(4000), ended_at: iso(3900) })] },
      ],
      other_runs: [run("w_c", "Peach", { ended_at: iso(4200), tokens: tok(3e5), weighted: 6e5 })],
    }),
    helix: base(HELIX, {
      release: { ...release("R2", "Edit and audit", 1, 6), number: 2 }, backlog: { ready: [{ ref: "LAND-38", title: "x", release: "R2", criteria: 6 }], sessions_estimate: 2, no_criteria: [], triage: { count: 0, oldest: null }, release: { ref: "R2", todo: 5, ready: 1 }, thin: false },
      sessions: [
        { session: ss("LAND-50", "build", "Fixes"), feature_title: "Edit a recorded tract", started_at: iso(300), ended_at: null, close: null, tokens: tok(1e6), weighted: 2e6, unknown: 0, lost: 0, runs: [run("w_old", "Howard"), run("w_h", "Howard", { ended_at: null, outcome: null, tokens: tok(0), weighted: 0 }), run("w_gone", "Marvin", { ended_at: null, outcome: null, tokens: tok(0), weighted: 0, laptop: "ubu1" })] },
        { session: ss("LAND-50", "build", "1"), feature_title: "Edit a recorded tract", started_at: iso(1000), ended_at: iso(900), close: { need: "answer", summary: "Propose an edit.", blockers: 1, majors: 0, sent_back: 0 }, tokens: tok(3e5), weighted: 6e5, unknown: 0, lost: 0, runs: [run("w_b", "Bender", { outcome: "failed", outcome_reason: "land refused: CI red on main", tokens: tok(3e5), weighted: 6e5 })] },
      ],
    }),
  };
  Object.assign(world.reads, {
    projects: () => ({ projects: PROJECTS }),
    overview: () => ({ projects: PROJECTS.map((p) => ({ project: p, release: null, release_number: null, open: [], next_ready: null, waits_on_you: null, backlog: { items: 4, bugs: p.key === "bobnet" ? 1 : 3, oldest: iso(60) }, no_release: null, ci: p.key === "bobnet" ? [{ name: "test", runs: [ciRun("failed", 125), ciRun("passed", 300)] }] : [] })) }),
    waits: () => ({ waits, answered: [] }),
    status: (op: Op) => ({ at: iso(0), since: op["since"], projects: [] }),
    list: (op: Op) => (op["of"] === "releases" ? { releases: [], total: 0, cursor: null } : { items: features[op["project"] as string] ?? [], total: 0, cursor: null }),
    project: (op: Op) => page[op["project"] as string] ?? refuse(`You may not read ${op["project"]}'s board`, "forbidden"),
    usage,
  });
});

const card = (cls: string) => view().querySelector(`.${cls}`)!;
const session = (name: string) => view().querySelector(`.lately > li[data-session="${name}"]`)!;
const helixRuns = () => [{ laptop: "mbp-1", at: iso(0), snapshot: snapshot([worker({ id: "w_h", name: "Howard", role: "howard", project: "helix", session: "LAND-50 build Fixes", tokens: tok(1.4e6) })]) }];

describe("a project's page (BOB-182)", () => {
  it("shows its release, who runs and ran, what waits, checks and usage, from its reads, in the page's order (c1; AC6)", async () => {
    world.laptops = helixRuns();
    waits = [wait("Q-1", { project: "helix", blocking: true, text: "Which tract?" }), wait("Q-2", { project: "bobnet" }), wait("A-3", { project: "helix", kind: "action", text: "Add the token", since: iso(9999) })];
    await open("#project/helix");
    expect(location.hash).toBe("#project/helix/progress");
    expect(sent("project").map((f) => f.op)).toEqual([{ op: "project", project: "helix", days: 14, tz: Intl.DateTimeFormat().resolvedOptions().timeZone }]);
    expect(sent("usage").map((f) => [f.op!["project"], f.op!["days"]])).toEqual([["helix", 14]]);
    expect(text(".p-top .back")).toBe("Overview");
    expect(text(".p-h")).toBe("Helix");
    expect(text(".p-title .muted")).toBe("Lead LeadLAND, on mbp-1. Product owner PoLAND");
    expect(texts(".prog h3")).toEqual(["R2 Edit and audit", "Needs you 2", "Agents running 1", "Features in R2 5", "Sessions last 14 days", "Checks", "Lands last 24 hours", "Settled by itself last 14 days", "Usage last 14 days"]);
    expect([text(".rel-line"), text(".prel .rl-n")]).toEqual(["R2 Edit and audit", "1 of 6 features done17%"]);
    expect(text(".prun .ag-n")).toBe("Howard Fixes");
    // Holds work up first, whichever is older; compact, on the Needs you page they are answered.
    expect(texts(".pwaits .l-t")).toEqual(["Which tract?", "Add the token"]);
    expect(card("pwaits").querySelector(".answer-btn")).toBeNull();
    await click(card("pwaits").querySelector(":scope > a.more-t"));
    await go("#needs");
    expect(view().querySelector('.seg.filters [aria-pressed="true"]')!.textContent).toBe("Helix 2");
  });

  it("an open session with nobody on it says so beside how long it is open, but not while a laptop is quiet (BOB-413, 1)", async () => {
    const at = () => texts(".lt-m > .lt-at", session("LAND-50 build Fixes")), quiet = { laptop: "mini-1", at: iso(38), snapshot: snapshot([]) };
    world.laptops = [{ laptop: "mbp-1", at: iso(0), snapshot: snapshot([]) }];
    await open("#project/helix");
    expect(at()).toEqual(["open for 5 h", "nobody on it now"]);
    world.laptops = [...world.laptops, quiet];
    await open("#project/helix");
    expect(at()).toEqual(["open for 5 h"]);
    world.laptops = helixRuns();
    await open("#project/helix");
    expect(at()).toEqual(["open for 5 h"]);
  });

  it("who ran lately: tokens unknown for a lost run and never 0, so far from the laptop for one that runs, a failed run's reason, its close (c2)", async () => {
    world.laptops = helixRuns();
    await open("#project/helix");
    const fixes = session("LAND-50 build Fixes");
    expect(fixes.classList.contains("is-open")).toBe(true);
    expect(text(".lt-at", fixes)).toMatch(/^open for 5 h$/);
    // 1M that ended and 1.4M running; Marvin's laptop says nothing of him.
    expect(text(".lt-tok", fixes)).toBe("2.4M so far");
    // Folded: one link, to the session on its feature's page, where the runs, the need and the summary are.
    expect([text(".lt-h", fixes), text(".lt-who", fixes), fixes.querySelector(".outcome")]).toEqual(["Fixes LAND-50 Edit a recorded tract", "Howard and Marvin", null]);
    const b1 = session("LAND-50 build 1");
    expect([text(".outcome", b1), text(".lt-tok", b1), text(".lt-who", b1)]).toEqual(["1 blocker", "300k", "Bender"]);
    for (const li of [fixes, b1]) expect([li.children.length, li.firstElementChild!.getAttribute("href"), li.querySelectorAll("a").length]).toEqual([1, "#feature/helix/LAND-50", 1]);
    expect(card("plate").querySelector(".lately .runs, .lately .need, .lately .sum")).toBeNull();
    // A worker the board has no run of yet runs too.
    report("mbp-1", snapshot([...(world.laptops[0]!.snapshot as { workers: unknown[] }).workers, worker({ id: "w_new", name: "Calvin", role: "qa", project: "helix", session: "LAND-50 build Fixes", tokens: tok(1e5) })]));
    await settle();
    expect(text(".lt-tok", session("LAND-50 build Fixes"))).toBe("2.5M so far");
    await go("#project/bobnet");
    const a = session("BOB-48 review A");
    // A lost run's tokens are not in the sum, and nothing found is said by nothing.
    expect([text(".lt-tok", a), text(".lt-who", a), a.querySelector(".outcome")]).toEqual(["1.8M", "Daisy and Toad", null]);
    const b = session("BOB-48 build B");
    expect([text(".lt-tok", b), b.querySelector(".lt-tok")!.classList.contains("warn-t"), text(".outcome", b)]).toEqual(["tokens unknown", false, "2 majors · 2 sent back"]);
    expect(text(".others summary")).toBe("1 run outside any session · 300k");
    // With no run at all its tokens aren't known: closed, and no 0.
    page["bobnet"]!["sessions"] = (page["bobnet"]!["sessions"] as { session: { label: string } }[]).map((x) => (x.session.label === "B" ? { ...x, runs: [] } : x));
    changed("bobnet");
    await settle();
    const bare = session("BOB-48 build B");
    expect([bare.querySelector(".lt-tok"), bare.querySelector(".lt-who"), bare.textContent!.includes("closed"), /closed\s*0/.test(bare.textContent!)]).toEqual([null, null, true, false]);
    page["bobnet"]!["sessions"] = [];
    page["bobnet"]!["other_runs"] = [];
    changed("bobnet");
    await settle();
    expect(text(".plate p")).toBe("Nobody ran in the last 14 days.");
  });

  it("says who ran last when nobody runs, and its queued", async () => {
    await open("#project/bobnet");
    expect(text(".prun .nobody")).toBe("Nobody is running. Last: Daisy on BOB-48review A, ended 2 d ago.");
    report("mbp-1", snapshot([worker({ id: "w_e", name: "Toad", project: "bobnet", session: "BOB-121 review C", state: "done", ended_at: iso(10) }), worker({ id: "w_q", name: "Luigi", project: "bobnet", state: "queued", started_at: null }), worker({ id: "w_q2", name: "Ann", project: "helix", state: "queued", started_at: null })]));
    await settle();
    expect(text(".prun .nobody")).toBe("Nobody is running. Last: Toad on BOB-121review C, ended 10 min ago.");
    expect(text(".prun .queued")).toBe("1 queued: Luigi");
  });

  it("the release block: each earlier one all done waits for his close, the features say where they stand, the open one has the edge (c3)", async () => {
    await open("#project/bobnet");
    // The Overview's box, above this release's figures (BOB-393 m1).
    const box = card("prel").querySelector(".pj-w")!;
    expect([box.textContent, box.getAttribute("href"), box.nextElementSibling!.className]).toEqual(["R1 all done. Waits for your approval", "#project/bobnet/roadmap", "rl"]);
    expect(card("prel").querySelector(".warn-t")).toBeNull();
    expect([text(".rel-line"), text(".prel .rl-n")]).toEqual(["R2 Start a session from the UI", "0 of 1 features done0%"]);
    expect(texts(".flist li")).toEqual(["BOB-6Start a session from the UIdraft · no criteria yet"]);
    expect(text(".prog-unready")).toBe("Nothing in R2 is ReadyNo session can start on its next feature until PoBOB makes it Ready.");
    world.laptops = helixRuns();
    report("mbp-1", helixRuns()[0]!.snapshot);
    await go("#project/helix");
    // The done ones are one line until he opens it. Waited for, not timed: a loaded laptop draws the page late.
    await vi.waitFor(() => expect(text(".pdone")).toBe("1 done"), { timeout: 4000 });
    const folded = () => view().querySelector(".pdone")!.getAttribute("aria-expanded");
    expect(folded()).toBe("false");
    expect(texts(".flist li a.id")).toEqual(["LAND-50", "LAND-38", "LAND-53", "LAND-54"]);
    await click(view().querySelector(".pdone"));
    expect(folded()).toBe("true");
    changed("helix");
    await settle();
    expect(folded()).toBe("true");
    expect(texts(".flist .fs")).toEqual(["done 21 Nov", "6 of 11 criteria and 5 of 14 tasks left · Howard on it", "ready · 6 criteria to meet", "draft · 4 criteria written", "draft · 5 of 11 criteria left"]);
    expect([...view().querySelectorAll(".flist li.is-open")].map((li) => li.getAttribute("data-ref"))).toEqual(["LAND-50"]);
    expect(view().querySelector(".prog-unready")).toBeNull();
    page["helix"]!["release"] = null;
    changed("helix");
    await settle();
    expect(text(".prel .pj-0")).toBe("No open release");
    expect(view().querySelector(".flist")).toBeNull();
  });

  it("the weigh switch is Usage's: it weighs the page's tokens, and set on one it shows on the other (c4)", async () => {
    world.laptops = helixRuns();
    await open("#project/helix");
    await click([...card("puse").querySelectorAll(".seg button")].find((b) => b.textContent === "Sonnet-equivalent"));
    expect(text(".u-sum")).toBe("58.8M Sonnet-equivalent tokens");
    expect(text(".lt-tok", session("LAND-50 build Fixes"))).toBe("4.8M so far");
    expect(text(".lt-tok", session("LAND-50 build 1"))).toBe("600k");
    expect(location.hash).toBe("#project/helix/progress?weigh=1");
    await go(card("puse").querySelector("a.more-t")!.getAttribute("href")!);
    expect(text('.seg.weigh [aria-pressed="true"]')).toBe("Sonnet-equivalent");
    await click([...view().querySelectorAll(".seg.weigh button")].find((b) => b.textContent === "Raw tokens"));
    await go("#project/helix");
    expect(text(".u-sum")).toBe("29.4M tokens");
    // One picture of the fourteen days, a link to its card on Usage: a day is picked there, not here (Daisy's choice 6).
    const spark = card("puse").querySelector("a.spark")!;
    expect([spark.getAttribute("href"), spark.children.length, spark.getAttribute("aria-label")]).toEqual(["#usage/helix", 14, "14 days of tokens, the most 3.4M in a day. Open Helix on Usage"]);
    expect(card("puse").querySelector("svg:not(.i), .bar, .uday")).toBeNull();
    expect([...card("puse").querySelectorAll(".i")].map((i) => [i.parentElement!.textContent, i.getAttribute("aria-hidden")])).toEqual([["Each day, session and agent", "true"]]);
    expect(location.hash).toBe("#project/helix/progress");
  });

  it("counts as today's only what a running worker used since local midnight: ten of its twenty-five minutes", async () => {
    vi.setSystemTime(new Date(2026, 11, 24, 0, 10));
    world.laptops = helixRuns();
    await open("#project/helix");
    expect(text(".u-sum")).toBe("28.6M tokens");
    expect(text(".spark-l span:last-child")).toBe("today, so far 2.6M");
  });

  it("says what the broker says of a project he can't read, not an empty page (c6)", async () => {
    await open("#project/secret");
    expect(text(".banner.down")).toBe("secret couldn't be readYou may not read secret's boardRetry");
    expect(view().querySelector(".prog, .p-tabs, .p-lib")).toBeNull();
    expect(sent("usage")).toEqual([]);
    page["secret"] = { ...page["helix"], project: project("secret", "Secret", "SEC") };
    await click(view().querySelector(".banner.down button"));
    await settle();
    expect(text(".p-h")).toBe("Secret");
  });

  it("keeps the Overview lit, and has the CI rows of the Overview's card without the project (c8)", async () => {
    await open("#project/bobnet");
    expect([...$("tabs").querySelectorAll("[aria-current]")].map((a) => a.textContent)).toEqual(["Overview"]);
    const row = card("pci").querySelector(".ci-row")!;
    expect([...row.children].map((c) => c.className)).toEqual(["ci-wf", "ci-st", "ci-hist", "ci-link"]);
    expect(text(".ci-st", row)).toBe("failed 2 h ago · 4be01c7 · Toad's land");
    await go("#project/helix");
    expect(text(".pci p")).toBe("No check has run yet.");
  });

  it("is where the Overview's and Usage's project names go (c10)", async () => {
    await open("#overview");
    expect([...view().querySelectorAll(".pj")].map((r) => r.querySelector('a[href^="#project/"]')?.getAttribute("href"))).toEqual(["#project/bobnet/progress", "#project/helix/progress"]);
    await go("#usage");
    expect([...view().querySelectorAll(".u-name")].map((a) => a.getAttribute("href"))).toEqual(["#project/bobnet/progress", "#project/helix/progress"]);
  });

  it("a `project` read that fails leaves waits, running, CI and usage drawn from their own, and says which part couldn't be read (c10)", async () => {
    const answer = world.reads["project"]!;
    world.reads["project"] = () => refuse("The board's database isn't answering.");
    await open("#project/bobnet");
    expect(text(".banner.down")).toBe("The board couldn't be readThe board's database isn't answering. Its release, sessions and lands aren't shown.Retry");
    expect(text(".prel p")).toBe("Its release couldn't be read.");
    expect(text(".plate p")).toBe("Its sessions couldn't be read.");
    expect(text(".pfeats p")).toBe("Its features couldn't be read.");
    expect(text(".plands p")).toBe("Its lands couldn't be read.");
    expect(card("pci").querySelectorAll(".ci-row")).toHaveLength(1);
    expect(card("puse").querySelectorAll(".spark i")).toHaveLength(14);
    expect(text(".pwaits .st-empty")).toBe("Nothing here needs you.");
    world.reads["project"] = answer;
    await click(view().querySelector(".banner.down button"));
    await settle();
    expect(view().querySelector(".banner.down")).toBeNull();
    expect(text(".rel-line b")).toBe("R2 Start a session from the UI");
    // And the other way round.
    world.reads["usage"] = () => refuse("No usage.");
    await go("#project/helix");
    expect(text(".puse p")).toBe("Usage couldn't be read. No usage.");
    expect(text(".rel-line b")).toBe("R2 Edit and audit");
  });

  it("usage down: the read's message and Retry in its card, and a running run isn't 'not weighed' (BOB-200 c4)", async () => {
    localStorage.setItem("bobnet.weigh", "1");
    world.laptops = helixRuns();
    const was = world.reads["usage"]!;
    world.reads["usage"] = () => refuse("The board's database isn't answering.");
    await open("#project/helix");
    expect(text(".puse p")).toBe("Usage couldn't be read. The board's database isn't answering.");
    // What ended is weighed by the board; what runs can't be yet, and is said raw beside it.
    const tokens = () => text(".lt-tok", session("LAND-50 build Fixes"));
    expect(tokens()).toBe("2.0M and 1.4M raw so far");
    expect(card("plate").textContent).not.toContain("not weighed");
    world.reads["usage"] = was;
    await click(card("puse").querySelector("button.u-retry"));
    await settle();
    expect(card("puse").querySelector(".spark")).not.toBeNull();
    expect(tokens()).toBe("4.8M so far");
  });

  it("who ran, each once and at most three names; who only answered a consult isn't among them, their tokens are in the sum", async () => {
    const consult = (id: string) => run(id, "Bill", { outcome: "stopped", outcome_reason: "consult answered", tokens: tok(15_000), weighted: 30_000, laptop: "ubu1" });
    const fixes = (page["helix"]!["sessions"] as Array<{ runs: unknown[] }>)[0]!, who = () => text(".lt-who", session("LAND-50 build Fixes"));
    fixes.runs.push(consult("w_c1"), consult("w_c2"));
    world.laptops = helixRuns();
    await open("#project/helix");
    expect([who(), text(".lt-tok", session("LAND-50 build Fixes"))]).toEqual(["Howard and Marvin", "2.4M so far"]);
    fixes.runs.push(run("w_u", "Rosa"), run("w_r2", "Rosa"));
    changed("helix");
    await settle();
    expect(who()).toBe("Howard, Marvin and Rosa");
    fixes.runs.push(...Array.from({ length: 68 }, (_, i) => run(`w_x${i}`, `Ann${i % 4}`)));
    changed("helix");
    await settle();
    expect(who()).toBe("Howard, Marvin and 5 more");
  });

  it("shows the first four asks, what holds work first, then all of them", async () => {
    waits = Array.from({ length: 9 }, (_, i) => wait(`Q-${i + 1}`, { project: "helix", blocking: i === 8, text: `Ask ${i + 1}`, since: iso(900 - i) }));
    await open("#project/helix");
    expect([text(".pwaits h3"), texts(".pwaits .l-t")]).toEqual(["Needs you 9", ["Ask 9", "Ask 1", "Ask 2", "Ask 3"]]);
    await click([...card("pwaits").querySelectorAll("button")].find((b) => b.textContent === "Show all 9"));
    expect(texts(".pwaits .l-t")).toHaveLength(9);
    expect(text(".pwaits a.more-t")).toBe("Answer them on Needs you");
  });

  it("reads again on board_changed, its own project's only, and shows every session past eight on Show all", async () => {
    const one = (page["helix"]!["sessions"] as Array<Record<string, unknown>>)[1]!;
    page["helix"]!["sessions"] = Array.from({ length: 12 }, (_, i) => ({ ...one, session: ss("LAND-50", "build", String(i)) }));
    await open("#project/helix");
    expect(view().querySelectorAll(".lately > li")).toHaveLength(8);
    await click([...view().querySelectorAll("button")].find((b) => b.textContent === "Show all 12 sessions"));
    expect(view().querySelectorAll(".lately > li")).toHaveLength(12);
    changed("bobnet");
    await settle();
    expect(sent("project")).toHaveLength(1);
    changed("helix");
    await settle();
    expect(sent("project")).toHaveLength(2);
  });
});
