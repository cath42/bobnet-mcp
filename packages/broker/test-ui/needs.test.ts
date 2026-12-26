import { beforeEach, describe, expect, it } from "vitest";
import { $, click, go, iso, open, project, refuse, sent, settle, snapshot, text, texts, view, worker, world } from "./page.ts";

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
    expect(text(".needs-page [role=alert]")).toBe("What waits on you couldn't be read. Retry");
    world.reads["waits"] = read;
    const before = sent("waits").length;
    await click(view().querySelector(".needs-page [role=alert] button"));
    await settle();
    expect([sent("waits").length, band()]).toEqual([before + 1, "Nothing waits on you."]);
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
