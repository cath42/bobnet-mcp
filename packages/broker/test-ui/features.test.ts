import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { $, changed, click, go, iso, open, project, refuse, report, settle, snapshot, text, texts, view, worker, world, type Op } from "./page.ts";

// Features (BOB-185; BOB-121 AC9): a project's features from the board service, by state and by words.

const PROJECTS = [project("bobnet", "BobNet", "BOB"), project("helix", "Helix", "LAND")];
const feat = (ref: string, status: string, title: string, over: Record<string, unknown> = {}) => ({ ref, kind: "feature", type: "increment", status, title, parent: null, release: "R2", ord: 1, labels: [], progress: { checked: 0, total: 0 }, tasks: { done: 0, total: 0 }, own: { checked: 0, total: 0 }, done_at: null, open_since: null, archived_at: null, ...over });
const rel = (ref: string, title: string) => ({ ref, title, goal: null, status: "open", ord: 1, spec_url: null, closed_at: null, closed_by: null, features: { done: 0, total: 1 }, backlog: { items: 0, bugs: 0, oldest: null } });
const RELEASES = { bobnet: [rel("R1", "R1 Central backlog view"), rel("R2", "R2 One orchestrator")], helix: [rel("R2", "Edit and audit")] } as Record<string, unknown[]>;
let features: Record<string, unknown[]>;

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  features = {
    bobnet: [
      feat("BOB-9", "Done", "Move Helix's board", { release: "R1", done_at: "2026-11-17T15:21:44.397Z" }),
      feat("BOB-1", "Done", "Central backlog prototype", { release: "R1", done_at: "2026-11-14T15:04:00.000Z", own: { checked: 11, total: 13 } }),
      feat("BOB-35", "Draft", "Status: recurring problems", { release: null, own: { checked: 0, total: 4 } }),
      feat("BOB-49", "Ready", "Waits on you is never stale", { own: { checked: 0, total: 8 } }),
      feat("BOB-33", "Draft", "Status tab: catch up after hours away", { open_since: iso(9000), own: { checked: 0, total: 1 } }),
      feat("BOB-121", "Ready", "Dashboard redesign, use case first", { open_since: iso(60), own: { checked: 6, total: 20 } }),
      feat("BOB-6", "Ready", "Start a session from the UI", { release: "R1", own: { checked: 0, total: 10 } }),
    ],
    helix: [feat("LAND-45", "Done", "Build and CI", { done_at: "2026-11-21T10:00:00Z" }), feat("LAND-50", "In Progress", "Edit a recorded tract", { open_since: iso(300), own: { checked: 5, total: 11 } })],
  };
  world.laptops = [{ laptop: "mbp-1", at: iso(0), snapshot: snapshot([worker({ session: "BOB-121 build E" })]) }];
  world.reads = {
    projects: () => ({ projects: PROJECTS }),
    overview: () => ({ projects: [] }),
    waits: () => ({ waits: [{ project: "bobnet", kind: "question", ref: "Q-6", feature: "BOB-49", text: "Which?", recommended: null, context: null, holds: { items: [], sessions: [] }, waiting_sessions: [], needed_before: null, asked_by: "Mario@mbp-1", since: iso(60), blocking: false, edits: [], stale: null, kept: null, fix: null }], answered: [] }),
    list: (op: Op) => { const items = (op["of"] === "releases" ? RELEASES : features)[op["project"] as string] ?? []; return op["of"] === "releases" ? { releases: items, total: items.length, cursor: null } : { items, total: items.length, cursor: null }; },
    status: (op: Op) => ({ at: new Date().toISOString(), since: op["since"], projects: [] }),
    project: (op: Op) => ({ project: PROJECTS.find((p) => p.key === op["project"]), release: null, done_unclosed: [], waits: [], backlog: { ready: [], sessions_estimate: null, no_criteria: [], triage: { count: 0, oldest: null }, release: null, thin: false }, ci: [], sessions: [], other_runs: [], usage: {}, more: {} }),
    usage: (op: Op) => ({ weights: { read_at: "2026-11-22", rows: [] }, tz: op["tz"], days: [], projects: [] }),
  };
});
const refs = () => [...view().querySelectorAll(".flist.big li")].map((li) => li.getAttribute("data-ref"));
const filter = (label: string) => click([...view().querySelectorAll(".filters button")].find((b) => b.textContent!.startsWith(label)));
const find = async (words: string) => {
  const box = $("find") as HTMLInputElement;
  box.focus();
  box.value = words;
  box.dispatchEvent(new Event("input"));
  await settle(20);
};

describe("Features (BOB-185)", () => {
  it("lists BobNet's and Helix's features from the board, open first, then Ready, Draft and Done, the oldest done first (c1, c2)", async () => {
    await open("#features/bobnet");
    expect(refs()).toEqual(["BOB-33", "BOB-121", "BOB-6", "BOB-49", "BOB-35", "BOB-1", "BOB-9"]);
    // Both open ones have a session open; the first has nobody on it, and names nobody.
    expect(texts(".flist.big li > .on-t")).toEqual(["going on now", "going on now"]);
    expect(texts(".flist.big .fs")).toEqual([
      "1 of 1 criterion left · R2 One orchestrator",
      "14 of 20 criteria left · Luigi on it · R2 One orchestrator",
      "ready · 10 criteria to meet · R1 Central backlog view",
      "ready · 8 criteria to meet · R2 One orchestrator · waits on you: Q-6",
      "draft · 4 criteria written · Not in a release",
      "done 14 Nov · R1 Central backlog view",
      "done 17 Nov · R1 Central backlog view",
    ]);
    expect(view().querySelector("li[data-ref='BOB-6'] a.ft")!.getAttribute("href")).toBe("#feature/bobnet/BOB-6");
    expect(texts("#tabs [aria-current]", document)).toEqual(["Overview"]);
    await go("#features/helix");
    expect(refs()).toEqual(["LAND-50", "LAND-45"]);
    expect(texts("li[data-ref='LAND-50'] :is(.on-t, .fs)")).toEqual(["going on now", "6 of 11 criteria left · R2 Edit and audit"]);
    expect(view().textContent).not.toMatch(/no backlog/i);
  });

  it("has no 'no backlog configured' left in the page's source (c1)", () => {
    expect(readFileSync(join(import.meta.dirname, "../public/app.js"), "utf8")).not.toMatch(/backlog configured/i);
  });

  it("counts each filter as it lists, and finds by id and by words (c2)", async () => {
    await open("#features/bobnet");
    const counts = () => Object.fromEntries(texts(".filters button").map((b) => [b.replace(/ \d+$/, ""), Number(/\d+$/.exec(b)![0])]));
    expect(counts()).toEqual({ All: 7, "Open now": 2, Ready: 3, Draft: 2, Done: 2 });
    for (const [label, n] of Object.entries(counts())) {
      await filter(label);
      expect([label, refs().length]).toEqual([label, n]);
    }
    await filter("All");
    await find("bob-4");
    expect(refs()).toEqual(["BOB-49"]);
    await find("status  UP");
    expect(refs()).toEqual(["BOB-33"]);
    await find("status");
    expect(refs()).toEqual(["BOB-33", "BOB-35"]);
    expect(counts()).toEqual({ All: 2, "Open now": 1, Ready: 0, Draft: 2, Done: 0 });
  });

  it("keeps the find box, its words and its caret while he types and while the laptops report", async () => {
    await open("#features/bobnet");
    await find("status");
    const box = $("find") as HTMLInputElement;
    box.setSelectionRange(2, 2);
    report("mbp-1", snapshot([]));
    features["bobnet"]!.push(feat("BOB-52", "Draft", "Status shows broker deploys"));
    changed("bobnet");
    await settle(700);
    expect($("find")).toBe(box);
    expect([box.value, box.selectionStart, document.activeElement === box]).toEqual(["status", 2, true]);
    expect(refs()).toEqual(["BOB-33", "BOB-52", "BOB-35"]);
  });

  describe("which features, where that scrolls (BOB-411, M2)", () => {
    const seg = () => view().querySelector(".seg.filters")!;
    const again = async () => { features["bobnet"]!.push(feat("BOB-52", "Done", "Status shows broker deploys")); changed("bobnet"); await settle(700); };
    // Five choices of 100 px in 300 px of room: a simulated browser lays nothing out.
    beforeEach(() => {
      vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
        const s = this.parentElement?.closest(".seg"), left = s ? [...s.children].indexOf(this) * 100 - s.scrollLeft : 0;
        return DOMRect.fromRect({ x: left, y: 0, width: s ? 100 : 300, height: 44 });
      });
    });
    afterEach(() => void vi.restoreAllMocks());

    it("keeps its place over a redraw, its counts changed", async () => {
      await open("#features/bobnet");
      const before = seg();
      before.scrollLeft = 130;
      await again();
      expect(seg()).not.toBe(before);
      expect(texts(".filters button")).toContain("Done 3");
      expect(seg().scrollLeft).toBe(130);
    });

    it("brings the chosen one into view, and after a redraw it still is; one drawn anew shows its choice", async () => {
      await open("#features/bobnet");
      await filter("Done");
      // Its right edge at 500, 24 px of room after it.
      expect(seg().scrollLeft).toBe(224);
      await again();
      expect(seg().scrollLeft).toBe(224);
      await go("#agents");
      await go("#features/bobnet");
      expect(seg().querySelector('[aria-pressed="true"]')!.textContent).toBe("Done 3");
      expect(seg().scrollLeft).toBe(224);
      await filter("All");
      expect(seg().scrollLeft).toBeLessThanOrEqual(0);
    });
  });

  it("says only what is true when nothing is listed (c3)", async () => {
    features["helix"] = features["helix"]!.slice(0, 1);
    await open("#features/helix");
    await filter("Draft");
    expect(text("#features-list .empty-card")).toBe("Helix has no draft feature. Show all");
    await click(view().querySelector("#features-list .empty-card button"));
    expect(refs()).toEqual(["LAND-45"]);
    await go("#features/bobnet");
    await find("zeppelin");
    expect(text("#features-list .empty-card")).toBe("No feature of BobNet's matches “zeppelin”. Show all");
    ($("find") as HTMLInputElement).blur();
    await click(view().querySelector("#features-list .empty-card button"));
    expect(refs()).toHaveLength(7);
    expect(($("find") as HTMLInputElement).value).toBe("");
  });

  it("says it reads the board until it has, and that it couldn't with Retry, never 'no feature' (c3)", async () => {
    const { list, ...rest } = world.reads;
    world.reads = rest;
    await open("#features/bobnet");
    expect(text("#features-list")).toBe("Reading the board…");
    world.reads = { ...rest, list: () => refuse("The board can't be reached") };
    await open("#features/bobnet");
    expect(text("#features-list")).toBe("Board unavailableThe board can't be reachedRetry");
    world.reads["list"] = list!;
    await click(view().querySelector("#features-list .banner button"));
    await settle();
    expect(refs()).toHaveLength(7);
  });

  it("is where a project's All features and the old Features links go (c4)", async () => {
    await open("#project/helix");
    const link = [...view().querySelectorAll(".pfeats .card-l")].find((a) => a.textContent === "All features")!;
    expect(link.getAttribute("href")).toBe("#project/helix/features");
    await go(link.getAttribute("href")!);
    expect(text(".p-h")).toBe("Helix");
    expect(refs()).toEqual(["LAND-50", "LAND-45"]);
    await go("#feature");
    expect(location.hash).toBe("#project/helix/features");
    await go("#feature/bobnet");
    expect(location.hash).toBe("#project/bobnet/features");
  });

  it("with none at all says who writes the first one, and not when a choice or his words find none (BOB-413, 12)", async () => {
    await open("#features/bobnet");
    await find("zeppelin");
    expect(text("#features-list .empty-card")).not.toContain("writes the first one");
    features["bobnet"] = [];
    await open("#features/bobnet");
    expect(text("#features-list .empty-card")).toBe("BobNet has no feature yet. PoBOB writes the first one.");
    await filter("Draft");
    expect(text("#features-list .empty-card")).not.toContain("writes the first one");
  });
});
