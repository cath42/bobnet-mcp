// The prototype's page: the Overview as it is today with invented data, poe's piece in it, and the switcher.
import { lengthOf } from "./ages.js";
import { piecesOn } from "./pieces.js";
import { poeOn } from "./poe.js";
import { AGENTS, LINE, LINE_OFF, NEEDS, NOW, ROWS, STATES } from "./sample.js";
import { trackDrawing } from "./track.js";

const $ = (id) => document.getElementById(id);
function fill(el, attrs, kids) {
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === "dataset") Object.assign(el.dataset, v);
    else if (k === "style") el.style.cssText = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const c of kids.flat(Infinity)) if (c !== null && c !== undefined && c !== false) el.append(c instanceof Node ? c : String(c));
  return el;
}
const h = (tag, attrs, ...kids) => fill(document.createElement(tag), attrs, kids);
const s = (tag, attrs, ...kids) => fill(document.createElementNS("http://www.w3.org/2000/svg", tag), attrs, kids);
const button = (label, cls, onclick) => h("button", { type: "button", class: cls, onclick }, label);
const ui = piecesOn({ h, s, button });
const clock = (iso) => { const d = new Date(iso); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };

/** How many times as fast as it really goes a flip runs here. */
const FAST = 12;
let at = 0, poe = null, now = NOW, timer = null;
const drawing = trackDrawing({ h, s, ui, state: {}, featureHref: () => "#feature", needsHref: () => "#needs" });
const piece = poeOn({ h, ui, clock, WD: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], ask });

let toastTimer = null;
function toast(words) { $("toast").replaceChildren(h("span", null, words)); $("toast").hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => ($("toast").hidden = true), 3500); }

// ---------- the question, as the dashboard's own ----------

function ask(to) {
  const dlg = $("confirm"), [title, lines, word] = piece.asked(poe, to, now), no = button("Cancel", "", () => dlg.close());
  dlg.replaceChildren(h("form", { method: "dialog", onsubmit: (e) => e.preventDefault() }, ui.heading(title, { id: "confirm-h" }), h("div", { class: "says", id: "confirm-d" }, lines.map((x) => h("p", null, x))),
    h("div", { class: "foot" }, no, button(word, "primary", () => { dlg.close(); run(to); }))));
  dlg.showModal();
  no.focus({ preventScroll: true });
}
$("confirm").addEventListener("click", (e) => { const r = $("confirm").getBoundingClientRect(); if (e.target === $("confirm") && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) $("confirm").close(); });

// ---------- a flip that runs ----------

function run(to) {
  clearInterval(timer);
  const was = poe.live, began = now, t = (ms) => new Date(ms).toISOString(), up = was?.is === "up", away = was?.is === "unreachable";
  const old = up ? "saved" : away ? "not_stopped" : "was_down", from = was?.laptop ?? null;
  // When each step begins, in real seconds.
  const steps = [[0, "checking"], ...(up ? [[10, "saving"]] : away ? [[10, "waiting"]] : []), [up ? 85 : 25, "starting"], [up ? 185 : 125, "done"]];
  const set = (stage, stage_at) => {
    const f = { id: "f-2", from, to, stage, asked_at: t(began), stage_at: t(stage_at), ends_by: t(began + 300_000), waits_until: null, old: ["starting", "done"].includes(stage) ? old : null, old_note: null, state_at: ["starting", "done"].includes(stage) ? (away ? was.state_at : t(began + 80_000)) : null, line: stage === "done" ? (away ? LINE_OFF : LINE(to)) : null, code: null, reason: null, poe_left: null };
    poe = { ...poe, flip: f, live: stage === "done" ? { laptop: to, is: "up", since: t(stage_at), since_contact: null, why: null, state_at: f.state_at, remote_url: "#claude" } : was };
  };
  const real = Date.now();
  const tick = () => {
    now = began + (Date.now() - real) * FAST;
    const step = steps.findLast(([sec]) => began + sec * 1000 <= now);
    set(step[1], began + step[0] * 1000);
    if (step[1] === "done") clearInterval(timer);
    draw();
  };
  timer = setInterval(tick, 500);
  tick();
  scrollTo({ top: 0 });
  toast(`Here it runs ${FAST} times as fast as it really does`);
}

// ---------- the page ----------

const week = () => h("a", { class: "wk", href: "#usage", dataset: { tone: "ok", state: "pace" } }, h("span", { class: "wk-say" }, h("span", { class: "wk-t" }, "This week"), " ", h("b", null, "On pace"), " ", h("span", { class: "wk-more" }, "lands near 82% at the reset, Mon 09:00")), " ",
  h("span", { class: "wk-d" }, h("span", { class: "wk-bar", "aria-hidden": "true" }, h("i", { style: "width:50%" }), h("u", { style: "left:61%" })), h("span", { class: "wk-l" }, h("span", null, h("b", null, "50%"), " used"), h("span", { class: "wk-g" }, h("i"), h("b", null, "61%"), " of the week gone"))), " ", h("span", { class: "wk-age" }, "read 4 min ago"));
const needs = () => ui.section("Needs you", { cls: "ov-needs" }, h("div", { class: "box" }, h("ul", { class: "ov-rows" }, NEEDS.map(([kind, tier, text, age, holds, where]) => h("li", { dataset: { tier } }, h("a", { class: "nd", href: "#needs" }, ui.about(kind, tier), h("span", { class: "nd-t" }, text), h("span", { class: "nd-age" }, age), h("span", { class: "nd-m" }, h("span", { class: "nd-h" }, ui.icon("hold"), h("span", null, holds)), h("span", null, where)))))),
  h("a", { class: "ov-foot", href: "#needs" }, h("span", null, h("b", null, "1"), " more can wait"), ui.icon("right"))));
const problems = () => ui.section("Problems", { cls: "ov-prob", dataset: { any: "true" } }, h("ul", { class: "pb" }, h("li", null, h("a", { href: "#laptops" }, ui.tile("bad", "quiet"), h("b", null, "Laptop quiet"), h("span", { class: "pb-a" }, lengthOf(now - NOW + 183 * 60_000)), h("span", { class: "pb-t" }, "mbp-1 stopped reporting"), h("span", { class: "pb-w" }, "4 projects")))));
const pct = (k) => `${(k / 240) * 100}%`;
function agents(off) {
  return ui.section("Agents running", { cls: "ov-agents", n: off ? "" : AGENTS.length, link: ["#efficiency", "Efficiency"] }, h("div", { class: "box" }, h("ul", { class: "ov-rows" }, AGENTS.map(([name, on, state, words, ctx, start, laptop]) => { const lost = off && laptop === "mbp-1", st = ui.says(lost ? "unknown" : state, lost ? undefined : words);
    return h("li", null, h("a", { class: "ag", href: "#agent" }, ui.dot(st), h("span", { class: "ag-n" }, h("b", null, name), " ", h("span", { class: "ag-on" }, on)), h("span", { class: "ag-s", dataset: { t: st.t } }, st.text, lost ? ", no report for 3\u00a0h" : null),
      h("span", { class: "cm", dataset: { tone: "ok" } }, h("span", { class: "cm-n" }, h("b", null, `${ctx}k`)), h("span", { class: "cm-b" }, h("i", { class: "now", style: `width:${pct(ctx)}` }), h("i", { class: "start", style: `width:${pct(start)}` }), h("u", { style: `left:${pct(150)}` }), h("u", { class: "r", style: `left:${pct(200)}` }))), ui.icon("right", "ag-c"))); })),
    h("p", { class: "key-l" }, h("span", { class: "kx" }, h("i"), h("i")), "Context: where it started, and now. The ticks are 150k and 200k.")));
}
const doneToday = () => ui.section("Done in the last 24 hours", { cls: "ov-done" }, h("div", { class: "box" }, h("ul", { class: "ov-rows" }, h("li", null, h("a", { class: "nd dn", href: "#feature" }, ui.mark("done"), h("span", { class: "nd-t" }, h("b", null, "HLX-86"), " Pick any two years"), h("span", { class: "nd-age" }, "17 h"), h("span", { class: "nd-m" }, "Helix · Thu 21:02"))))));

function draw() {
  const { off = false, late = null } = STATES[at][3] ?? {};
  Object.assign($("conn").dataset, { state: late ? "down" : "live" });
  off ? ($("conn").dataset.quiet = "") : delete $("conn").dataset.quiet;
  $("conn").textContent = late ? "offline" : off ? "1 quiet" : "live";
  $("view").replaceChildren(...ui.screen({ title: "Overview", face: week(), under: piece.line(poe, now, late) }, { over: piece.card(poe, now, late), banners: late ? ui.banner("cut", "BobNet can’t be reached.", [`What shows is from ${late.replace("at ", "")}.`]) : null, body: [
    h("div", { class: "ov" }, needs(), off ? problems() : null, agents(off), ui.section("Projects", { cls: "ov-proj" }, h("div", { class: "plist" }, ROWS.map((o) => drawing.row(o, { asks: [], waits: null })))), doneToday())] }).filter(Boolean));
}

function show(i, push = true) {
  clearInterval(timer);
  if ($("confirm").open) $("confirm").close();
  at = (i + STATES.length) % STATES.length;
  poe = STATES[at][2];
  now = NOW;
  if (push) history.replaceState(null, "", `?s=${STATES[at][0]}`);
  $("pick").value = String(at);
  draw();
  scrollTo({ top: 0 });
}
// Only this screen is here: its links say where they lead.
document.addEventListener("click", (e) => {
  const a = e.target.closest("a[href]");
  if (!a) return;
  e.preventDefault();
  const to = a.getAttribute("href");
  if (to !== "#overview") toast(to === "#claude" ? "This opens poe’s session in the Claude app" : "Only the Overview is in this prototype");
}, true);
$("capture-open").addEventListener("click", () => toast("Only the Overview is in this prototype"));
document.querySelector("header h1 a").prepend(ui.logo());
$("capture-open").prepend(ui.icon("plus"));
["overview", "agents", "hand", "usage"].forEach((name, i) => $("tabs").children[i].prepend(ui.icon(name)));
const step = (d, name, words) => { const b = h("button", { type: "button", "aria-label": words, onclick: () => show(at + d) }, ui.icon(name)); return b; };
$("switch").append(step(-1, "left", "The state before"), h("select", { id: "pick", "aria-label": "State", onchange: (e) => show(Number(e.target.value)) }, STATES.map(([, name], i) => h("option", { value: String(i) }, `${i + 1} of ${STATES.length} · ${name}`))), step(1, "right", "The next state"));
const asked = new URLSearchParams(location.search).get("s");
show(Math.max(0, STATES.findIndex(([id]) => id === asked)), false);
