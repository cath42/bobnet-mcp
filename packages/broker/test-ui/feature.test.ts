import { beforeEach, describe, expect, it } from "vitest";
import { changed, click, go, iso, open, project, refuse, reply, report, sent, settle, snapshot, text, texts, tok, view, worker, world, type Op } from "./page.ts";

// A feature's page (BOB-186; BOB-121 AC8, AC13): where it stands, what it closed without, its sessions with their runs.
// Its chain, history and who is on it are BOB-4's, in dashboard.test.ts.

// markdown-it as the page vendors it: the page takes the one already loaded (as library.test.ts).
(globalThis as { markdownit?: unknown }).markdownit = (await import("../public/vendor/markdown-it-15.0.3.min.js" as string)).default;

const PROJECTS = [project("bobnet", "BobNet", "BOB"), project("helix", "Helix", "LAND")];
const feat = (ref: string, status: string, title: string, over: Record<string, unknown> = {}) => ({ ref, kind: "feature", type: "increment", status, title, parent: null, release: "R2", ord: 1, labels: [], progress: { checked: 180, total: 183 }, tasks: { done: 6, total: 7 }, own: { checked: 4, total: 7 }, done_at: null, open_since: null, archived_at: null, ...over });
const crit = (section: string, n: number, checked: boolean, words: string, evidence: string | null = null) => ({ section, n, text: words, evidence, state: checked ? "checked" : "open", checked_by: null, checked_at: null, casper_gate: false });
const run = (id: string, agent: string, over: Record<string, unknown> = {}) => ({ id, agent, role: agent.toLowerCase(), laptop: "mbp-1", model: "opus", effort: "high", started_at: iso(300), ended_at: iso(200), resumed: false, tokens: tok(1e6), weighted: 2e6, unknown: 0, calls: 2, ctx: [10_000, 20_000], remote_url: null, tasks: [], outcome: "done", outcome_reason: null, ...over });
const close = (over: Record<string, unknown> = {}) => ({ need: "none", waits_on: [], blockers: [], majors: [], minors_fixed: 0, sent_back: [], summary: "", handoff_path: null, handoff_text: null, commit: null, closed_by: "Mario@mbp-1", ...over });
const session = (kind: string, label: string, from: number, to: number | null, runs: unknown[], over: Record<string, unknown> = {}) => ({ feature: "BOB-51", kind, label, started_at: iso(from), ended_at: to === null ? null : iso(to), imported: false, close: to === null ? null : close(), tasks_moved: [], tokens: tok(2e6), weighted: 4e6, unknown: 0, runs, ci_runs: [], ...over });
const ASK = "The dashboard half: a worker's AskUserQuestion shown whole. Moved to BOB-121 criterion 14";

let features: Array<ReturnType<typeof feat>>;
let sessions: Array<ReturnType<typeof session>>;
let criteria: Record<string, unknown[]>;
beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  world.laptops = [];
  features = [
    feat("BOB-51", "Done", "A permission shown whole", { done_at: "2026-11-22T12:30:00.000Z" }),
    feat("BOB-44", "Done", "One orchestrator across laptops", { done_at: "2026-11-21T12:30:00.000Z", own: { checked: 2, total: 2 } }),
    feat("BOB-121", "Ready", "Dashboard redesign", { open_since: iso(400), own: { checked: 1, total: 3 }, tasks: { done: 9, total: 14 } }),
  ];
  criteria = {
    "BOB-51": [crit("ac", 1, false, ASK), crit("ac", 2, true, "Supervisor sends the ask", "a test"), crit("dod", 1, false, "Seen live", "Casper sees it with BOB-121")],
    "BOB-44": [crit("ac", 1, true, "A"), crit("ac", 2, true, "B")],
    "BOB-121": [crit("ac", 1, true, "The use-case map"), crit("ac", 2, false, "The prototype"), crit("dod", 1, false, "Landed")],
  };
  sessions = [
    session("build", "A", 400, 190, [run("w_1", "Luigi"), run("w_2", "Toad", { role: "toad", model: null, effort: null, outcome: "failed", outcome_reason: "land refused: CI red", tokens: tok(3e5), weighted: 3e5 }), run("w_3", "Daisy", { outcome: "lost", outcome_reason: "its laptop restarted", tokens: tok(0), weighted: 0 })]),
    session("review", "A", 180, 100, [run("w_4", "Toad", { calls: 1, ctx: [9000] })], { close: close({ majors: ["BOB-51.1"], sent_back: ["BOB-51.1"], minors_fixed: 2, summary: "One major.", commit: "abcdef1234567",
      handoff_text: "Wrote design/BOB-51/review-A.md and design/BOB-51/shots-review-A/needs-390.png; see /Users/ct/x/y.md, notes/z.md" }) }),
  ];
  world.reads = {
    projects: () => ({ projects: PROJECTS }),
    overview: () => ({ projects: [] }),
    waits: () => ({ waits: [], answered: [] }),
    list: (op: Op) => {
      if (op["of"] === "releases") return { releases: [{ ref: "R2", title: "Edit and audit", goal: null, status: "open", ord: 1, spec_url: null, closed_at: null, closed_by: null, features: { done: 2, total: 3 }, backlog: null }], total: 1, cursor: null };
      const items = op["of"] === "tasks" ? [{ ...feat("BOB-51.1", "Ready", "The note under the form"), kind: "task", parent: "BOB-51", tasks: null }] : op["project"] === "bobnet" ? features : [];
      return { items, total: items.length, cursor: null };
    },
    get: (op: Op) => {
      if (op["session"]) { const s = op["session"] as { kind: string; label: string }; return { session: sessions.find((x) => x.kind === s.kind && x.label === s.label) }; }
      const f = features.find((x) => x.ref === op["ref"])!;
      return { item: { ...f, description: null, criteria: criteria[f.ref], sessions: f.ref === "BOB-44" ? [] : sessions.map(({ feature, kind, label, started_at, ended_at }) => ({ feature, kind, label, started_at, ended_at })) }, history: [] };
    },
    status: (op: Op) => ({ at: new Date().toISOString(), since: op["since"], projects: [] }),
    usage: (op: Op) => ({ weights: { read_at: "2026-11-22", rows: [{ model: "claude-opus-5-5", alias: "opus", input: 2, output: 2, cache_read: 2, cache_write: 2 }] }, tz: op["tz"], days: [], projects: [] }),
  };
});
const step = (i: number) => view().querySelectorAll(".steps > li.step")[i]!;
const rows = (i: number) => [...step(i).querySelectorAll(".runs-t tbody tr")].map((tr) => [...tr.querySelectorAll("td")].map((td) => td.textContent));
const link = (i: number, label: string) => [...step(i).querySelectorAll(".links button")].find((b) => b.textContent!.startsWith(label));

describe("what a Done feature closed without (BOB-186 c1)", () => {
  it("folds its criteria not ticked, each with its text and where it went", async () => {
    await open("#feature/bobnet/BOB-51");
    const fold = view().querySelector("details.unticked") as HTMLDetailsElement;
    expect(fold.open).toBe(false);
    expect(text("summary", fold)).toBe("Done 22 Nov, with 2 criteria not ticked");
    expect(texts("li", fold)).toEqual([`AC 1 ${ASK}`, "DoD 1 Seen live Casper sees it with BOB-121"]);
    expect(text(".note", fold)).toBe("BobNet's PO closed it with these open; the board keeps them as they were.");
    expect(texts(".h-f li")).toEqual(["1 of 3criteria met", "6 of 7tasks done", "2sessions, at least 4.0M"]);
    expect(text(".ft-w .stands")).toBe("done 22 Nov");
    expect(text("#feature-head .badge")).toBe("done");
    expect(view().querySelector("#feature-head")!.textContent).not.toMatch(/criteria|183/);
  });

  it("has no fold when every one is ticked, nor on a feature that isn't Done", async () => {
    await open("#feature/bobnet/BOB-44");
    expect(view().querySelector(".unticked")).toBeNull();
    expect(text(".crits h2")).toBe("Criteria 2 of 2 met");
    await go("#feature/bobnet/BOB-121");
    await settle(400);
    expect(view().querySelector(".unticked")).toBeNull();
    expect(texts(".h-f li")).toEqual(["1 of 3criteria met", "9 of 14tasks done", "2sessions, at least 4.0M"]);
    expect(texts(".crit-list li")).toEqual(["AC 1 The use-case map", "AC 2 The prototype", "DoD 1 Landed"]);
    expect([...view().querySelectorAll(".crit-list li .mark")].map((m) => m.getAttribute("aria-label"))).toEqual(["met", "open", "open"]);
    expect(text(".crits h2")).toBe("Criteria 1 of 3 met");
  });
});

describe("criteria dropped, moved and acted on Casper's ruling (ADR 0018; BOB-261)", () => {
  const WORDS = "Why, I already said so";
  beforeEach(() => {
    features.push(feat("BOB-60", "In Review", "Where AC 3 went", { own: { checked: 1, total: 2 } }));
    criteria["BOB-121"] = [
      crit("ac", 1, true, "The use-case map"),
      { ...crit("ac", 2, false, "Casper accepts the prototype"), casper_gate: true, dropped: { at: iso(30), by: "Riker@mbp-1", reason: "Casper moved it", moved_to: "BOB-60 ac #3" }, moved_from: null,
        rulings: [{ act: "move", ref: null, words: WORDS, where: "Riker's session, relayed by poe", when: "2026-11-28 19:56", by: "Riker@mbp-1", at: iso(30) }] },
      { ...crit("ac", 3, false, "A second look"), dropped: { at: iso(20), by: "Peach@mbp-1", reason: "Same as AC 1", moved_to: null }, moved_from: null, rulings: [] },
      { ...crit("ac", 4, true, "Seen on a phone", "Q-31"), rulings: [{ act: "check", ref: "Q-31", words: "Yes, it reads well", where: null, when: null, by: "Peach@mbp-1", at: iso(10) }] },
      crit("dod", 1, false, "Landed"),
    ];
    criteria["BOB-60"] = [crit("ac", 1, true, "One"), crit("ac", 2, false, "Two"), { ...crit("ac", 3, false, "Casper accepts the prototype"), casper_gate: true, moved_from: "BOB-121 ac #2", rulings: [] }];
  });

  it("counts live criteria, puts dropped ones last, muted, and links where one moved to and from", async () => {
    await open("#feature/bobnet/BOB-121");
    expect(text(".crits h2")).toBe("Criteria 2 of 3 met");
    expect(texts(".crit-list li")).toEqual([
      "AC 1 The use-case map",
      "AC 4 Seen on a phoneQ-31checked on your words: Q-31 Yes, it reads well · by Peach",
      "DoD 1 Landed",
      `AC 2 Casper accepts the prototypemoved to BOB-60 AC 3moved on your words: ${WORDS} (Riker's session, relayed by poe, 2026-11-28 19:56) · by Riker`,
      "AC 3 A second lookdropped: Same as AC 1",
    ]);
    expect([...view().querySelectorAll(".crit-list li .mark")].map((m) => m.getAttribute("aria-label"))).toEqual(["met", "met", "open", "moved", "dropped"]);
    const dropped = [...view().querySelectorAll(".crit-list li[data-dropped='true']")];
    expect(dropped.map((li) => li.querySelector(".mark")!.getAttribute("aria-label"))).toEqual(["moved", "dropped"]);
    expect(dropped[0]!.querySelector("a")!.getAttribute("href")).toBe("#feature/bobnet/BOB-60");
    await go("#feature/bobnet/BOB-60");
    await settle(400);
    const moved = view().querySelectorAll(".crit-list li")[2]!;
    expect(moved.textContent).toBe("AC 3 Casper accepts the prototypefrom BOB-121 AC 2");
    expect(moved.querySelector(".mark")!.getAttribute("aria-label")).toBe("open");
    expect(moved.querySelector("a")!.getAttribute("href")).toBe("#feature/bobnet/BOB-121");
  });

  it("says when he took the cited answer back, or gave another, and leads to the ask as it is now; the criterion stays ticked (BOB-262)", async () => {
    const at = new Date(2026, 11, 29, 9, 12).toISOString(), again = new Date(2026, 11, 29, 9, 40).toISOString();
    const rule = (ref: string, words: string, answer?: unknown) => ({ act: "check", ref, words, where: null, when: null, by: "Peach@mbp-1", at: iso(10), ...(answer ? { answer } : {}) });
    criteria["BOB-121"] = [rule("Q-43", "A always"), rule("Q-43", "A always", { undone_at: at }), rule("Q-43", "A always", { undone_at: at, again_at: again }), rule("A-7", "done"), rule("A-7", "done", { undone_at: at })]
      .map((x, i) => ({ ...crit("ac", i + 1, true, "One"), rulings: [x] }));
    await open("#feature/bobnet/BOB-121");
    const lines = [...view().querySelectorAll(".crit-list .ruling")];
    expect(lines.map((x) => x.textContent)).toEqual([
      "checked on your words: Q-43 A always · by Peach",
      "checked on your words: Q-43 A always · by Peach · you took this answer back 29 Dec 09:12",
      "checked on your words: Q-43 A always · by Peach · you took this answer back and gave another 29 Dec 09:40",
      "checked on your words: A-7 done · by Peach",
      "checked on your done mark: A-7 · by Peach · you took this answer back 29 Dec 09:12",
    ]);
    expect(lines.map((x) => x.querySelector("a")?.getAttribute("href") ?? null)).toEqual([null, "#needs/Q-43?project=bobnet", "#needs/Q-43?project=bobnet", null, "#needs/A-7?project=bobnet"]);
    expect([...view().querySelectorAll(".crit-list li .mark")].map((m) => m.getAttribute("aria-label"))).toEqual(["met", "met", "met", "met", "met"]);
  });

  it("leaves a dropped one out of what a Done feature closed without", async () => {
    features[2] = { ...features[2]!, status: "Done", done_at: "2026-11-22T12:30:00.000Z" };
    await open("#feature/bobnet/BOB-121");
    expect(texts("details.unticked li")).toEqual(["DoD 1 Landed"]);
  });
});

describe("a session's card (BOB-186 c2, c3)", () => {
  it("has its runs: model, effort, outcome and tokens; a lost one's unknown, weighted with the switch on", async () => {
    await open("#feature/bobnet/BOB-51");
    expect(rows(0)).toEqual([
      ["Luigi luigi", "opus · high", "done", "1.0M"],
      ["Toad toad", "default model", "failed: land refused: CI red", "300k"],
      ["Daisy daisy", "opus · high", "lost: its laptop restarted", "unknown"],
    ]);
    expect(texts(".runs-t thead th", step(0))).toEqual(["Agent", "Model", "Outcome", "Tokens"]);
    localStorage.setItem("bobnet.weigh", "1");
    await open("#feature/bobnet/BOB-51");
    expect(rows(0).map((r) => r[3])).toEqual(["2.0M", "300k", "unknown"]);
    expect(text(".runs-t thead th:last-child", step(0))).toBe("Sonnet-equivalent");
    expect(text(".top .tok", step(0))).toBe("4.0M Sonnet-equivalent tokens");
  });

  it("has a running one's tokens so far, from its laptop, weighed with the read's table", async () => {
    sessions = [session("build", "B", 90, null, [run("w_9", "Luigi", { ended_at: null, outcome: null, tokens: tok(0), weighted: 0, calls: 0, ctx: [] })])];
    world.laptops = [{ laptop: "mbp-1", at: iso(0), snapshot: snapshot([worker({ id: "w_9", session: "BOB-51 build B", tokens: tok(7e5) })]) }];
    await open("#feature/bobnet/BOB-51");
    expect(rows(0)).toEqual([["Luigi luigi", "opus · high", "running", "700k so far"]]);
    localStorage.setItem("bobnet.weigh", "1");
    await open("#feature/bobnet/BOB-51");
    await settle(400);
    expect(rows(0)[0]![3]).toBe("1.4M so far");
  });

  it("a session's row on Progress leads to that session here, though the feature is read after the page is there; not once he taps", async () => {
    const none = { ready: [], sessions_estimate: null, no_criteria: [], triage: { count: 0, oldest: null }, release: null };
    world.reads["project"] = () => ({ project: PROJECTS[0], release: null, done_unclosed: [], waits: [], tracks: [], lands: [], ci: [], usage: {}, more: {}, other_runs: [], backlog: none,
      sessions: sessions.map((x) => ({ session: { feature: "BOB-51", kind: x.kind, label: x.label }, feature_title: "x", started_at: x.started_at, ended_at: x.ended_at, close: null, runs: x.runs })) });
    const get = world.reads["get"]!, at = Element.prototype.getBoundingClientRect, by = window.scrollBy, looked: string[] = [];
    try {
      Element.prototype.getBoundingClientRect = function (this: Element) { looked.push(this.id); return at.call(this); };
      for (const tapped of [false, true]) {
        world.reads["get"] = () => new Promise(() => {}) as never;
        await open("#project/bobnet");
        const row = view().querySelector('.lately > li[data-session="BOB-51 review A"] > a')!;
        row.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
        await settle();
        // One way there, as in a browser: a second change of address would be another page's.
        if (location.hash !== row.getAttribute("href")) await go(row.getAttribute("href")!);
        expect(view().querySelector("#step-review-A")).toBeNull();
        if (tapped) window.dispatchEvent(new Event("pointerdown"));
        looked.length = 0;
        world.reads["get"] = get;
        changed("bobnet");
        await settle(400);
        expect(view().querySelector("#step-review-A")).not.toBeNull();
        expect(looked.includes("step-review-A")).toBe(!tapped);
      }
    } finally { Element.prototype.getBoundingClientRect = at; window.scrollBy = by; }
  });

  // Until BOB-406 Progress listed the runs too, and these four were tested there.
  it("a running run its laptop says nothing of has no report; a worker the board has no run of yet runs too; a quiet laptop is marked on a running run only", async () => {
    const on = { ended_at: null, outcome: null, tokens: tok(0), weighted: 0, calls: 0, ctx: [] };
    sessions = [session("build", "B", 90, null, [run("w_9", "Luigi", on), run("w_gone", "Marvin", { ...on, laptop: "ubu1" }), run("w_u", "Bill", { laptop: "ubu1" })])];
    world.laptops = [{ laptop: "mbp-1", at: iso(0), snapshot: snapshot([worker({ id: "w_9", session: "BOB-51 build B", tokens: tok(7e5) }), worker({ id: "w_new", name: "Calvin", role: "qa", session: "BOB-51 build B", tokens: tok(1e5) })]) }];
    await open("#feature/bobnet/BOB-51");
    const said = (name: string) => rows(0).find((r) => r[0]!.startsWith(name))!;
    expect([said("Marvin").slice(2), said("Calvin")]).toEqual([["running", "no report"], ["Calvin qa", "opus · high", "running", "100k so far"]]);
    world.laptops = [...world.laptops, { laptop: "ubu1", at: iso(14), snapshot: snapshot([worker({ id: "w_gone", name: "Marvin", session: "BOB-51 build B" })]) }];
    await open("#feature/bobnet/BOB-51");
    const who = [...step(0).querySelectorAll(".runs-t .who-at")].map((x) => x.textContent);
    expect([who.find((x) => x!.startsWith("Marvin")), who.find((x) => x!.startsWith("Bill"))]).toEqual(["Marvin@ubu1 · no report 14\u00a0min", "Bill@ubu1"]);
  });

  it("usage couldn't be read: a running run's tokens are raw, and say so, until it is", async () => {
    localStorage.setItem("bobnet.weigh", "1");
    sessions = [session("build", "B", 90, null, [run("w_9", "Luigi", { ended_at: null, outcome: null, tokens: tok(0), weighted: 0, calls: 0, ctx: [] })])];
    world.laptops = [{ laptop: "mbp-1", at: iso(0), snapshot: snapshot([worker({ id: "w_9", session: "BOB-51 build B", tokens: tok(1.4e6) })]) }];
    const was = world.reads["usage"]!;
    world.reads["usage"] = () => refuse("The board's database isn't answering.");
    await open("#feature/bobnet/BOB-51");
    await settle(400);
    expect(rows(0)[0]![3]).toBe("1.4M raw so far");
    world.reads["usage"] = was;
    await open("#feature/bobnet/BOB-51");
    await settle(400);
    expect(rows(0)[0]![3]).toBe("2.8M so far");
  });

  it("links a review's evidence: its findings, and the reports and shots its close names; no other session's", async () => {
    await open("#feature/bobnet/BOB-51");
    expect(link(0, "What it found")).toBeUndefined();
    expect(link(0, "Context")!.textContent).toBe("Context 6 calls");
    await click(link(1, "What it found"));
    const ev = step(1).querySelector(".evidence")!;
    expect(texts("div > b", ev)).toEqual(["Majors", "Sent back", "Reports and shots its close names"]);
    expect(texts("li", ev)).toEqual(["BOB-51.1 The note under the form", "BOB-51.1 The note under the form", "design/BOB-51/review-A.md", "design/BOB-51/shots-review-A/needs-390.png", "notes/z.md"]);
    expect(ev.querySelector("a")!.getAttribute("href")).toBe("https://github.com/example/bobnet/tree/abcdef1234567/design/BOB-51/review-A.md");
    expect(text("p.muted", ev)).toBe("2 minors fixed");
    await click(link(1, "What it found"));
    expect(step(1).querySelector(".evidence")).toBeNull();
  });

  it("is where an old #feature/<ref> link lands, its project found by prefix (c3)", async () => {
    await open("#feature/BOB-51");
    expect(location.hash).toBe("#feature/bobnet/BOB-51");
    expect(text("#feature-head h2")).toBe("A permission shown whole");
    expect(texts("#tabs a", document)).not.toContain("Sessions");
  });
});

describe("its head (BOB-186 c4)", () => {
  it("links to its project's page and its project's features, and the Overview stays lit", async () => {
    await open("#feature/bobnet/BOB-121");
    expect(texts("#feature-head .fh-top > *")).toEqual(["BOB-121 in R2 Edit and audit, BobNet"]);
    expect(text("#feature-head .badge")).toBe("going on now");
    expect(view().querySelector("#feature-head .fh-top a")!.getAttribute("href")).toBe("#project/bobnet/progress");
    expect(view().querySelector("a.back")!.getAttribute("href")).toBe("#project/bobnet/features");
    expect(texts("#tabs [aria-current]", document)).toEqual(["Overview"]);
  });
});

describe("a live run's calls on its card (BOB-186 c5; Toad, review D minor 3)", () => {
  // 1,000 calls from 10k of context up by 10 tokens a call, as an ended run and as a live one reports it.
  const at = (i: number) => 10_000 + 10 * i;
  const whole = Array.from({ length: 1000 }, (_, i) => at(i));
  const even = Array.from({ length: 400 }, (_, i) => at(Math.round((i * 999) / 399)));
  const key = (i: number) => texts(".ctxp .key span", step(i));
  const lineOf = (i: number, k: number) => [...step(i).querySelectorAll(".ctxp svg polyline")][k]!.getAttribute("points")!.split(" ").map((p) => p.split(",").map(Number) as [number, number]);
  const live = async (over: Record<string, unknown>) => {
    sessions = [session("build", "A", 400, 190, [run("w_1", "Luigi", { calls: 1000, ctx: whole })]), session("build", "B", 90, null, [run("w_9", "Luigi", { ended_at: null, outcome: null, tokens: tok(0), weighted: 0, calls: 0, ctx: [] })])];
    world.laptops = [{ laptop: "mbp-1", at: iso(0), snapshot: snapshot([worker({ id: "w_9", session: "BOB-51 build B", calls: 1000, ...over })]) }];
    await open("#feature/bobnet/BOB-51");
    await click(link(1, "Context"));
  };

  it("Whole session sums 1,000 calls of a run whose points are evenly taken, along the ended session's line", async () => {
    await live({ ctx: even, ctx_even: true });
    expect(link(1, "Context")!.textContent).toBe("Context 1,000 calls");
    expect(key(1)).toEqual(["build B so far · 1,000 calls", "build A · 1,000 calls"]);
    const [mine, before] = [lineOf(1, 0), lineOf(1, 1)];
    // The same run live and ended: the same line, to its end (a pixel and a half of 240).
    expect(Math.abs(mine.at(-1)![0] - before.at(-1)![0])).toBeLessThan(1);
    expect(Math.abs(mine.at(-1)![1] - before.at(-1)![1])).toBeLessThan(1.5);
    expect(step(1).querySelector(".ud-approx")).toBeNull();
    // By agent, its line is as long and at the same context.
    await click([...step(1).querySelectorAll(".ctxp .seg button")].find((b) => b.textContent === "Luigi"));
    expect(key(1)[0]).toBe("Luigi, build B · 1,000 calls");
    expect(text(".ctx-agents tbody td[data-label='Calls']", step(1))).toBe("1000");
  });

  it("without the flag its last 400 calls are where they were made, counting for the 1,000, and the panel says it is approximate", async () => {
    await live({ ctx: whole.slice(600) });
    expect(key(1)[0]).toBe("build B so far · 1,000 calls");
    const [mine, before] = [lineOf(1, 0), lineOf(1, 1)];
    expect(Math.abs(mine.at(-1)![0] - before.at(-1)![0])).toBeLessThan(1);
    // It starts at call 601, not at 1.
    expect(mine[0]![0]).toBeGreaterThan(before[0]![0] + 0.5 * (before.at(-1)![0] - before[0]![0]));
    expect(text(".ud-approx", step(1))).toBe("The session's line is approximate while Luigi runs: its laptop's supervisor reports only the last 400 calls.");
    report("mbp-1", snapshot([]));
    await settle();
  });
});

describe("what it says when the board's list isn't fresh (Toad, review E minor 2)", () => {
  it("says no such feature only when the list is read without error; else the error with Retry", async () => {
    const list = world.reads.list!;
    world.reads.list = (op: Op) => (op["of"] === "tasks" ? list(op) : refuse("D1 is down"));
    await open("#feature/bobnet/BOB-121");
    await settle(300);
    expect(view().textContent).not.toContain("No feature");
    expect(text(".banner.down")).toContain("D1 is down");
    world.reads.list = list;
    await click([...view().querySelectorAll(".banner.down button")].find((b) => b.textContent === "Retry"));
    await settle(300);
    expect(text("#feature-head h2")).toBe("Dashboard redesign");
    await go("#feature/bobnet/BOB-999");
    expect(text(".empty-card")).toBe("No feature BOB-999 in BobNet.");
  });

  it("a feature made while another page showed is read, not \"not found\"", async () => {
    await open("#feature/bobnet/BOB-121");
    await go("#overview");
    features.push(feat("BOB-99", "Draft", "Made a moment ago"));
    criteria["BOB-99"] = [];
    changed("bobnet");
    await settle(300);
    const list = world.reads.list!;
    delete (world.reads as Record<string, unknown>).list;
    const before = sent("list").length;
    await go("#feature/bobnet/BOB-99");
    expect(text(".empty-card")).toBe("Reading the board…");
    for (const f of sent("list").slice(before)) reply(f, list);
    world.reads.list = list;
    await settle(300);
    expect(text("#feature-head h2")).toBe("Made a moment ago");
  });
});

describe("its times and who is on it (Daisy, review E minors 1, 5)", () => {
  it("says a session's times on the 24-hour clock", async () => {
    await open("#feature/bobnet/BOB-51");
    const said = `${view().textContent} ${[...view().querySelectorAll<HTMLElement>(".when")].map((x) => x.title).join(" ")}`;
    expect(said).not.toMatch(/\d\d:\d\d\s?[AP]M/);
    expect(said).toMatch(/\d\d:\d\d/);
  });

  it("has no › after the step of an agent on no task", async () => {
    world.laptops = [{ laptop: "mbp-1", at: iso(0), snapshot: snapshot([worker({ id: "w_9", name: "Marvin", project: "bobnet", role: "luigi", session: "BOB-51 build A", task_ref: "BOB-51", task_refs: [] })]) }];
    await open("#feature/bobnet/BOB-51");
    expect(text("#on-now .l-m")).toBe("build A");
  });
});

describe("an item's own words, and a task opened (BOB-340)", () => {
  const TASK = { ...feat("BOB-51.1", "Ready", "The note under the form"), kind: "task", parent: "BOB-51", tasks: null };
  beforeEach(() => {
    const get = world.reads.get!;
    world.reads.get = (op: Op) => {
      if (op["ref"] === "BOB-51.1") return { item: { ...TASK, description: "Put **the note** under the form.", notes: null, plan: null, deps: [], casper_words: null, criteria: [crit("ac", 1, true, "It reads well")], sessions: [] } };
      const r = get(op) as { item?: Record<string, unknown> };
      if (op["ref"] !== "BOB-121") return r;
      return { ...r, item: { ...r.item, description: "Why: <script>alert(1)</script> and [a link](https://example.com/x) and [a file](notes/x.md)", plan: "1. First\n2. Second", notes: null, deps: ["BOB-44", "BOB-7"], casper_words: "Show me the plan" } };
    };
  });

  it("shows the description, plan and Casper's words as Markdown, escaped, after the sessions", async () => {
    await open("#feature/bobnet/BOB-121");
    const card = view().querySelector("#feature-details")!;
    expect(texts("h3", card)).toEqual(["Description", "Your words", "Depends on", "Plan"]);
    expect(card.querySelector("script")).toBeNull();
    expect(card.querySelector(".doc p")!.textContent).toContain("<script>alert(1)</script>");
    const a = card.querySelector(".doc a")!;
    expect([a.getAttribute("href"), a.getAttribute("target"), a.getAttribute("rel")]).toEqual(["https://example.com/x", "_blank", "noopener"]);
    expect(text(".doc .dead", card)).toBe("a file");
    expect(texts(".doc ol li", card)).toEqual(["First", "Second"]);
    expect(text("blockquote.words", card)).toBe("Show me the plan");
    expect(card.compareDocumentPosition(view().querySelector(".steps")!) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
    // Its plan is a fold, shut.
    expect((card.querySelector("details.it-f") as HTMLDetailsElement).open).toBe(false);
  });

  it("links a dep that is a feature on the roadmap, and names one it doesn't know", async () => {
    await open("#feature/bobnet/BOB-121");
    const deps = view().querySelectorAll("#feature-details ul.deps li");
    expect(deps[0]!.querySelector("a")!.getAttribute("href")).toBe("#feature/bobnet/BOB-44");
    expect(deps[0]!.textContent).toBe("BOB-44 One orchestrator across laptops");
    expect(deps[1]!.querySelector("a")).toBeNull();
    expect(deps[1]!.textContent).toBe("BOB-7");
  });

  it("has no details card when the item has none of them", async () => {
    await open("#feature/bobnet/BOB-44");
    expect(view().querySelector("#feature-details")).toBeNull();
  });

  it("opens a task on a tap: its description and criteria, read when it opens; a second tap shuts it", async () => {
    await open("#feature/bobnet/BOB-121");
    const row = () => view().querySelector("#task-BOB-51\\.1")!;
    expect(row().querySelector(".t-more")).toBeNull();
    const before = sent("get").length;
    await click(row().querySelector("button.tt"));
    await settle();
    expect(sent("get").slice(before).map((f) => f.op!["ref"])).toContain("BOB-51.1");
    expect(row().querySelector("button.tt")!.getAttribute("aria-expanded")).toBe("true");
    expect(text(".t-more .doc", row())).toBe("Put the note under the form.");
    expect(text(".t-more .doc strong", row())).toBe("the note");
    expect(texts(".t-more .crit-list li", row())).toEqual(["AC 1 It reads well"]);
    expect(row().querySelector(".t-more .mark")!.getAttribute("aria-label")).toBe("met");
    await click(row());
    expect(row().querySelector(".t-more")).toBeNull();
  });
});

describe("the page in the restyle's layout (BOB-408)", () => {
  const track = (states: Array<[string, string, string]>, plan: unknown = null) => ({ feature: "BOB-121", title: "x", plan, sessions: states.map(([kind, label, state]) => ({ kind, label, state, started_at: iso(200), ended_at: state === "done" ? iso(100) : null })) });
  /** A feature's own read, with more of it. */
  const more = (over: Record<string, unknown>, tasks?: unknown[]) => {
    const get = world.reads.get!, list = world.reads.list!;
    world.reads.get = (op: Op) => { const r = get(op) as { item?: Record<string, unknown> }; return op["session"] ? r : { ...r, item: { ...r.item, ...over } }; };
    if (tasks) world.reads.list = (op: Op) => (op["of"] === "tasks" ? { items: tasks, total: tasks.length, cursor: null } : list(op));
  };
  const task = (n: number, status: string) => ({ ...feat(`BOB-51.${n}`, status, `Task ${n}`), kind: "task", parent: "BOB-51", tasks: null });
  const consult = (id: string) => run(id, "Riker", { outcome: "stopped", outcome_reason: "consult answered", tokens: tok(15_000), weighted: 15_000 });
  const ran = (i: number) => step(i).querySelector("details.ran") as HTMLDetailsElement;

  it("folds a session's consults to one line at the end of Who ran (BOB-200 c1)", async () => {
    sessions[0]!.runs = [...(sessions[0]!.runs as unknown[]), consult("w_c1"), consult("w_c2")];
    await open("#feature/bobnet/BOB-51");
    expect([ran(0).open, text(":scope > summary", ran(0))]).toEqual([false, "Who ran 3"]);
    const fold = ran(0).querySelector("details.consults") as HTMLDetailsElement;
    expect([fold.open, text("summary", fold)]).toEqual([false, "2 consults · 30k"]);
    expect(ran(0).lastElementChild).toBe(fold);
    expect([...ran(0).querySelectorAll(":scope > .runs-t tbody tr")].map((x) => x.getAttribute("data-run"))).toEqual(["w_1", "w_2", "w_3"]);
    expect([...fold.querySelectorAll("tbody tr")].map((tr) => tr.children[2]!.textContent)).toEqual(["stopped: consult answered", "stopped: consult answered"]);
  });

  it("shows ten of 72 runs, then all; a fold and that stay open over a redraw and a reload", async () => {
    sessions[0]!.runs = Array.from({ length: 72 }, (_, i) => run(`w_n${i}`, "Luigi"));
    await open("#feature/bobnet/BOB-51");
    expect(text(":scope > summary", ran(0))).toBe("Who ran 72");
    expect(rows(0)).toHaveLength(10);
    ran(0).open = true;
    ran(0).dispatchEvent(new Event("toggle"));
    await click([...ran(0).querySelectorAll("button")].find((b) => b.textContent === "Show all 72"));
    expect([rows(0).length, ran(0).open]).toEqual([72, true]);
    await click(link(1, "What it found"));
    await open("#feature/bobnet/BOB-51");
    expect([rows(0).length, ran(0).open, ran(1).open]).toEqual([72, true, false]);
    expect(link(1, "What it found")!.getAttribute("aria-expanded")).toBe("true");
    expect(step(1).querySelector(".evidence")).not.toBeNull();
  });

  it("says a session closed its tasks only when every one was left Done; says no count of what a session going on found", async () => {
    more({}, [task(1, "Done"), task(2, "Ready"), task(3, "Ready")]);
    sessions[0]!.tasks_moved = [{ task: "BOB-51.1", status: "Done" }, { task: "BOB-51.2", status: "In Review" }] as never;
    sessions[1]!.tasks_moved = [{ task: "BOB-51.1", status: "Done" }] as never;
    sessions.push(session("review", "B", 50, null, []));
    await open("#feature/bobnet/BOB-51");
    expect([0, 1].map((i) => text("details.moved > summary", step(i)))).toEqual(["Tasks moved 2", "Tasks closed 1"]);
    expect(texts(".tasks > li", view().querySelector("#all-tasks")!).filter((x) => x!.includes("in no session yet"))).toHaveLength(1);
    expect(step(2).querySelector(".outcome")).toBeNull();
    expect(step(2).textContent).not.toMatch(/blocker|major|tokens/);
    // Its close says so, or nobody does.
    sessions[1]!.close = close() as never;
    await open("#feature/bobnet/BOB-51");
    expect(texts(".outcome > *", step(1))).toEqual(["needed nothing", "no blocker, no major", "closed 1 task"]);
    expect(step(0).querySelector(".outcome")!.textContent).not.toMatch(/blocker|major/);
  });

  it("never says 0 for tokens that aren't known, nor 0 of 0", async () => {
    sessions = [session("build", "A", 400, 190, [run("w_1", "Luigi", { outcome: "lost", tokens: tok(0), weighted: 0 })], { tokens: tok(0), weighted: 0 })];
    features[2] = { ...features[2]!, own: { checked: 0, total: 0 }, tasks: { done: 0, total: 0 } };
    criteria["BOB-121"] = [];
    await open("#feature/bobnet/BOB-121");
    expect(texts(".h-f li")).toEqual(["1session, tokens unknown"]);
    expect(text(".top .tok", step(0))).toBe("tokens unknown");
    expect(texts(".ft-s .empty-card > b")).toContain("No criteria yet");
  });

  it("draws its sessions from its track with the Overview's sentence; a stop leads to its session, open, and again after a redraw until he taps", async () => {
    more({ track: track([["build", "A", "done"], ["review", "A", "current"], ["build", "B", "planned"]], { final: false, by: "Mario@mbp-1", at: iso(9) }) });
    await open("#feature/bobnet/BOB-121");
    expect([...view().querySelectorAll<HTMLElement>(".ft-w .ss > li")].map((x) => x.dataset["st"])).toEqual(["done", "now", "plan", "grow"]);
    expect(text(".ft-w .of-s")).toBe("Now review A, then 1 more planned. More may be added.");
    const stops = [...view().querySelectorAll<HTMLElement>(".ft-w .ss a")];
    expect(stops.map((a) => a.getAttribute("href"))).toEqual(["#feature/bobnet/BOB-121", "#feature/bobnet/BOB-121"]);
    const at = Element.prototype.getBoundingClientRect, looked: string[] = [];
    const redraw = async () => { looked.length = 0; changed("bobnet"); await settle(400); return looked.includes("step-build-A"); };
    try {
      Element.prototype.getBoundingClientRect = function (this: Element) { looked.push(this.id); return at.call(this); };
      expect(ran(0).open).toBe(false);
      await click(stops[0]);
      expect(looked).toContain("step-build-A");
      expect([ran(0).open, ran(1).open, location.hash]).toEqual([true, false, "#feature/bobnet/BOB-121"]);
      expect(await redraw()).toBe(true);
      window.dispatchEvent(new Event("pointerdown"));
      expect(await redraw()).toBe(false);
      expect(ran(0).open).toBe(true);
    } finally { Element.prototype.getBoundingClientRect = at; }
  });

  // The lead's plan says what is next, in both places; without a plan, or past the end of one that may grow, the usual order (BOB-414, M1).
  it.each([
    ["its first planned session", true, false, "review B"], ["the PO's acceptance after the last of a final plan", false, true, "PoBOB's acceptance"],
    ["the usual order past the end of a plan that may grow", false, false, "a review session"], ["the usual order without a plan, one planned or not", true, null, "a review session"],
  ])("Next says %s", async (_, planned, final, said) => {
    sessions = [session("design", "spec", 600, 500, []), session("build", "A", 400, null, [], { ended_at: null, close: null })];
    more({ track: track([["design", "spec", "done"], ["build", "A", "current"], ...(planned ? [["review", "B", "planned"] as [string, string, string]] : [])], final === null ? null : { final, by: "Mario@mbp-1", at: iso(9) }) });
    await open("#feature/bobnet/BOB-121");
    expect([text(".next-banner"), text("#next")]).toEqual([expect.stringMatching(new RegExp(`^Next ?${said}, once build A closes`)), expect.stringContaining(said)]);
    for (const at of [".next-banner", "#next"]) for (const other of ["review B", "PoBOB's acceptance", "a review session"].filter((x) => x !== said)) expect(text(at)).not.toContain(other);
  });

  it("a done one: every session ticked, nothing after, only when it was done; one not started: where it stands; an older broker's: the figures alone", async () => {
    more({ track: track([["build", "A", "done"], ["review", "A", "done"], ["build", "B", "planned"]], { final: false, by: "Mario@mbp-1", at: iso(9) }) });
    await open("#feature/bobnet/BOB-51");
    expect([...view().querySelectorAll<HTMLElement>(".ft-w .ss > li")].map((x) => x.dataset["st"])).toEqual(["done", "done"]);
    expect([view().querySelector(".ft-w .of-s"), text(".ft-w .stands")]).toEqual([null, "done 22 Nov"]);
    features.push(feat("BOB-70", "Draft", "Not begun", { own: { checked: 0, total: 5 }, tasks: { done: 0, total: 0 } }));
    criteria["BOB-70"] = Array.from({ length: 5 }, (_, i) => crit("ac", i + 1, false, `C${i}`));
    sessions = [];
    more({ track: track([]), sessions: [] });
    await open("#feature/bobnet/BOB-70");
    expect([view().querySelector(".ft-w .ss"), text(".ft-w .stands"), text("#feature-head .badge")]).toEqual([null, "draft · 5 criteria written", "draft"]);
    expect(texts(".h-f li")).toEqual(["0 of 5criteria met", "0sessions"]);
    more({ track: undefined });
    await open("#feature/bobnet/BOB-121");
    expect([view().querySelector(".ft-w .ss"), view().querySelector(".ft-w .stands"), texts(".h-f li").length]).toEqual([null, null, 3]);
  });

  it("in progress with no session open says nobody is on it", async () => {
    features[2] = { ...features[2]!, status: "In Progress", open_since: null };
    await open("#feature/bobnet/BOB-121");
    expect(text("#feature-head .badge")).toBe("in progress, nobody on it now");
  });

  it("an open session with nobody on it is going on now, and says that nobody is, but not while a laptop is quiet or the page is cut off (BOB-413, 1)", async () => {
    sessions.push(session("build", "B", 90, null, [run("w_9", "Luigi", { ended_at: iso(80) })], { tasks_moved: [{ task: "BOB-51.1", status: "In Progress" }] }));
    const on = { laptop: "mbp-1", at: iso(0), snapshot: snapshot([]) }, head = () => texts(".top :is(.badge, .when)", step(2));
    world.laptops = [on];
    await open("#feature/bobnet/BOB-51");
    expect(head()).toEqual(["going on now", "open for 1 h 30 min", "nobody on it now"]);
    expect(step(2).getAttribute("data-state")).toBe("waiting");
    // Both of its folds are shut, as nobody is on it.
    expect([ran(2).open, (step(2).querySelector("details.moved") as HTMLDetailsElement).open]).toEqual([false, false]);
    expect(step(0).textContent).not.toContain("nobody on it");
    world.laptops = [on, { laptop: "mini-1", at: iso(38), snapshot: snapshot([]) }];
    await open("#feature/bobnet/BOB-51");
    expect(head()).toEqual(["going on now", "open for 1 h 30 min"]);
    world.laptops = [on];
    await open("#feature/bobnet/BOB-51");
    document.getElementById("conn")!.dataset["state"] = "down";
    await go("#overview");
    await go("#feature/bobnet/BOB-51");
    expect(head()).toEqual(["going on now", "open for 1 h 30 min"]);
  });

  it("a session somebody is on names them in its card, with its tasks open and who ran shut; one come to by its stop has both open (BOB-413, 2)", async () => {
    features[0] = feat("BOB-51", "In Progress", "A permission shown whole", { open_since: iso(90) });
    sessions.push(session("build", "B", 90, null, [run("w_9", "Luigi", { ended_at: null, outcome: null })], { tasks_moved: [{ task: "BOB-51.1", status: "In Progress" }] }));
    world.laptops = [{ laptop: "mbp-1", at: iso(0), snapshot: snapshot([worker({ id: "w_9", name: "Luigi", session: "BOB-51 build B" })]) }];
    more({ track: track([["build", "A", "done"], ["review", "A", "done"], ["build", "B", "current"]]) });
    await open("#feature/bobnet/BOB-51");
    const moved = () => step(2).querySelector("details.moved") as HTMLDetailsElement;
    expect(text(".s-agents .l-who", step(2))).toContain("Luigi");
    expect([ran(2).open, moved().open]).toEqual([false, true]);
    expect(step(2).textContent).not.toContain("nobody on it");
    await click(view().querySelectorAll(".ft-w .ss a")[2]!);
    expect([ran(2).open, moved().open]).toEqual([true, true]);
  });

  it("Who ran begins with when the session was, as a phone shows no title; an open one since when (BOB-413, 7)", async () => {
    sessions.push(session("build", "B", 90, null, [run("w_9", "Luigi")]));
    await open("#feature/bobnet/BOB-51");
    expect(text("summary + *", ran(0))).toMatch(/^\d+ \w{3} \d\d:\d\d to (\d+ \w{3} )?\d\d:\d\d, 4 h$/);
    expect(text("summary + *", ran(2))).toMatch(/^since \d+ \w{3} \d\d:\d\d$/);
  });

  it("lists eleven tasks whole; of twelve the done ones are in a fold; all done is good news", async () => {
    const eleven = Array.from({ length: 11 }, (_, i) => task(i + 1, i < 9 ? "Done" : "Ready"));
    more({}, eleven);
    await open("#feature/bobnet/BOB-51");
    expect([view().querySelectorAll("#all-tasks > .tasks > li").length, view().querySelector("#all-tasks details")]).toEqual([11, null]);
    more({}, [...eleven, task(12, "Done")]);
    await open("#feature/bobnet/BOB-51");
    const fold = () => view().querySelector("#all-tasks > details") as HTMLDetailsElement;
    expect([view().querySelectorAll("#all-tasks > .tasks > li").length, fold().open, text("summary", fold())]).toEqual([2, false, "10 done"]);
    more({}, Array.from({ length: 12 }, (_, i) => task(i + 1, "Done")));
    await open("#feature/bobnet/BOB-51");
    expect(text("#all-tasks > [data-said=done]")).toBe("All 12 are done.");
  });

  it("each of two asks on it is counted, and Answer leads to the one shown", async () => {
    const ask = (ref: string, ago: number) => ({ project: "bobnet", kind: "question", ref, feature: "BOB-121", text: `Which, ${ref}?`, recommended: null, context: null, holds: { items: ["BOB-121"], sessions: [], releases: [] }, waiting_sessions: [], needed_before: null, asked_by: "Toad@mbp-1", since: iso(ago), blocking: true, urgent: false, edits: [] });
    world.reads["waits"] = () => ({ waits: [ask("Q-7", 90), ask("Q-8", 20)], answered: [] });
    await open("#feature/bobnet/BOB-121");
    const card = view().querySelector(".next-banner.you")!;
    expect([text("b", card), texts(":scope > span", card), card.getAttribute("href")]).toEqual(["Waits on you", ["Q-7 · Which, Q-7?", "and 1 more waiting on you for this feature", "Answer"], "#needs/Q-7"]);
    expect(text("#feature-head .badge")).toBe("waits on you");
  });

  it("draws what is read while its sessions are still read: no count of them, none said to be in no session", async () => {
    const get = world.reads.get!;
    delete (world.reads as Record<string, unknown>).get;
    await open("#feature/bobnet/BOB-121");
    for (const f of sent("get")) reply(f, get);
    await settle(400);
    expect(text(".crits h2")).toBe("Criteria 1 of 3 met");
    expect(texts(".h-f li")).toEqual(["1 of 3criteria met", "9 of 14tasks done", "–sessions"]);
    expect(text(".chain")).toBe("SessionsReading its sessions…");
    expect(view().querySelector(".no-s")).toBeNull();
    expect(view().querySelector(".next-banner")).toBeNull();
  });

  it("read once and failed again keeps what was read, once said from when; never read is one card with Retry", async () => {
    await open("#feature/bobnet/BOB-121");
    const get = world.reads.get!;
    world.reads.get = () => refuse("D1 is down");
    changed("bobnet");
    await settle(400);
    expect(texts(".banner.down > b")).toEqual(["The board couldn't be read again"]);
    expect(text(".banner.down")).toMatch(/What is shown is from \d\d:\d\d\. D1 is down/);
    expect(view().querySelectorAll(".steps > li.step:not(.next)")).toHaveLength(2);
    await open("#feature/bobnet/BOB-121");
    expect(text(".banner.down > b")).toBe("BOB-121 couldn't be read");
    expect([text("#feature-head h2"), view().querySelector(".two")]).toEqual(["Dashboard redesign", null]);
    world.reads.get = get;
    await click(view().querySelector(".banner.down button"));
    await settle(400);
    expect(view().querySelectorAll(".steps > li.step:not(.next)")).toHaveLength(2);
  });

  it("a met criterion can be opened whole and stays so; an open one is never cut", async () => {
    await open("#feature/bobnet/BOB-51");
    const li = (n: number) => view().querySelectorAll(".crit-list li")[n]!;
    expect([0, 1, 2].map((n) => li(n).classList.contains("cut"))).toEqual([false, true, false]);
    expect(text(".cr-ev", li(1))).toBe("a test");
    await click(li(1).querySelector(".cr-more"));
    expect([li(1).classList.contains("cut"), li(1).querySelector(".cr-more")!.getAttribute("aria-expanded")]).toEqual([false, "true"]);
    await open("#feature/bobnet/BOB-51");
    expect(li(1).classList.contains("cut")).toBe(false);
  });
});

describe("a feature no session has run on (BOB-409, 21)", () => {
  it("says so in Sessions, and what comes next once, above", async () => {
    features = features.map((f) => (f.ref === "BOB-44" ? { ...f, status: "Ready", done_at: null } : f));
    await open("#feature/bobnet/BOB-44");
    expect([text(".chain .empty-card b"), view().querySelector("#next"), texts(".next-banner")]).toEqual(["No session has run on this yet", null, [expect.stringContaining("Next")]]);
  });
});
