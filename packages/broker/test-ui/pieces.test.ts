import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ICON_NAMES, STATE, iconsOn } from "../public/icons.js";
import { KIND, piecesOn } from "../public/pieces.js";

// One place for each piece of a screen (BOB-402; design/BOB-363/spec.md, 2.2 and 2.8 step 2). What they look like is held
// by `shots-bob363.mjs --same <commit>`, and what each screen says by its own tests; here, that there is one place.

const PUBLIC = join(import.meta.dirname, "../public");
const code = (f: string) => readFileSync(join(PUBLIC, f), "utf8").split("\n").filter((l) => !/^\s*(\/\/|\/?\*)/.test(l)).join("\n");
const screens = readdirSync(PUBLIC).filter((f) => f.endsWith(".js") && !["pieces.js", "icons.js"].includes(f));

type Attrs = Record<string, unknown> | null;
function h(tag: string, attrs: Attrs, ...kids: unknown[]) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs ?? {})) if (v !== null && v !== undefined) k === "class" ? (el.className = String(v)) : k === "dataset" ? Object.assign(el.dataset, v) : typeof v === "function" ? el.addEventListener(k.slice(2), v as EventListener) : el.setAttribute(k, String(v));
  for (const c of kids.flat(9)) if (c !== null && c !== undefined) el.append(c instanceof Node ? c : String(c));
  return el;
}
function s(tag: string, attrs: Attrs, ...kids: Node[]) {
  const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attrs ?? {})) el.setAttribute(k, String(v));
  el.append(...kids);
  return el;
}
const button = (label: string, cls: string, onclick: () => void) => h("button", { class: cls, onclick }, label);
const ui = piecesOn({ h, s, button });

describe("the pieces", () => {
  it("are built in pieces.js only: no screen makes its own badge, banner, empty card, dot, way back or fold's line", () => {
    for (const f of screens) {
      expect(code(f), f).not.toMatch(/class: ["`](badge|banner|empty-card|empty|back|p-top|pg-h|p-h|card-h|h-row|sd|ci-dot|ci-mark|fl|rec-tag|cur-tag|st-empty)[ "`$]/);
      expect(code(f), f).not.toMatch(/h\("(summary|h1)"/);
    }
    // Headings with a class or a link of their own: a project's name on its row, and a card's title in the library.
    expect(screens.flatMap((f) => (code(f).match(/h\("h[2-6]"/g) ?? []).map((x) => `${f} ${x}`))).toEqual(['library.js h("h2"', 'track.js h("h3"']);
  });
  it("a read that failed is said with its reason and Retry, and nothing there with what will show", () => {
    let again = 0;
    const down = ui.failed("Usage couldn't be read", "No answer.", { retry: () => again++ });
    expect([down.className, ...[...down.children].map((x) => x.textContent)]).toEqual(["banner down", "Usage couldn't be read", "No answer.", "Retry"]);
    down.querySelector("button")!.click();
    expect(again).toBe(1);
    const none = ui.empty("Nothing needs you.", "Anything new shows here.", { at: "group", good: true });
    expect([none.className, none.textContent]).toEqual(["st-empty ok", "Nothing needs you. Anything new shows here."]);
  });
  it("a screen's parts stand side by side, never in one box, so a library's frame keeps its place in the page", () => {
    const frame = h("div", null), parts = ui.screen({ at: "bar", up: ["#overview", "Overview"], title: "Helix" }, { banners: null, body: [null, frame] });
    expect(parts).toContain(frame);
    expect(parts.filter(Boolean)).toHaveLength(2);
  });
});

describe("the states (2.1)", () => {
  it("each has a tone, an icon of the set and a word; only what hasn't begun is a ring without one", () => {
    for (const [state, [tone, icon, word]] of Object.entries(STATE)) {
      expect(["work", "done", "you", "bad", "idle", "plan"], state).toContain(tone);
      tone === "plan" ? expect(icon, state).toBeNull() : expect(ICON_NAMES, state).toContain(icon);
      expect(word, state).not.toBe("");
    }
    for (const name of Object.values(KIND)) expect(ICON_NAMES).toContain(name);
  });
  it("amber is only what waits on him, denied is grey, and a quiet laptop red", () => {
    expect(Object.entries(STATE).filter(([, [tone]]) => tone === "you").map(([state]) => state)).toEqual(["waiting", "unclosed"]);
    expect([STATE.denied[0], STATE.quiet[0], STATE.nobody[0], STATE.nobody[1]]).toEqual(["idle", "bad", "idle", "pause"]);
  });
  it("an agent's state takes its word from the table, and a longer one keeps its tone", () => {
    expect(ui.says("working")).toMatchObject({ state: "working", tone: "ok", text: "working" });
    expect(ui.says("stalled", "stalled, no turn for 42 min")).toMatchObject({ tone: "bad", text: "stalled, no turn for 42 min" });
  });
  it("a mark is a disc with its icon, drawn as elements and hidden from a screen reader; a planned one is empty", () => {
    const { mark, icon } = iconsOn(h, s), done = mark("done", "s");
    expect([done.className, done.dataset["t"], done.getAttribute("aria-hidden")]).toEqual(["mk mk-s", "done", "true"]);
    expect(done.querySelector("svg.i path")!.namespaceURI).toBe("http://www.w3.org/2000/svg");
    expect(mark("planned").childNodes).toHaveLength(0);
    for (const name of ICON_NAMES) expect(icon(name).childElementCount, name).toBeGreaterThan(0);
  });
});
