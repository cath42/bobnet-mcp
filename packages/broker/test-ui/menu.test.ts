import { beforeEach, describe, expect, it } from "vitest";
import { $, FakeSocket, changed, click, go, iso, open, project, refuse, report, sent, settle, snapshot, text, texts, tok, view, worker, world, type Op } from "./page.ts";

// The menu, the addresses and the project's page with its four tabs (BOB-372; design/BOB-363/spec.md), on a fake
// broker's reads. What each tab does is in roadmap, features, project and dashboard; here: where things are, old links
// and new, and what a read that failed, hasn't come or an older broker's says.

const BOBNET = project("bobnet", "BobNet", "BOB"), HELIX = project("helix", "Helix", "LAND");
const PROJECTS = [BOBNET, HELIX];
const DAY = 24 * 60;
const feat = (ref: string, status: string, title: string, over: Record<string, unknown> = {}) => ({ ref, kind: "feature", type: "increment", status, title, parent: null, release: "R2", ord: 1, labels: [], progress: { checked: 0, total: 0 }, tasks: { done: 0, total: 0 }, own: { checked: 0, total: 0 }, done_at: null, open_since: null, archived_at: null, ...over });
const release = { ref: "R2", title: "R2 Edit and audit", goal: null, status: "open", ord: 1, spec_url: null, closed_at: null, closed_by: null, features: { done: 1, total: 2 }, backlog: { items: 1, bugs: 0, oldest: iso(DAY) } };
const item = (ref: string, min: number, over: Record<string, unknown> = {}) => ({ ...feat(ref, "Draft", `${ref} title`), kind: "backlog", type: "task", release: null, created_at: iso(min), casper_words: null, parent_hint: null, blocks_use: false, ...over });
const ss = { feature: "LAND-50", kind: "build", label: "B" };
const usage = (op: Op) => {
  const n = op["days"] as number, pad = (x: number) => String(x).padStart(2, "0");
  const day = (back: number) => { const d = new Date(); d.setDate(d.getDate() - back); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const point = { raw: tok(1e6), weighted: 1e6, unknown: 0, calls: 1, by_model: [], by_role: [], top: [] };
  return { weights: { read_at: "2026-11-22", rows: [] }, tz: op["tz"], days: Array.from({ length: n }, (_, i) => day(n - 1 - i)), projects: PROJECTS.map((p) => ({ project: p.key, name: p.name, lost: 0, points: Array.from({ length: n }, () => point) })) };
};

let page: Record<string, unknown>;
let items: unknown[];
let settled: unknown[];
beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  world.laptops = [];
  items = [item("LAND-90", 3 * DAY), item("LAND-91", 20 * DAY, { type: "bug" }), item("LAND-92", 30 * DAY)];
  settled = [];
  page = {
    release: { ...release, number: 2 }, done_unclosed: [], waits: [], tracks: [], ci: [], lands: [], sessions: [], other_runs: [], usage: {}, more: {},
    backlog: { ready: [], sessions_estimate: null, no_criteria: [{ ref: "LAND-51", title: "x" }], triage: { count: 3, oldest: null }, release: { ref: "R2", todo: 1, ready: 0 }, thin: true },
  };
  world.reads = {
    projects: () => ({ projects: PROJECTS }),
    overview: () => ({ projects: PROJECTS.map((p) => ({ project: p, release, release_number: 2, open: [], next_ready: null, waits_on_you: null, backlog: { items: 3, bugs: 1, oldest: iso(30 * DAY) }, no_release: { items: 0, bugs: 0, oldest: null }, ci: [] })) }),
    waits: () => ({ waits: ["bobnet", "helix"].map((p) => ({ project: p, ref: p === "helix" ? "Q-7" : "Q-3", kind: "question", text: `${p} asks`, feature: null, since: iso(60), blocking: false, holds: { sessions: [], items: [] }, waiting_sessions: [], asked_by: "Mario@mbp-1", recommended: null, context: null, needed_before: null, edits: [] })), answered: [] }),
    status: (op: Op) => ({ at: iso(0), since: op["since"], projects: op["project"] ? [{ project: op["project"], name: "x", stuck: { settled }, more: {} }] : [] }),
    list: (op: Op) => (op["of"] === "releases" ? { releases: [release], total: 1, cursor: null } : op["of"] === "backlog" ? { items, total: items.length, cursor: null } : { items: [feat("LAND-49", "Done", "Build"), feat("LAND-50", "In Progress", "Edit a tract", { open_since: iso(300) })], total: 2, cursor: null }),
    project: (op: Op) => ({ project: PROJECTS.find((p) => p.key === op["project"]), ...page }),
    usage,
    library: () => ({ library: null, standard: { sections: [] }, now: iso(0) }),
  };
});

const menu = () => [...$("tabs").querySelectorAll("a")].map((a) => a.textContent!.replace(/\s*\d*$/, "").trim());
const lit = () => texts("#tabs [aria-current]", document).map((t) => t.replace(/ \d+$/, ""));
const card = (cls: string) => view().querySelector(`.${cls}`)!;

describe("the menu (c1; AC 15)", () => {
  it("is exactly Overview, Agents, Needs you, Usage, with no Projects menu; Capture and the connection stay in the header", async () => {
    await open("#overview");
    expect(menu()).toEqual(["Overview", "Agents", "Needs you", "Usage"]);
    expect([...$("tabs").children].every((x) => x.tagName === "A")).toBe(true);
    expect(document.querySelector("#pm-btn, #pm-pop")).toBeNull();
    const header = document.querySelector("header")!;
    expect([header.contains($("capture-open")), $("capture-open").hidden, header.contains($("conn")), $("conn").getAttribute("href")]).toEqual([true, false, true, "#laptops"]);
    expect($("needs-n").textContent).toBe("2");
  });

  it("lights each screen's item: a project, its library and a feature under Overview, laptops under Agents", async () => {
    await open("#overview");
    for (const [hash, item] of [["#overview", "Overview"], ["#agents", "Agents"], ["#needs", "Needs you"], ["#usage", "Usage"], ["#project/helix/triage", "Overview"], ["#library/helix", "Overview"], ["#feature/helix/LAND-50", "Overview"], ["#laptops", "Agents"]] as const) {
      await go(hash);
      expect([hash, lit()]).toEqual([hash, [item]]);
    }
  });

  it("shows no count while what needs him isn't known", async () => {
    world.reads["waits"] = () => refuse("The board can't be reached");
    await open("#overview");
    expect($("needs-n").textContent).toBe("");
  });
});

describe("links, old and new (c2; AC 15)", () => {
  const LINKS: Array<[string, string]> = [
    ["#now", "#overview"], ["#projects", "#overview"], ["#sessions", "#overview"], ["#sessions/helix", "#overview"], ["#sessions/%E0%A4%A", "#overview"],
    ["#status", "#overview"], ["#status/helix", "#project/helix/progress"], ["#status/helix/stuck", "#project/helix/progress"], ["#status/needs", "#needs"], ["#waits", "#needs"], ["#ask", "#needs"], ["#ask/Q-7", "#needs/Q-7"],
    ["#roadmap/helix", "#project/helix/roadmap"], ["#roadmap/helix/edit", "#project/helix/roadmap/edit"],
    ["#features/helix", "#project/helix/features"], ["#triage/helix", "#project/helix/triage"], ["#triage/helix/edit", "#project/helix/triage/edit"],
    ["#project/helix", "#project/helix/progress"], ["#project/helix?weigh=1", "#project/helix/progress?weigh=1"], ["#project/helix/nonsense", "#project/helix/progress"],
    ["#project/helix/library", "#library/helix"], ["#project/helix/library/decisions", "#library/helix/decisions"],
    ["#project/helix/library/data/My%20view/a%2Fb", "#library/helix/data/My%20view/a%2Fb"],
    ["#feature/LAND-50", "#feature/helix/LAND-50"], ["#feature/BOB-4", "#feature/bobnet/BOB-4"], ["#feature/helix", "#project/helix/features"],
  ];
  const STAND = ["#overview", "#agents", "#needs", "#needs/Q-7", "#usage", "#usage/helix", "#project/helix/progress", "#project/helix/roadmap", "#project/helix/roadmap/edit", "#project/helix/features", "#project/helix/triage", "#project/helix/triage/edit", "#library/helix", "#library/helix/decisions", "#feature/helix/LAND-50", "#laptops", "#rules"];

  it.each(LINKS)("%s goes to %s", async (from, to) => {
    await open(from);
    expect(location.hash).toBe(to);
    // It draws, whatever it is.
    expect(view().textContent!.length).toBeGreaterThan(0);
  });

  it("goes there from an open page too, and one that stands stays as it is", async () => {
    await open("#overview");
    for (const [from, to] of [...LINKS, ...STAND.map((h) => [h, h] as const)]) {
      await go(from);
      expect([from, location.hash]).toEqual([from, to]);
    }
  }, 40_000);

  it("without a project opens the one last looked at, on this device after a reload too, else the first", async () => {
    await open("#roadmap");
    expect([location.hash, text(".p-h")]).toEqual(["#project/bobnet/roadmap", "BobNet"]);
    await go("#project/helix/progress");
    for (const [from, to] of [["#roadmap", "roadmap"], ["#features", "features"], ["#triage", "triage"], ["#feature", "features"], ["#project", "progress"]] as const) {
      await go(from);
      expect([from, location.hash]).toEqual([from, `#project/helix/${to}`]);
    }
    await open("#triage");
    expect([location.hash, text(".p-h")]).toEqual(["#project/helix/triage", "Helix"]);
    // One that left BobNet is no longer the last.
    localStorage.setItem("bobnet.project", "gone");
    world.reads["projects"] = () => ({ projects: [BOBNET] });
    await open("#overview");
    await go("#features");
    expect(location.hash).toBe("#project/bobnet/features");
  }, 20_000);

  it("says where Sessions went, once", async () => {
    await open("#sessions");
    expect([$("toast").hidden, $("toast").textContent]).toEqual([false, "Sessions moved: who ran is on each project's Progress; laptops and agents are under Agents."]);
    $("toast").hidden = true;
    await go("#overview");
    expect($("toast").hidden).toBe(true);
  });

  it("an ask's link lists it whatever project was picked, and brings it into view", async () => {
    await open("#needs");
    await click([...view().querySelectorAll(".seg.filters button")].find((b) => b.textContent!.startsWith("BobNet")));
    expect(texts(".l-t")).toEqual(["bobnet asks"]);
    let by = 0;
    window.scrollBy = ((_: number, y: number) => { by = y; }) as typeof window.scrollBy;
    const rect = Element.prototype.getBoundingClientRect;
    Element.prototype.getBoundingClientRect = function (this: Element) { return { ...rect.call(this), top: this.getAttribute("data-ref") === "Q-7" ? 700 : 0, bottom: 0 } as DOMRect; };
    await go("#ask/Q-7");
    Element.prototype.getBoundingClientRect = rect;
    expect([location.hash, texts(".l-t").includes("helix asks"), by]).toEqual(["#needs/Q-7", true, 692]);
  });

  it("the laptops, the agents and the rules are still reached, from the header and from Agents", async () => {
    await open("#overview");
    await go($("conn").getAttribute("href")!);
    const heads = () => texts("h2").map((t) => t.replace(/ \d.*$/, "").trim());
    expect(heads()).toEqual(["Laptops and rules", "Laptops", "On BobNet"]);
    // The rules by a tap on their tab.
    const tab = [...view().querySelectorAll<HTMLAnchorElement>(".p-tabs a")].find((a) => a.textContent === "Rules")!;
    await click(tab);
    await settle();
    expect([location.hash, heads(), text('.p-tabs [aria-current="page"]')]).toEqual(["#rules", ["Laptops and rules", "Rules for every project", "Make an agent global admin"], "Rules"]);
    await go("#agents");
    expect([text(".p-h"), view().querySelector(".lap-l")!.getAttribute("href")]).toEqual(["Agents", "#laptops"]);
  });
});

describe("a project's page (c3; AC 6, 13)", () => {
  it("opens from its row on the Overview, with its name, lead, Library and four tabs, the way back on top", async () => {
    await open("#overview");
    await go(view().querySelector('.pj[data-project="helix"] h3 a')!.getAttribute("href")!);
    expect([text(".p-h"), text(".p-who"), view().querySelector(".p-who a")!.getAttribute("href")]).toEqual(["Helix", "Lead LeadLAND, on mbp-1. Product owner PoLAND", "#laptops"]);
    expect([text(".p-top .back"), view().querySelector(".p-top .back")!.getAttribute("href")]).toEqual(["Overview", "#overview"]);
    expect([text(".p-lib"), view().querySelector(".p-lib")!.getAttribute("href")]).toEqual(["Library", "#library/helix"]);
    const tabs = [...view().querySelectorAll(".p-tabs a")];
    expect(tabs.map((a) => [a.textContent, a.getAttribute("href"), a.getAttribute("aria-current")])).toEqual([
      ["Progress", "#project/helix/progress", "page"], ["Roadmap", "#project/helix/roadmap", null], ["Features", "#project/helix/features", null], ["Triage 3", "#project/helix/triage", null]]);
    for (const a of tabs) {
      await go(a.getAttribute("href")!);
      expect([view().querySelector(".p-tabs [aria-current]")!.getAttribute("href"), text(".p-h"), text(".p-lib"), lit()]).toEqual([a.getAttribute("href"), "Helix", "Library", ["Overview"]]);
    }
    await go("#library/helix");
    expect([text(".p-h"), text(".back"), view().querySelector(".back")!.getAttribute("href")]).toEqual(["Helix's library", "Helix", "#project/helix/progress"]);
  });

  it("each tab is today's screen, its gates included and kept in the address", async () => {
    await open("#project/helix/roadmap");
    expect(text("#rel-R2 .rel-h b")).toBe("R2 Edit and audit");
    expect(view().querySelector("select.move")).toBeNull();
    await click(view().querySelector(".gates-btn"));
    await go(location.hash);
    expect([location.hash, view().querySelectorAll("select.move").length, texts(".rel-h .gate button")]).toEqual(["#project/helix/roadmap/edit", 2, ["Earlier", "Later", "Close release"]]);
    await go("#project/helix/features");
    expect([...view().querySelectorAll(".flist.big li")].map((li) => li.getAttribute("data-ref"))).toEqual(["LAND-50", "LAND-49"]);
    await go("#project/helix/triage");
    expect(texts("ul.triage .id")).toEqual(["LAND-91", "LAND-92", "LAND-90"]);
    await click(view().querySelector(".gates-btn"));
    await go(location.hash);
    expect([location.hash, view().querySelectorAll("select.move").length]).toEqual(["#project/helix/triage/edit", 3]);
  });

  it("has no count on Triage while the backlog isn't known", async () => {
    world.reads["overview"] = () => refuse("The board can't be reached");
    await open("#project/helix/features");
    expect(text(".p-tabs a:last-child")).toBe("Triage");
  });

  it("captures into the project whose page shows", async () => {
    await open("#project/helix/progress");
    await click($("capture-open"));
    expect(text('.seg [aria-pressed="true"]', $("capture"))).toBe("Helix");
  });
});

describe("Progress (c4; AC 17)", () => {
  it("has the release's done features folded, the lands with their step, and what settled by itself", async () => {
    page["lands"] = [
      { agent: "Luigi", laptop: "ubu1", session: ss, status: "passed", ended_at: iso(5) },
      { agent: "Toad", laptop: "ubu1", session: null, status: "failed", ended_at: iso(50) },
      { agent: "", laptop: "ubu1", session: null, status: "cancelled", ended_at: iso(55) },
    ];
    settled = [{ kind: "runs", entry: { id: "w", agent: "Rosa", role: "rosa", session: ss, outcome: "lost", reason: null, ended_at: iso(500), laptop: "ubu1" }, settled_at: iso(400) }];
    await open("#project/helix/progress");
    expect([text(".pfeats h3"), text(".pfeats .pdone"), texts(".pfeats li .id")]).toEqual(["Features in R2 2", "1 done", ["LAND-50"]]);
    expect(texts(".plands .e-t")).toEqual(["Luigi's land", "Toad's land", "A land"]);
    expect(texts(".plands .e-m")).toEqual(["landed · LAND-50build B", "failed · outside any session", "cancelled · outside any session"]);
    expect(card("plands").querySelector("li[data-status='failed'] .bad-t")).not.toBeNull();
    expect([text(".psettled .e-t"), text(".psettled .e-m")]).toEqual(["Rosa's run on LAND-50 build B was lost", "settled · LAND-50"]);
    // One status read of this project over the page's days.
    const reads = sent("status").filter((f) => f.op!["project"]);
    expect(reads).toHaveLength(1);
    expect(reads[0]!.op!["project"]).toBe("helix");
    expect(Math.round((Date.now() - Date.parse(reads[0]!.op!["since"] as string)) / 86_400_000)).toBeGreaterThanOrEqual(13);
  });

  it("notes that nothing in the release is Ready, and only then", async () => {
    await open("#project/helix/progress");
    expect(text(".prog-unready b")).toBe("Nothing in R2 is Ready");
    (page["backlog"] as { release: { ready: number } }).release.ready = 1;
    changed("helix");
    await settle();
    expect(view().querySelector(".prog-unready")).toBeNull();
  });

  it("says none only of what was read and is none", async () => {
    world.reads["waits"] = () => ({ waits: [], answered: [] });
    page = { ...page, release: null };
    await open("#project/helix/progress");
    expect(["prel", "pwaits", "prun", "plate", "pci", "plands", "psettled"].map((c) => text(`.${c} > .card > p`))).toEqual([
      "No open release", "Nothing here needs you.", "Nobody is running.", "Nobody ran in the last 14 days.", "No check has run yet.", "No land in the last 24 hours.", "No problem settled in the last 14 days."]);
  });

  it("shows six checks, the one that ran last first, and the rest on Show all", async () => {
    const overview = world.reads["overview"]!;
    // One time for the seven that ended together: a clock that ticks between them would put the later ones first.
    const together = iso(90);
    const check = (n: number) => ({ name: `deploy ${n}`, runs: [{ name: `deploy ${n}`, branch: "main", status: "passed", sha: "4be01c77aa", url: null, started_at: iso(200), ended_at: n === 7 ? null : n === 8 ? iso(5) : together, agent: null }] });
    world.reads["overview"] = (op) => ({ projects: (overview(op) as { projects: object[] }).projects.map((row) => ({ ...row, ci: Array.from({ length: 9 }, (_, i) => check(i)) })) });
    await open("#project/helix/progress");
    expect(texts(".pci .ci-name b")).toEqual(["deploy 7", "deploy 8", "deploy 0", "deploy 1", "deploy 2", "deploy 3"]);
    const more = [...card("pci").querySelectorAll("button")].find((b) => b.textContent === "Show all 9 checks")!;
    await click(more);
    expect(texts(".pci .ci-name b")).toHaveLength(9);
  });

  it("an older broker without lands, plans or checks: each isn't known, never none", async () => {
    delete page["lands"];
    delete page["tracks"];
    const overview = world.reads["overview"]!;
    world.reads["overview"] = (op) => ({ projects: (overview(op) as { projects: Array<Record<string, unknown>> }).projects.map(({ ci: _, ...row }) => ({ ...row, open: [feat("LAND-50", "In Progress", "Edit a tract", { open_since: iso(300) })] })) });
    await open("#project/helix/progress");
    expect(text(".plands p")).toBe("Its lands aren't known: this BobNet doesn't send them yet.");
    expect(text(".prel .of-s")).toBe("Its sessions aren't known: this BobNet doesn't send them yet.");
    expect(text(".pci p")).toBe("Its checks aren't known: this BobNet doesn't send them.");
  });

  const NONE = /\b(no|none|nobody|nothing|0)\b/i;
  const PARTS = ["prel", "pwaits", "prun", "pfeats", "plate", "pci", "plands", "psettled", "puse"];
  it("while its reads haven't come, no part says none or how many", async () => {
    world.reads = { projects: world.reads["projects"]! };
    // Nor have the laptops' reports: the first dashboard reply isn't in.
    const send = FakeSocket.prototype.send;
    FakeSocket.prototype.send = function (data) { if (!data.includes('"t":"dashboard"')) send.call(this, data); };
    try { await open("#project/helix/progress"); } finally { FakeSocket.prototype.send = send; }
    for (const c of PARTS) {
      expect([c, card(c).textContent]).toEqual([c, expect.stringMatching(/Reading/)]);
      expect([c, card(c).textContent!.replace(/last \d+ (days|hours)/, "")]).toEqual([c, expect.not.stringMatching(NONE)]);
      expect(card(c).querySelector("h3 .count")?.textContent ?? "").not.toMatch(/^\d/);
    }
  });

  it("when every read fails, each says it couldn't be read, and Retry reads them again", async () => {
    const reads = world.reads;
    world.reads = Object.fromEntries(Object.keys(reads).map((k) => [k, k === "projects" ? reads[k]! : () => refuse("The board can't be reached")]));
    await open("#project/helix/progress");
    for (const c of PARTS.filter((c) => c !== "prun")) {
      expect([c, card(c).textContent]).toEqual([c, expect.stringMatching(/couldn't be read/)]);
      expect([c, card(c).textContent!.replace(/last \d+ (days|hours)/, "")]).toEqual([c, expect.not.stringMatching(NONE)]);
    }
    world.reads = reads;
    await click(view().querySelector(".banner.down button"));
    await settle();
    expect(text(".rel-line b")).toBe("R2 Edit and audit");
    expect(text(".psettled p")).toBe("No problem settled in the last 14 days.");
  });

  it("a read that fails after one that came keeps what it had, and says from when", async () => {
    await open("#project/helix/progress");
    for (const op of ["project", "status", "waits"]) world.reads[op] = () => refuse("The board can't be reached");
    changed("helix");
    await settle(700);
    expect(text(".banner.down b")).toBe("The board couldn't be read again");
    expect(text(".rel-line b")).toBe("R2 Edit and audit");
    expect(text(".pwaits p.muted")).toMatch(/^What needs you couldn't be read again\. This is from \d\d:\d\d\.$/);
    expect(text(".pwaits h3")).toBe("Needs you");
    expect(text(".psettled p")).toMatch(/^It couldn't be read again\. This is from \d\d:\d\d\.$/);
  });

  it("who runs is the laptops' to say: with its agents once they report", async () => {
    await open("#project/helix/progress");
    report("mbp-1", snapshot([worker({ project: "helix", session: "LAND-50 build B" })]));
    await settle();
    expect([text(".prun h3"), text(".prun .ag-n")]).toEqual(["Agents running 1", "Luigi build B"]);
  });
});

describe("Triage's backlog health (c4; AC 17)", () => {
  it("is on top: how many, bugs, their ages, and what is ready to start or lacks criteria", async () => {
    await open("#project/helix/triage");
    expect(view().querySelector(".p-tabs")!.nextElementSibling!.className).toBe("card health");
    expect(texts(".health .totals div")).toEqual(["3to triage", "1open bugs", "30 doldest", "20 dmedian age", "1captured this week"]);
    expect(text(".h-ready span")).toBe("Nothing is ready to start, 1 without criteria");
    expect(view().querySelector(".h-ready a")!.getAttribute("href")).toBe("#project/helix/features");
    (page["backlog"] as { ready: unknown[] }).ready = [{ ref: "LAND-52", title: "y", release: "R2", criteria: 3 }];
    changed("helix");
    await settle();
    expect(text(".h-ready span")).toBe("1 feature ready to start, 1 without criteria");
  });

  it("leaves out what is Done: it is no open bug, and nobody's to triage", async () => {
    items = [...items, { ...(items[0] as object), ref: "LAND-999", type: "bug", status: "Done", blocks_use: true }];
    await open("#project/helix/triage");
    expect(texts(".health .totals div").slice(0, 2)).toEqual(["3to triage", "1open bugs"]);
    expect(view().querySelectorAll("ul.triage > li")).toHaveLength(3);
  });

  it("says when it can't be read, never none, nor that there is nothing to triage", async () => {
    world.reads["project"] = () => refuse("The board can't be reached");
    await open("#project/helix/triage");
    expect(text(".h-ready")).toBe("What is ready couldn't be read. Retry");
    expect(view().querySelectorAll("ul.triage > li")).toHaveLength(3);
    world.reads["list"] = () => refuse("The board can't be reached");
    await open("#project/helix/triage");
    expect(text(".banner.down")).toBe("Board unavailableThe board can't be reachedRetry");
    expect(view().querySelector(".health .totals")).toBeNull();
    expect(view().textContent).not.toMatch(/Nothing to triage/);
    items = [];
    world.reads["list"] = (op) => (op["of"] === "releases" ? { releases: [release], cursor: null } : { items, cursor: null });
    await click(view().querySelector(".banner.down button"));
    await settle();
    expect(text(".empty-card")).toBe("Nothing to triage in Helix. Capture something with + Capture; it lands here.");
  });

  it("says once that the board can't be read, and one Retry reads both; what is ready stands when that was read (BOB-413, 11)", async () => {
    const list = world.reads["list"]!, ready = world.reads["project"]!;
    world.reads["list"] = () => refuse("The board can't be reached");
    await open("#project/helix/triage");
    expect([text(".banner.down b"), text(".health .h-ready span")]).toEqual(["Board unavailable", expect.stringMatching(/ready to start|Nothing is ready/)]);
    world.reads["project"] = () => refuse("The board can't be reached");
    await open("#project/helix/triage");
    expect(view().querySelector(".health")).toBeNull();
    expect([...view().querySelectorAll("button")].filter((b) => b.textContent === "Retry")).toHaveLength(1);
    Object.assign(world.reads, { list, project: ready });
    await click(view().querySelector(".banner.down button"));
    await settle();
    expect(view().querySelector(".banner.down")).toBeNull();
    expect(view().querySelectorAll("ul.triage > li")).toHaveLength(3);
    expect(text(".h-ready span")).toMatch(/ready to start|Nothing is ready/);
  });
});
