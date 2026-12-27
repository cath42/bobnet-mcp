import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ageWords, agoWords, lengthOf } from "../public/ages.js";
import { $, click, FakeSocket, go, iso, open, project, report, settle, snapshot, text, texts, view, worker, world, type Op } from "./page.ts";

// The notes of design/BOB-363/spec.md, 2.5 (BOB-401): every length of time one way, backticks in an ask's words as code,
// "open for", and what the header and Laptops say while the page is cut off. The clock is held.

const MIN = 60_000, H = 60, D = 24 * H;
const NOW = new Date("2026-12-25T11:00:00");
const plain = (s: string) => s.replace(/\u00a0/g, " ");
const PUBLIC = join(import.meta.dirname, "../public");
const sources = readdirSync(PUBLIC).filter((f) => f.endsWith(".js")).map((f) => [f, readFileSync(join(PUBLIC, f), "utf8")] as const);

describe("a length of time (2.5, Ages)", () => {
  it.each([[0.9, "under 1 min"], [1, "1 min"], [42.9, "42 min"], [60, "1 h"], [69, "1 h"], [70, "1 h 10 min"], [117, "1 h 57 min"], [179.9, "2 h 59 min"], [180, "3 h"], [359, "5 h"], [D - 1, "23 h"], [D, "1 d"], [33 * D, "33 d"], [400 * D, "400 d"]])("still going on, %s min is cut: %s", (min, says) => {
    expect(plain(lengthOf(min * MIN))).toBe(says);
  });
  it.each([[0.9, "under 1 min"], [42.6, "43 min"], [59.7, "1 h"], [119.8, "2 h"], [179.9, "3 h"], [359, "6 h"], [D - 10, "1 d"], [36 * H, "2 d"]])("ended, %s min is rounded: %s", (min, says) => {
    expect(plain(lengthOf(min * MIN, true))).toBe(says);
  });
  it("never breaks over two lines, and an age under a minute is just now, a clock a little ahead too", () => {
    expect([lengthOf(117 * MIN), agoWords(4 * MIN)]).toEqual(["1\u00a0h\u00a057\u00a0min", "4\u00a0min\u00a0ago"]);
    expect([ageWords(0), agoWords(59_000), agoWords(-5000)].map(plain)).toEqual(Array(3).fill("just now"));
    expect([lengthOf(NaN), ageWords(NaN), agoWords(NaN)]).toEqual(["–", "–", "–"]);
  });
  it("is written in one place: none of the old functions, no other unit after a number, no word beside an age that holds its own", () => {
    for (const [file, code] of sources) {
      expect(code, file).not.toMatch(/\b(duration|waitAge|stAge|stAgo)\b|(function (since|days|long)\(|const (since|days|long) = \()/);
      expect(code.match(/ago\([^()]*(\([^()]*\))?[^()]*\), "? ?ago/g), file).toBeNull();
      if (file === "ages.js") continue;
      // A template's "}m", "} min", "}h", "} d" and "}s ago"; a quoted " ago". The page's own sentences about a window ("in the last 10 min") hold no figure.
      expect(code.match(/\}[ \u00a0]?(m|min|h|d|hours?|minutes?)(?=[ `·,.)])/g), file).toBeNull();
      expect(code.split("\n").filter((l) => !/^\s*(\/\/|\/?\*)/.test(l)).join("\n").match(/["`} ]ago["`]/g)?.filter((x) => x !== '"ago"') ?? [], file).toEqual([]);
    }
  });
});

const BOBNET = project("bobnet", "BobNet", "BOB");
const HOSTILE = "Is `<img src=x onerror=alert(1)>` kept, <b>or</b> `<script>` cut? An odd ` one";
const wait = (ref: string, over: Record<string, unknown> = {}) => ({ project: "bobnet", ref, kind: "question", text: HOSTILE, feature: "BOB-6", since: iso(7 * H), blocking: true, holds: { sessions: [], items: [] }, waiting_sessions: [], asked_by: "Mario@mbp-1", recommended: { key: "a", text: "Keep `a <i>`" }, context: "Before `one`\n```html\n<b onclick=\"x\">`raw`</b>\n```\nafter", needed_before: null, ...over });
let waits: unknown[], page: Record<string, unknown>;
const ss = { feature: "BOB-6", kind: "build", label: "A" };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  localStorage.clear();
  sessionStorage.clear();
  waits = [];
  world.laptops = [{ laptop: "mbp-1", at: iso(0), snapshot: snapshot([worker({ session: "BOB-6 build A" })]) }];
  world.dashboard = () => ({ now: iso(0), peers: [
    { address: "Luigi@mbp-1", name: "Luigi", laptop: "mbp-1", team: "bobnet", online: true, status: "building", connected_at: iso(3 * H), last_seen: iso(0), client: null, stats: { received_24h: 1, sent_24h: 2, inbox: 0 } },
    { address: "Peach@mbp-1", name: "Peach", laptop: "mbp-1", team: "bobnet", online: true, status: null, connected_at: iso(90), last_seen: iso(0), client: null, stats: { received_24h: 1, sent_24h: 2, inbox: 0 } },
    { address: "Toad@mbp-1", name: "Toad", laptop: "mbp-1", team: "bobnet", online: false, status: null, connected_at: null, last_seen: iso(3 * H), client: null, stats: { received_24h: 0, sent_24h: 0, inbox: 0 } },
  ], laptops: world.laptops, boards: [], traffic: [] });
  page = { project: BOBNET, release: null, done_unclosed: [], waits: [], backlog: { ready: [], sessions_estimate: null, no_criteria: [], triage: { count: 0, oldest: null }, release: null, thin: false }, tracks: [], lands: [], ci: [], other_runs: [], usage: {}, more: {},
    sessions: [
      { session: ss, feature_title: "x", started_at: iso(117), ended_at: null, close: null, tokens: {}, weighted: 0, unknown: 0, lost: 0, runs: [] },
      { session: { ...ss, label: "0" }, feature_title: "x", started_at: "2026-12-22T14:50:00", ended_at: "2026-12-22T15:23:40", close: null, tokens: {}, weighted: 0, unknown: 0, lost: 0, runs: [] },
    ] };
  world.reads = {
    projects: () => ({ projects: [BOBNET] }),
    overview: () => ({ projects: [{ project: BOBNET, release: null, release_number: null, open: [], next_ready: null, waits_on_you: null, backlog: { items: 0, bugs: 0, oldest: null }, no_release: null, ci: [], done_unclosed: [] }] }),
    waits: () => ({ waits, answered: [] }),
    status: (op: Op) => ({ at: iso(0), since: op["since"], projects: [] }),
    list: () => ({ releases: [], items: [], total: 0, cursor: null }),
    project: () => page,
    get: (op: Op) => ({ question: { ref: op["ref"], kind: "question", state: "open", text: HOSTILE, options: [{ key: "a", text: "Keep `a <i>`", recommended: true }, { key: "b", text: "odd ` one" }], answer: null } }),
  };
});
afterEach(() => { vi.useRealTimers(); });

describe("backticks in an ask's words (2.5)", () => {
  const codes = (sel: string) => [...view().querySelectorAll(`${sel} code`)].map((x) => x.textContent);
  const none = () => expect(document.querySelector("img, #view script, #view .l-t b, #view .nd-t b, #view i[onclick], #view .ctx b")).toBeNull();

  it("on Needs you: the text, the recommendation, an option, the context with its block; tags stay words, an odd one as typed", async () => {
    waits = [wait("Q-1")];
    await open("#needs");
    expect(codes(".l-t")).toEqual(["<img src=x onerror=alert(1)>", "<script>"]);
    expect(text(".l-t")).toBe("Is <img src=x onerror=alert(1)> kept, <b>or</b> <script> cut? An odd ` one");
    await click(view().querySelector(".l-t"));
    expect([codes(".rec"), text(".rec")]).toEqual([["a <i>"], "Recommended Keep a <i>"]);
    await click(view().querySelector(".ctx-row button"));
    expect([...view().querySelectorAll(".ctx > *")].map((x) => [x.tagName, x.textContent])).toEqual([["CODE", "one"], ["PRE", '<b onclick="x">`raw`</b>']]);
    expect(view().querySelector(".ctx")!.textContent).toBe('Before one<b onclick="x">`raw`</b>after');
    await click(view().querySelector(".answer-btn"));
    await settle();
    expect(texts(".opt-row > span")).toEqual(["Keep a <i>recommended", "odd ` one"]);
    expect(codes(".opt-row")).toEqual(["a <i>"]);
    none();
  });

  it("on the Overview and on Progress", async () => {
    waits = [wait("Q-1")];
    await open("#overview");
    expect(codes(".ov-needs .nd-t")).toHaveLength(2);
    await go("#project/bobnet");
    expect(codes(".pwaits .l-t")).toHaveLength(2);
    none();
  });

  it("a kept and an edit's reason, and the old text", async () => {
    waits = [wait("Q-1", { kept: { by: "Mario@mbp-1", at: iso(3 * D), reason: "waits on `land`" }, edits: [{ seq: 1, at: iso(20), by: "Mario@mbp-1", reason: "`x` was <b>wrong</b>", changes: [{ field: "text", old: "was `y`", new: "z" }, { field: "option b", old: "`p`", new: "`q`" }] }] })];
    await open("#needs");
    expect(text(".kept")).toBe("Kept by Mario 3 d ago: “waits on land”");
    expect([codes(".kept"), codes(".ed-why"), codes(".edits del"), codes(".edits div.muted")]).toEqual([["land"], ["x"], ["y"], ["p", "q"]]);
    expect(text(".ed-why")).toBe("“x was <b>wrong</b>”");
    none();
  });

  it("a flag of 24 characters or fewer is never broken over two lines; a longer one and one with a space may be (BOB-403)", async () => {
    waits = [wait("Q-1", { text: "Is `--report` or `certs/a-name-that-is-longer` or `git push` meant?" })];
    await open("#needs");
    expect([...view().querySelectorAll(".l-t code")].map((x) => x.className)).toEqual(["tick one", "tick", "tick"]);
    expect(readFileSync(join(import.meta.dirname, "../public/style.css"), "utf8")).toContain("code.tick.one { white-space: nowrap; }");
  });

  it("a command is shown as it runs, its own backticks too; a question an agent asks has them as code", async () => {
    const ask = (id: string, over: Record<string, unknown>) => ({ id, worker_id: "w_1", name: "Luigi", tier: "human", created_at: iso(6), ...over });
    const cmd = "echo `whoami` && rm `x`";
    world.laptops = [{ laptop: "mbp-1", at: iso(0), snapshot: snapshot([worker({ session: "BOB-6 build A" })], { pending: [
      ask("r_1", { kind: "approval", tool: "Bash", preview: cmd, ask: { text: cmd, cut: false, questions: [] } }),
      ask("r_2", { kind: "question", tool: "Ask", preview: "Use `a`?", ask: { text: "Use `a`?", cut: false, questions: [{ header: null, question: "Use `a`?", multi: false, options: [{ label: "`b`", description: "or `c`" }] }] } }),
    ] }) }];
    await open("#needs");
    const item = (id: string) => view().querySelector(`li.need[data-ref="${id}"]`)!;
    expect([...item("r_1").querySelectorAll(".l-t code")].map((x) => [x.className, x.textContent])).toEqual([["cmd", cmd]]);
    await click(item("r_2").querySelector(".l-t"));
    expect([...item("r_2").querySelectorAll("code")].map((x) => x.textContent)).toEqual(["a", "a", "b", "c"]);
    await click(item("r_1").querySelector(".answer-btn"));
    await click([...item("r_1").querySelectorAll("form button")].find((b) => b.textContent === "Allow"));
    // Our question has it exactly as typed, no code made of it, and nothing goes before the yes.
    expect([...$("confirm").querySelectorAll(".says > *")].map((x) => [x.tagName, x.textContent, x.childElementCount])).toEqual([["PRE", cmd, 0]]);
    expect($("confirm").querySelector("code")).toBeNull();
    expect(FakeSocket.last.sent.filter((f) => f.t === "action")).toEqual([]);
  });
});

describe("ages on the page", () => {
  it("a session going on is open for; one that ended has its length, rounded", async () => {
    await open("#project/bobnet");
    expect(texts(".lt-at")).toEqual(["open for 1 h 57 min", "Tue 22 Dec"]);
    expect(view().querySelector(".lt > .lt-at")!.getAttribute("title")!.replace(/\u00a0/g, " ")).toBe("22 Dec 14:50 to 15:23, 34 min");
    expect(view().querySelector(".lt-at [data-ago]")!.getAttribute("title")).toBe("25 Dec 09:03");
  });

  it("goes by the broker's clock on a device whose own is an hour ahead, and ticks as a whole phrase", async () => {
    // The broker's times are an hour behind this device's.
    const at = (min: number) => iso(min + H);
    waits = [wait("Q-1", { since: at(7 * H) })];
    world.laptops = [{ laptop: "mbp-1", at: at(0), snapshot: snapshot([]) }];
    const reply = world.dashboard;
    world.dashboard = () => ({ ...reply(), now: at(0) });
    await open("#needs");
    expect([text(".need .age"), text(".fresh")!.split(". ")[0]]).toEqual(["7 h", "Up to date: mbp-1 reported just now"]);
    vi.setSystemTime(NOW.getTime() + 2 * MIN);
    await settle(1100);
    expect(text(".fresh")!.split(". ")[0]).toBe("Up to date: mbp-1 reported 2 min ago");
    // The page hears nothing for four minutes: from when is by the same clock.
    vi.setSystemTime(NOW.getTime() + 4 * MIN);
    await settle(1500);
    expect(text(".fresh")).toBe("This is from 10:00.");
  });
});

describe("the page hears nothing (n1, n3)", () => {
  const drop = async (min: number) => { vi.setSystemTime(NOW.getTime() + min * MIN); await settle(1500); };

  it("the header's dot turns red on no answer, and back when it hears again", async () => {
    await open("#overview");
    expect($("conn").hasAttribute("data-mute")).toBe(false);
    await drop(4);
    expect([$("conn").textContent, $("conn").hasAttribute("data-mute"), $("conn").hasAttribute("data-quiet")]).toEqual(["no answer", true, false]);
    vi.setSystemTime(NOW);
    report("mbp-1", snapshot([]));
    await settle();
    expect([$("conn").textContent, $("conn").hasAttribute("data-mute")]).toEqual(["live · 1 laptop", false]);
  });

  it("Laptops says when it last heard and nothing about now", async () => {
    await open("#laptops");
    const heads = () => texts("h2").slice(0, 3), status = () => [...view().querySelectorAll("#agents tbody tr")].map((r) => [r.querySelector(".dot")!.className, ...[1, 2].map((i) => r.children[i]!.textContent!.replace(/\s/g, " "))]);
    expect([heads(), text("#laptops .meta")!.includes("up 2 h")]).toEqual([["Laptops and rules", "Laptops", "On BobNet 2 online of 3"], true]);
    expect(status()).toEqual([["dot on", "building", "3 h"], ["dot on", "", "1 h 30 min"], ["dot", "last seen 3 h ago", "–"]]);
    await drop(20);
    expect(heads()).toEqual(["Laptops and rules", "Laptops", "On BobNet 3"]);
    expect(text("#laptops .badge")).toBe("not known");
    expect(text("#laptops .meta")).toContain("reported at 11:00");
    expect(text("#laptops .meta")).not.toMatch(/\bup\b|ago/);
    expect(status()).toEqual([["dot idle", "building", "–"], ["dot idle", "", "–"], ["dot idle", "last seen at 08:00", "–"]]);
    expect(FakeSocket.last.readyState).toBe(1);
  });

  it("says at only before a time of today: not before a day", async () => {
    const reply = world.dashboard, seen = [3 * H, 31 * H, 33 * D];
    world.laptops = [{ laptop: "mbp-1", at: iso(31 * H), snapshot: snapshot([]) }];
    world.dashboard = () => { const d = reply(); return { ...d, peers: seen.map((min, i) => ({ ...(d.peers as object[])[2], address: `T${i}@mbp-1`, last_seen: iso(min) })) as never }; };
    await open("#laptops");
    await drop(20);
    expect([...view().querySelectorAll("#agents tbody tr")].map((r) => r.children[1]!.textContent)).toEqual(["last seen at 08:00", "last seen Thu 04:00", "last seen Sun 22 Nov"]);
    expect(text("#laptops .meta")).toContain("reported Thu 04:00");
    expect(FakeSocket.last.readyState).toBe(1);
  });
});
