import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { percent, shareOf } from "../public/efficiency.js";
import { changed, click, go, iso, open, project, refuse, sent, settle, snapshot, text, texts, view, worker, world } from "./page.ts";

// The Efficiency page (BOB-376; design/BOB-359/spec.md, "Efficiency" and "Efficiency (24)"; ADR 0022 §5), on a fake broker.
// The clock is held (BOB-381).

const NOW = new Date(2026, 11, 24, 11, 0).getTime(), M = 1_000_000;
type Counts = { runs: number; built: number; fixes: number; blockers: number; majors: number; sent_back: number; fix_sessions: number };
/** `used`: all its tokens and what of them went to fixes, in millions; `found`: blockers, majors, sent back, fix sessions. */
const c = (runs: number, used: [number, number], found: [number, number, number, number] = [0, 0, 0, 0]): Counts =>
  ({ runs, built: (used[0] - used[1]) * M, fixes: used[1] * M, blockers: found[0], majors: found[1], sent_back: found[2], fix_sessions: found[3] });
const OPUS = "claude-opus-5-5", SONNET = "claude-sonnet-5-5";
const NONE = { blockers: 0, majors: 0, sent_back: 0, fixes: 0 };
/** The design's sample, most tokens first as the read has it. */
const sample = () => ({
  since: "2026-11-24T17:00:00.000Z", reviews: 41, total: c(140, [273, 44.1], [18, 74, 30, 48]),
  by_role: [{ project: "bobnet", role: "architect", ...c(14, [24, 1.3], [0, 3, 1, 2]) }, { project: "bobnet", role: "builder", ...c(103, [211, 38.7], [17, 62, 25, 40]) }, { project: "helix", role: "designer", ...c(23, [38, 4.1], [1, 9, 4, 6]) }],
  by_model: [{ model: OPUS, ...c(69, [151, 14.7], [3, 22, 8, 14]) }, { model: SONNET, ...c(71, [122, 29.4], [15, 52, 22, 34]) }, { model: null, ...c(2, [1, 0]) }],
  by_effort: [{ effort: "high", ...c(90, [192, 20.8], [6, 33, 12, 21]) }, { effort: "medium", ...c(50, [81, 23.3], [12, 41, 18, 27]) }, { effort: null, ...c(1, [1, 0]) }],
  by_setup: [
    { project: "bobnet", role: "builder", model: OPUS, effort: "high", ...c(38, [96, 11.2], [3, 14, 5, 9]) }, { project: "bobnet", role: "builder", model: SONNET, effort: "medium", ...c(44, [74, 21.4], [11, 37, 16, 24]) },
    { project: "helix", role: "designer", model: SONNET, effort: "medium", ...c(9, [7, 1.9], [1, 4, 2, 3]) }, { project: "helix", role: "designer", model: null, effort: null, ...c(10, [6, 0]) },
  ],
  unattributed: { blockers: 1, majors: 6, sent_back: 2, fixes: 3.2 * M },
});
let reply: ReturnType<typeof sample>;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  localStorage.clear();
  sessionStorage.clear();
  reply = sample();
  world.laptops = [];
  world.boards = [];
  world.reads = {
    projects: () => ({ projects: [project("bobnet", "BobNet", "BOB"), project("helix", "Helix", "HLX")] }), overview: () => ({ projects: [] }), waits: () => ({ waits: [], answered: [] }),
    status: (op) => ({ at: new Date().toISOString(), since: op["since"], projects: [] }), project: () => ({ sessions: [], other_runs: [] }), efficiency: () => reply,
  };
});
afterEach(() => { vi.useRealTimers(); });

const rows = () => [...view().querySelectorAll<HTMLElement>(".ef tbody tr")];
const cells = (r: HTMLElement) => [text(".ef-r", r), text(".ef-runs", r), text(".ef-n", r)];
const counts = (r: HTMLElement) => [...r.querySelectorAll<HTMLElement>(".ef-c")].map((x) => `${x.dataset["label"]} ${x.textContent}`);
const names = () => texts(".ef-r");
const left = (el: Element | null) => el?.getAttribute("style")?.replace(/[ ;]/g, "") ?? null;
const pick = (label: string) => click([...view().querySelectorAll(".ef-s button")].find((b) => b.textContent === label));
const pressed = () => texts('.ef-s [aria-pressed="true"]');

describe("where it opens from (BOB-376 c1)", () => {
  it("is beside the Overview's Agents running and in the Agents screen's head, and leads back to Agents", async () => {
    await open("#overview");
    expect([text(".ov-agents h2"), view().querySelector(".ov-agents .h-row > a")!.getAttribute("href"), text(".ov-agents .h-link")]).toEqual(["Agents running", "#efficiency", "Efficiency"]);
    // It is read only when it opens.
    expect(sent("efficiency")).toHaveLength(0);
    await go("#agents");
    expect([view().querySelector(".p-top > .h-link")!.getAttribute("href"), text(".p-top")]).toEqual(["#efficiency", "AgentsNone runningEfficiency How much work came back"]);
    expect(sent("efficiency")).toHaveLength(0);
    await go("#efficiency");
    expect([text("h2"), text(".pg-h p"), text(".back"), view().querySelector(".back")!.getAttribute("href")]).toEqual(["Efficiency", "How much work came back, by how the agent was set up. Last 30 days, every project.", "Agents", "#agents"]);
    expect([document.querySelector('#tabs [aria-current="page"]')!.textContent, view().classList.contains("wide")]).toEqual(["Agents", true]);
    expect(sent("efficiency").map((f) => f.op)).toEqual([{ op: "efficiency", days: 30 }]);
    // Read once, its share stands on Agents' band, and isn't asked for again there.
    await go("#agents");
    expect([text(".p-top > .h-link"), sent("efficiency").length]).toEqual(["16% Efficiency of tokens went to fixes, 30 days", 1]);
  });
});

describe("what went to fixes, and the splits (c1, c4)", () => {
  it("writes a role that is an agent's as the Agents screen writes the agent, in All three too; any other with its capital", async () => {
    world.laptops = [{ laptop: "mbp-1", at: iso(0), snapshot: snapshot([worker({ id: "w_h", name: "HoWard", role: "howard" })]) }] as typeof world.laptops;
    reply.by_role[1]!.role = reply.by_setup[0]!.role = "howard";
    await open("#efficiency");
    expect(texts(".ef-r b")).toEqual(["HoWard", "Designer", "Architect"]);
    await pick("All three");
    expect(texts(".ef-r b")).toContain("HoWard, Opus 5.5, high");
  });

  it("says about how much went to fixes, then a row per role: its runs, share, tokens and the four counts per 10 runs", async () => {
    await open("#efficiency");
    expect(text(".ef-big")).toBe("about 16% of tokens went to fixing what a review sent back: about 44.1M of 273.0M, over 140 runs");
    expect(left(view().querySelector(".ef-bar i"))).toBe("width:16.2%");
    expect(texts(".ef thead th")).toEqual(["Role", "Tokens spent on fixes, of all it used", "Blockers", "Majors", "Tasks sent back", "Fix sessions"]);
    // The largest share first; a role is its project's.
    expect(rows().map(cells)).toEqual([
      ["Builder BobNet", "103 runs", "18% about 38.7M of 211.0M went to fixes"], ["Designer Helix", "23 runs", "11% about 4.1M of 38.0M went to fixes"], ["Architect BobNet", "14 runs", "5% about 1.3M of 24.0M went to fixes"],
    ]);
    expect(counts(rows()[0]!)).toEqual(["Blockers 1.7 17 in all", "Majors 6.0 62 in all", "Sent back 2.4 25 in all", "Fix sessions 3.9 40 in all"]);
    expect(rows().map((r) => r.dataset["above"])).toEqual(["true", "false", "false"]);
    expect(texts(".ef-notes p")).toEqual(["“About”, because a run’s tokens are split evenly over the tasks it took on.",
      "Blockers, majors, tasks sent back and fix sessions are per 10 runs, with the count under each; under 10 runs, only the count. The tick is the average of all runs; amber is above it."]);
    // What qualifies all of it stands right above the table.
    expect([text(".ef-say"), view().querySelector(".ef-say")!.nextElementSibling!.querySelector(".ef")]).toEqual(["These go together; it isn’t shown that one causes the other. Harder features may be given to one set-up more than another.", view().querySelector(".ef")]);
  });

  it("splits by model, effort or all three, in the address, the average's tick in its place and the read asked once", async () => {
    await open("#efficiency");
    const tick = left(view().querySelector(".ef-m u"));
    await pick("Model");
    expect([location.hash, pressed(), text(".ef thead th"), names()]).toEqual(["#efficiency/model", ["Model"], "Model", ["Sonnet 5.5", "Opus 5.5", "Default model"]]);
    await pick("Effort");
    expect([location.hash, text(".ef thead th"), names()]).toEqual(["#efficiency/effort", "Effort", ["Medium", "High", "Default effort"]]);
    await pick("All three");
    expect([location.hash, text(".ef thead th"), names()]).toEqual(["#efficiency/all", "Role, model, effort", ["Builder, Sonnet 5.5, medium BobNet", "Builder, Opus 5.5, high BobNet", "Designer, Sonnet 5.5, medium Helix", "Designer, default model, default effort Helix"]]);
    expect(left(view().querySelector(".ef-m u"))).toBe(tick);
    await pick("Role");
    expect([location.hash, pressed()]).toEqual(["#efficiency", ["Role"]]);
    expect(sent("efficiency")).toHaveLength(1);
    // A link holds its split; one that isn't is by role.
    await go("#efficiency/effort");
    expect(pressed()).toEqual(["Effort"]);
    await go("#efficiency/constructor");
    expect(pressed()).toEqual(["Role"]);
  });

  it("leaves the project out where there is one", async () => {
    reply.by_role = reply.by_role.filter((r) => r.project === "bobnet");
    await open("#efficiency");
    expect(names()).toEqual(["Builder", "Architect"]);
  });

  it("says none of what took nothing, draws all of it as full, and gives no share to a set-up that only fixed", async () => {
    reply.by_role = [{ project: "bobnet", role: "a", ...c(12, [10, 0]) }, { project: "bobnet", role: "b", ...c(12, [8, 8]) }, { project: "bobnet", role: "c", ...c(1, [0, 0]) }];
    await open("#efficiency");
    expect(rows().map(cells)).toEqual([["B", "12 runs", "100% about 8.0M of 8.0M went to fixes"], ["A", "12 runs", "0% none of 10.0M went to fixes"], ["C", "1 run, too few", "– all its tokens went to fixing earlier work, and count there"]]);
    expect(rows().map((r) => [left(r.querySelector(".ef-m i")), left(r.querySelector(".ef-m u"))])).toEqual([["width:100.0%", "left:16.2%"], [null, "left:16.2%"], [null, "left:16.2%"]]);
  });

  it("never says 0% of something, nor 100% of less than all", () => {
    expect([null, 0, 0.0004, 0.004, 0.0096, 0.155, 0.994, 0.9951, 1].map(percent)).toEqual(["–", "0%", "<0.1%", "0.4%", "1%", "16%", "99%", ">99%", "100%"]);
    expect([shareOf(c(1, [0, 0])), shareOf(c(1, [4, 1]))]).toEqual([null, 0.25]);
  });
});

describe("too few runs (c2)", () => {
  it("marks a row under 10 runs, not one with 10, and says that these go together, in every split", async () => {
    await open("#efficiency/all");
    expect(rows().map((r) => [text(".ef-runs", r), r.dataset["few"]])).toEqual([["44 runs", "false"], ["38 runs", "false"], ["9 runs, too few", "true"], ["10 runs", "false"]]);
    for (const label of ["Role", "Model", "Effort", "All three"]) {
      await pick(label);
      expect(text(".ef-say b")).toBe("These go together; it isn’t shown that one causes the other.");
    }
  });
});

describe("long lists: what gets a row (BOB-393; spec, Efficiency 24)", () => {
  const r = (project: string, role: string, counts: Counts) => ({ project, role, ...counts });
  const lines = () => [...view().querySelectorAll<HTMLElement>(".ef-l")].map((l) => [l.dataset["line"], text("button b", l), text(".ef-lu", l), l.querySelector("button")!.getAttribute("aria-expanded"), texts("li", l)]);
  const back = [r("bobnet", "few-high", c(3, [10, 9])), r("bobnet", "low", c(20, [100, 5])), r("helix", "found", c(1, [4, 0], [0, 1, 0, 0])), r("bobnet", "high", c(12, [50, 20], [1, 2, 0, 1]))];
  const quiet = [r("bobnet", "scout", c(11, [30, 0])), r("bobnet", "reader", c(18, [156.5, 0])), r("helix", "scout", c(14, [20, 0]))];
  const few = [r("bobnet", "guest", c(2, [1, 0])), r("helix", "fixer", c(1, [0, 0])), r("helix", "clerk", c(9, [7, 0]))];

  it("a row for what came back, those with enough runs first, each by share; the rest are two lines, closed", async () => {
    reply.by_role = [...few, ...back, ...quiet];
    await open("#efficiency");
    expect(rows().map((x) => [text(".ef-r b", x), x.dataset["few"]])).toEqual([["High", "false"], ["Low", "false"], ["Few-high", "true"], ["Found", "true"]]);
    expect(lines()).toEqual([
      ["quiet", "Nothing came back from 3 roles", "Reader · Scout, Helix · Scout, BobNet", "false", []], ["few", "3 more roles with too few runs to say", "Under 10 runs each, and nothing came back.", "false", []],
    ]);
    // Under 10 runs there is no rate, only the count.
    expect(counts(rows()[3]!)).toEqual(["Blockers – 0 in all", "Majors – 1 in all", "Sent back – 0 in all", "Fix sessions – 0 in all"]);
    expect(counts(rows()[0]!)[1]).toBe("Majors 1.7 2 in all");
  });

  it("opens to a short line each, most runs first; stays so over a new read, and another split or leaving closes it", async () => {
    reply.by_role = [...back, ...quiet, ...few];
    await open("#efficiency");
    const press = (id: string) => click(view().querySelector(`[data-line="${id}"] button`));
    await press("quiet");
    await press("few");
    const both = [["Reader BobNet 18 runs, 156.5M", "Scout Helix 14 runs, 20.0M", "Scout BobNet 11 runs, 30.0M"], ["Clerk Helix 9 runs, 7.0M", "Guest BobNet 2 runs, 1.0M", "Fixer Helix 1 run, all on earlier work"]];
    expect(lines().map((l) => [l[3], l[4]])).toEqual([["true", both[0]], ["true", both[1]]]);
    changed("bobnet");
    await settle();
    expect(lines().map((l) => l[3])).toEqual(["true", "true"]);
    await press("few");
    expect(lines().map((l) => l[3])).toEqual(["true", "false"]);
    await pick("Model");
    await pick("Role");
    expect(lines().map((l) => l[3])).toEqual(["false", "false"]);
    await press("few");
    await go("#agents");
    await go("#efficiency");
    expect(lines().map((l) => l[3])).toEqual(["false", "false"]);
  });

  it("a line stands for two or more: one alone is a row after the others; the noun is the split's", async () => {
    reply.by_role = [few[0]!, quiet[0]!, back[1]!];
    reply.by_setup = [...quiet, ...few].map((x) => ({ ...x, model: OPUS, effort: "high" }));
    await open("#efficiency");
    expect([texts(".ef-r b"), lines()]).toEqual([["Low", "Scout", "Guest"], []]);
    // Nothing came back anywhere: no column heads, the lines alone.
    await pick("All three");
    expect([view().querySelector(".ef"), lines().map((l) => l[1])]).toEqual([null, ["Nothing came back from 3 set-ups", "3 more set-ups with too few runs to say"]]);
    reply.by_setup = few.map((x) => ({ ...x, model: OPUS, effort: "high" }));
    changed("bobnet");
    await settle();
    expect(lines().map((l) => l[1])).toEqual(["3 set-ups with too few runs to say"]);
  });
});

describe("findings with no builder named (c4)", () => {
  it("counts them with what fixing them took, under the total and above the splits, in every split", async () => {
    await open("#efficiency");
    for (const label of ["Role", "Model", "Effort", "All three"]) {
      await pick(label);
      expect([view().querySelector(".ef-top")!.nextElementSibling!.className, view().querySelector(".ef-un")!.parentElement!.nextElementSibling!.className, text(".ef-un")]).toEqual(["ef-un", "ef-s", "9 findings with no builder named: 1 blocker, 6 majors and 2 tasks sent back. Fixing them took about 3.2M. They are in no row, nor in the 16%."]);
    }
  });

  it("leaves out a kind with none and a cost of 0, says one as one, and has no line with none", async () => {
    reply.unattributed = { ...NONE, majors: 1, fixes: 0.3 * M };
    await open("#efficiency");
    expect(text(".ef-un")).toBe("1 finding with no builder named: 1 major. Fixing it took about 300k. It is in no row, nor in the 16%.");
    reply.unattributed = { ...NONE, blockers: 2, sent_back: 1 };
    changed("bobnet");
    await settle();
    expect(text(".ef-un")).toBe("3 findings with no builder named: 2 blockers and 1 task sent back. They are in no row, nor in the 16%.");
    reply.unattributed = NONE;
    changed("bobnet");
    await settle();
    expect(text(".ef-un")).toBeNull();
  });
});

describe("what there is none of, or isn't known", () => {
  it("with no fixes at all says none, without about or a tick", async () => {
    Object.assign(reply, { total: c(14, [24, 0]), by_role: [{ project: "bobnet", role: "builder", ...c(14, [24, 0]) }], by_model: [], by_effort: [], by_setup: [], unattributed: NONE });
    await open("#efficiency");
    expect([text(".ef-big"), view().querySelector(".ef-bar i"), view().querySelector(".ef-m > *")]).toEqual(["0% of tokens went to fixing what a review sent back: none of 24.0M, over 14 runs", null, null]);
    expect(texts(".ef-notes p")[0]).toBe("Blockers, majors, tasks sent back and fix sessions are per 10 runs, with the count under each; under 10 runs, only the count.");
    expect(view().textContent).not.toMatch(/about/i);
  });

  it("with no review says so, and with no run for what they read still tells the findings", async () => {
    Object.assign(reply, { reviews: 0, total: c(0, [0, 0]), by_role: [], by_model: [], by_effort: [], by_setup: [], unattributed: NONE });
    await open("#efficiency");
    expect([text(".empty-card"), view().querySelector(".ef-top, .ef-s, .box")]).toEqual(["No review has closed in the last 30 days, so there is nothing to compare yet.", null]);
    Object.assign(reply, { reviews: 2, unattributed: { ...NONE, majors: 2 } });
    changed("bobnet");
    await settle();
    expect([text(".empty-card"), text(".box")]).toEqual(["2 reviews closed in the last 30 days, but no run is known for the work they read.", "2 findings with no builder named: 2 majors."]);
  });

  it("says a read that failed, reads again on Retry, and keeps what was read, from when", async () => {
    world.reads["efficiency"] = () => refuse("The board can't be reached.");
    await open("#efficiency");
    expect([text(".banner.down b"), text(".banner.down span"), view().querySelector(".ef-top, .empty-card")]).toEqual(["Efficiency couldn’t be read", "The board can't be reached.", null]);
    world.reads["efficiency"] = () => reply;
    await click(view().querySelector(".banner button"));
    await settle();
    expect([view().querySelector(".banner"), rows().length]).toEqual([null, 3]);
    world.reads["efficiency"] = () => refuse("The board can't be reached.");
    vi.setSystemTime(NOW + 5 * 60_000);
    changed("bobnet");
    await settle();
    expect([text(".banner.down span"), rows().length]).toEqual(["The board can't be reached. What shows is from 11:00.", 3]);
  });

  it("says that an older broker doesn't send it, and that it is being read until it is", async () => {
    world.reads["efficiency"] = () => refuse("Invalid input", "bad_frame");
    await open("#efficiency");
    expect([text(".empty-card"), view().querySelector(".banner")]).toEqual(["What went to fixes isn’t known: this BobNet doesn’t send it yet.", null]);
    delete world.reads["efficiency"];
    await open("#efficiency");
    expect(text(".empty-card")).toBe("Reading what went to fixes…");
  });

  it("has no money on it", async () => {
    await open("#efficiency/all");
    expect(view().textContent).not.toMatch(/[$€£]|\b(cost|price|USD)\b/i);
  });
});
