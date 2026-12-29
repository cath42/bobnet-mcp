import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { $, click, FakeSocket, go, iso, open, project, report, settle, snapshot, text, texts, view, worker, world } from "./page.ts";

// Our own question before Allow, Stop and Reset (BOB-405; design/BOB-363/spec.md, 2.7 "The browser's own question"): a yes
// sends once; Cancel, Escape, a tap outside and leaving send nothing and keep his note; what is asked about may be drawn
// anew, or be gone, while the question stands.

const COMMAND = "for f in a/*.csv; do\n  import --at `date +%F` \"$f\" <b>x</b>\ndone";
const ask = (id: string, over: Record<string, unknown> = {}) => ({ id, worker_id: "w_1", name: "Rosa", kind: "approval", tool: "Bash", tier: "human", created_at: iso(6), preview: COMMAND, ask: { text: COMMAND, cut: false, questions: [] }, ...over });
const rosa = (over: Record<string, unknown> = {}) => worker({ name: "Rosa", session: "BOB-6 build A", state: "waiting-approval", ...over });
const snap = (pending: unknown[] = [ask("r_1")], workers: unknown[] = [rosa()]) => snapshot(workers, { pending });

const dlg = () => $("confirm") as HTMLDialogElement;
const asking = () => (dlg().open ? texts("h2, .says > p", dlg()) : null);
const say = (word: string) => click([...dlg().querySelectorAll("button")].find((b) => b.textContent === word));
const actions = () => FakeSocket.last.sent.filter((f) => f.t === "action");
const item = () => view().querySelector('li.need[data-ref="r_1"]')!;
const allow = () => [...item().querySelectorAll<HTMLButtonElement>("form.answer button")].find((b) => b.textContent === "Allow")!;
const note = () => item().querySelector<HTMLTextAreaElement>("form.answer textarea")!;
/** A press and its release, where a finger or a mouse has them. */
const tap = (el: Element, at: number, from = at) => {
  el.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, clientX: from, clientY: from }));
  el.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: at, clientY: at }));
};
const NO: Array<[string, () => unknown]> = [
  ["Cancel", () => say("Cancel")],
  ["Escape", () => document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }))],
  ["a tap outside", () => tap(dlg(), 500)],
  ["a phone's way back, which closes it", () => dlg().close()],
];

beforeEach(async () => {
  localStorage.clear();
  sessionStorage.clear();
  world.reads = {
    projects: () => ({ projects: [project("bobnet", "BobNet", "BOB")] }), waits: () => ({ waits: [], answered: [] }), overview: () => ({ projects: [] }),
    status: () => ({ projects: [] }), usage: () => ({ projects: [], days: [], weights: { rows: [] } }), project: () => ({ sessions: [], other_runs: [] }),
  };
  world.laptops = [{ laptop: "mbp-1", at: iso(0), snapshot: snap() }];
});
// A decision sent here is never answered, and the page says so after 30 seconds: a reload ends that wait, so each test ends its own.
// Left to run, it spoke in a later test's toast when the file ran slowly (a land on a loaded laptop).
const waits: ReturnType<typeof setTimeout>[] = [], later = globalThis.setTimeout;
beforeEach(() => { globalThis.setTimeout = ((f: () => void, ms?: number, ...a: unknown[]) => { const t = later(f, ms, ...a); if (ms === 30_000) waits.push(t); return t; }) as typeof setTimeout; });
afterEach(() => {
  globalThis.setTimeout = later;
  for (const t of waits.splice(0)) clearTimeout(t);
  dlg().getBoundingClientRect = Element.prototype.getBoundingClientRect;
});
const box = () => { dlg().getBoundingClientRect = () => ({ left: 100, right: 300, top: 100, bottom: 300 }) as DOMRect; };

describe("Allow", () => {
  /** On Needs you, the form open with a note in it, and Allow pressed. */
  const pressed = async () => {
    await open("#needs");
    box();
    await click(item().querySelector(".answer-btn"));
    note().value = "Not on the live file";
    note().dispatchEvent(new Event("input"));
    await click(allow());
  };

  it("asks with the same words, the command as it runs, and Cancel first under the finger; yes sends once, with his note", async () => {
    await pressed();
    expect(asking()).toEqual(["Allow Rosa to run Bash?", "Your note goes with it."]);
    // Plain: its backticks and its tags are what will run, on its own lines.
    expect([...dlg().querySelectorAll("pre")].map((x) => [x.textContent, x.childElementCount])).toEqual([[COMMAND, 0]]);
    expect([dlg().getAttribute("aria-labelledby"), $("confirm-h").textContent, $(dlg().getAttribute("aria-describedby")!).textContent]).toEqual(["confirm-h", "Allow Rosa to run Bash?", `${COMMAND}Your note goes with it.`]);
    expect(texts("button", dlg())).toEqual(["Cancel", "Allow"]);
    expect(document.activeElement!.textContent).toBe("Cancel");
    expect(actions()).toEqual([]);
    const yes = [...dlg().querySelectorAll("button")].at(-1)!;
    await click(yes);
    await click(yes);
    expect(asking()).toBeNull();
    expect(actions().map((f) => [f.laptop, f.action])).toEqual([["mbp-1", { kind: "answer", request: "r_1", decision: "allow", message: "Not on the live file" }]]);
    expect(allow().disabled).toBe(true);
  });

  it.each(NO)("%s sends nothing, keeps his note and gives Allow the focus back", async (_, no) => {
    await pressed();
    await no();
    await settle();
    expect([asking(), actions(), note().value]).toEqual([null, [], "Not on the live file"]);
    expect(document.activeElement).toBe(allow());
    // It can be asked again, and answered.
    await click(allow());
    await say("Allow");
    expect(actions()).toHaveLength(1);
  });

  const LONG = Array.from({ length: 60 }, (_, i) => `echo ${i} \`x\``).join("\n"), LAPTOP = "Cut at the laptop: too long to send whole.";
  /** The blocks' height is the browser's: here a folded command is over its 12 lines, or none is. */
  const tall = async (over: boolean, f: () => Promise<void>) => {
    const was = Object.getOwnPropertyDescriptor(Element.prototype, "scrollHeight");
    Object.defineProperty(Element.prototype, "scrollHeight", { configurable: true, get(this: Element) { return over && this.matches(".cmd") ? 900 : 0; } });
    try { await f(); } finally { if (was) Object.defineProperty(Element.prototype, "scrollHeight", was); }
  };
  const pre = () => dlg().querySelector("pre.cmd")!, fold = () => dlg().querySelector(".cmd-fold"), more = () => fold()!.querySelector("button")!;

  it("a command cut in the question has all that was sent, and says over it that this is only its start, whatever is folded on the page; what opens it is there", () => tall(true, async () => {
    for (const cut of [false, true]) {
      world.laptops = [{ laptop: "mbp-1", at: iso(0), snapshot: snap([ask("r_1", { preview: LONG.slice(0, 100), ask: { text: LONG, cut, questions: [] } })]) }];
      sessionStorage.clear();
      await open("#needs");
      await click(item().querySelector(".answer-btn"));
      for (const whole of ["false", "true"]) {
        if (item().querySelector(".cmd-more")!.getAttribute("aria-expanded") !== whole) await click(item().querySelector(".cmd-more"));
        await click(allow());
        const start = [["This is only the start of the command.", "Show all of it", "false"], false];
        const now = () => [[text("p", fold()!), more().textContent, more().getAttribute("aria-expanded")], pre().classList.contains("all")];
        expect(now()).toEqual(start);
        expect([pre().textContent, pre().childElementCount]).toEqual([LONG, 0]);
        // Right under the title, before the command; what the laptop cut under it, folded or not.
        const order = () => [...dlg().querySelector(".says")!.children].map((x) => x.className);
        expect(order()).toEqual(cut ? ["cmd-fold", "at-laptop", "cmd"] : ["cmd-fold", "cmd"]);
        expect(document.activeElement!.textContent).toBe("Cancel");
        more().focus();
        await click(more());
        expect(now()).toEqual([[cut ? "Scroll to read it to its end." : "This is the whole command. Scroll to read it to its end.", "Show less of it", "true"], true]);
        expect([document.activeElement === more(), text(".at-laptop", dlg())]).toEqual([true, cut ? LAPTOP : null]);
        // A draw under it leaves it open.
        report("mbp-1", world.laptops[0]!.snapshot);
        await settle();
        expect(pre().classList.contains("all")).toBe(true);
        await click(more());
        expect([now(), document.activeElement === more(), actions()]).toEqual([start, true, []]);
        await say("Cancel");
      }
    }
  }), 20_000);

  it("one that isn't cut says nothing; what the laptop cut says so though all that came is in sight, without `ask` too", () => tall(false, async () => {
    for (const [over, says] of [[{}, null], [{ ask: { text: "x…", cut: true, questions: [] } }, LAPTOP], [{ ask: null, preview: "x…" }, LAPTOP], [{ ask: null, preview: "x" }, null], [{ ask: { text: "x…", cut: false, questions: [] } }, null]] as const) {
      world.laptops = [{ laptop: "mbp-1", at: iso(0), snapshot: snap([ask("r_1", over)]) }];
      await open("#needs");
      await click(item().querySelector(".answer-btn"));
      await click(allow());
      expect([fold(), texts(".says > p", dlg())]).toEqual([null, says ? [says] : []]);
      await say("Cancel");
    }
  }), 20_000);

  it("a tap inside, or text selected past its edge, isn't a no; leaving the page is", async () => {
    await pressed();
    tap(dlg(), 200);
    tap(dlg().querySelector("pre")!, 200);
    tap(dlg(), 500, 200);
    expect(asking()).not.toBeNull();
    await go("#agents");
    expect([asking(), actions()]).toEqual([null, []]);
  });

  it("the page is drawn anew under it: yes takes the button that stands there then, and a no gives that one the focus", async () => {
    await pressed();
    const was = allow();
    report("mbp-1", snap([ask("r_1"), ask("r_2")]));
    await settle();
    expect([was.isConnected, allow() === was, asking()?.[0], note().value]).toEqual([false, false, "Allow Rosa to run Bash?", "Not on the live file"]);
    await say("Cancel");
    expect(document.activeElement).toBe(allow());
    await click(allow());
    report("mbp-1", snap());
    await settle();
    await say("Allow");
    expect([actions().length, allow().disabled]).toEqual([1, true]);
  });

  it("the page goes on being drawn while Allow has the focus back, and it keeps it", async () => {
    await pressed();
    await say("Cancel");
    report("mbp-1", snap([ask("r_1"), ask("r_2")]));
    await settle();
    expect(view().querySelectorAll("li.need")).toHaveLength(2);
    expect(document.activeElement).toBe(allow());
  });

  it.each([
    ["answered meanwhile", snap([]), "Rosa's request is no longer waiting; nothing was sent."],
    ["its worker stopped meanwhile", snap([ask("r_1")], [rosa({ state: "stopped", ended_at: iso(0) })]), "Rosa's request is no longer waiting; nothing was sent."],
  ])("%s: yes says so and sends nothing", async (_, now, says) => {
    await pressed();
    report("mbp-1", now);
    await settle();
    expect(asking()).not.toBeNull();
    await say("Allow");
    expect([asking(), actions(), $("toast").hidden, text("#toast span", document)]).toEqual([null, [], false, says]);
  });

  it("its laptop quiet meanwhile: yes says so and sends nothing", async () => {
    await pressed();
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 38 * 60_000 });
    report("ubu1", snapshot([]));
    await settle();
    await say("Allow");
    vi.useRealTimers();
    expect([actions(), text("#toast span", document)]).toEqual([[], "mbp-1 stopped reporting: Rosa's request waits until it reports again. Nothing was sent."]);
  });

  it("cut off meanwhile: yes says so, sends nothing and leaves the form his", async () => {
    await pressed();
    FakeSocket.last.readyState = 3;
    await say("Allow");
    expect([actions(), text("#toast span", document), allow().disabled, note().value]).toEqual([[], "Not connected; try again in a moment.", false, "Not on the live file"]);
  });

  it("Deny asks nothing", async () => {
    await pressed();
    await say("Cancel");
    await click([...item().querySelectorAll("form.answer button")].find((b) => b.textContent === "Deny"));
    expect([asking(), actions().map((f) => f.action!["decision"])]).toEqual([null, ["deny"]]);
  });
});

describe("Allow on a request that a lead answers (BOB-426)", () => {
  const led = (over: Record<string, unknown> = {}) => ask("r_1", { tier: "lead", ...over });
  const FEATURE = { ref: "BOB-6", title: "Import", kind: "feature", type: "increment", status: "In Progress", release: null, open_since: iso(90), progress: { checked: 0, total: 0 }, tasks: { done: 0, total: 0 }, own: { checked: 0, total: 0 }, criteria: [], sessions: [{ feature: "BOB-6", kind: "build", label: "A" }], description: null, labels: [], deps: [] };
  const btn = (word: string) => [...view().querySelectorAll<HTMLButtonElement>(".a-detail .groups button")].find((b) => b.textContent === word)!;
  const PLACES: Array<[string, () => Promise<unknown>]> = [
    ["on the agent's page", () => open("#agent/Rosa@mbp-1")],
    ["on its opened line", async () => {
      world.reads["list"] = (op) => ({ items: op["of"] === "features" ? [FEATURE] : [], releases: [], total: 0, cursor: null });
      world.reads["get"] = (op) => (op["session"] ? { session: { ...(op["session"] as object), started_at: iso(60), ended_at: null, close: null, runs: [], tasks_moved: [], ci_runs: [], tokens: 0 } } : { item: FEATURE, history: [] });
      await open("#feature/bobnet/BOB-6");
      await click(view().querySelector("#on-now .a-btn"));
    }],
  ];
  const has = (...pending: unknown[]) => { world.laptops = [{ laptop: "mbp-1", at: iso(0), snapshot: snap(pending) }]; };
  const SENT = [["mbp-1", { kind: "answer", request: "r_1", decision: "allow" }]];
  const went = () => actions().map((f) => [f.laptop, f.action]);
  const toast = () => text("#toast span", document);
  const answered = (over: Record<string, unknown>) => {
    const f = actions().at(-1)!;
    FakeSocket.last.frame({ t: "ok", rid: f.rid, result: { id: "a_1" } });
    FakeSocket.last.frame({ t: "action_result", id: "a_1", ok: true, message: "Allowed Rosa's Bash.", ...over });
  };

  describe.each(PLACES)("%s", (_, there) => {
    beforeEach(async () => { has(led()); await there(); box(); });

    it("asks with the whole command, who usually answers under it, and Cancel under the finger; yes sends once, and both are off until it is answered", async () => {
      await click(btn("Allow"));
      expect(asking()).toEqual(["Allow Rosa to run Bash?", "LeadBOB usually answers this."]);
      expect([...dlg().querySelector(".says")!.children].map((x) => x.textContent)).toEqual([COMMAND, "LeadBOB usually answers this."]);
      expect([document.activeElement!.textContent, went()]).toEqual(["Cancel", []]);
      const yes = [...dlg().querySelectorAll("button")].at(-1)!;
      await click(yes);
      await click(yes);
      expect([asking(), went()]).toEqual([null, SENT]);
      // Drawn anew, they can't be pressed again.
      report("mbp-1", snap([led()]));
      await settle();
      expect([btn("Allow").disabled, btn("Deny").disabled]).toEqual([true, true]);
      answered({});
      expect(toast()).toBe("Allowed Rosa's Bash.");
      await settle();
      expect(btn("Allow")).toBeUndefined();
    });

    it("refused, it can be asked again", async () => {
      await click(btn("Allow"));
      await say("Allow");
      answered({ ok: false, message: "r_1 isn't pending" });
      expect(toast()).toBe("r_1 isn't pending");
      await settle();
      expect([btn("Allow").disabled, btn("Deny").disabled]).toEqual([false, false]);
    });

    it.each(NO)("%s sends nothing and gives Allow the focus back, over a draw too", async (_, no) => {
      await click(btn("Allow"));
      report("mbp-1", snap([led()]));
      await settle();
      await no();
      expect([asking(), went(), document.activeElement === btn("Allow")]).toEqual([null, [], true]);
      report("mbp-1", snap([led()]));
      await settle();
      expect(document.activeElement).toBe(btn("Allow"));
    });

    it("gone meanwhile, its laptop quiet or the page cut off: yes says so and sends nothing", async () => {
      await click(btn("Allow"));
      FakeSocket.last.readyState = 3;
      await say("Allow");
      expect([went(), toast(), btn("Allow").disabled]).toEqual([[], "Not connected; try again in a moment.", false]);
      FakeSocket.last.readyState = 1;
      await click(btn("Allow"));
      vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 38 * 60_000 });
      try {
        report("ubu1", snapshot([]));
        await settle();
        await say("Allow");
      } finally { vi.useRealTimers(); }
      expect([went(), toast()]).toEqual([[], "mbp-1 stopped reporting: Rosa's request waits until it reports again. Nothing was sent."]);
      report("mbp-1", snap([led()]));
      await settle();
      await click(btn("Allow"));
      report("mbp-1", snap([]));
      await settle();
      await say("Allow");
      expect([went(), toast()]).toEqual([[], "Rosa's request is no longer waiting; nothing was sent."]);
    });

    it("Deny stays one tap", async () => {
      await click(btn("Deny"));
      expect([asking(), went()]).toEqual([null, [["mbp-1", { kind: "answer", request: "r_1", decision: "deny" }]]]);
    });
  });

  it("without `ask`, one that ends in \"…\" is said to be cut under it on the page, and in the question", async () => {
    const CUT = "Cut at the laptop: too long to send whole.";
    for (const [over, says] of [[{ ask: null, preview: "x…" }, [CUT]], [{ ask: null, preview: "x" }, []], [{ ask: { text: "x", cut: true, questions: [] } }, [CUT]]] as const) {
      has(led(over));
      await open("#agent/Rosa@mbp-1");
      expect(texts(".dt-lead .cutnote")).toEqual(says);
      await click(btn("Allow"));
      expect(texts(".at-laptop", dlg())).toEqual(says);
      await say("Cancel");
    }
    // On Needs you as well.
    has(ask("r_1", { ask: null, preview: "x…" }));
    await open("#needs");
    await click(item().querySelector(".l-t"));
    expect(texts(".cutnote", item())).toEqual([CUT]);
  });

  it("a request that a spawner on another laptop answers names them; a question can't be allowed", async () => {
    world.laptops = [{ laptop: "mbp-1", at: iso(0), snapshot: snap([led()], [rosa({ remote_from: "supervisor@ubu1", remote_by: "poe" })]) }];
    await open("#agent/Rosa@mbp-1");
    await click(btn("Allow"));
    expect(asking()!.at(-1)).toBe("poe@ubu1 usually answers this.");
    await say("Cancel");
    report("mbp-1", snap([led({ kind: "question", tool: "AskUserQuestion" })]));
    await settle();
    expect(texts(".a-detail .groups button")).toEqual(["Deny"]);
  });
});

describe("Stop and Reset", () => {
  const at = async () => { await open("#agent/Rosa@mbp-1"); box(); };
  const press = (word: string) => [...view().querySelectorAll<HTMLButtonElement>(".dt-i button")].find((b) => b.textContent === word)!;
  const SAYS = { Stop: ["Stop Rosa (w_1)?", "It is interrupted, then ended."], Reset: ["Reset Rosa (w_1)?", "It is stopped and a fresh worker starts the same task with no prior context."] };

  it.each(["Stop", "Reset"] as const)("%s asks with the same words, in red; yes sends once", async (word) => {
    await at();
    await click(press(word));
    expect(asking()).toEqual(SAYS[word]);
    const yes = [...dlg().querySelectorAll("button")].at(-1)!;
    expect([yes.textContent, yes.className, actions()]).toEqual([word, "danger", []]);
    report("mbp-1", snap());
    await settle();
    await click(yes);
    await click(yes);
    expect(actions().map((f) => f.action)).toEqual([{ kind: word.toLowerCase(), worker: "w_1" }]);
    expect(press(word).disabled).toBe(true);
  });

  it.each(NO)("%s sends nothing and gives the button the focus back", async (_, no) => {
    await at();
    await click(press("Stop"));
    await no();
    expect([asking(), actions()]).toEqual([null, []]);
    expect(document.activeElement).toBe(press("Stop"));
  });

  it("ended meanwhile: yes says so and sends nothing", async () => {
    await at();
    await click(press("Reset"));
    report("mbp-1", snap([], [rosa({ state: "stopped", ended_at: iso(0) })]));
    await settle();
    await say("Reset");
    expect([actions(), text("#toast span", document)]).toEqual([[], "Rosa isn't running any more; nothing was sent."]);
  });
});
