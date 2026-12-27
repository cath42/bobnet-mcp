import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { changed, click, go, iso, open, project, settle, text, texts, view, world, type Op } from "./page.ts";

// The project rows and the open feature's session track (BOB-373; design/BOB-359/spec.md, "A project's row"), on a fake
// broker's reads: the Overview's row and the project's Progress, which show one drawing. Nothing here depends on the hour.

type Session = { kind: string; label: string; state: string; started_at: string | null; ended_at: string | null };
type Track = { feature: string; title: string; sessions: Session[]; plan: { final: boolean; by: string; at: string } | null };
const HELIX = project("helix", "Helix", "HLX");
const release = (ref: string, title: string, done: number, total: number) => ({ ref, title: `${ref} ${title}`, goal: null, status: "open", ord: 1, spec_url: null, closed_at: null, closed_by: null, features: { done, total }, backlog: { items: 0, bugs: 0, oldest: null } });
const feat = (ref: string, title: string, over: Record<string, unknown> = {}) => ({ ref, kind: "feature", type: "increment", status: "In Progress", title, parent: null, release: "R13", ord: 1, labels: [], progress: { checked: 0, total: 3 }, tasks: { done: 0, total: 0 }, own: { checked: 0, total: 3 }, done_at: null, open_since: iso(300), archived_at: null, ...over });
const wait = (ref: string, over: Record<string, unknown> = {}) => ({ project: "helix", ref, kind: "question", text: `${ref} text`, feature: null, since: iso(60), blocking: true, holds: { items: [], sessions: [], releases: [] }, waiting_sessions: [], asked_by: "Bill@mbp-1", recommended: null, context: null, needed_before: null, edits: [], ...over });
/** "design 1, build A*, build B-": done, * going on, - planned. */
const track = (feature: string, title: string, line: string, plan: "more" | "final" | null): Track => ({
  feature, title,
  sessions: line.split(", ").filter(Boolean).map((x) => { const [, kind, label, m] = /^(\w+) ([^*]*?)([*-]?)$/.exec(x)!; return { kind: kind!, label: label!, state: m === "*" ? "current" : m === "-" ? "planned" : "done", started_at: m === "-" ? null : iso(200), ended_at: m ? null : iso(100) }; }),
  plan: plan && { final: plan === "final", by: "Piet@ubu1", at: iso(300) },
});
const F57 = feat("HLX-57", "Import a year of history in one go");
const PAST = "design 1, build A, review A, build B, review B";

let row: Record<string, unknown>;
let waits: unknown[];
let opened: string;
/** The page at `hash`, with what the board says now: loaded the first time in a test, read again after. */
const show = async (hash = "#overview") => {
  if (opened === hash) {
    changed("helix");
    return settle(500);
  }
  opened = hash;
  await open(hash);
};
beforeEach(() => {
  opened = "";
  localStorage.clear();
  sessionStorage.clear();
  world.laptops = [];
  world.boards = [];
  waits = [];
  // Casper's own case: Helix R13, 16 of 27, the 17th open, build C going on.
  row = {
    project: HELIX, release: release("R13", "One model for every report", 16, 27), release_number: 2, done_unclosed: [], open: [F57], tracks: [track("HLX-57", F57.title, `${PAST}, build C*`, "more")],
    next_ready: feat("HLX-61", "Compare two periods side by side", { status: "Ready", open_since: null }), waits_on_you: null, backlog: { items: 0, bugs: 0, oldest: null }, no_release: null, ci: [],
  };
  world.reads = {
    projects: () => ({ projects: [HELIX] }),
    overview: () => ({ projects: [row] }),
    waits: () => ({ waits, answered: [] }),
    status: (op: Op) => ({ at: iso(0), since: op["since"], projects: [] }),
    list: (op: Op) => (op["of"] === "features" ? { items: row["open"], cursor: null } : { items: [], releases: [], cursor: null }),
    project: () => ({
      project: HELIX, release: row["release"], done_unclosed: row["done_unclosed"], waits: [], tracks: row["tracks"], ci: [], lands: [], sessions: [], other_runs: [], usage: {}, more: {},
      backlog: { ready: [], sessions_estimate: null, no_criteria: [], triage: { count: 0, oldest: null }, release: null, thin: false },
    }),
    usage: () => { throw new Error("unread"); },
  };
});

const pj = () => view().querySelector('.pj[data-project="helix"]')!;
const blocks = (at: ParentNode = pj()) => [...at.querySelectorAll(".rt i")].map((i) => i.className || "to do");
/** Each stop as it is read out, with its mark: its name, then its state in words. */
const stops = (at: ParentNode = pj()) => [...at.querySelectorAll(".ss li")].map((li) => `${li.getAttribute("data-st")}: ${li.querySelector(".ss-n[aria-hidden]") ? li.querySelector(".vh")!.textContent : li.querySelector(".ss-n")!.textContent! + li.querySelector(".vh")!.textContent}`);
const hrefs = (sel: string, at: ParentNode = pj()) => [...at.querySelectorAll(sel)].map((a) => a.getAttribute("href"));

describe("the release's figures (BOB-373 c1; AC 5)", () => {
  it("Casper's case: Helix R13, 16 of 27, 59%, a block per feature, the 17th open, and what's next", async () => {
    await show("#overview");
    expect([text("h3", pj()), text(".pj-r", pj()), text(".rl-n", pj())]).toEqual(["Helix", "R13 One model for every report", "16 of 27 features done59%"]);
    expect(blocks()).toEqual([...Array(16).fill("done"), "open", ...Array(10).fill("to do")]);
    expect(pj().querySelector(".rt-flag.on")).toBeNull();
    expect([text(".of-n", pj()), text(".of-x", pj()), text(".pj-n", pj())]).toEqual(["17th", "HLX-57 Import a year of history in one go", "NextHLX-61 Compare two periods side by side"]);
    // The point stands at the middle of the 17th of 27.
    expect(pj().querySelector(".of.at")!.getAttribute("style")).toBe("--at: 0.6111;");
  });

  it("is rounded, and never 100% until every feature is done", async () => {
    const { share } = await import("../public/track.js");
    expect([[0, 3], [16, 27], [1, 3], [199, 200], [999, 1000], [200, 200], [0, 0]].map(([done, total]) => share({ done: done!, total: total! }))).toEqual([0, 59, 33, 99, 99, 100, 0]);
  });

  it("no feature open: no block marked, it says so, and what's next; with none Ready it says that", async () => {
    Object.assign(row, { open: [], tracks: [] });
    await show("#overview");
    expect(blocks()).not.toContain("open");
    expect([text(".pj-0", pj()), text(".pj-n", pj())]).toEqual(["No feature open", "NextHLX-61 Compare two periods side by side"]);
    expect(pj().querySelector(".of")).toBeNull();
    row["next_ready"] = null;
    await show("#overview");
    expect([text(".pj-n", pj()), hrefs(".pj-n")]).toEqual(["NextNothing Ready in R13", ["#project/helix/roadmap"]]);
  });

  it("a release all done: 100%, the flag filled, and it waits for his approval, by its ask or on the Roadmap", async () => {
    Object.assign(row, { release: release("R13", "One model for every report", 27, 27), open: [], tracks: [] });
    await show("#overview");
    expect(text(".rl-n", pj())).toBe("27 of 27 features done100%");
    expect(pj().querySelector(".rt-flag.on")).not.toBeNull();
    expect([text(".pj-w", pj()), hrefs(".pj-w"), pj().querySelector(".pj-0")]).toEqual(["All done. Waits for your approval", ["#project/helix/roadmap"], null]);
    waits = [wait("A-7", { kind: "action", holds: { items: [], sessions: [], releases: ["R14"] } })];
    await show("#overview");
    expect([text(".pj-w", pj()), hrefs(".pj-w")]).toEqual(["All done. Waits for your approval, A-7", ["#needs/A-7"]]);
  });

  it("an earlier release all done and not closed stands over the current one's figures; with no open release there are none", async () => {
    row["done_unclosed"] = [{ ref: "R12", title: "R12 Reports people trust" }];
    await show("#overview");
    expect([text(".pj-w", pj()), hrefs(".pj-w"), text(".rl-n", pj())]).toEqual(["R12 all done. Waits for your approval", ["#project/helix/roadmap"], "16 of 27 features done59%"]);
    Object.assign(row, { release: null, done_unclosed: [], open: [], tracks: [] });
    await show("#overview");
    expect([texts(".pj-0", pj()), pj().querySelector(".rl")]).toEqual([["No open release"], null]);
  });
});

describe("the session track (BOB-373 c2; AC 10)", () => {
  const says = async (line: string, plan: "more" | "final" | null) => {
    row["tracks"] = [track("HLX-57", F57.title, line, plan)];
    await show("#overview");
    return text(".of-s", pj());
  };

  it("each session by name, in order, as done, going on or planned, in words and not by colour alone; then that more may be added", async () => {
    expect(await says("design 1, build A, review A, build B*, review B-, build C-", "more")).toBe("Now build B, then 2 more planned. More may be added.");
    expect(stops()).toEqual(["done: Design 1, done", "done: Build A, done", "done: Review A, done", "now: Build B, going on now", "plan: Review B, planned", "plan: Build C, planned", "grow: More may be added"]);
    // A mark of its own per state: a tick, a play, an empty ring, a plus.
    const marks = [...pj().querySelectorAll(".ss li")].map((li) => li.querySelector("path")?.getAttribute("d") ?? null);
    expect([marks[0] === marks[1], new Set([marks[0], marks[3], marks[4], marks[6]]).size, marks[4]]).toEqual([true, 4, null]);
    // The line into each stop is that stop's, and the first has none.
    expect([...pj().querySelectorAll(".ss li")].map((li) => [li.getAttribute("data-l"), li.getAttribute("data-r")])).toEqual([["", "done"], ["done", "done"], ["done", "now"], ["now", "plan"], ["plan", "plan"], ["plan", "grow"], ["grow", ""]]);
  });

  it("a final plan ends at a bar", async () => {
    expect(await says(`${PAST}, build C*`, "final")).toBe("Now build C, the last one. The plan is final.");
    expect(stops().at(-1)).toBe("final: The plan is final");
    expect(await says("design 1*, build A-", "final")).toBe("Now design 1, then 1 more planned. The plan is final.");
  });

  it("the last planned of a plan that may grow", async () => {
    expect(await says(`${PAST}, build C*`, "more")).toBe("Now build C, last planned. More may be added.");
    expect(stops().slice(-2)).toEqual(["now: Build C, going on now", "grow: More may be added"]);
  });

  it("with no plan recorded it says so and shows none: the line stops at the last declared session", async () => {
    expect(await says(`${PAST}, build C*`, null)).toBe("Now build C. The lead hasn't recorded the next sessions.");
    expect(stops()).toHaveLength(6);
    expect(stops().at(-1)).toBe("now: Build C, going on now");
    // Even if a read sent one without its plan, it isn't shown as planned.
    expect(await says("design 1, build A-", null)).toBe("Nothing running. The lead hasn't recorded the next sessions.");
    expect(stops()).toEqual(["done: Design 1, done"]);
    expect(await says("", null)).toBe("No session yet. The lead hasn't recorded the next sessions.");
    expect(pj().querySelector(".ss")).toBeNull();
  });

  it("between two sessions nothing is marked now: it names the next, or says nothing is running", async () => {
    // As the broker sends it then: the board has no feature open, and the track is the last closed session's.
    row["open"] = [];
    expect(await says(`${PAST}, build C-`, "more")).toBe("Next build C, last planned. More may be added.");
    expect(stops().filter((x) => x.startsWith("now"))).toEqual([]);
    expect([text(".of-n", pj()), blocks()[16], pj().querySelector(".pj-0")]).toEqual(["17th", "open", null]);
    expect(await says(`${PAST}, build C-`, "final")).toBe("Next build C, the last one. The plan is final.");
    expect(await says("design 1, build A-, review A-, build B-", "final")).toBe("Next build A, then 2 more planned. The plan is final.");
    expect(await says(PAST, null)).toBe("Nothing running. The lead hasn't recorded the next sessions.");
    expect(await says(PAST, "more")).toBe("Nothing running, nothing more planned. More may be added.");
    expect(await says(PAST, "final")).toBe("Nothing running. The plan is final, and all of it is done.");
  });

  it("several going on at once are each marked and named", async () => {
    expect(await says("design 1, build A*, build B*, review A*", null)).toBe("Now build A, build B and review A. The lead hasn't recorded the next sessions.");
    expect(stops().filter((x) => x.startsWith("now"))).toHaveLength(3);
    expect(await says("build A*, build B*", "more")).toBe("Now build A and build B, last planned. More may be added.");
    expect(await says("build A*, build B*", "final")).toBe("Now build A and build B, the last ones. The plan is final.");
    expect(await says("build A*, build B*, review B-, build C-", "more")).toBe("Now build A and build B, then 2 more planned. More may be added.");
  });

  it("a long track keeps every stop, and a name longer than its stop is whole on it", async () => {
    await says(`${PAST}, build C, review C, fixes C, build D, review D, design approve-nav*, review E-, build F-, review F-`, "more");
    expect(stops()).toHaveLength(15);
    expect(pj().querySelector('[data-st="now"]')!.getAttribute("title")).toBe("Design approve-nav, going on now");
  });

  it("the session going on is working's blue, whatever its kind", () => {
    const css = readFileSync(join(import.meta.dirname, "../public/style.css"), "utf8");
    expect(css).toMatch(/^\.ss \[data-st="now"\] \.ss-m \{[^}]*background: var\(--work-fill\);/m);
    const tokens = readFileSync(join(import.meta.dirname, "../public/tokens.css"), "utf8");
    // 30 px, a ring of the same blue around it (BOB-404).
    const now = css.match(/^\.ss \[data-st="now"\] \.ss-m \{([^}]*)\}/m)![1]!;
    expect(now).toMatch(/width: 30px; height: 30px;/);
    expect(now).toMatch(/box-shadow: 0 0 0 2px var\(--in\), 0 0 0 4px var\(--work-fill\);/);
    expect(tokens.match(/--work-fill: #[0-9a-f]+/g)).toHaveLength(2);
  });

  it("several features open: a panel each, the current release's first and numbered on; another release's says which and marks no block", async () => {
    const f58 = feat("HLX-58", "Undo an import"), old = feat("HLX-9", "Tidy the old report", { release: "R12" }), loose = feat("HLX-70", "Try a new font", { release: null });
    Object.assign(row, { open: [old, F57, f58, loose], tracks: [track("HLX-9", old.title, "build A*", null), track("HLX-57", F57.title, "build A*", null), track("HLX-58", f58.title, "", null), track("HLX-70", loose.title, "", null)] });
    await show("#overview");
    expect(texts(".of-t", pj())).toEqual(["17thHLX-57 Import a year of history in one go", "18thHLX-58 Undo an import", "R12HLX-9 Tidy the old report"]);
    expect(text(".of-more", pj())).toBe("1 more open HLX-70");
    expect(blocks().map((b, i) => (b === "open" ? i + 1 : 0)).filter(Boolean)).toEqual([17, 18]);
    expect([...pj().querySelectorAll(".of")].map((o) => o.classList.contains("at"))).toEqual([true, false, false]);
    await go("#project/helix/progress");
    expect(texts(".prel .of-t").slice(2)).toEqual(["R12HLX-9 Tidy the old report", "no releaseHLX-70 Try a new font"]);
  });

  it("an older broker sends no tracks: the open feature is there, its sessions aren't known, never none", async () => {
    delete row["tracks"];
    await show("#overview");
    expect([text(".of-x", pj()), text(".of-s", pj()), pj().querySelector(".ss")]).toEqual(["HLX-57 Import a year of history in one go", "Its sessions aren't known: this BobNet doesn't send them yet.", null]);
  });
});

describe("where it goes, and Progress (BOB-373 c3; AC 6, 13)", () => {
  it("the row to the project, the panel to the feature, the release to its roadmap, next to its feature", async () => {
    await show("#overview");
    expect([hrefs("h3 a"), hrefs(".of a"), hrefs(".pj-r"), hrefs(".pj-n")]).toEqual([["#project/helix/progress"], ["#feature/helix/HLX-57"], ["#project/helix/roadmap"], ["#feature/helix/HLX-61"]]);
    // The name's link covers the row and the panel's covers the panel; a tap between the row's links opens the project too.
    const css = readFileSync(join(import.meta.dirname, "../public/style.css"), "utf8");
    expect(css).toContain('.pj h3 a::after { content: ""; position: absolute; inset: 0;');
    expect(css).toContain('.of-t::after { content: ""; position: absolute; inset: 0;');
    await click(pj().querySelector(".rt"));
    expect(location.hash).toBe("#project/helix/progress");
  });

  it("what waits on him is listed, and one that holds work edges the feature it names", async () => {
    await show("#overview");
    expect([pj().querySelector(".pj-ask"), pj().querySelector(".of.held")]).toEqual([null, null]);
    waits = [wait("Q-9", { blocking: false, since: iso(9000), feature: "HLX-57" })];
    await show("#overview");
    // One that holds nothing isn't what he is waited on for.
    expect([pj().querySelector(".pj-ask"), pj().querySelector(".of.held")]).toEqual([null, null]);
    waits = [wait("Q-3", { since: iso(30), feature: "HLX-57" }), wait("Q-2", { since: iso(90) })];
    await show("#overview");
    expect([pj().querySelector(".pj-ask"), hrefs(".pj-asks a"), pj().querySelector(".of.held")!.getAttribute("data-feature")]).toEqual([null, ["#needs/Q-2", "#needs/Q-3"], "HLX-57"]);
  });

  it.each([
    ["one of this release: the feature", 16, "R13", "NextHLX-61 Compare two periods side by side", "#feature/helix/HLX-61"],
    ["one in no release, and this one has features neither done nor open", 16, null, "NextNothing Ready in R13", "#project/helix/roadmap"],
    ["one of a later release, and this one has some left", 16, "R14", "NextNothing Ready in R13", "#project/helix/roadmap"],
    ["one of a later release, and only the open one is left here", 26, "R14", "NextR14 HLX-61 Compare two periods side by side", "#feature/helix/HLX-61"],
    ["one of a later release, and this one all done", 27, "R14", "NextR14 HLX-61 Compare two periods side by side", "#feature/helix/HLX-61"],
    ["one in no release, and nothing left to start here", 26, null, "NextNothing Ready yet", "#project/helix/roadmap"],
    ["none at all, and nothing left to start here", 26, undefined, "NextNothing Ready yet", "#project/helix/roadmap"],
  ])("what's next, with the first Ready feature %s (BOB-391)", async (_, done, rel, says, to) => {
    Object.assign(row, { release: release("R13", "One model for every report", done, 27), next_ready: rel === undefined ? null : feat("HLX-61", "Compare two periods side by side", { status: "Ready", open_since: null, release: rel }) });
    if (done === 27) Object.assign(row, { open: [], tracks: [] });
    await show();
    expect([text(".pj-n", pj()), hrefs(".pj-n")]).toEqual([says, [to]]);
    expect(pj().querySelector(".pj-x.muted") !== null).toBe(says.startsWith("NextNothing"));
  });

  it("what's next leaves out what only an open feature of another release would fill; with no open release, nothing is", async () => {
    // One left in R13, and what is open is R4's: so that one could start, and isn't Ready.
    Object.assign(row, { release: release("R13", "One model for every report", 26, 27), open: [feat("HLX-9", "An old one", { release: "R4" })], tracks: [track("HLX-9", "An old one", "build A*", null)], next_ready: null });
    await show();
    expect(text(".pj-n", pj())).toBe("NextNothing Ready in R13");
    Object.assign(row, { release: null, open: [], tracks: [], next_ready: feat("HLX-61", "Later", { status: "Ready", open_since: null, release: null }) });
    await show();
    expect([text(".pj-n", pj()), hrefs(".pj-n")]).toEqual(["NextNothing Ready yet", ["#project/helix/roadmap"]]);
  });

  it("with five open the row has three panels, in the board's order, and one line for the rest; Progress has all five (BOB-392)", async () => {
    const long = "Import a year of history in one go, from every bank a reader has, and say of each line where it came from";
    const five = [["HLX-57", "R13"], ["HLX-58", "R13"], ["HLX-9", "R4"], ["HLX-59", "R13"], ["HLX-60", null]].map(([r, rel]) => feat(r as string, long, { release: rel }));
    Object.assign(row, { open: five, tracks: five.map((f) => track(f.ref, long, "build A*", null)), next_ready: feat("HLX-61", long, { status: "Ready", open_since: null }) });
    await show();
    expect(texts(".of-n", pj())).toEqual(["17th", "18th", "19th"]);
    expect([text(".of-more", pj()), hrefs(".of-more"), pj().querySelector(".of-more")!.previousElementSibling!.getAttribute("data-feature")]).toEqual(["2 more open HLX-9, HLX-60", ["#project/helix/progress"], "HLX-59"]);
    // Their blocks are all drawn open, and what is cut at two lines is whole in its title.
    expect(pj().querySelectorAll(".rt i.open")).toHaveLength(3);
    expect([...pj().querySelectorAll(".of-t, .pj-n")].map((a) => a.getAttribute("title"))).toEqual(Array(4).fill(long));
    await go("#project/helix/progress");
    expect(texts(".prel .of-n")).toEqual(["17th", "18th", "19th", "R4", "no release"]);
    expect(view().querySelector(".prel :is(.of-more, .of-t[title])")).toBeNull();
    // Three have no such line.
    opened = "";
    Object.assign(row, { open: five.slice(0, 3), tracks: (row["tracks"] as unknown[]).slice(0, 3) });
    await show("#overview");
    expect([pj().querySelectorAll(".of").length, pj().querySelector(".of-more")]).toEqual([3, null]);
  });

  it("the same drawing is on the project's Progress", async () => {
    await show("#overview");
    const drawn = (at: Element) => [at.querySelector(".rl")!.outerHTML, ...[...at.querySelectorAll(".of")].map((x) => x.outerHTML.replace(/ title="Import[^"]*"/, ""))];
    const onRow = drawn(pj());
    await go("#project/helix/progress");
    const card = view().querySelector(".prel")!;
    expect(drawn(card)).toEqual(onRow);
    expect(onRow).toHaveLength(2);
    expect([text(".rel-line", card), hrefs(".card-l", card), hrefs(".of a", card)]).toEqual(["R13 One model for every report", ["#project/helix/roadmap"], ["#feature/helix/HLX-57"]]);
  });

  it("on Progress too: no feature open, a release all done, no open release, and an older broker's", async () => {
    Object.assign(row, { open: [], tracks: [] });
    await show("#project/helix/progress");
    expect(text(".prel .pj-0")).toBe("No feature open");
    row["release"] = release("R13", "One model for every report", 27, 27);
    await show("#project/helix/progress");
    expect(text(".prel .pj-w")).toBe("All done. Waits for your approval");
    row["release"] = null;
    await show("#project/helix/progress");
    expect(text(".prel .pj-0")).toBe("No open release");
    Object.assign(row, { release: release("R13", "One model for every report", 16, 27), open: [F57] });
    delete row["tracks"];
    await show("#project/helix/progress");
    expect(text(".prel .of-s")).toBe("Its sessions aren't known: this BobNet doesn't send them yet.");
    // Nor what is open, while the Overview's read hasn't come.
    world.reads["overview"] = () => { throw new Error("unread"); };
    opened = "";
    await show("#project/helix/progress");
    expect(text(".prel .pj-0")).toBe("What is open isn't known");
  });
});
