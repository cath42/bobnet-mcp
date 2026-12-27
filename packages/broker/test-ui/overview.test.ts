import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { $, changed, click, FakeSocket, go, iso, open, project, refuse, report, sent, settle, snapshot, text, texts, tok, view, worker, world, type Op } from "./page.ts";
import { weekOf } from "../public/overview.js";

// The Overview, Casper's start page (BOB-374; design/BOB-359/spec.md and design/BOB-363/spec.md, "What the Overview takes
// from Status"), on a fake broker. The clock is held (BOB-381): a Thursday, 11:00 here.

const NOW = new Date(2026, 11, 24, 11, 0).getTime(), H = 60, D = 24 * H;
const BOBNET = project("bobnet", "BobNet", "BOB"), HELIX = project("helix", "Helix", "HLX"), SHED = project("shed", "Toolshed", "TSH");
const PROJECTS = [BOBNET, HELIX, SHED];
const ss = (feature: string, kind: string, label: string) => ({ feature, kind, label });
const ciRun = (name: string, status: string) => ({ name, runs: [{ name, branch: "main", status, sha: "4be01c77aa", url: "https://ci.example/1", started_at: iso(9), ended_at: iso(5), agent: null }] });
const row = (p: unknown, over: Record<string, unknown> = {}) => ({ project: p, release: null, release_number: null, done_unclosed: [], open: [], tracks: [], next_ready: null, waits_on_you: null, backlog: { items: 13, bugs: 1, oldest: iso(8 * D) }, no_release: null, ci: [], ...over });
const wait = (ref: string, over: Record<string, unknown> = {}) => ({ project: "helix", ref, kind: "question", text: `${ref} text`, feature: null, since: iso(60), blocking: false, urgent: false, holds: { sessions: [], items: [], releases: [] }, waiting_sessions: [], asked_by: "Bill@mbp-1", recommended: null, context: null, needed_before: null, edits: [], ...over });
type Stuck = Record<"runs" | "ci" | "idle_sessions" | "idle_features" | "answered_holding" | "settled", unknown[]>;
const status = (key: string, stuck: Partial<Stuck> = {}, done: Record<string, unknown[]> = {}, more: Record<string, number> = {}) => ({
  project: key, name: key, note: null, waits: [], recurring: null, done: { counts: {}, features: [], sessions: [], releases: [], ...done },
  stuck: { runs: [], ci: [], idle_sessions: [], idle_features: [], answered_holding: [], settled: [], ...stuck }, backlog: {}, usage: {}, more,
});
const ci = (name: string, min: number, over: Record<string, unknown> = {}) => ({ source: "github-actions", name, branch: "main", sha: null, url: null, worker: null, session: null, ended_at: iso(min), ...over });
/** A reading `elapsed` hours into its week, read `ago` minutes back. */
const weekly = (used: number, elapsed: number, ago = 4) => ({ used, read_at: iso(ago), resets_at: new Date(Date.now() - ago * 60_000 + (168 - elapsed) * 3_600_000).toISOString() });
const laptop = (name: string, over: Record<string, unknown> = {}, workers: unknown[] = [], at = 0) => ({ laptop: name, at: iso(at), snapshot: snapshot(workers, over) });

let waits: unknown[], rows: unknown[], stuck: unknown[];
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  localStorage.clear();
  sessionStorage.clear();
  world.boards = [];
  world.laptops = [laptop("mbp-1")];
  waits = [];
  rows = PROJECTS.map((p) => row(p));
  stuck = PROJECTS.map((p) => status(p.key));
  world.reads = {
    projects: () => ({ projects: PROJECTS }), overview: () => ({ projects: rows }), waits: () => ({ waits, answered: [] }),
    status: (op: Op) => ({ at: iso(0), since: op["since"], projects: stuck }),
    list: () => ({ items: [], releases: [], total: 0, cursor: null }), project: () => refuse("unread"), usage: () => refuse("unread"),
  };
});
afterEach(() => { vi.useRealTimers(); });

const parts = () => [...view().querySelector(".ov")!.children].map((x) => x.className.split(" ")[0]);
const done = () => [...view().querySelectorAll("#done a")].map((a) => [text(".nd-t", a), text(".nd-m", a), text(".nd-age", a), a.getAttribute("href")]);

describe("the week (BOB-374 c1; AC 1, 6, 17)", () => {
  const says = async (...laptops: unknown[]) => {
    world.laptops = laptops as typeof world.laptops;
    await open("#overview");
    return text(".wk");
  };

  it("running hot: the verdict, when it runs out, % used, % of the week gone and the reading's age, a tap to Usage", async () => {
    // Read 122 h 40 min in, at 84%: it lands at 115%, out after 146 h.
    expect(await says(laptop("mbp-1", { weekly: weekly(0.84, 122.667) }))).toBe("This week Running hot runs out about Fri 10:20, 22 h before the reset 84% used 73% of the week gone read 4 min ago");
    const wk = view().querySelector<HTMLElement>(".wk")!;
    expect([wk.tagName, wk.getAttribute("href"), wk.dataset["tone"]]).toEqual(["A", "#usage", "warn"]);
    // Amber is only what is used past the mark.
    expect([...wk.querySelectorAll(".wk-bar > *")].map((x) => [x.className, x.getAttribute("style")])).toEqual([["", "width: 73.1%;"], ["past", "left: 73.1%; width: 10.9%;"], ["", "left: 73.1%;"]]);
    expect(wk.textContent).not.toMatch(/5.?h(our)?\b|\$/i);
  });

  it("draws its bar through the element's own style: the page's content policy refuses a style attribute, and the bar would be empty", async () => {
    const set = vi.spyOn(CSSStyleDeclaration.prototype, "cssText", "set");
    await says(laptop("mbp-1", { weekly: weekly(0.84, 122.667) }));
    expect(set.mock.calls.map(([v]) => v)).toEqual(expect.arrayContaining(["width:73.1%", "left:73.1%;width:10.9%"]));
    set.mockRestore();
  });

  it("on pace: where it lands and when the reset is", async () => {
    expect(await says(laptop("mbp-1", { weekly: weekly(0.62, 122.667) }))).toMatch(/^This week On pace lands near 85% at the reset, Sat 08:16 62% used 73% of the week gone/);
    expect(view().querySelector(".wk-bar .past")).toBeNull();
  });

  it("used up: until the reset, the figure as read past 100%, the bar at its end", async () => {
    expect(await says(laptop("mbp-1", { weekly: weekly(1.04, 122.667) }))).toMatch(/^This week Used up until Sat 08:16 104% used 73% of the week gone read 4 min ago$/);
    expect(view().querySelector(".wk-bar .past")!.getAttribute("style")).toBe("left: 73.1%; width: 26.9%;");
  });

  it("in the week's first 12 hours: both percentages and no forecast, in no colour", async () => {
    expect(await says(laptop("mbp-1", { weekly: weekly(0.06, 7) }))).toBe("This week Too early to say a forecast comes after the week’s first 12 hours 6% used 4% of the week gone read 4 min ago");
    expect([view().querySelector<HTMLElement>(".wk")!.dataset["tone"], view().querySelector(".wk-bar .past")]).toEqual(["", null]);
    expect(await says(laptop("mbp-1", { weekly: weekly(0.06, 12) }))).toMatch(/^This week On pace/);
  });

  it("no reading yet: none taken, none since the reset, or an older supervisor's; words only, still to Usage", async () => {
    const none = "This week No reading yet it comes with the next run on a laptop";
    expect(await says(laptop("mbp-1", { weekly: null }))).toBe(none);
    expect(await says(laptop("mbp-1"))).toBe(none);
    expect(await says(laptop("mbp-1", { weekly: { used: 0.9, read_at: iso(D), resets_at: iso(1) } }))).toBe(none);
    expect([view().querySelector(".wk-bar"), view().querySelector(".wk")!.getAttribute("href")]).toEqual([null, "#usage"]);
  });

  it("one laptop on the new supervisor and one without the fields: the reading there is; of two, the one read last, a quiet laptop's too", async () => {
    expect(await says(laptop("mbp-1"), laptop("ubu1", { weekly: weekly(0.62, 122.667) }))).toMatch(/On pace.*62% used/);
    expect(await says(laptop("mbp-1", { weekly: weekly(0.5, 100, 90) }), laptop("ubu1", { weekly: weekly(0.62, 122.667, 12) }, [], 12))).toMatch(/62% used.*read 12 min ago$/);
  });

  it("before the laptops are read, it is reading, never none", async () => {
    await open("#overview");
    const app = await import("../public/app.js") as unknown as { state: { refreshed: number | null; laptops: Map<string, unknown> } };
    app.state.refreshed = null;
    app.state.laptops.clear();
    await go("#overview");
    expect(text(".wk")).toBe("This week Reading…");
    expect([text(".ov-agents h2"), text(".ov-agents .box")]).toEqual(["Agents running", "Reading who runs…"]);
  });

  it("the forecast goes by when it was read, and never says it runs out before now", () => {
    const read = NOW - 20 * 60_000, start = read - 50 * 3_600_000, reading = { used: 0.999, read_at: new Date(read).toISOString(), resets_at: new Date(start + 168 * 3_600_000).toISOString() };
    expect(weekOf([reading], NOW)).toMatchObject({ state: "hot", old: false, out: NOW });
    expect(weekOf([undefined, null], NOW)).toBeNull();
  });

  describe("an old reading (BOB-422)", () => {
    const wk = () => view().querySelector<HTMLElement>(".wk")!;
    /** The bar's parts as they are given to the browser: the simulated one doesn't know min(). */
    const bar = async (...laptops: unknown[]) => {
      const set = vi.spyOn(CSSStyleDeclaration.prototype, "cssText", "set");
      await says(...laptops);
      const all = set.mock.calls.map(([v]) => v), kinds = [...view().querySelectorAll(".wk-bar > *")].map((x) => x.className || x.tagName.toLowerCase());
      set.mockRestore();
      return kinds.map((k, n) => `${k} ${all[all.length - kinds.length + n]}`);
    };

    it("is old after 30 minutes, not at 30: at least so much, from when, no verdict, no forecast, no age or figure beside it", async () => {
      expect(weekOf([weekly(0.15, 41, 30)], NOW)).toMatchObject({ state: "pace", old: false });
      expect(weekOf([weekly(0.15, 41, 30.1)], NOW)).toMatchObject({ state: "old", old: true });
      expect(await says(laptop("ubu1", { weekly: weekly(0.15, 41, 9 * H) }))).toBe("This week At least 15% used read 9 h ago, it may be higher now 30% of the week gone");
      expect([wk().dataset["state"], wk().dataset["tone"], "old" in wk().dataset, view().querySelector(".wk-age")]).toEqual(["old", "", false, null]);
      // Rounded as a fresh one is: 0.29 × 100 is 28.99….
      expect(await says(laptop("ubu1", { weekly: weekly(0.29, 60, 9 * H) }))).toMatch(/^This week At least 29% used/);
      expect(await says(laptop("ubu1", { weekly: weekly(0.004, 41, 9 * H) }))).toBe("This week Not known now under 1% used when last read, 9 h ago 30% of the week gone");
      expect(wk().dataset["state"]).toBe("old");
    });

    it("is hot when even that is over how much of the week is gone now, from its 12 hours on: no time it runs out", async () => {
      expect(await says(laptop("ubu1", { weekly: weekly(0.65, 58, 9 * H) }))).toBe("This week Running hot at least 65% used, read 9 h ago: runs out before the reset 40% of the week gone");
      expect([wk().dataset["state"], wk().dataset["tone"], wk().dataset["old"], view().querySelector(".wk-age")]).toEqual(["hot", "warn", "", null]);
      // 20% was hot when it was read, 30 hours in, and isn't 9 hours later; in the first 12 hours nothing is said of it.
      const at = (used: number, elapsed: number, ago: number) => weekOf([weekly(used, elapsed, ago)], NOW)!.state;
      expect([at(0.2, 30, 9 * H), at(0.2, 8, 3 * H), at(0.2, 10, 3 * H)]).toEqual(["old", "old", "hot"]);
    });

    it("used up stays used up, with its age", async () => {
      expect(await says(laptop("ubu1", { weekly: weekly(1, 122.667, 9 * H) }))).toMatch(/^This week Used up until .* 100% used 78% of the week gone read 9 h ago$/);
      expect([wk().dataset["old"], view().querySelector(".wk-bar .fade")]).toEqual([undefined, null]);
    });

    it("the bar's end fades from the figure, under the mark", async () => {
      expect(await bar(laptop("ubu1", { weekly: weekly(0.15, 41, 9 * H) }))).toEqual(["i width:15.0%", "fade left:15.0%;width:min(24px, 100% - 15.0%)", "u left:29.8%"]);
      expect(await bar(laptop("ubu1", { weekly: weekly(0.65, 58, 9 * H) }))).toEqual(["i width:39.9%", "past left:39.9%;width:25.1%", "fade left:65.0%;width:min(24px, 100% - 65.0%)", "u left:39.9%"]);
      // At 0% it is all there is, and has the bar's round end.
      expect(await bar(laptop("ubu1", { weekly: weekly(0.004, 41, 9 * H) }))).toEqual(["i width:0.0%", "fade first left:0.0%;width:min(24px, 100% - 0.0%)", "u left:29.8%"]);
      // Without a verdict it is one colour past the mark too.
      expect(await bar(laptop("ubu1", { weekly: weekly(0.2, 8, 3 * H) }))).toEqual(["i width:20.0%", "fade left:20.0%;width:min(24px, 100% - 20.0%)", "u left:6.5%"]);
    });

    it.each(["#overview", "#usage"])("turns old on an open page by the broker's clock, with nothing new come: %s", async (hash) => {
      const real = world.dashboard;
      // This device is an hour ahead: by its own clock the reading is old at once.
      vi.setSystemTime(NOW + H * 60_000);
      world.dashboard = () => ({ ...real(), now: new Date(Date.now() - H * 60_000).toISOString() });
      try {
        world.laptops = [laptop("ubu1", { weekly: weekly(0.62, 121.667, H + 29) }, [], H)] as typeof world.laptops;
        await open(hash);
        expect(text(".wk")).toMatch(/On pace.*read 29 min ago$/);
        const came = FakeSocket.last.sent.filter((f) => f.t === "dashboard").length;
        vi.setSystemTime(NOW + (H + 2) * 60_000);
        await settle(1600);
        expect(text(".wk")).toMatch(/^This week At least 62% used read 31 min ago, it may be higher now/);
        expect(FakeSocket.last.sent.filter((f) => f.t === "dashboard")).toHaveLength(came);
      } finally { world.dashboard = real; }
    }, 10_000);

    it("says which laptop doesn't send it: one that reports, has agents running and has no reading in its report at all", async () => {
      const old = laptop("ubu1", { weekly: weekly(0.15, 41, 9 * H) }), busy = () => [worker({ id: "w_9", name: "Ada" })];
      expect(await says(old, laptop("mbp-1", {}, busy()))).toBe("This week At least 15% used read 9 h ago, it may be higher now. mbp-1 doesn’t send its reading yet: older release 30% of the week gone");
      expect(await says(laptop("ubu1", { weekly: weekly(0.65, 58, 9 * H) }), laptop("mbp-1", {}, busy()), laptop("mini-1", {}, busy()))).toBe("This week Running hot at least 65% used, read 9 h ago: runs out before the reset. mbp-1 and mini-1 don’t send their readings yet: older release 40% of the week gone");
      // None that runs nobody, is quiet, or sends that it has none.
      expect(await says(old, laptop("mbp-1"), laptop("mini-1", {}, busy(), 38), laptop("mbp-2", { weekly: null }, busy()))).not.toContain("older release");
      // With no reading, in place of when it comes; with a fresh one, or used up, nothing.
      expect(await says(laptop("ubu1", { weekly: null }), laptop("mbp-1", {}, busy()))).toBe("This week No reading yet mbp-1 doesn’t send its reading yet: older release");
      expect(await says(laptop("ubu1", { weekly: weekly(0.62, 122.667) }), laptop("mbp-1", {}, busy()))).not.toContain("older release");
      expect(await says(laptop("ubu1", { weekly: weekly(1, 122.667, 9 * H) }), laptop("mbp-1", {}, busy()))).not.toContain("older release");
      // Cut off, no laptop is to blame.
      await says(old, laptop("mbp-1", {}, busy()));
      $("conn").dataset["state"] = "down";
      await go("#overview");
      expect(text(".wk")).toBe("This week At least 15% used read 9 h ago, it may be higher now 30% of the week gone");
    }, 15_000);

    it("says the same on Usage", async () => {
      world.laptops = [laptop("ubu1", { weekly: weekly(0.15, 41, 9 * H) }), laptop("mbp-1", {}, [worker({ id: "w_9", name: "Ada" })])] as typeof world.laptops;
      await open("#usage");
      expect([wk().tagName, wk().dataset["state"], text(".wk")]).toEqual(["DIV", "old", "This week At least 15% used read 9 h ago, it may be higher now. mbp-1 doesn’t send its reading yet: older release 30% of the week gone"]);
    });
  });

  it("stands on top of Usage, where it leads nowhere, whatever Usage's own read says", async () => {
    world.laptops = [laptop("mbp-1", { weekly: weekly(0.62, 122.667) })];
    await open("#usage");
    expect(view().firstElementChild!.classList.contains("band")).toBe(true);
    const wk = view().querySelector(".band > .wk")!;
    expect([wk.tagName, wk.className, wk.hasAttribute("href"), text(".wk-say", wk)]).toEqual(["DIV", "wk", false, "This week On pace lands near 85% at the reset, Sat 08:16"]);
    // One week on the page: no card of it under the band too.
    expect(view().querySelectorAll(".wk")).toHaveLength(1);
  });
});

describe("what needs him, on its project's card (BOB-438; BOB-374 c2; AC 2)", () => {
  const howard = worker({ id: "w_h", name: "Howard", project: "helix", state: "waiting-approval", session: "HLX-57 build C" });
  const perm = { id: "r_1", worker_id: "w_h", name: "Howard", kind: "approval", tool: "Bash", tier: "human", created_at: iso(6, NOW), preview: "git push", ask: { text: "git push", cut: false, questions: [] } };
  const card = (key: string) => view().querySelector<HTMLElement>(`.pj[data-project="${key}"]`)!;
  const asks = (key = "helix") => [...card(key).querySelectorAll<HTMLElement>(".pj-asks li")].map((li) => [li.dataset["ref"], li.dataset["tier"]]);
  const foot = (key = "helix") => text(".pj-asks .ov-foot", card(key));
  const held = (ref: string, over: Record<string, unknown> = {}) => wait(ref, { blocking: true, ...over });

  it("each project has its own, straight under its name and release, and no other's; the same ref in two opens each its own, whole", async () => {
    world.laptops = [laptop("mbp-1", { pending: [perm] }, [howard])];
    rows = [row(BOBNET, { release: { ref: "R4", title: "Voice", features: { done: 1, total: 2 } }, done_unclosed: [{ ref: "R3", title: "R3 Before" }] }), row(HELIX), row(SHED)];
    waits = [held("Q-4", { project: "bobnet", text: "BobNet's" }), held("Q-4", { text: "Helix's" })];
    await open("#overview");
    expect([asks("bobnet"), asks("helix")]).toEqual([[["Q-4", "hold"]], [["Q-4", "hold"], ["r_1", "hold"]]]);
    expect([...card("bobnet").children].map((x) => x.className).slice(0, 3)).toEqual(["pj-h", "pj-asks", "pj-w"]);
    expect([...view().querySelectorAll(".pj-asks a")].map((a) => a.getAttribute("href"))).toEqual(["#needs/Q-4?project=bobnet", "#needs/Q-4?project=helix", "#needs/r_1"]);
    // One with nothing waiting says nothing of it.
    expect([card("shed").querySelector(".pj-asks, .pj-ask"), /need|wait/i.test(card("shed").textContent!)]).toEqual([null, false]);
    // Nothing is answered in place, and the badge is the list's to replace.
    expect(view().querySelectorAll(".pj-asks button, .pj-asks form, .pj-ask")).toHaveLength(0);
    // A tap opens the ask, not the project.
    await click(card("helix").querySelector(".pj-asks .nd-t"));
    expect(location.hash).not.toMatch(/^#project/);
    await go("#needs/Q-4?project=helix");
    expect([...view().querySelectorAll<HTMLElement>("li.need.open")].map((x) => x.dataset["id"])).toEqual(["helix/Q-4"]);
  });

  it("holding first, the urgent of them before the rest, then only urgent; oldest first in each; each with its age and what it holds, and not its project's name", async () => {
    world.laptops = [laptop("mbp-1", { pending: [perm] }, [howard])];
    waits = [held("A-7", { kind: "action", since: iso(5 * H), holds: { sessions: [], items: [], releases: ["R14"] } }), held("Q-8", { urgent: true, since: iso(10), holds: { sessions: [], items: ["HLX-9"], releases: [] } }), wait("A-2", { project: "shed", kind: "action", urgent: true, since: iso(D + 60) })];
    await open("#overview");
    expect([asks(), asks("shed")]).toEqual([[["Q-8", "hold"], ["A-7", "hold"], ["r_1", "hold"]], [["A-2", "urgent"]]]);
    expect(texts(".pj-asks .nd-m")).toEqual(["Holds HLX-9UrgentQuestion", "Holds release R14Action", "Holds Howard, on HLX-57 build CPermission", "Urgentholds nothing yetAction"]);
    expect(texts(".pj-asks .nd-age")).toEqual(["10 min", "5 h", "6 min", "1 d"]);
    expect([foot(), foot("shed")]).toEqual([null, null]);
  });

  it("three at most, then how many more; with none of those left, how many can wait; the line opens Needs you with the project picked", async () => {
    waits = [held("Q-1", { since: iso(50) }), held("Q-2", { since: iso(40) }), wait("Q-3", { urgent: true, since: iso(30) }), wait("Q-4", { urgent: true, since: iso(20) }), wait("Q-5"),
      held("Q-6", { project: "bobnet" }), wait("Q-7", { project: "bobnet" }), wait("Q-8", { project: "shed" }), wait("Q-9", { project: "shed" })];
    await open("#overview");
    expect([asks().map(([ref]) => ref), foot()]).toEqual([["Q-1", "Q-2", "Q-3"], "2 more"]);
    expect([asks("bobnet"), foot("bobnet")]).toEqual([[["Q-6", "hold"]], "1 can wait"]);
    expect([asks("shed"), text(".pj-asks", card("shed"))]).toEqual([[], "2 can wait"]);
    const line = card("shed").querySelector(".ov-foot")!;
    expect(line.getAttribute("href")).toBe("#needs");
    await click(line);
    await go("#needs");
    expect([text('.seg [aria-pressed="true"]'), [...view().querySelectorAll<HTMLElement>("li.need")].map((x) => x.dataset["ref"])]).toEqual(["Toolshed 2", ["Q-8", "Q-9"]]);
  });

  it("the ask its All done box names isn't listed, nor counted, a second time", async () => {
    rows = [row(HELIX, { release: { ref: "R13", title: "One model", features: { done: 2, total: 2 } } })];
    const approve = held("A-7", { kind: "action", holds: { sessions: [], items: [], releases: ["R14"] } });
    waits = [approve];
    await open("#overview");
    expect([text(".pj-w", card("helix")), card("helix").querySelector(".pj-asks")]).toEqual(["All done. Waits for your approval, A-7", null]);
    waits = [approve, held("Q-1"), wait("Q-2")];
    await open("#overview");
    expect([asks(), foot()]).toEqual([[["Q-1", "hold"]], "1 can wait"]);
    // While the release goes on no box names it.
    rows = [row(HELIX, { release: { ref: "R13", title: "One model", features: { done: 1, total: 2 } } })];
    waits = [approve];
    await open("#overview");
    expect(asks()).toEqual([["A-7", "hold"]]);
  });

  it("what an ask holds is named one way, a session always with its feature, with no dot (BOB-393 m2)", async () => {
    const holding = async (holds: Record<string, unknown>, over: Record<string, unknown> = {}) => { waits = [held("Q-4", { project: "shed", holds: { sessions: [], items: [], releases: [], ...holds }, ...over })]; await open("#overview"); return text(".pj-asks .nd-h"); };
    const design = ss("TSH-14", "design", "1"), build = ss("TSH-14", "build", "A");
    expect(await holding({ sessions: [design] }, { feature: "TSH-14" })).toBe("Holds TSH-14 design 1");
    expect(await holding({ sessions: [design, build], items: ["TSH-20"] })).toBe("Holds TSH-14 design 1, TSH-14 build A +1 more");
    expect(await holding({}, { feature: "TSH-14" })).toBe("Holds TSH-14");
    world.laptops = [laptop("mbp-1", {}, [worker({ id: "w_t", name: "Tess", project: "shed", session: "TSH-14 design 1" }), worker({ id: "w_b", name: "Bea", project: "shed", session: "TSH-14 design 1" })])];
    expect(await holding({ sessions: [design], items: ["TSH-20"] })).toBe("Holds Tess and Bea, on TSH-14 design 1; TSH-20");
    expect(view().querySelector(".pj-asks :is(.dot, .sd, .who-live)")).toBeNull();
    // The Needs you screen keeps its own words, with who is live.
    await go("#needs");
    expect(view().querySelectorAll(".holds .who-live")).toHaveLength(2);
  });

  it("behind, those last read still show, and never how many or that there are none", async () => {
    waits = [held("Q-9"), wait("Q-3"), held("Q-6", { project: "bobnet" })];
    await open("#overview");
    world.reads["waits"] = () => refuse("The board can't be reached");
    changed("helix");
    await settle();
    expect([asks(), foot(), asks("bobnet"), foot("bobnet")]).toEqual([[["Q-9", "hold"]], "Everything that needs you", [["Q-6", "hold"]], null]);
    expect(card("shed").querySelector(".pj-asks")).toBeNull();
    expect(text(".ov-proj .ov-say")).toBe("This is from 11:00.");
    expect(text(".ov")).not.toMatch(/can wait|\d more|Nothing needs|Nothing holds/);
  });

  it("not read, a card whose row says something waits has its badge, beside a permission the laptop tells of; no count", async () => {
    world.laptops = [laptop("mbp-1", { pending: [perm] }, [howard])];
    world.reads["waits"] = () => ({ waits: null, answered: [] });
    rows = [row(BOBNET, { waits_on_you: "Q-2" }), row(HELIX), row(SHED)];
    await open("#overview");
    expect([text(".pj-ask", card("bobnet")), card("bobnet").querySelector(".pj-ask")!.getAttribute("href"), card("bobnet").querySelector(".pj-asks")]).toEqual(["Waits on you", "#needs/Q-2", null]);
    expect([asks(), foot(), card("helix").querySelector(".pj-ask"), card("shed").querySelector(".pj-ask")]).toEqual([[["r_1", "hold"]], null, null, null]);
  });

  it("a permission whose worker has no project is on no card, but in the menu's count and on Needs you", async () => {
    world.laptops = [laptop("mbp-1", { pending: [perm] }, [{ ...howard, project: null, session: null }])];
    await open("#overview");
    expect([view().querySelector(".pj-asks"), $("needs-n").textContent]).toEqual([null, "1"]);
    await go("#needs");
    expect([...view().querySelectorAll<HTMLElement>("li.need")].map((x) => x.dataset["ref"])).toEqual(["r_1"]);
  });

  it("the Needs you screen groups them Holds work up, Urgent, When you have time, in the same order", async () => {
    waits = [wait("Q-1", { since: iso(9 * D) }), wait("A-2", { kind: "action", urgent: true }), wait("Q-7", { blocking: true, since: iso(5 * H) }), wait("Q-8", { blocking: true, urgent: true, since: iso(1) })];
    await open("#needs");
    expect(texts(".ngrp h3")).toEqual(["Holds work up 2", "Urgent 1", "When you have time 1"]);
    expect([...view().querySelectorAll<HTMLElement>("li.need")].map((x) => x.dataset["ref"])).toEqual(["Q-8", "Q-7", "A-2", "Q-1"]);
    expect(text('[data-ref="A-2"] .urgent')).toBe("urgent");
    waits = [wait("Q-1")];
    changed("helix");
    await settle();
    expect(texts(".ngrp h3")).toEqual(["Holds work up", "When you have time 1"]);
  });
});

describe("no Problems (BOB-438)", () => {
  // Each is said where it is acted on: agents.test.ts (stalled), dashboard.test.ts (a quiet laptop), menu.test.ts and
  // project.test.ts (lands, checks, sessions nobody is on), feature.test.ts (a run that failed, a feature nobody is on).
  it("whatever failed, stalled or stands still, the Overview has no part for it, and the agent's own line and the header say theirs", async () => {
    world.laptops = [laptop("ubu1", {}, [worker({ id: "w_r", name: "Rosa", project: "helix", session: "HLX-57 build C", stalled: true, last_event_at: iso(42, NOW) })]), laptop("mini-1", {}, [], 38), laptop("mbp-1")];
    stuck = [status("helix", { ci: [ci("test", 25), ci("land@ubu1", 12, { source: "slot" })], idle_sessions: [{ session: ss("HLX-52", "build", "B"), since: iso(5 * H) }], idle_features: [{ ref: "HLX-9", title: "x", since: iso(D) }], answered_holding: [{ ref: "Q-10", answered_at: iso(2 * D), feature: "HLX-20" }],
      runs: [{ id: "w_1", agent: "Marvin", role: "qa", session: ss("HLX-50", "review", "1"), outcome: "failed", reason: "exit 1", ended_at: iso(30), laptop: "ubu1" }] })];
    await open("#overview");
    expect(parts()).toEqual(["ov-agents", "ov-proj", "ov-done"]);
    expect(text(".ov")).not.toMatch(/Problems|failed|HLX-52|HLX-50|HLX-20|HLX-9|mini-1/);
    expect([text(".ov-agents .ag-s"), $("conn").textContent]).toEqual(["stalled, no turn for 42 min", "1 quiet"]);
  });

  it("an answered ask its address names with its project opens on Needs you, which says what it was and what he said", async () => {
    world.reads["get"] = () => ({ question: { ref: "Q-11", kind: "question", text: "One map or two?", state: "answered", options: [{ key: "a", text: "One" }], answer: { key: "a", words: "One, please", by: "owner@example.com", at: iso(3 * D), via: "dashboard" } } });
    await open("#needs/Q-11?project=bobnet");
    expect(sent("get")[0]!.op).toEqual({ op: "get", project: "bobnet", ref: "Q-11" });
    expect(text(".named-ask")).toBe("Q-11BobNetanswered3 d agoOne map or two?You picked One“One, please”");
  });
});

describe("Done in the last 24 hours (BOB-374 c4; AC 12, 17)", () => {
  it("lists the features and releases of that fixed window, newest first, each to its page; no bug, nothing older, whatever his last visit", async () => {
    localStorage.setItem("bobnet.status.lastVisit", iso(5));
    const f = (ref: string, min: number, type = "increment") => ({ ref, title: `${ref} title`, type, release: "R1", at: iso(min) });
    stuck = [
      status("bobnet", {}, { features: [f("BOB-187", 108), f("BOB-27", 200, "bug"), f("BOB-1", D - 3), f("BOB-2", D + 1)], releases: [{ ref: "R4", title: "R4 Runs without you", closed_at: iso(17 * H) }] }),
      status("helix", {}, { features: [f("HLX-55", 13 * H + 20)] }),
    ];
    await open("#overview");
    expect(done()).toEqual([
      ["BOB-187 BOB-187 title", "BobNet · Thu 09:12", "1 h 48 min", "#feature/bobnet/BOB-187"],
      ["HLX-55 HLX-55 title", "Helix · Wed 21:40", "13 h", "#feature/helix/HLX-55"],
      ["R4 Runs without you", "BobNet release · Wed 18:00", "17 h", "#project/bobnet/roadmap"],
      ["BOB-1 BOB-1 title", "BobNet · Wed 11:03", "23 h", "#feature/bobnet/BOB-1"],
    ]);
    // The window moves with the clock, read again or not.
    vi.setSystemTime(NOW + 5 * 60_000);
    report("mbp-1", snapshot([]));
    await settle();
    expect(done()).toHaveLength(3);
  });

  it("a read that failed or hasn't come never says nothing was done, and one banner has the reason and Retry; what it said before stays, with its time", async () => {
    const { status: answer, ...rest } = world.reads;
    world.reads = rest;
    await open("#overview");
    expect(text(".ov-done")).toBe("Done in the last 24 hoursReading the board…");
    world.reads = { ...rest, status: () => refuse("The board can't be reached") };
    await open("#overview");
    expect(text(".ov-done")).toBe("Done in the last 24 hoursWhat was done couldn’t be read.");
    // The projects are there: only a part of the board wasn't read.
    expect(texts(".banner.down")).toEqual(["Part of the board couldn’t be readThe board can't be reachedRetry"]);
    world.reads["status"] = answer!;
    await click(view().querySelector(".banner.down button"));
    await settle();
    expect(text(".ov-done")).toBe("Done in the last 24 hoursNothing done in the last 24 hours.");
    expect(sent("status")[0]!.op).toEqual({ op: "status", since: new Date(NOW - 86_400_000).toISOString() });
    world.reads["status"] = () => refuse("The board can't be reached");
    vi.setSystemTime(NOW + 60_000);
    report("mbp-1", snapshot([]));
    await settle(700);
    expect(text(".ov-done")).toBe("Done in the last 24 hoursWhat was done couldn’t be read again. This is from 11:00.");
  });

  it("past six, Show all; what the board cut is said", async () => {
    stuck = [status("bobnet", {}, { features: Array.from({ length: 9 }, (_, i) => ({ ref: `BOB-${i}`, title: "x", type: "increment", release: null, at: iso(i + 1) })) }, { "done.features": 12 })];
    await open("#overview");
    expect([done().length, text(".ov-done .ov-all"), text(".ov-done .ov-say")]).toEqual([6, "Show all 9", "and 12 more, older, on each project’s Roadmap."]);
    await click(view().querySelector(".ov-done .ov-all"));
    expect([done().length, texts(".ov-done .ov-all")]).toEqual([9, ["Show fewer"]]);
    // And back (BOB-393 m5).
    await click(view().querySelector(".ov-done .ov-all"));
    expect([done().length, texts(".ov-done .ov-all")]).toEqual([6, ["Show all 9"]]);
  });

  it.each([["R4 — Voice", "R4 Voice"], ["R4: Voice", "R4 Voice"], ["R4 - Voice", "R4 Voice"], ["R4 Voice", "R4 Voice"], ["Voice", "R4 Voice"], ["R40 Voice", "R4 R40 Voice"], ["R4", "R4"]])("a release titled %s reads %s, in Done and on the project's row (BOB-393 m6)", async (title, reads) => {
    rows = [row(BOBNET, { release: { ref: "R4", title, features: { done: 0, total: 2 } } })];
    stuck = [status("bobnet", {}, { releases: [{ ref: "R4", title, closed_at: iso(60) }] })];
    await open("#overview");
    expect([done()[0]![0], text(".pj-r")]).toEqual([reads, reads]);
  });

  it("is read again on a change, at most once in 5 s, and not from another page", async () => {
    await open("#overview");
    const n = sent("status").length;
    vi.setSystemTime(NOW + 6000);
    for (let i = 0; i < 3; i++) changed("bobnet");
    await settle();
    expect(sent("status")).toHaveLength(n + 1);
    await go("#agents");
    vi.setSystemTime(NOW + 20_000);
    changed("bobnet");
    await settle();
    expect(sent("status")).toHaveLength(n + 1);
  });
});

describe("the page (BOB-374 c6; AC 9, 12, 14)", () => {
  it("has its parts in the spec's order, and none of what it took off", async () => {
    localStorage.setItem("bobnet.status.lastVisit", iso(7 * H));
    rows = [row(BOBNET, { ci: [ciRun("test", "failed")] }), row(HELIX), row(SHED)];
    stuck = [status("bobnet", { ci: [ci("test", 5)] })];
    world.laptops = [laptop("mbp-1", { weekly: weekly(0.62, 122.667) }, [worker({ name: "Luigi", session: "BOB-374 build B" }), worker({ id: "w_q", name: "Yoshi", state: "queued", started_at: null })])];
    // On a day with asks, then with none.
    waits = [wait("Q-1", { blocking: true })];
    await open("#overview");
    expect([parts(), view().querySelectorAll(".pj-asks")]).toEqual([["ov-agents", "ov-proj", "ov-done"], expect.objectContaining({ length: 1 })]);
    waits = [];
    await open("#overview");
    // The week is on the band, once, and the screen's name there is only read out.
    expect([view().querySelectorAll(".wk").length, view().querySelectorAll(".band > .wk").length, texts(".band h2"), view().querySelector(".band h2")!.classList.contains("vh")]).toEqual([1, 1, ["Overview"], true]);
    expect(parts()).toEqual(["ov-agents", "ov-proj", "ov-done"]);
    expect(texts(".ov h2")).toEqual(["Agents running 1", "Projects", "Done in the last 24 hours"]);
    const all = view().textContent!;
    for (const gone of ["Since your last visit", "caught up", "Status →", "LeadBOB", "PoBOB", "Library", "13", "backlog", "triage"]) expect([gone, all.includes(gone)]).toEqual([gone, false]);
    expect(view().querySelectorAll("form, #ci, .stale-banners")).toHaveLength(0);
    // Who runs, its queued too.
    expect([text("#running .ag-n b"), text(".more.queued")]).toEqual(["Luigi", "1 queued: Yoshi"]);
    // No link to the Status that was.
    expect([...view().querySelectorAll("a")].some((a) => /^#status/.test(a.getAttribute("href")!))).toBe(false);
  });

  it("cut off, it says what is from when once it is behind, each part", async () => {
    world.laptops = [laptop("mbp-1", {}, [], 0)];
    await open("#overview");
    FakeSocket.last.dispatchEvent(new Event("close"));
    vi.setSystemTime(NOW + 10 * 60_000);
    await settle(1100);
    expect([text(".ov-agents .ov-say"), text(".ov-proj .ov-say")]).toEqual(["This is from 11:00.", "This is from 11:00."]);
    expect(text(".ov-done")).toBe("Done in the last 24 hoursThis is from 11:00.");
  });

  it.each([["an hour ahead", H], ["an hour behind", -H]])("with this device's clock %s, from when it is goes by the broker's, in every part (BOB-424)", async (_, off) => {
    const real = world.dashboard, at = (min: number) => vi.setSystemTime(NOW + (off + min) * 60_000);
    at(0);
    world.dashboard = () => ({ ...real(), now: new Date(Date.now() - off * 60_000).toISOString() });
    try {
      world.laptops = [laptop("mbp-1", {}, [], off)];
      await open("#overview");
      const says = () => [".ov-proj .ov-say", ".ov-done"].map((x) => /This is from ([\w: ]+)\./.exec(text(x) ?? "")?.[1]);
      expect(says()).toEqual([undefined, undefined]);
      // Read again and refused: what was read before is from then.
      world.reads["status"] = () => refuse("The board can't be reached");
      at(1);
      report("mbp-1", snapshot([]), iso(off));
      await settle(700);
      expect(says()[1]).toBe("11:00");
      $("conn").dataset["state"] = "down";
      at(10);
      await go("#overview");
      // The board was read at 11:00; who runs was heard of last at 11:01.
      expect(says()).toEqual(["11:01", "11:00"]);
    } finally { world.dashboard = real; }
  }, 10_000);
});

describe("Status is no screen (BOB-374 c5; AC 14, 15, 17)", () => {
  it.each([["#status", "#overview"], ["#status/", "#overview"], ["#status/helix", "#project/helix/progress"], ["#status/helix/stuck", "#project/helix/progress"], ["#status/helix/needs", "#project/helix/progress"], ["#status/needs", "#needs"]])("%s opens %s", async (from, to) => {
    await open(from);
    expect(location.hash).toBe(to);
    await go("#agents");
    await go(from);
    expect(location.hash).toBe(to);
  });

  it("what it showed of a project is on its page: sessions closed with what each found, lands and what settled on Progress", async () => {
    const run = { id: "w_1", agent: "Luigi", role: "luigi", laptop: "mbp-1", model: "opus", effort: "high", started_at: iso(90), ended_at: iso(80), outcome: "done", outcome_reason: null, tokens: tok(1000), raw: tok(1000), weighted: 1000, calls: 1, ctx: [] };
    world.reads["project"] = () => ({ project: BOBNET, release: null, done_unclosed: [], waits: [], tracks: [], ci: [], usage: {}, more: {}, other_runs: [], backlog: { ready: [], sessions_estimate: null, no_criteria: [], triage: { count: 0, oldest: null }, release: null, thin: false },
      lands: [{ agent: "Luigi", laptop: "ubu1", session: ss("BOB-4", "build", "A"), status: "passed", ended_at: iso(30) }],
      sessions: [{ session: ss("BOB-4", "review", "1"), feature_title: "x", started_at: iso(90), ended_at: iso(80), runs: [run], close: { need: "none", summary: "Passed.", blockers: 1, majors: 2, sent_back: 0 } }] });
    stuck = [status("bobnet", { settled: [{ kind: "ci", entry: ci("test", 90), settled_at: iso(70) }] })];
    await open("#status/bobnet");
    expect(text(".plate .outcome")).toContain("1 blocker · 2 majors");
    expect(text(".plands")).toMatch(/Luigi's land10:30landed · BOB-4build A/);
    expect(text(".psettled")).toContain("test failed on main");
  });
});
