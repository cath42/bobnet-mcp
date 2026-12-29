import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { $, changed, click, FakeSocket, go, iso, open, project, refuse, settle, snapshot, text, texts, tok, view, worker, world, type Op } from "./page.ts";

// Laptops and rules, one page with two tabs (BOB-409; design/BOB-363/spec.md, 2.3, 2.4 and n3), and what a read that failed
// again says it is from, on a device whose clock is wrong (BOB-428). The clock is held: 11:00 on the broker.

const NOW = new Date(2026, 11, 24, 11, 0).getTime(), MIN = 60_000, D = 24 * 60;
const BOBNET = { ...project("bobnet", "BobNet", "BOB"), lead: "Mario@mbp-1" };
const peer = (name: string, over: Record<string, unknown> = {}) => ({ address: `${name}@mbp-1`, name, laptop: "mbp-1", team: "bobnet", purpose: null, expertise: [], status: null, online: true, last_seen: iso(1), client: { package: "@bobnet/supervisor", version: "2.0.0", protocol: 1 }, connected_at: iso(90), stats: { sent_24h: 7, received_24h: 5, inbox: 0 }, ...over });
const rule = (agent: string, over: Record<string, unknown> = {}) => ({ project: "*", agent, laptop: "mbp-1", role: "backup", read: true, items: "none", fields: [], sessions: false, questions: false, admin: false, ...over });
const days = (n: number) => Array.from({ length: n }, (_, i) => { const d = new Date(NOW - (n - 1 - i) * D * MIN); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; });
const point = { raw: tok(1e6), weighted: 1e6, unknown: 0, calls: 1, by_model: [], by_role: [], top: [] };
const usage = (op: Op) => ({ weights: { read_at: "2026-11-22", rows: [] }, tz: op["tz"], days: days(op["days"] as number), projects: [{ project: "bobnet", name: "BobNet", lost: 0, points: days(op["days"] as number).map(() => point) }] });
const ci = { name: "test", runs: [{ status: "passed", conclusion: "success", url: null, started_at: iso(30), ended_at: iso(20), branch: "v2", sha: "abc1234", title: "x" }] };

const dashboard = world.dashboard;
/** How far this device's clock runs ahead of the broker's, in minutes. */
let ahead = 0, peers: unknown[], grants: unknown[];
const broker = () => Date.now() - ahead * MIN;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  localStorage.clear();
  sessionStorage.clear();
  ahead = 0;
  grants = [rule("Mario")];
  peers = [peer("Luigi", { status: "building" }), peer("poe", { client: null, stats: { sent_24h: 0, received_24h: 1, inbox: 2 } }), peer("Daisy", { online: false, connected_at: null, last_seen: iso(180) })];
  world.boards = [];
  world.laptops = [{ laptop: "mbp-1", at: iso(0), snapshot: snapshot([]) }];
  world.dashboard = () => ({ ...dashboard(), now: new Date(broker()).toISOString(), peers: peers as never });
  world.reads = {
    projects: () => ({ projects: [BOBNET] }), overview: () => ({ projects: [] }), waits: () => ({ waits: [], answered: [] }), status: (op: Op) => ({ at: iso(0), since: op["since"], projects: [] }),
    list: () => ({ items: [], releases: [], total: 0, cursor: null }), project: () => ({ sessions: [], other_runs: [] }), usage, grants: () => ({ grants }),
  };
});
afterEach(() => { vi.useRealTimers(); world.dashboard = dashboard; });

const reads = () => FakeSocket.last.sent.filter((f) => f.t === "board_op" || f.t === "dashboard").length;
/** The socket drops, and 20 minutes pass. */
const drop = async () => { FakeSocket.last.dispatchEvent(new Event("close")); vi.setSystemTime(Date.now() + 20 * MIN); await settle(1100); $("conn").dataset["state"] = "down"; };
const tab = (words: string) => [...view().querySelectorAll<HTMLElement>(".p-tabs a")].find((a) => a.textContent === words)!;
const card = () => view().querySelector("#laptops .card")!;
const facts = () => [...card().querySelectorAll("[data-l]")].map((x) => x.getAttribute("data-l"));

describe("one page, two tabs", () => {
  it("a name that only runs tools has its purpose where the others have their team (BOB-446)", async () => {
    peers = [peer("Luigi", { purpose: "Builds it" }), peer("guppy-tools", { team: null, tools_for: "Guppy", purpose: "BobNet's tools for Guppy; takes only poe's replies" })];
    await open("#laptops");
    expect([...view().querySelectorAll("#agents tbody tr")].map((x) => [text(".addr", x), text(".team", x)])).toEqual([["guppy-tools@mbp-1", "BobNet's tools for Guppy; takes only poe's replies"], ["Luigi@mbp-1", "bobnet"]]);
  });
  it("#rules is an address of its own; changing tab reads nothing new, and Agents stays lit", async () => {
    await open("#laptops");
    const before = reads();
    expect([text(".p-h"), text(".p-tabs [aria-current]"), view().querySelector("#global-rules")]).toEqual(["Laptops and rules", "Laptops", null]);
    await click(tab("Rules"));
    await settle();
    expect([location.hash, text(".p-tabs [aria-current]"), texts("#global-rules .addr"), view().querySelector("#laptops")]).toEqual(["#rules", "Rules", ["Mario@mbp-1"], null]);
    expect($("tabs").querySelector("[aria-current]")!.getAttribute("href")).toBe("#agents");
    await click(tab("Laptops"));
    await settle();
    expect([location.hash, reads()]).toEqual(["#laptops", before]);
    // Opened by its address it stands, and has the same rules.
    await open("#rules");
    expect([location.hash, texts("#global-rules .addr")]).toEqual(["#rules", ["Mario@mbp-1"]]);
  });

  it("a rule says what its agent may do, and admin is a word of its own", async () => {
    grants = [rule("Mario", { items: "open_feature", fields: ["status", "notes"] }), rule("poe", { role: "admin", admin: true })];
    await open("#rules");
    expect(texts("#global-rules tbody tr").map((t) => t.replace(/@mbp-1/, "@mbp-1 "))).toEqual([
      "Mario@mbp-1 backupreads every boardwrites items of the feature it is on: status, notesMake admin", "poe@mbp-1 adminreads every boardwrites no itemsadmin on every projectTake admin away"]);
  });

  it("none, not read, and read once then failed: from when, and Retry reads it", async () => {
    grants = [];
    await open("#rules");
    expect(text(".rules .empty-card")).toBe("No rule for every project yet. Each project has its own rules until one is made here.");
    world.reads["grants"] = () => refuse("The board is down");
    await open("#rules");
    expect([text('.rules [role="alert"]'), texts(".rules h2 .count")]).toEqual(["The rules couldn't be read The board is down Retry", [""]]);
    grants = [rule("Mario")];
    world.reads["grants"] = () => ({ grants });
    await click(view().querySelector('.rules [role="alert"] button'));
    await settle();
    expect([view().querySelector('.rules [role="alert"]'), texts("#global-rules .addr")]).toEqual([null, ["Mario@mbp-1"]]);
    world.reads["grants"] = () => refuse("The board is down");
    changed("bobnet");
    await settle(700);
    expect([text(".banner.down"), view().querySelector('.rules [role="alert"]'), texts("#global-rules .addr")]).toEqual(["The rules couldn't be read againWhat is shown is from 11:00. The board is downRetry", null, ["Mario@mbp-1"]]);
  });
});

describe("a laptop's card, and who is on BobNet", () => {
  const cleanup = { at: iso(90, NOW), trigger: "schedule", skipped: null, freed_bytes: 3.4e9, projects: [], steps: [] };
  const outbox = { count: 14, oldest_at: iso(30, NOW), code: null };

  it("live: a line for each fact, what is stuck in red, and each agent's state in words", async () => {
    world.laptops = [{ laptop: "mbp-1", at: iso(0), snapshot: snapshot([], { cleanup, board_outbox: outbox }) }];
    await open("#laptops");
    expect([facts(), text(".outbox"), text(".cleanup")]).toEqual([["Slots", "Up", "Disk"], "Board reports stuck · 14 waiting · oldest 30 min", "Last cleanup 1 h 30 min ago · scheduled · freed 3.4 GB"]);
    expect(texts("#agents tbody tr")).toEqual(["Luigi@mbp-1onlinebobnetsupervisor 2.0.0 · protocol 1building1 h 30 min5 in, 7 out", "poe@mbp-1onlinebobnetclient version unknown1 h 30 min1 in, 0 out2 unread", "Daisy@mbp-1bobnetsupervisor 2.0.0 · protocol 1last seen 3 h ago–5 in, 7 out"]);
  });

  it("cut off (n3): not known, at what time each thing was, and no age that counts on, no Up, nobody online", async () => {
    world.laptops = [{ laptop: "mbp-1", at: iso(0), snapshot: snapshot([], { cleanup, board_outbox: outbox }) }];
    await open("#laptops");
    await drop();
    expect([text(".badge", card()), text(".lap-w", card()), facts()]).toEqual(["not known", "reported at 11:00", ["Slots", "Version", "Disk"]]);
    expect([text(".outbox"), text(".cleanup")]).toEqual(["Board reports stuck · 14 waiting", "Last cleanup at 09:30 · scheduled · freed 3.4 GB"]);
    expect([text("#agents-count"), texts("#agents .is-on"), [...view().querySelectorAll<HTMLElement>("#agents .dot")].map((x) => x.dataset["t"])]).toEqual(["3", [], ["idle", "idle", "idle"]]);
    expect(view().textContent).not.toMatch(/\bago\b|\bonline\b/);
  });

  it("cut off, a cleanup that was skipped says when, not that it tries again", async () => {
    world.laptops = [{ laptop: "mbp-1", at: iso(0), snapshot: snapshot([], { cleanup: { ...cleanup, at: iso(5), skipped: "busy", freed_bytes: null } }) }];
    await open("#laptops");
    expect(text(".cleanup")).toBe("Cleanup skipped · the run slot was busy · scheduled · 5 min ago · it tries again at the next check");
    await drop();
    expect(text(".cleanup")).toBe("Cleanup skipped · the run slot was busy · scheduled · at 10:55");
  });

  it("Agents, cut off, says of nobody else that they are online", async () => {
    await open("#agents");
    const others = () => [...view().querySelectorAll<HTMLElement>("#others li")].map((x) => [text("b", x), text(".ag-w > span", x), x.querySelector<HTMLElement>(".sd")!.dataset["t"]]);
    expect(others()).toContainEqual(["poe", "online", "idle"]);
    await drop();
    expect(others()).toContainEqual(["poe", "not known", "idle"]);
    expect(view().textContent).not.toMatch(/\bonline\b/);
  });
});

describe.each([["ahead", 67], ["behind", -67]])("this device's clock an hour and more %s (BOB-428)", (_, by) => {
  /** Opens it when the broker's clock is 11:00, then two minutes on every read fails: the page isn't cut off yet. */
  const failsAgain = async (hash: string) => {
    ahead = by;
    vi.setSystemTime(NOW + by * MIN);
    await open(hash);
    vi.setSystemTime(NOW + (by + 2) * MIN);
    for (const op of ["projects", "overview", "waits", "status", "list", "project", "usage", "efficiency", "get"]) world.reads[op] = () => refuse("The board is down");
    changed("bobnet");
    await settle(900);
  };
  beforeEach(() => {
    world.laptops = [{ laptop: "mbp-1", at: iso(0, NOW), snapshot: snapshot([worker({ session: "BOB-9 build A" })]) }];
    world.reads["overview"] = () => ({ projects: [{ project: BOBNET, release: null, release_number: null, done_unclosed: [], open: [], tracks: [], next_ready: null, waits_on_you: null, backlog: { items: 0, bugs: 0, oldest: null }, no_release: null, ci: [ci], usual: [{ role: "luigi", kind: "build", sessions: 9, tokens: 2e6 }], spent: [] }] });
    world.reads["project"] = () => ({ project: BOBNET, release: null, done_unclosed: [], waits: [], tracks: [], ci: [], usage: {}, more: {}, other_runs: [], sessions: [], lands: [], backlog: { ready: [], sessions_estimate: null, no_criteria: [], triage: { count: 0, oldest: null }, release: null, thin: false } });
    world.reads["status"] = (op: Op) => ({ at: iso(0, NOW), since: op["since"], projects: [{ project: "bobnet", name: "BobNet", note: null, waits: [], recurring: null, done: { counts: {}, features: [], sessions: [], releases: [] }, stuck: { runs: [], ci: [], idle_sessions: [], idle_features: [], answered_holding: [], settled: [] }, more: {} }] });
    const c = { runs: 2, built: 2e6, fixes: 0, blockers: 0, majors: 0, sent_back: 0, fix_sessions: 0 }, setup = { project: "bobnet", role: "builder", model: "claude-opus-5-5", effort: "high" };
    world.reads["efficiency"] = () => ({ since: iso(D, NOW), reviews: 1, total: c, by_role: [{ project: "bobnet", role: "builder", ...c }], by_model: [{ model: setup.model, ...c }], by_effort: [{ effort: "high", ...c }], by_setup: [{ ...setup, ...c }], unattributed: { blockers: 0, majors: 0, sent_back: 0, fixes: 0 } });
  });

  it("Usage", async () => {
    await failsAgain("#usage");
    expect(text(".banner.down")).toContain("What shows is from 11:00.");
  });

  it("Efficiency", async () => {
    await failsAgain("#efficiency");
    expect(text(".banner.down")).toContain("What shows is from 11:00.");
  });

  it("a project's Progress: the board, its checks, what settled, its usage", async () => {
    await failsAgain("#project/bobnet/progress");
    expect(text(".banner.down")).toContain("Its release, sessions and lands are from 11:00.");
    expect([text(".pci .st-empty, .pci [data-said]"), text(".psettled [data-said]"), text(".puse [data-said]")].map((x) => x?.match(/This is from .*/)?.[0])).toEqual(Array(3).fill("This is from 11:00."));
  });

  it("a project's roadmap", async () => {
    world.reads["list"] = (op: Op) => (op["of"] === "releases" ? { releases: [{ ref: "R1", title: "R1 One", goal: null, status: "open", ord: 1, spec_url: null, closed_at: null, closed_by: null, features: { done: 0, total: 0 } }], total: 1, cursor: null } : { items: [], total: 0, cursor: null });
    await failsAgain("#project/bobnet/roadmap");
    expect(text(".banner.down")).toContain("What is shown is from 11:00.");
  });

  it("Triage: what is ready to start", async () => {
    world.reads["list"] = (op: Op) => (op["of"] === "releases" ? { releases: [], total: 0, cursor: null } : { items: [], total: 0, cursor: null });
    await failsAgain("#project/bobnet/triage");
    expect(text(".h-ready span")).toContain("(as of 11:00; it couldn't be read again)");
  });

  it("a feature's page", async () => {
    const f = { ref: "BOB-9", kind: "feature", type: "increment", status: "Ready", title: "Nine", parent: null, release: null, ord: 1, labels: [], progress: { checked: 0, total: 0 }, own: null, tasks: { done: 0, total: 0 }, open_since: null, archived_at: null, created_at: iso(D, NOW), done_at: null };
    world.reads["list"] = (op: Op) => (op["of"] === "releases" ? { releases: [], total: 0, cursor: null } : op["of"] === "tasks" ? { items: [], total: 0, cursor: null } : { items: [f], total: 1, cursor: null });
    world.reads["get"] = () => ({ item: { ...f, description: null, notes: null, plan: null, criteria: [], deps: [], sessions: [], track: null }, history: [] });
    await failsAgain("#feature/bobnet/BOB-9");
    expect(text(".banner.down")).toContain("What is shown is from 11:00.");
  });

  it("an agent's tokens against the usual", async () => {
    await failsAgain("#agent/Luigi@mbp-1");
    expect(text(".dt-t [data-said], .dt-t .dt-n:last-child")).toContain("From 11:00: the board");
  });

  it("the rules", async () => {
    ahead = by;
    vi.setSystemTime(NOW + by * MIN);
    await open("#rules");
    vi.setSystemTime(NOW + (by + 2) * MIN);
    world.reads["grants"] = () => refuse("The board is down");
    changed("bobnet");
    await settle(700);
    expect(text(".banner.down")).toContain("What is shown is from 11:00.");
  });
});
