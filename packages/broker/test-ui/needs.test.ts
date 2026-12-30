import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { $, changed, click, FakeSocket, go, iso, open, project, refuse, reply, report, sent, settle, snapshot, text, texts, view, worker, world } from "./page.ts";

// Needs you as BOB-405 has it (design/BOB-363/spec.md, 2.3 and 2.4): the band's line, what an ask holds, a command opened,
// and nothing read yet or couldn't be. What it says of each ask, its forms and its answers are in dashboard.test.ts.

const wait = (ref: string, over: Record<string, unknown> = {}) => ({
  project: "bobnet", ref, kind: "question", text: "Keep it?", feature: "BOB-6", since: iso(60), blocking: false, urgent: false, holds: { items: [], sessions: [], releases: [] }, waiting_sessions: [],
  asked_by: "Mario@mbp-1", recommended: null, context: null, needed_before: null, edits: [], ...over,
});
const HOLDING = { blocking: true, holds: { items: [], sessions: [{ feature: "BOB-6", kind: "build", label: "A" }], releases: [] } };
const ask = (preview: string) => ({ id: "r_1", worker_id: "w_1", name: "Luigi", kind: "approval", tool: "Bash", tier: "human", created_at: iso(6), preview: preview.slice(0, 400), ask: { text: preview, cut: false, questions: [] } });
const luigi = worker({ session: "BOB-6 build A" });
let waits: unknown[];
beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  waits = [];
  world.laptops = [{ laptop: "mbp-1", at: iso(0), snapshot: snapshot([luigi]) }];
  world.reads = {
    projects: () => ({ projects: [project("bobnet", "BobNet", "BOB"), project("helix", "Helix", "HLX")] }), waits: () => ({ waits, answered: [] }), overview: () => ({ projects: [] }), status: () => ({ projects: [] }),
    usage: () => ({ projects: [], days: [], weights: { rows: [] } }), project: (op) => ({ project: project(op["project"] as string, "BobNet", "BOB"), release: null, waits: [], tracks: [], lands: [], ci: [], sessions: [], other_runs: [], more: {}, backlog: { ready: [], no_criteria: [], triage: { count: 0, oldest: null }, release: null, thin: false } }),
  };
});
const band = () => text(".band .band-s");
const icons = (sel: string) => [...view().querySelectorAll(sel)].map((x) => [x.querySelectorAll("svg").length, x.firstElementChild!.getAttribute("aria-hidden"), x.querySelector(".dot, .mk")]);

describe("the band's line", () => {
  it("how many wait and how many of them hold work, of every project whichever is picked", async () => {
    waits = [wait("Q-1", HOLDING), wait("Q-2", HOLDING), wait("Q-3", { project: "helix" })];
    await open("#needs");
    expect(band()).toBe("3 items, 2 hold work up");
    await click([...view().querySelectorAll(".seg button")].find((b) => b.textContent!.startsWith("Helix")));
    expect([band(), texts("li.need .n-b")]).toEqual(["3 items, 2 hold work up", ["questionQ-3"]]);
  });
  it.each([[[wait("Q-1", HOLDING)], "1 item, 1 holds work up"], [[wait("Q-1")], "1 item, none holds work up"], [[], "Nothing waits on you."]])("one, none that holds, nothing (%#)", async (now, says) => {
    waits = now;
    await open("#needs");
    expect(band()).toBe(says);
  });
  it("no number while it is read, or couldn't be; four rows of bones, then a card with Retry that reads again", async () => {
    const read = world.reads["waits"]!;
    delete world.reads["waits"];
    await open("#needs");
    expect([band(), view().querySelectorAll(".needs-page .bone").length, text(".needs-page [role=status]")]).toEqual(["Reading…", 4, "Reading the board…"]);
    world.reads["waits"] = () => refuse("The board is down");
    await open("#needs");
    expect(band()).toBe("Not known right now.");
    expect(text(".needs-page [role=alert]")).toBe("What waits on you couldn't be read.The board is downRetry");
    // Said once, and first.
    expect([view().querySelectorAll("[role=alert]").length, view().querySelector(".needs-page")!.firstElementChild!.getAttribute("role")]).toEqual([1, "alert"]);
    world.reads["waits"] = read;
    const before = sent("waits").length;
    await click(view().querySelector(".needs-page [role=alert] button"));
    await settle();
    expect([sent("waits").length, band()]).toEqual([before + 1, "Nothing waits on you."]);
  });
});

describe("what isn't known", () => {
  const asked = () => { world.laptops = [{ laptop: "mbp-1", at: iso(0), snapshot: snapshot([luigi], { pending: [ask("ls")], decided: [{ id: "r_0", project: "bobnet", name: "Howard", kind: "approval", tool: "Bash", decision: "allow", decided_at: iso(0), preview: "ls", note: null }] }) }]; };
  const heads = () => texts(".ngrp h3, #needs-answered h2");
  it("being read, or not read, a laptop's request shows under headings with no number; the card is first", async () => {
    asked();
    const read = world.reads["waits"]!;
    delete world.reads["waits"];
    await open("#needs");
    expect([heads(), texts(".needs-page [role=status]").length]).toEqual([["Holds work up", "Answered today"], 1]);
    world.reads["waits"] = () => refuse("The board is down");
    await open("#needs");
    expect(heads()).toEqual(["Holds work up", "Answered today"]);
    expect([...view().querySelector(".needs-page")!.children].map((x) => x.id || x.getAttribute("role"))).toEqual(["alert", "needs-holding"]);
    world.reads["waits"] = read;
    await click(view().querySelector(".needs-page [role=alert] button"));
    await settle();
    expect(heads()).toEqual(["Holds work up 1", "When you have time", "Answered today 1"]);
  });
  it("cut off, or read once and then failed, the band says from when where its counts were, with the cloud, as the foot does", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 25, 11, 0) });
    try {
      waits = [wait("Q-1", HOLDING)];
      await open("#needs");
      world.reads["waits"] = () => refuse("The board is down");
      vi.setSystemTime(new Date(2026, 11, 25, 11, 2));
      changed("bobnet");
      await settle(1200);
      const says = () => [band(), text(".needs-page .fresh.late"), view().querySelectorAll(".band-s svg, .fresh.late svg").length, view().querySelectorAll("[role=alert]").length];
      expect(says()).toEqual(["This is from 11:00.", "This is from 11:00.", 2, 0]);
      world.reads["waits"] = () => ({ waits, answered: [] });
      await open("#needs");
      FakeSocket.last.dispatchEvent(new Event("close"));
      vi.setSystemTime(new Date(2026, 11, 25, 11, 22));
      await settle(1300);
      expect(says()).toEqual(["This is from 11:02.", "This is from 11:02.", 2, 0]);
    } finally { vi.useRealTimers(); }
  });
});

describe("what he is at stays where it is over a draw (2.7)", () => {
  /** Each ask 200 px high, 500 with its form, under a header of 100 and a band of 100, with 300 under the last; the page scrolls as he and the page say, to its end. */
  const laid = async (f: () => Promise<void>) => {
    const rect = Element.prototype.getBoundingClientRect, by = window.scrollBy, y = Object.getOwnPropertyDescriptor(window, "scrollY");
    let at = 0;
    const high = (el: Element) => (el.querySelector("form.answer") ? 500 : 200), end = () => Math.max(0, [...document.querySelectorAll("li.need")].reduce((sum, el) => sum + high(el), 500) - window.innerHeight);
    Object.defineProperty(window, "scrollY", { configurable: true, get: () => at, set: (v: number) => { at = v; } });
    window.scrollBy = ((x: number | { top: number }, top?: number) => { at = Math.min(end(), Math.max(0, at + (typeof x === "object" ? x.top : top!))); }) as typeof window.scrollBy;
    Element.prototype.getBoundingClientRect = function (this: Element) {
      if (this.tagName === "HEADER") return { top: 0, bottom: 100 } as DOMRect;
      const all = [...document.querySelectorAll("li.need")], n = all.indexOf(this);
      if (n < 0) return rect.call(this);
      const top = 200 + all.slice(0, n).reduce((sum, el) => sum + high(el), 0) - at;
      return { top, bottom: top + high(this) } as DOMRect;
    };
    try { await f(); } finally {
      Element.prototype.getBoundingClientRect = rect;
      window.scrollBy = by;
      y ? Object.defineProperty(window, "scrollY", y) : delete (window as unknown as Record<string, unknown>)["scrollY"];
    }
  };
  const scroll = (to: number) => { (window as unknown as { scrollY: number }).scrollY = to; };
  const el = (ref: string) => view().querySelector(`li.need[data-ref="${ref}"]`)!, top = (ref: string) => el(ref).getBoundingClientRect().top;
  const OLDER = ["Q-1", "Q-2", "Q-3"].map((ref) => wait(ref, HOLDING));
  /** The board's answer held back until `answered`. */
  const slow = async (hash = "#needs") => {
    delete world.reads["waits"];
    world.laptops = [{ laptop: "mbp-1", at: iso(0), snapshot: snapshot([luigi], { pending: [ask("ls")] }) }];
    await open(hash);
  };
  const answered = async (now: unknown[] = OLDER) => {
    const f = sent("waits").at(-1)!;
    FakeSocket.last.frame({ t: "ok", rid: f.rid, result: { waits: now, answered: [] } });
    await settle();
  };

  it("the one whose form is open, its items coming in above it; the focus comes back and moves nothing", () => laid(async () => {
    await slow();
    await click(el("r_1").querySelector(".answer-btn"));
    // Its top comes under the header, as far as the page can.
    const was = top("r_1");
    const focused = vi.spyOn(HTMLElement.prototype, "focus");
    await answered();
    expect([texts("li.need .id").length > 3, top("r_1"), window.scrollY > 0]).toEqual([true, was, true]);
    expect(focused.mock.calls.every(([how]) => how?.preventScroll)).toBe(true);
    focused.mockRestore();
    expect((document.activeElement as HTMLElement).dataset["fk"]).toBe("t/perm/mbp-1/r_1");
  }));

  it("the one the address names, until he scrolls; then the first in sight", () => laid(async () => {
    await slow("#needs/r_1");
    // Alone, the page is too short to bring it under the header: it is at the page's top, where nothing else is held.
    const was = top("r_1"), later = [wait("Q-7"), wait("Q-8")];
    expect([was, window.scrollY]).toEqual([200, 0]);
    await answered([...OLDER, ...later]);
    expect(top("r_1")).toBe(was);
    waits = [wait("Q-0", { ...HOLDING, since: iso(90) }), ...OLDER, ...later];
    world.reads["waits"] = () => ({ waits, answered: [] });
    changed("bobnet");
    await settle(1000);
    expect([top("r_1"), texts("li.need").length]).toEqual([was, 7]);
    // He goes up to Q-3 and Q-2, with r_1 still in sight: Q-2 is the first, and one that comes in under it moves r_1, not it.
    scroll(window.scrollY - 350);
    const first = top("Q-2");
    waits = [...waits, wait("Q-9", { ...HOLDING, since: iso(30) })];
    changed("bobnet");
    await settle(1000);
    expect([top("Q-2"), top("r_1")]).toEqual([first, was + 350 + 200]);
  }));

  it("once the page is scrolled, the first in sight; one that is gone holds nothing, the next does", () => laid(async () => {
    await slow();
    world.reads["waits"] = () => ({ waits, answered: [] });
    await answered();
    scroll(250);
    const at = [top("Q-1") + 200 > 100, top("Q-2")];
    expect(at).toEqual([true, 150]);
    waits = [wait("Q-0", { ...HOLDING, since: iso(90) }), ...OLDER];
    changed("bobnet");
    await settle(1000);
    expect([top("Q-2"), window.scrollY]).toEqual([150, 450]);
    waits = waits.filter((w) => (w as { ref: string }).ref !== "Q-1");
    changed("bobnet");
    await settle(1000);
    expect([top("Q-2"), window.scrollY]).toEqual([150, 250]);
    // Another project picked is another list: it isn't scrolled to where one of them went.
    await click([...view().querySelectorAll(".seg button")].find((b) => b.textContent!.startsWith("BobNet")));
    expect(window.scrollY).toBe(250);
  }));

  it("at the top with nothing open, nothing: what comes in is seen", () => laid(async () => {
    await slow();
    await answered();
    expect([window.scrollY, top("Q-1"), top("r_1")]).toEqual([0, 200, 800]);
  }));
});

describe("the focus over a draw (2.7)", () => {
  const again = async () => { const was = document.activeElement; report("mbp-1", world.laptops[0]!.snapshot); await settle(); expect(was!.isConnected).toBe(false); };
  it("an opened request's text, a link by its address and which of those it is, a fold's line in its item keep it", async () => {
    waits = [wait("Q-1", HOLDING), wait("Q-2", { ...HOLDING, edits: [{ seq: 4, at: iso(5), by: "Mario@mbp-1", reason: null, changes: [{ field: "text", old: "Keep?", new: "Keep it?" }] }] })];
    await open("#needs");
    await click(view().querySelector('[data-ref="Q-2"] .l-t'));
    for (const sel of ['[data-ref="Q-2"] .l-t', '[data-ref="Q-2"] .l-m a', '[data-ref="Q-2"] summary']) {
      const it = () => view().querySelector<HTMLElement>(sel)!;
      expect([sel, !!it()]).toEqual([sel, true]);
      it().focus();
      await again();
      expect([sel, document.activeElement === it()]).toEqual([sel, true]);
    }
  });
  it("and it is given to nothing when it was on nothing, or its link is gone", async () => {
    waits = [wait("Q-1", HOLDING)];
    await open("#needs");
    view().querySelector<HTMLElement>(".l-m a")!.focus();
    waits = [];
    changed("bobnet");
    await settle(1000);
    expect(document.activeElement).toBe(document.body);
  });
});

describe("an ask", () => {
  it("what it holds has the hold icon first and no disc, here and on Progress", async () => {
    waits = [wait("Q-1", HOLDING)];
    await open("#needs");
    expect([text(".holds"), icons(".holds")]).toEqual(["holds up Luigi (build A)", [[1, "true", null]]]);
    await go("#project/bobnet/progress");
    expect([text(".pwaits .holds"), icons(".pwaits .holds")]).toEqual(["holds up Luigi (build A)", [[1, "true", null]]]);
  });

  const PATCH = "git apply <<'EOF'\n- not yet\n@@ -1,2 +1,2 @@\n-old `x`\n+new <b>\n same\nEOF";
  it("a patch in an opened command has its lines coloured and every character of it; folded and elsewhere it is plain", async () => {
    world.laptops = [{ laptop: "mbp-1", at: iso(0), snapshot: snapshot([luigi], { pending: [ask(PATCH)] }) }];
    await open("#needs");
    const code = () => view().querySelector(".l-t code.cmd")!;
    expect([code().textContent, code().childElementCount]).toEqual([PATCH, 0]);
    await click(view().querySelector(".l-t"));
    expect(code().textContent).toBe(PATCH);
    expect([...code().children].map((x) => [x.className, x.textContent])).toEqual([["cut", "-old `x`"], ["add", "+new <b>"]]);
    // Seven lines are never cut: nothing to show more of.
    expect(view().querySelector(".cmd-more")).toBeNull();
  });

  it("a command over its 12 lines says there is more, and shows all of it until he folds it", async () => {
    const long = Array.from({ length: 20 }, (_, i) => `- echo ${i}`).join("\n");
    world.laptops = [{ laptop: "mbp-1", at: iso(0), snapshot: snapshot([luigi], { pending: [ask(long)] }) }];
    const tall = Object.getOwnPropertyDescriptor(Element.prototype, "scrollHeight");
    Object.defineProperty(Element.prototype, "scrollHeight", { configurable: true, get(this: Element) { return this.matches("code.cmd") ? 400 : 0; } });
    try {
      await open("#needs");
      await click(view().querySelector(".answer-btn"));
      const more = () => view().querySelector<HTMLButtonElement>(".cmd-more")!;
      expect([more().hidden, more().textContent, more().getAttribute("aria-expanded")]).toEqual([false, "Show all of it", "false"]);
      // No patch: a line that begins with a dash is no line taken away.
      expect(view().querySelector(".l-t code.cmd")!.childElementCount).toBe(0);
      await click(more());
      expect([more().hidden, more().textContent, more().getAttribute("aria-expanded"), $("w-perm/mbp-1/r_1").dataset["cmd"]]).toEqual([false, "Show less of it", "true", "all"]);
    } finally {
      if (tall) Object.defineProperty(Element.prototype, "scrollHeight", tall);
    }
  });
});

describe("an answer by voice (BOB-446; design/BOB-365/wordings.md)", () => {
  const NOW = new Date(2026, 11, 29, 11, 0).getTime(), H = 60, M = 60_000;
  const time = (minAgo: number) => new Date(NOW - minAgo * M).toISOString();
  const said = (ref: string, minAgo: number, over: Record<string, unknown> = {}) => ({ project: "helix", ref, kind: "question", text: "Which tour?", key: null, words: "The tour, but keep it short.", at: time(minAgo), via: "voice", through: "Guppy", undo: { seq: 41, until: time(minAgo - 24 * H) }, ...over });
  let answered: unknown[];
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: NOW });
    world.laptops = [{ laptop: "mbp-1", at: iso(0), snapshot: snapshot([luigi]) }];
    answered = [];
    world.reads["waits"] = () => ({ waits, answered });
  });
  afterEach(() => { vi.useRealTimers(); });
  const row = (ref: string) => view().querySelector<HTMLElement>(`#needs-answered li[data-ref="${ref}"]`);
  const spans = (ref: string) => texts(".meta > *", row(ref)!);
  const undo = (ref: string) => row(ref)?.querySelector<HTMLButtonElement>(".meta .answer-btn") ?? null;
  const refused = async (code: string, message: string) => {
    const f = sent("undo").at(-1)!;
    FakeSocket.last.frame({ t: "error", rid: f.rid, code, message });
    await settle();
  };

  it("reads 'by voice, through Guppy' on its row, a done mark too, with his words as heard; one from here as before", async () => {
    answered = [said("Q-412", 30), said("A-7", 40, { kind: "action", words: null }), said("Q-9", 50, { via: "dashboard", through: undefined, words: "Yes", undo: null }), said("Q-8", 55, { via: undefined, through: undefined, undo: undefined, words: "No" })];
    await open("#needs");
    expect(text("#needs-answered h2")).toBe("Answered today 4");
    expect([spans("Q-412"), text(".said", row("Q-412")!), text(".age", row("Q-412")!)]).toEqual([["LeadHLX, Helix's lead, got a message", "by voice, through Guppy", "can be undone until tomorrow 10:30", "Undo"], "as heard: “The tour, but keep it short.”", "today 10:30"]);
    expect([text(".badge", row("A-7")!), spans("A-7")[1]]).toEqual(["done", "by voice, through Guppy"]);
    // An older broker says neither how nor until when.
    for (const [ref, words] of [["Q-9", "“Yes”"], ["Q-8", "“No”"]] as const) expect([spans(ref), text(".said", row(ref)!)]).toEqual([["LeadHLX, Helix's lead, got a message", "from the dashboard"], words]);
    expect(text(".note")).toContain("Answer here, by voice or in the project's conversation: your answer is kept");
  });

  it("offers Undo on a page just loaded, until the time the broker says by the broker's clock, and opens the question again", async () => {
    // This device is 25 hours ahead: by its own clock the time is long past.
    const dashboard = world.dashboard;
    world.dashboard = () => ({ ...dashboard(), now: new Date(Date.now() - 25 * H * M).toISOString() });
    try {
      answered = [said("Q-412", 30, { undo: { seq: 41, until: time(24 * H) } })];
      await open("#needs");
      expect(undo("Q-412")!.textContent).toBe("Undo");
    } finally {
      world.dashboard = dashboard;
    }
    answered = [said("Q-412", 30)];
    await open("#needs");
    await click(undo("Q-412"));
    expect([sent("undo").map((f) => f.op), undo("Q-412")!.disabled]).toEqual([[{ op: "undo", project: "helix", seq: 41 }], true]);
    waits = [wait("Q-412", { project: "helix" })];
    answered = [];
    reply(sent("undo")[0]!, () => ({ ref: "Q-412", seq: 42, told: ["Bob@mbp-1"] }));
    await settle();
    expect([$("toast").textContent, row("Q-412"), texts("li.need .n-b")]).toEqual(["Undone: Q-412 waits on you again; sent to Bob.", null, ["questionQ-412"]]);
  });

  it("keeps one of yesterday while it can be undone, asked for a day back, and lets it go when the time passes with the page open", async () => {
    answered = [said("Q-412", 24 * H - 1), said("Q-3", 20 * H, { via: "dashboard", undo: null })];
    await open("#needs");
    expect(Date.parse(sent("waits")[0]!.op!["since"] as string)).toBeLessThanOrEqual(NOW - 24 * H * M + 5000);
    expect([text(".age", row("Q-412")!), spans("Q-412")[2], row("Q-3")]).toEqual(["yesterday 11:01", "can be undone until 11:01", null]);
    vi.setSystemTime(NOW + 61_000);
    await settle(1400);
    expect($("needs-answered")).toBeNull();
  });

  it("says why an Undo wasn't taken: too late, taken back already, or what the board says; the row then is as the board has it", async () => {
    answered = [said("Q-412", 30)];
    await open("#needs");
    await click(undo("Q-412"));
    await refused("conflict", "Event 41 on Q-412 is undone already");
    expect($("toast").textContent).toBe("Q-412 was already taken back, or answered again since. Nothing changed.");
    expect(undo("Q-412")!.disabled).toBe(false);
    await click(undo("Q-412"));
    await refused("unavailable", "The board is down");
    expect($("toast").textContent).toBe("The board is down");
    await click(undo("Q-412"));
    vi.setSystemTime(NOW + 24 * H * M);
    answered = [said("Q-412", 30, { undo: null })];
    await refused("conflict", "Too late to undo Q-412's answer");
    expect($("toast").textContent).toBe("Too late to undo Q-412: it could be undone until 10:30. Ask LeadHLX to open it again.");
    expect(undo("Q-412")).toBeNull();
  });

  const ev = (seq: number, minAgo: number, op: string, changes: Array<[string, string | null, string | null]>, over: Record<string, unknown> = {}) => ({ seq, at: time(minAgo), actor: { kind: "agent", who: "guppy-tools@mbp-1", role: null, worker: null, session: null }, op, record: { table: "questions", ref: "Q-412" }, reason: null, undo_of: null, changes: changes.map(([field, old, now]) => ({ field, old, new: now })), ...over });
  const OWNER = { actor: { kind: "owner", who: "owner@example.com", role: null, worker: null, session: null } };
  const byVoice = (seq: number, minAgo: number) => ev(seq, minAgo, "answer_by_voice", [["state", "open", "answered"], ["answer_key", null, "a"], ["answered_via", null, "voice"], ["voice_through", null, "Guppy"]]);
  const record = (over: Record<string, unknown> = {}) => ({ ref: "Q-412", kind: "question", text: "Which tour?", state: "answered", options: [{ key: "a", text: "The guided tour" }], answer: { key: "a", words: "The tour", by: "guppy-tools@mbp-1", at: time(5), via: "voice", through: "Guppy" }, ...over });

  it("'You picked' never has an option's text from a read older than that answer; one read per answer, also when it fails (BOB-365 review 1)", async () => {
    const reads = () => sent("get").length;
    const picked = () => text(".said > div", row("Q-412")!);
    const give = async (minAgo: number) => { answered = [said("Q-412", minAgo, { key: "a" })]; changed("helix"); await settle(700); };
    const at = (minAgo: number, option: string) => record({ options: [{ key: "a", text: option }], answer: { key: "a", words: "The tour", by: "guppy-tools@mbp-1", at: time(minAgo), via: "voice", through: "Guppy" } });
    world.reads["get"] = () => ({ question: at(30, "Ship it on Monday") });
    answered = [said("Q-412", 30, { key: "a" })];
    const before = reads();
    await open("#needs");
    expect([picked(), reads() - before]).toEqual(["You picked Ship it on Monday", 1]);
    // Taken back, the option edited under its key, and answered again; the read for it fails.
    world.reads["get"] = () => refuse("The board is down");
    await give(10);
    expect([picked(), reads() - before]).toEqual(["You picked a", 2]);
    await give(10);
    expect([picked(), reads() - before]).toEqual(["You picked a", 2]);
    world.reads["get"] = () => ({ question: at(5, "Don't ship before January") });
    await give(5);
    expect([picked(), reads() - before]).toEqual(["You picked Don't ship before January", 3]);
  });

  it("an answer that he took back by voice reads as his, through Guppy, with his words; so does the undo of a correction (BOB-458)", async () => {
    const back = (seq: number, minAgo: number, of: number, reason: string | null) => ev(seq, minAgo, "undo", [["state", "answered", "open"], ["answered_via", "voice", null], ["voice_through", "Guppy", null]], { undo_of: of, reason });
    const events = [byVoice(41, 30), back(42, 20, 41, null), byVoice(43, 20), back(44, 10, 43, "Forget it")];
    world.reads["get"] = () => ({ question: record({ state: "open", answer: null }), history: events });
    await open("#needs/Q-412?project=helix");
    const his = "Casper · by voice, through Guppy";
    expect([...view().querySelectorAll(".named-ask .events li")].map((x) => [text(".ev-who", x), text(".ev-what", x), x.querySelector(".ev-why")?.textContent ?? null])).toEqual([
      [his, "took back his answer of 29 Dec 10:40", "“Forget it”"], [his, "answered Q-412", null], [his, "took back his answer of 29 Dec 10:30", null], [his, "answered Q-412", null],
    ]);
    expect(view().querySelector(".named-ask .ev-who")!.getAttribute("title")).toBe("guppy-tools@mbp-1");
  });

  it("its card says how it was answered, and its history the answer, its undo and the one he gave again, read anew as the board changes", async () => {
    let question = record(), events = [ev(40, 60, "ask", [["state", null, "open"]], { actor: { kind: "agent", who: "Bob@mbp-1", role: "lead", worker: null, session: null } }), byVoice(41, 30)];
    world.reads["get"] = () => ({ question, history: events });
    await open("#needs/Q-412?project=helix");
    const lines = () => [...view().querySelectorAll(".named-ask .events li")].map((x) => [text(".ev-who", x), text(".ev-what", x), x.className]);
    expect([text(".named-ask blockquote"), text(".named-ask p.muted"), view().querySelector<HTMLDetailsElement>(".named-ask details")!.open]).toEqual(["as heard: “The tour”", "Answered by voice, through Guppy", false]);
    expect(lines()).toEqual([["Casper · by voice, through Guppy", "answered Q-412", ""], ["Bob, lead", "asked", ""]]);
    expect(view().querySelector(".named-ask .ev-who")!.getAttribute("title")).toBe("guppy-tools@mbp-1");
    events = [...events, ev(42, 20, "undo", [["state", "answered", "open"], ["answered_via", "voice", null], ["voice_through", "Guppy", null]], { ...OWNER, undo_of: 41 }), byVoice(43, 5)];
    changed("helix");
    await settle(700);
    expect(lines()).toEqual([["Casper · by voice, through Guppy", "answered Q-412", ""], ["Casper", "Casper took back his change of 29 Dec 10:30", ""], ["Casper · by voice, through Guppy", "answered Q-412", "undone"], ["Bob, lead", "asked", ""]]);
    // The others say where they came from; the actor is as recorded.
    question = record({ ref: "A-7", kind: "action", state: "done", answer: { key: null, words: null, by: "Peach@mbp-1", at: time(5), via: "conversation" } });
    events = [ev(9, 5, "record_answer", [["state", "open", "done"], ["answered_via", null, "conversation"]], { actor: { kind: "agent", who: "Peach@mbp-1", role: "po", worker: null, session: null } })];
    await open("#needs/A-7?project=helix");
    expect([text(".named-ask p.muted"), lines()]).toEqual(["Marked done in the project's conversation", [["Peach, PO", "recorded: marked A-7 done", ""]]]);
  });

  it("its card stands without its history where that can't be read", async () => {
    world.reads["get"] = (op) => (op["history"] ? refuse("The board is down") : { question: record() });
    await open("#needs/Q-412?project=helix");
    expect([text(".named-ask p.muted"), view().querySelector(".named-ask details"), view().querySelector(".named-ask [role=alert]")]).toEqual(["Answered by voice, through Guppy", null, null]);
  });
});
