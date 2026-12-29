import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { $, changed, click, FakeSocket, go, iso, key, open, project, refuse, report, sent, settle, snapshot, text, texts, tok, view, worker, world, type Op } from "./page.ts";

// Agents: the Overview's lines, the Agents screen and an agent's page (BOB-375; design/BOB-359/spec.md, "Agents", "An
// agent" and "States added for the build"; design/BOB-363/spec.md, "Agents"), on a fake broker. The clock is held (BOB-381).

const NOW = new Date(2026, 11, 24, 11, 0).getTime(), H = 60, D = 24 * H, M = 1_000_000;
const BOBNET = { ...project("bobnet", "BobNet", "BOB"), lead: "Mario@mbp-1" }, HELIX = project("helix", "Helix", "HLX");
const ref = (name: string) => { const [feature, kind, ...label] = name.split(" "); return { feature: feature!, kind: kind!, label: label.join(" ") }; };
type Usual = { role: string; kind: string; sessions: number; tokens: number };
const row = (p: unknown, over: Record<string, unknown> = {}) => ({ project: p, release: null, release_number: null, done_unclosed: [], open: [], tracks: [], next_ready: null, waits_on_you: null, backlog: { items: 1, bugs: 0, oldest: iso(D) }, no_release: null, ci: [], usual: [], spent: [], ...over });
const usual = (sessions: number, tokens: number, role = "luigi", kind = "build"): Usual => ({ role, kind, sessions, tokens });
const laptop = (name: string, workers: unknown[] = [], over: Record<string, unknown> = {}, at = 0) => ({ laptop: name, at: iso(at), snapshot: snapshot(workers, over) });
/** An agent on a supervisor that sends all of BOB-368: an hour in, each point with its time. */
const agent = (over: Record<string, unknown> = {}) => worker({ session: "BOB-359 build B", started_at: iso(61), calls: 3, ctx: [24_000, 60_000, 90_000], ctx_even: true, ctx_at: [60, 1800, 3000], context: 90_000, grew_10m: 12_000, checkpoint_at: null, stalled: false, idle: false, ...over });
const perm = (id: string, worker_id: string, name: string, tier: string, over: Record<string, unknown> = {}) => ({ id, worker_id, name, kind: "approval", tool: "Bash", tier, created_at: iso(6), preview: "git push", ...over });
const peer = (name: string, laptop: string, over: Record<string, unknown> = {}) => ({ address: `${name}@${laptop}`, name, laptop, team: null, purpose: null, expertise: [], status: "role · no worker running", online: true, last_seen: iso(1), client: { package: "@bobnet/supervisor", version: "2.0.0", protocol: 1 }, connected_at: iso(9), stats: { sent_24h: 0, received_24h: 0, inbox: 0 }, ...over });

let rows: unknown[], peers: unknown[], pages: Record<string, unknown>;
const dashboard = world.dashboard;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  localStorage.clear();
  sessionStorage.clear();
  world.laptops = [];
  world.boards = [];
  rows = [row(BOBNET), row(HELIX)];
  peers = [];
  pages = {};
  world.dashboard = () => ({ ...dashboard(), peers: peers as never });
  world.reads = {
    projects: () => ({ projects: [BOBNET, HELIX] }), overview: () => ({ projects: rows }), waits: () => ({ waits: [], answered: [] }),
    status: (op: Op) => ({ at: iso(0), since: op["since"], projects: [] }), list: () => ({ items: [], releases: [], total: 0, cursor: null }),
    project: (op: Op) => pages[op["project"] as string] ?? { sessions: [], other_runs: [] }, usage: () => refuse("unread"),
  };
});
afterEach(() => { vi.useRealTimers(); world.dashboard = dashboard; });

const shows = async (hash: string, ...laptops: unknown[]) => { world.laptops = laptops as typeof world.laptops; await open(hash); };
/** The board's rows and mbp-1's report as they are now, on the page that is open. */
const now = async (...workers: unknown[]) => { changed("bobnet"); report("mbp-1", snapshot(workers)); await settle(); };
/** The page before the laptops are read. */
const unread = async (hash: string) => {
  const app = (await open(hash)) as { state: { refreshed: number | null; laptops: Map<string, unknown> } };
  app.state.refreshed = null;
  app.state.laptops.clear();
  await go(hash);
};
const li = (name: string) => [...view().querySelectorAll<HTMLElement>("#running li")].find((x) => x.querySelector(".ag-n b")!.textContent === name)!;
const flags = (at: ParentNode = view()) => [...at.querySelectorAll<HTMLElement>(".fl")].map((f) => [f.dataset["flag"], f.dataset["tone"], f.lastChild!.textContent]);
/** What one agent's line flags. */
const flagged = async (over: Record<string, unknown>, r: Record<string, unknown> = {}) => {
  rows = [row(BOBNET, r), row(HELIX)];
  if (!view()?.querySelector("#running li")) await shows("#overview", laptop("mbp-1", [agent()]));
  await now(agent(over));
  return flags(li("Luigi"));
};
const state = (name: string) => { const x = li(name).querySelector<HTMLElement>(".ag-s")!; return [x.textContent!.replace(/\s/g, " "), x.dataset["tone"]]; };
const facts = () => Object.fromEntries([...view().querySelectorAll(".dt dl > div")].map((x) => [text("dt", x), text("dd", x)]));

describe("a line per running agent on the Overview (BOB-375 c1; AC 4, 17)", () => {
  it("has its state, project, step and context now, with where it started and the two ticks; the whole line a link to its page", async () => {
    await shows("#overview", laptop("mbp-1", [agent({ id: "w_r", name: "Rosa", project: "helix", role: "qa", session: "HLX-57 review 1" }), agent({ context: 164_000, ctx: [24_000, 90_000, 164_000] }), worker({ id: "w_m", name: "Mario", role: "lead" })]));
    expect(text(".ov-agents h2")).toBe("Agents running 3");
    // The projects' order, then who started first.
    expect(texts("#running .ag-n")).toEqual(["Luigi BobNet · build B", "Mario BobNet · lead", "Rosa Helix · review 1"]);
    expect([li("Luigi").children.length, li("Luigi").querySelector("a")!.getAttribute("href"), state("Luigi")]).toEqual([1, "#agent/Luigi@mbp-1", ["working", "ok"]]);
    expect(text(".cm-n", li("Luigi"))).toBe("164k of context, 24k at the start");
    expect([...li("Luigi").querySelectorAll(".cm-b > *")].map((x) => [x.className, x.getAttribute("style")!.replace(/[ ;]/g, "")])).toEqual([["now", "width:68.3%"], ["start", "width:10.0%"], ["", "left:62.5%"], ["r", "left:83.3%"]]);
    expect(text(".key-l")).toBe("Context: where it started, and now. The ticks are 150k and 200k.");
  });

  it("flags context over 150k in amber and over 200k in red, at neither limit itself", async () => {
    const at = (n: number) => flagged({ context: n, ctx: [24_000, 60_000, n] });
    expect(await at(150_000)).toEqual([]);
    expect(await at(150_001)).toEqual([["context", "warn", "context over 150k"]]);
    expect(await at(200_000)).toEqual([["context", "warn", "context over 150k"]]);
    expect(await at(200_001)).toEqual([["context", "bad", "context over 200k"]]);
    expect(li("Luigi").querySelector<HTMLElement>(".cm")!.dataset["tone"]).toBe("bad");
  });

  it("flags growth of 40k or more in 10 minutes, and none under it, while it isn't known, or from an older supervisor", async () => {
    expect(await flagged({ grew_10m: 40_000 })).toEqual([["growth", "warn", "growing fast, +40k in 10 min"]]);
    for (const grew_10m of [39_999, 0, null, undefined]) expect([grew_10m, await flagged({ grew_10m })]).toEqual([grew_10m, []]);
  });

  it("flags tokens at 2 times the usual or more, resting on 5 sessions or more; never without a usual, nor outside a session", async () => {
    const at = (tokens: number, sessions = 5, over = {}) => flagged({ tokens: tok(tokens), ...over }, { usual: [usual(sessions, M)] });
    expect(await at(2 * M)).toEqual([["tokens", "warn", "2.0 times the usual tokens"]]);
    expect(await at(2 * M - 1)).toEqual([]);
    expect(await at(2.69 * M)).toEqual([["tokens", "warn", "2.6 times the usual tokens"]]);
    expect(await at(9 * M, 4)).toEqual([]);
    expect(await at(9 * M, 5, { session: null })).toEqual([]);
    expect(await at(9 * M, 5, { session: "BOB-359 review 1" })).toEqual([]);
    expect(await at(9 * M, 5, { role: "daisy" })).toEqual([]);
    // An older broker sends neither.
    expect(await flagged({ tokens: tok(9 * M) }, { usual: undefined, spent: undefined })).toEqual([]);
  });

  it("holds against the usual what the role spent in the session so far: its ended runs and all it has running, nobody else's", async () => {
    const spent = [{ session: ref("BOB-359 build B"), role: "luigi", tokens: 1.2 * M, lost: 0 }, { session: ref("BOB-359 build A"), role: "luigi", tokens: 50 * M, lost: 0 }, { session: ref("BOB-359 build B"), role: "toad", tokens: 50 * M, lost: 0 }];
    rows = [row(BOBNET, { usual: [usual(9, M)], spent })];
    await shows("#overview", laptop("mbp-1", [agent({ tokens: tok(0.5 * M) }), agent({ id: "w_t", name: "Toad", role: "toad", tokens: tok(7 * M) })]), laptop("ubu1", [agent({ id: "w_2", tokens: tok(0.3 * M) })]));
    expect(flags(view().querySelector('[data-worker="w_1"]')!)).toEqual([["tokens", "warn", "2.0 times the usual tokens"]]);
  });

  it("says what its supervisor finds, in order: waits on you, stalled, idle, working; an idle lead waits for a message, any other for its background work", async () => {
    const old = { last_event_at: iso(42) }, w = (id: string, name: string, over: Record<string, unknown>) => agent({ id, name, role: name, started_at: iso(90 - Number(id)), ...over });
    await shows("#overview", laptop("mbp-1", [
      w("1", "Asks", { ...old, stalled: true, idle: true, state: "waiting-approval" }), w("2", "Lead", { ...old, state: "waiting-approval" }), w("3", "Stuck", { ...old, stalled: true, idle: true }), w("4", "Mario", { ...old, idle: true, session: null, context: 212_000 }),
      w("5", "Builds", { ...old, idle: true }), w("6", "Works", old),
    ], { pending: [perm("r_1", "1", "Asks", "human"), perm("r_2", "2", "Lead", "orchestrator")] }));
    expect(["Asks", "Lead", "Stuck", "Mario", "Builds", "Works"].map(state)).toEqual([["waits on you", "warn"], ["waits on Mario", "idle"], ["stalled, no turn for 42 min", "bad"], ["idle, waits for a message", "idle"], ["waits for its background work", "idle"], ["working", "ok"]]);
    // An idle lead is counted, keeps its flag; nothing here stops anyone.
    expect([text(".ov-agents h2"), flags(li("Mario"))]).toEqual(["Agents running 6", [["context", "bad", "context over 200k"]]]);
    expect(view().querySelectorAll(".ov-agents button")).toHaveLength(0);
    expect(FakeSocket.last.sent.some((f) => f.t === "action")).toBe(false);
  });

  it("an older supervisor's agent is working however long it has been quiet, beside a newer one's idle", async () => {
    await shows("#overview", laptop("mbp-1", [worker({ last_event_at: iso(300), ctx: [30_000], calls: 900, context: 61_000 })]), laptop("ubu1", [agent({ id: "w_2", name: "Rosa", idle: true })]));
    expect([state("Luigi"), state("Rosa")]).toEqual([["working", "ok"], ["waits for its background work", "idle"]]);
    // Where it started isn't in its report's last calls: no lighter part.
    expect([li("Luigi").querySelector(".cm-b .start"), text(".cm-n", li("Luigi")), flags()]).toEqual([null, "61k of context", []]);
  });

  it("before a first call there is no figure; with nobody running it says so", async () => {
    await shows("#overview", laptop("mbp-1", [agent({ calls: 0, context: null, ctx: [], ctx_at: [], grew_10m: null })]));
    expect([text(".cm-n", li("Luigi")), li("Luigi").querySelectorAll(".cm-b i").length]).toEqual(["– no call yet", 0]);
    report("mbp-1", snapshot([]));
    await settle();
    expect([text(".ov-agents h2"), text("#running")]).toEqual(["Agents running", "No agent is running. One shows here as soon as it starts."]);
  });

  it("never says none, or how many, while that isn't known: not read, a quiet laptop, cut off", async () => {
    await unread("#overview");
    expect([text(".ov-agents h2"), text(".ov-agents .box")]).toEqual(["Agents running", "Reading who runs…"]);
  });

  it("nor with a laptop quiet, or cut off: the quiet one's agents stay, their state not known", async () => {
    await shows("#overview", laptop("mini-1", [agent({ grew_10m: 60_000 })], {}, 38), laptop("mbp-1"));
    expect([text(".ov-agents h2"), state("Luigi"), text(".lap", li("Luigi")), flags()]).toEqual(["Agents running", ["not known, no report for 38 min", "idle"], "@mini-1", []]);
    // How long is said once, and beside its name is only its laptop (BOB-393 m8).
    expect(text(".ag-n", li("Luigi"))).toBe("Luigi@mini-1 BobNet · build B");
    await shows("#overview", laptop("mini-1", [], {}, 38), laptop("mbp-1"));
    expect(text("#running")).toBe("No agent is running on the laptops that report.");
    FakeSocket.last.dispatchEvent(new Event("close"));
    await settle();
    expect(text("#running")).toBe("This is from 11:00.");
    // A last report a day old says nothing of who runs.
    await shows("#overview", laptop("old", [agent()], {}, D + 10), laptop("mbp-1"));
    expect(li("Luigi")).toBeUndefined();
  });
});

describe("the Agents screen (BOB-375 c2; AC 16, 17)", () => {
  it("its band says how many run and how many runs wait for the run slot, only while that is known (BOB-404)", async () => {
    const say = () => text(".band .band-s"), slots = (queued: number) => ({ supervisor: { ...(snapshot([]) as { supervisor: object }).supervisor, slots: { size: 1, busy: 1, queued, holders: [] } } });
    await shows("#agents", laptop("mbp-1", [agent(), agent({ id: "w_2", name: "Toad" })], slots(1)));
    expect(say()).toBe("2 running, 1 waiting for the run slot");
    await shows("#agents", laptop("mbp-1", [agent()], slots(0)));
    expect(say()).toBe("1 running");
    await shows("#agents", laptop("mbp-1"));
    expect(say()).toBe("None running");
    await shows("#agents", laptop("mbp-1"), laptop("mini-1", [agent()], slots(3), 38));
    expect(say()).toBe("mini-1 is quiet, so not all is known");
    expect(say()).not.toMatch(/running|waiting/);
  });

  it("and with two laptops quiet says how many are, not how many run (BOB-413, 15)", async () => {
    await shows("#agents", laptop("mbp-1", [agent()]), laptop("mini-1", [agent({ id: "w_2" })], {}, 38), laptop("ubu1", [], {}, 40));
    expect(text(".band .band-s")).toBe("2 laptops are quiet, so not all is known");
  });

  it("and says from when it is cut off, never how many, and that it is reading before the laptops are read", async () => {
    await shows("#agents", laptop("mbp-1", [agent()]));
    expect(text(".band .band-s")).toBe("1 running");
    FakeSocket.last.dispatchEvent(new Event("close"));
    vi.setSystemTime(NOW + 20 * 60_000);
    await settle(1100);
    $("conn").dataset["state"] = "down";
    await settle(100);
    expect(text(".band .band-s")).toMatch(/^This is from \d\d:\d\d\.$/);
    expect(text(".band .band-s")).not.toMatch(/running|waiting/);
    await unread("#agents");
    expect(text(".band .band-s")).toBe("Reading…");
  });

  const run = (name: string, min: number, over: Record<string, unknown> = {}) => ({ id: `w_${name}`, agent: name, role: name.toLowerCase(), laptop: "mbp-1", model: "opus", effort: "high", started_at: iso(min + 30), ended_at: iso(min), outcome: "done", outcome_reason: null, tokens: tok(M), ...over });

  it("lists those running first, with tokens against the usual, then every other agent by when it was last on", async () => {
    rows = [row(BOBNET, { usual: [usual(38, 2.4 * M), usual(3, M, "toad")] }), row(HELIX)];
    pages = {
      bobnet: { sessions: [{ session: ref("BOB-188 design 1"), runs: [run("Daisy", 2 * H), run("Daisy", 5 * H), run("Peach", 3 * D)] }], other_runs: [run("Toad", 9 * D)] },
      helix: { sessions: [{ session: ref("HLX-57 build B"), runs: [run("Piet", 25, { laptop: "ubu1", role: "lead" })] }], other_runs: [] },
    };
    peers = [peer("Toad", "mbp-1"), peer("Peach", "mbp-1"), peer("Daisy", "mbp-1"), peer("Luigi", "mbp-1", { status: "role · worker w_1 running" }), peer("supervisor", "mbp-1", { status: null }), peer("Piet", "ubu1", { online: false }),
      peer("poe", "mbp-1", { status: "with Casper", client: { package: "@bobnet/client", version: "2.0.0", protocol: 1 } }), peer("Bob", "mbp-1", { online: false, last_seen: iso(3 * H), status: null, client: null }), peer("Yoshi", "mbp-1"), peer("Kamek", "ubu1", { team: "helix" })];
    await shows("#agents", laptop("mbp-1", [agent({ tokens: tok(3.1 * M) }), agent({ id: "w_t", name: "Nils", role: "toad", tokens: tok(9 * M) }), agent({ id: "w_d", name: "Data", role: "data" }), agent({ id: "w_m", name: "Mario", role: "lead", session: null, tokens: tok(9.4 * M) }),
      worker({ id: "w_q", name: "Yoshi", state: "queued", started_at: null })]));
    await settle();
    expect(texts("h2").slice(0, 3)).toEqual(["Agents", "Running 4", "Everyone else 7"]);
    expect([...view().querySelectorAll("#running li")].map((x) => [text(".ag-n b", x), text(".ag-t", x)])).toEqual([["Luigi", "3.1M usual 2.4M"], ["Nils", "9.0M usual 1.0M, 3 sessions"], ["Data", "1.0M no usual yet"], ["Mario", "9.4M this run"]]);
    expect(flags()).toEqual([]);
    expect(text(".more.queued")).toBe("1 queued: Yoshi");
    expect([...view().querySelectorAll("#others li")].map((x) => [text("b", x), text(".ag-on", x), text(".ag-l", x), text(".ag-w", x)])).toEqual([
      ["poe", "", "mbp-1", "online not run by a supervisor"], ["Piet", "Helix · lead", "ubu1", "last on 25 min ago HLX-57 build B"], ["Daisy", "BobNet", "mbp-1", "last on 2 h ago BOB-188 design 1"], ["Bob", "", "mbp-1", "last on 3 h ago"],
      ["Peach", "BobNet", "mbp-1", "last on 3 d ago BOB-188 design 1"], ["Toad", "BobNet", "mbp-1", "last on 9 d ago outside a session"], ["Kamek", "Helix", "ubu1", "not on in the last 14 days"],
    ]);
    // A name that only runs tools says what for, as the broker has it, and no project (BOB-446).
    peers = [peer("guppy-tools", "mbp-1", { tools_for: "Guppy", purpose: "BobNet's tools for Guppy; takes only poe's replies", status: null, client: { package: "@bobnet/tools", version: "2.0.0", protocol: 1 } }), ...peers];
    await shows("#agents", laptop("mbp-1", []));
    await settle();
    expect([...view().querySelectorAll('#others li[data-on="true"]')].map((x) => [text("b", x), text(".ag-on", x), text(".ag-w", x)])).toEqual([["guppy-tools", "", "online BobNet's tools for Guppy; takes only poe's replies"], ["poe", "", "online not run by a supervisor"]]);
    peers = peers.slice(1);
    await shows("#agents", laptop("mbp-1", []));
    await settle();
    // Laptops and rules from the foot, Efficiency from the head.
    expect([view().lastElementChild!.getAttribute("href"), text(".lap-l b"), text('.p-top a[href="#efficiency"]')]).toEqual(["#laptops", "Laptops and rules", "Efficiency How much work came back"]);
    // One project's.
    await click([...view().querySelectorAll(".seg.projects button")].find((b) => b.textContent === "Helix"));
    expect([text("#running"), texts("#others b")]).toEqual(["No agent is running on Helix. One shows here as soon as it starts.", ["Piet", "Kamek"]]);
  });

  it("says at what time the others were last on while it is cut off, as nothing counts on then", async () => {
    await shows("#agents", laptop("mbp-1", [agent(), agent({ id: "w_r", name: "Rosa", project: "helix", role: "qa", state: "done", session: "HLX-57 review 1", ended_at: iso(4) })]));
    FakeSocket.last.dispatchEvent(new Event("close"));
    vi.setSystemTime(NOW + 20 * 60_000);
    await settle(1100);
    $("conn").dataset["state"] = "down";
    await settle(100);
    expect(texts("#others .ag-w")).toEqual([expect.stringMatching(/^last on at \d\d:\d\d HLX-57 review 1$/)]);
  });

  it("takes an agent that ended from its laptop's report, before the board says it, and one no longer on BobNet", async () => {
    await shows("#agents", laptop("mbp-1", [agent(), agent({ id: "w_r", name: "Rosa", project: "helix", role: "qa", state: "done", session: "HLX-57 review 1", ended_at: iso(4) })]));
    expect(texts("#others .ag-w")).toEqual(["last on 4 min ago HLX-57 review 1"]);
    report("mbp-1", snapshot([agent({ state: "done", ended_at: iso(0) })]));
    await settle();
    expect([text("#running"), texts("#others b")]).toEqual(["No agent is running. One shows here as soon as it starts.", ["Luigi"]]);
  });

  it("when a project's runs can't be read, or aren't yet, it says when it was last on isn't known, never that it wasn't", async () => {
    peers = [peer("Toad", "mbp-1")];
    world.reads["project"] = (op) => (op["project"] === "helix" ? refuse("unread") : { sessions: [], other_runs: [] });
    await shows("#agents", laptop("mbp-1"));
    await settle();
    expect(texts("#others .ag-w")).toEqual(["when it was last on isn’t known"]);
    delete world.reads["project"];
    await open("#agents");
    expect(texts("#others .ag-w")).toEqual(["reading when it was last on…"]);
    // Read once, not at each report.
    const asked = sent("project").length;
    report("mbp-1", snapshot([]));
    await settle();
    expect([asked, sent("project").length]).toEqual([2, 2]);
    await unread("#agents");
    expect([text(".ag-on-now"), view().querySelector(".ag-off")]).toEqual(["Running Reading who runs…", null]);
  });
});

describe("an agent's page (BOB-375 c3; AC 6, 7)", () => {
  const F359 = { ref: "BOB-359", title: "Overview at a glance" };

  it("opens from its line: what waits first, then its context, its tokens against the usual, and what it is doing", async () => {
    rows = [row(BOBNET, { usual: [usual(38, 2.4 * M)], spent: [{ session: ref("BOB-359 build B"), role: "luigi", tokens: 0.6 * M, lost: 1 }] })];
    await shows("#overview", laptop("mbp-1", [agent({ role: "engineer", context: 164_000, ctx: [24_000, 118_000, 164_000], grew_10m: 46_000, tokens: tok(2.5 * M), model: "claude-opus-5-5", task: "The Agents part of the Overview", task_refs: ["BOB-375"], checkpoint: "B · story 3 of 4 · tests green", checkpoint_at: iso(14), remote_url: "https://claude.ai/code/x", calls: 214 })],
      { pending: [perm("r_2", "w_1", "Luigi", "orchestrator"), perm("r_1", "w_1", "Luigi", "human")] }));
    await go(li("Luigi").querySelector("a")!.getAttribute("href")!);
    expect($("tabs").querySelector("[aria-current]")!.textContent).toBe("Agents");
    expect([text(".pg .back"), text(".p-h"), text(".o-st"), text(".pg-h p")]).toEqual(["Agents", "Luigi", "waits on you", "BobNet · engineer · on mbp-1"]);
    expect(flags()).toEqual([["context", "warn", "context over 150k"], ["growth", "warn", "growing fast, +46k in 10 min"]]);
    expect([...view().querySelectorAll(".dt > *")].map((x) => x.className.split(" ")[0])).toEqual(["dt-ask", "dt-lead", "dt-c", "dt-t", "dt-i"]);
    expect([text(".dt-ask"), view().querySelector(".dt-ask")!.getAttribute("href")]).toEqual(["Waits on you for 6 min Luigi wants Bash: git push Answer", "#needs/r_1"]);
    expect(texts(".dt-lead button")).toEqual(["Allow", "Deny"]);
    expect(text(".dt-c .dt-f")).toBe("24k at the start 164k now +140k in 1 h, 46k of it in the last 10 min".replace("24k at", "24kat").replace("164k now", "164know"));
    // No usual for an engineer: the board's rows are by role.
    expect(facts()).toEqual({ Task: "BOB-359 build B, BOB-375: The Agents part of the Overview", "Last checkpoint": "B · story 3 of 4 · tests green 14 min ago", "Model, effort": "Opus 5.5, high", Started: "09:59, 214 calls so far", "Waiting request": "On you, 6 min; On Mario, 6 min" });
    expect([view().querySelector(".rc")!.getAttribute("href"), text(".rc")]).toEqual(["https://claude.ai/code/x", "Open in Remote Control"]);
    expect(view().querySelector(".dt dd a")!.getAttribute("href")).toBe("#feature/bobnet/BOB-359");
    expect(view().textContent).not.toContain("$");
  });

  it("Allow, Deny, Stop and Reset send what they say, only by his hand", async () => {
    await shows("#agent/Luigi@mbp-1", laptop("mbp-1", [agent({ state: "waiting-approval" })], { pending: [perm("r_2", "w_1", "Luigi", "orchestrator")] }));
    expect(FakeSocket.last.sent.filter((f) => f.t === "action")).toEqual([]);
    const actions = () => FakeSocket.last.sent.filter((f) => f.t === "action").map((f) => ({ laptop: f.laptop, action: f.action }));
    await click(view().querySelector(".dt-lead button"));
    // It is asked about first, and nothing goes before the yes (BOB-426).
    expect([text("#confirm h2", document), texts("#confirm .says > *", document), actions()]).toEqual(["Allow Luigi to run Bash?", ["git push", "Mario usually answers this."], []]);
    await click([...document.querySelectorAll("#confirm button")].find((b) => b.textContent === "Allow"));
    expect(actions()).toEqual([{ laptop: "mbp-1", action: { kind: "answer", request: "r_2", decision: "allow" } }]);
    expect(texts(".dt-i button")).toEqual(["Stop", "Reset"]);
  });

  it("draws its context over the clock, each point read by arrow keys or a pointer, and kept over a report", async () => {
    await shows("#agent/Luigi@mbp-1", laptop("mbp-1", [agent()]));
    const svg = () => view().querySelector(".lc svg")!, tip = () => (view().querySelector<HTMLElement>(".lc .tip")!.hidden ? null : text(".lc .tip"));
    expect(svg().getAttribute("aria-label")).toBe("Context from 24k at 10:00 to 90k now. Arrow keys read each point.");
    expect(texts(".lc .ax").slice(-3)).toEqual(["10:00", "10:30", "now"]);
    expect(texts(".lc .ax").slice(0, 5)).toEqual(["0", "50k", "100k", "150k", "200k"]);
    // The second reading stands where its time is: 29 of the hour's 60 minutes; the last holds until now.
    const xs = [...svg().querySelector(".ln")!.getAttribute("d")!.matchAll(/[ML]([\d.]+) /g)].map((m) => Number(m[1]));
    expect(xs.map((x) => Math.round(((x - xs[0]!) / (xs.at(-1)! - xs[0]!)) * 60))).toEqual([0, 29, 49, 60]);
    (svg() as unknown as HTMLElement).focus();
    expect(tip()).toBeNull();
    await key(svg(), "ArrowLeft");
    expect(tip()).toBe("90k now");
    await key(svg(), "ArrowLeft");
    await key(svg(), "ArrowLeft");
    expect(tip()).toBe("60k 10:29");
    report("mbp-1", snapshot([agent({ ctx: [24_000, 60_000, 90_000, 95_000], ctx_at: [60, 1800, 3000, 3590], context: 95_000, calls: 4 })]));
    await settle();
    expect(tip()).toBe("60k 10:29");
    await key(svg(), "Home");
    expect(tip()).toBe("24k 10:00");
    await key(svg(), "Escape");
    expect(tip()).toBeNull();
    view().querySelector<HTMLElement>(".lc")!.dispatchEvent(Object.assign(new Event("pointermove"), { clientX: 9999 }));
    expect(tip()).toBe("95k now");
    view().querySelector<HTMLElement>(".lc")!.dispatchEvent(new Event("pointerleave"));
    expect(tip()).toBeNull();
  });

  it("from an older supervisor draws it call by call and says so, with no word on growth; a start it doesn't have isn't guessed", async () => {
    await shows("#agent/Luigi@mbp-1", laptop("mbp-1", [worker({ session: "BOB-359 build B", started_at: iso(7), ctx: [24_000, 50_000, 71_000], context: 71_000, calls: 3 })]));
    expect(texts(".lc .ax").slice(-3)).toEqual(["call 1", "call 2", "call 3"]);
    expect([text(".dt-g"), text(".dt-c .dt-n"), text(".o-st")]).toEqual(["+47k in 7 min", "Call by call: mbp-1’s supervisor doesn’t send the times yet.", "working"]);
    report("mbp-1", snapshot([worker({ ctx: [60_000, 71_000], context: 71_000, calls: 900 })]));
    await settle();
    expect([text(".dt-c .dt-f"), texts(".lc .ax").slice(-2)]).toEqual(["where it started isn’t known 71know", ["call 899", "call 900"]]);
  });

  it("says when it is too early to tell its growth, and draws a context past 200k whole", async () => {
    await shows("#agent/Luigi@mbp-1", laptop("mbp-1", [agent({ started_at: iso(8), ctx: [24_000, 71_000], ctx_at: [60, 400], context: 71_000, calls: 2, grew_10m: null })]));
    expect(text(".dt-g")).toBe("+47k in 7 min, too early to say if it grows fast");
    report("mbp-1", snapshot([agent({ ctx: [24_000, 300_000, 640_000], context: 640_000 })]));
    await settle();
    expect(texts(".lc .ax")).toEqual(expect.arrayContaining(["0", "200k", "400k", "600k"]));
    const ys = [...view().querySelector(".lc .ln")!.getAttribute("d")!.matchAll(/ ([\d.]+)/g)].map((m) => Number(m[1]));
    expect(Math.min(...ys)).toBeGreaterThan(12);
  });

  it("tokens: about the usual, heavy, no usual, under 5 sessions, outside a session, each in the spec's words", async () => {
    await shows("#agent/Luigi@mbp-1", laptop("mbp-1", [agent()]));
    const says = async (tokens: number, u: Usual[], over = {}) => {
      rows = [row(BOBNET, { usual: u })];
      await now(agent({ role: "reviewer", session: "BOB-359 review 1", tokens: tok(tokens), ...over }));
      return [text(".dt-t h3"), text(".dt-t .dt-f"), text(".dt-t .dt-n"), texts(".tk span"), view().querySelector<HTMLElement>(".dt-t")!.dataset["heavy"]];
    };
    const u = (n: number, tokens = 1.9 * M) => [usual(n, tokens, "reviewer", "review")], note = "Usual: the middle of the last 31 review sessions by a reviewer.";
    expect(await says(4.9 * M, u(31))).toEqual(["Tokens this session", "4.9M2.5 times the usual", note, ["usual 1.9M", "twice"], "true"]);
    // Far over, "twice" would stand on the usual's word: its tick stays, its word goes.
    expect((await says(9 * M, u(31)))[3]).toEqual(["usual 1.9M", "twice"]);
    expect([(await says(19 * M, u(31)))[3], view().querySelectorAll(".tk u").length, view().querySelector(".tk .edge") !== null]).toEqual([["usual 1.9M"], 2, true]);
    expect((await says(2 * M, u(31)))[1]).toBe("2.0Mabout the usual");
    expect((await says(2.4 * M, u(31)))[1]).toBe("2.4Ma little over the usual");
    expect((await says(1 * M, u(31)))[1]).toBe("1.0Munder the usual so far");
    // Under twice it is never called twice.
    expect(await says(1.99 * 1.9 * M, u(31))).toEqual(["Tokens this session", "3.8M1.9 times the usual", note, ["usual 1.9M", "twice"], "false"]);
    expect(await says(0.3 * M, [])).toEqual(["Tokens this session", "300kno usual to compare with yet", "No review session by a reviewer has closed in BobNet in the last 30 days.", [], "false"]);
    expect(await says(2.4 * M, u(3, M))).toEqual(["Tokens this session", "2.4Mtoo few sessions to compare with", "Usual: the middle of only 3 review sessions by a reviewer. It takes 5 to compare.", ["usual 1.0M"], "false"]);
    expect((await says(2.4 * M, u(1, M)))[2]).toBe("Usual: the only review session by a reviewer. It takes 5 to compare.");
    expect(await says(2.6 * M, u(31), { session: null })).toEqual(["Tokens this run", "2.6Mno usual outside a session", null, [], "false"]);
    expect(facts()["Task"]).toBe("t");
  });

  it("counts the session's ended runs, says a lost one's aren't known, and says when the usual isn't read, couldn't be, or isn't sent", async () => {
    rows = [row(BOBNET, { usual: [usual(9, 2 * M)], spent: [{ session: ref("BOB-359 build B"), role: "luigi", tokens: 1 * M, lost: 2 }] })];
    await shows("#agent/Luigi@mbp-1", laptop("mbp-1", [agent()]));
    expect([text(".dt-t .dt-f"), texts(".dt-t .dt-n")]).toEqual(["2.0Mabout the usual", ["Usual: the middle of the last 9 build sessions by Luigi.", "2 lost runs in it: their tokens aren’t known, nor counted here."]]);
    rows = [row(BOBNET, { usual: undefined, spent: undefined })];
    await open("#agent/Luigi@mbp-1");
    expect([text(".dt-t h3"), text(".dt-t .dt-f"), text(".dt-t .dt-n")]).toEqual(["Tokens this run", "1.0Mits usual isn’t known", null]);
    world.reads["overview"] = () => refuse("The board can't be reached.");
    await open("#agent/Luigi@mbp-1");
    expect(text(".dt-t .dt-f")).toBe("1.0Mits usual couldn’t be read");
    delete world.reads["overview"];
    await open("#agent/Luigi@mbp-1");
    expect(text(".dt-t .dt-f")).toBe("1.0Mreading its usual…");
  });

  it("an idle lead says so beside its name; with no checkpoint, age or Remote Control it says that too", async () => {
    await shows("#agent/mario", laptop("mbp-1", [agent({ id: "w_m", name: "Mario", role: "lead", session: null, idle: true, model: null, effort: null })]));
    expect([text(".o-st"), facts()["Last checkpoint"], facts()["Waiting request"], facts()["Model, effort"], text(".dt-i .dt-n")]).toEqual(["idle, waits for a message", "None yet", "None", "default model, default effort", "It has no Remote Control link."]);
    report("mbp-1", snapshot([agent({ id: "w_m", name: "Mario", role: "lead", session: null, checkpoint: "R4 landed" })]));
    await settle();
    expect(facts()["Last checkpoint"]).toBe("R4 landed when isn’t known");
  });

  it("on a quiet laptop shows its last report as that, with nothing to press that wouldn't arrive", async () => {
    await shows("#agent/Luigi@mini-1", laptop("mbp-1"), laptop("mini-1", [agent({ started_at: iso(110) })], {}, 38));
    expect([text(".o-st"), text(".pg .banner"), facts()["Waiting request"], view().querySelectorAll(".pg button").length]).toEqual(["not known", "mini-1 stopped reportingThis is its last report, from 38 min ago.Laptops", "Not known", 0]);
    expect([text(".dt-c .dt-f"), ...texts(".lc .ax").slice(-1)]).toEqual(["24kat the start 90kat its last report +66k in 1 h 11 min", "10:22"]);
  });

  it("one that isn't running says so and when it was last on, a link to that session; before the laptops are read, that they are being read", async () => {
    pages = { bobnet: { sessions: [{ session: ref("BOB-359 build A"), runs: [{ id: "w_0", agent: "Luigi", role: "luigi", laptop: "mbp-1", ended_at: iso(2 * H) }] }], other_runs: [] } };
    await shows("#agent/luigi@mbp-1", laptop("mbp-1"));
    await settle();
    expect([text(".p-h"), text(".empty-card"), view().querySelector(".empty-card a")!.getAttribute("href")]).toEqual(["luigi", "luigi isn’t running. Its context and tokens show here during a session. It was last on 2 h ago, on BOB-359 build A.", "#feature/bobnet/BOB-359"]);
    await unread("#agent/Luigi@mbp-1");
    expect(text(".empty-card")).toBe("Reading who runs…");
  });

  it("its line on the Overview and a feature's line lead to it, and Back returns to the place on the page", async () => {
    const item = { ...F359, kind: "feature", type: "increment", status: "In Progress", release: null, open_since: iso(90), progress: { checked: 0, total: 0 }, tasks: { done: 0, total: 0 }, own: { checked: 0, total: 0 }, criteria: [], sessions: [ref("BOB-359 build B")], description: null, labels: [], deps: [] };
    world.reads["list"] = (op) => ({ items: op["of"] === "features" ? [item] : [], releases: [], total: 0, cursor: null });
    world.reads["get"] = (op) => (op["session"] ? { session: { ...(op["session"] as object), started_at: iso(60), ended_at: null, close: null, runs: [], tasks_moved: [], ci_runs: [], tokens: tok(0) } } : { item, history: [] });
    await shows("#feature/bobnet/BOB-359", laptop("mbp-1", [agent({ stalled: true, last_event_at: iso(42) })]));
    expect(text("#on-now .l-who")).toBe("Luigi luigi · stalled, no turn for 42 min · 1.0M tokens");
    await click(view().querySelector("#on-now .a-btn"));
    expect([...view().querySelectorAll(".a-detail .actions > a")].map((a) => [a.textContent, a.getAttribute("href")])).toContainEqual(["Its page", "#agent/Luigi@mbp-1"]);
    await go("#overview");
    const scrolled = vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
    vi.spyOn(window, "scrollY", "get").mockReturnValue(640);
    const kept = vi.spyOn(history, "replaceState");
    await click(view().querySelector("#running a.ag"));
    expect(view().querySelector("#running a.ag")?.getAttribute("href") ?? location.hash).toBe("#agent/Luigi@mbp-1");
    expect(kept).toHaveBeenCalledWith({ y: 640 }, "");
    // As on the way back, when that entry is the page's again (test-ui/shots-bob375.mjs goes back in a real browser).
    history.replaceState({ y: 640 }, "");
    window.dispatchEvent(new Event("hashchange"));
    expect(scrolled).toHaveBeenLastCalledWith(0, 640);
    vi.restoreAllMocks();
  });
});

describe("one declared session, one step everywhere (BOB-375 c4; AC 11)", () => {
  const item = (r: string) => ({ ref: r, kind: "feature", type: "increment", status: "In Progress", title: "One model", parent: null, release: null, ord: 1, labels: [], progress: { checked: 0, total: 0 }, tasks: { done: 0, total: 0 }, own: { checked: 0, total: 0 } });
  for (const [label, step] of [["C", "build C"], ["Fixes", "Fixes"], ["build D", "build D"]] as const) {
    it(`build ${label}: its line and its page name the step its project's row marks as going on`, async () => {
      const session = `HLX-57 build ${label}`, s = (l: string, state: string) => ({ kind: "build", label: l, state, started_at: null, ended_at: null });
      rows = [row(HELIX, { open: [item("HLX-57")], tracks: [{ feature: "HLX-57", title: "One model", sessions: [s("A", "done"), s(label, "current")], plan: null }] }), row(BOBNET)];
      const rosa = { project: "helix", role: "qa", session };
      await shows("#overview", laptop("ubu1", [agent({ ...rosa, id: "w_r", name: "Rosa", stalled: true, last_event_at: iso(42) }), agent({ ...rosa, id: "w_h", name: "Howard", state: "waiting-approval" })], { pending: [perm("r_1", "w_h", "Howard", "human")] }));
      const pj = view().querySelector('.pj[data-project="helix"]')!, now = pj.querySelectorAll('.ss [data-st="now"]');
      expect([now.length, text(".ss-n", now[0]), text(".of-s b", pj)]).toEqual([1, `Build ${label.replace("build ", "")}`, `Now ${step}`]);
      expect([text(".ag-on", li("Rosa")), text(".ag-on", li("Howard"))]).toEqual([`Helix · ${step}`, `Helix · ${step}`]);
      await go("#agent/Rosa@ubu1");
      expect([facts()["Task"], text(".o-st")]).toEqual([`HLX-57 ${step}: t`, "stalled, no turn for 42 min"]);
    });
  }
});
