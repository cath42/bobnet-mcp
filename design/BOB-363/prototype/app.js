// The shell: header, menu, routes, Capture, and the prototype's own bar. A screen is a function that returns HTML; add one to VIEWS and it has an address.
import { PROJECTS } from "./data.js";
import { $, MARK, banner, btn, dialog, icon, seg, toast } from "./ui.js";
import { DEFAULTS, S, keep } from "./state.js";
import { P, asks, overview, problemsOn } from "./overview.js";
import { agent, agents, drawContext, efficiency } from "./agents.js";
import { needs, needsEvents } from "./needs.js";
import { drawCalls, usage, usageEvents } from "./usage.js";
import { BOARD, byRef, feat, sync } from "./board.js";
import { TABS, gateEvents, project } from "./project.js";
import { feature } from "./feature.js";
import { laptops, library, nowhere, placeEvents, remote, rules } from "./places.js";
import { sheet, sheetEvents } from "./sheet.js";

/** Each screen: what draws it from its address's parts, and the menu item it is under. */
const VIEWS = {
  overview: [overview, "overview"], agents: [agents, "agents"], agent: [agent, "agents"], efficiency: [efficiency, "agents"], needs: [needs, "needs"], usage: [usage, "usage"],
  project: [project, "overview"], feature: [feature, "overview"], library: [library, "overview"], laptops: [laptops, "agents"], rules: [rules, "agents"], remote: [remote, "agents"], components: [sheet, ""],
};
const MENU = [["overview", "Overview", "overview"], ["agents", "Agents", "agents"], ["needs", "Needs you", "hand"], ["usage", "Usage", "usage"]];
const parts = (hash = location.hash) => hash.replace(/^#/, "").split("?")[0].split("/").map((x) => { try { return decodeURIComponent(x); } catch { return x; } });

/** Where a link from before this menu goes. Null: it stands. */
export function oldLink(hash) {
  const [v, a, b, c, d, e] = parts(hash), k = P(a) ? a : null, last = S.last ?? PROJECTS[0].key;
  if (["", "now", "projects", "sessions", "waits"].includes(v)) return v === "waits" ? "#needs" : "#overview";
  if (v === "status") return a === "needs" ? "#needs" : k ? `#project/${k}/progress` : "#overview";
  if (["roadmap", "features", "triage"].includes(v)) return `#project/${k ?? last}/${v}${b === "edit" ? "/edit" : ""}`;
  if (v === "project" && k && b === "library") return `#library/${[k, c, d, e].filter(Boolean).map(encodeURIComponent).join("/")}`;
  if (v === "project" && k && !TABS.some(([t]) => t === b)) return `#project/${k}/progress`;
  if (v === "feature" && !a) return `#project/${last}/features`;
  if (v === "feature" && !b) { const p = byRef(a); return k ? `#project/${k}/features` : p ? `#feature/${p.key}/${a}` : null; }
  if (v === "ask") return `#needs/${a}`;
  return VIEWS[v] ? null : "#overview";
}

function header(under) {
  const n = S.view === "loading" || S.view === "error" ? 0 : asks().length, quiet = problemsOn().some((p) => p.s === "quiet");
  const [cs, near, far] = S.conn === "down" ? ["down", "offline", "offline, trying again"] : S.view === "loading" ? ["wait", "connecting", "connecting"] : S.view === "error" ? ["live", "live", "live"] : quiet ? ["quiet", "1 quiet", "1 laptop quiet"] : ["live", "live", S.view === "empty" ? "live" : "live · 3 laptops"];
  $("#top").innerHTML = `<div class="wrap top-in"><a class="brand" href="#overview" aria-label="BobNet, the Overview">${MARK}<span>BobNet</span></a>
    <nav class="menu" aria-label="Menu">${MENU.map(([v, say, ic]) => `<a href="#${v}" data-fk="menu-${v}"${v === under ? ' aria-current="page"' : ""}>${icon(ic)}${say}${v === "needs" ? `<span class="cnt">${n || ""}</span>` : ""}</a>`).join("")}</nav>
    ${S.view === "empty" ? "<span></span>" : btn("Capture", { kind: "cap-btn", ic: "plus", attrs: "data-capture" })}<a class="conn" href="#laptops" data-s="${cs}" aria-label="${far}. Laptops and rules"><i></i><span>${far === near ? near : `<span class="near">${near}</span><span class="far">${far}</span>`}</span></a></div>`;
}
const HOLDER = `<div class="offline wrap">${banner("bad", "cloud", "Can’t reach BobNet since 11:01", "This is what was read then. Trying again.", btn("Retry", { attrs: "data-retry" }))}</div>`;

const scrolls = new Map(); let shown = null, clicked = false;
history.scrollRestoration = "manual";
function draw(moved = false) {
  const to = oldLink(location.hash); if (to) { history.replaceState(null, "", to); }
  sync();
  const [v, ...rest] = parts(), [fn, under] = VIEWS[v], key = v === "usage" || v === "needs" ? v : v === "project" ? rest.slice(0, 2).join("/") : v === "library" ? location.hash : v === "feature" ? rest.slice(0, 2).join("/") : location.hash, fk = document.activeElement?.dataset?.fk, same = key === shown;
  header(under); $("#view").innerHTML = (fn(...rest) ?? nowhere()).replace("</div></div><div class=\"wrap body", `</div></div>${S.conn === "down" && S.view === "full" ? HOLDER : ""}<div class="wrap body`);
  document.title = `${$("#view h1")?.textContent ?? "BobNet"} · BobNet`; $("#view").className = moved && !same ? "come" : "";
  for (const el of document.querySelectorAll(".lc")) drawContext(el); for (const el of document.querySelectorAll(".cg")) drawCalls(el);
  if (moved && !same) { scrollTo(0, clicked ? 0 : scrolls.get(key) ?? 0); if (clicked) $("#view").focus({ preventScroll: true }); }
  if (moved && v === "needs" && rest[0]) $(`#ask-${CSS.escape(rest[0])}`)?.scrollIntoView({ block: "start" });
  if (moved && v === "usage" && rest[0] && (!same || !clicked)) { const el = $(`#u-${CSS.escape(rest[0])}`); if (el && !same) el.scrollIntoView({ block: "start" }); }
  if (moved && v === "feature" && rest[2]) $(`#s-${CSS.escape(rest[2])}`)?.scrollIntoView({ block: "start" });
  shown = key; clicked = false; if (fk) $(`[data-fk="${CSS.escape(fk)}"]`)?.focus({ preventScroll: true });
  // A choice wider than the screen keeps the one picked in sight.
  for (const el of document.querySelectorAll(".seg")) { const on = $('[aria-pressed="true"], [aria-current]', el); if (on && el.scrollWidth > el.clientWidth) el.scrollLeft = on.offsetLeft - el.offsetLeft - 24; }
  drawProto();
}

/** Capture: from anywhere, into a project's triage. `back`: it was refused; what he typed is still there. */
function capture(back = null) {
  const [v, a, b] = parts(), here = v === "feature" && P(a) ? feat(a, b) : null;
  let key = back?.key ?? (P(a) ? a : S.last ?? PROJECTS[0].key), bug = back?.bug ?? "no", where = back?.where ?? "staging", blocks = back?.blocks ?? false, text = back?.text ?? "", at = back ? back.at : here;
  const paint = () => { text = $("#cap")?.value ?? text; const d = dialog(`<form class="dlg" method="dialog"><h2 id="dlg-h">Capture</h2>${back ? `<p class="cap-no" role="alert">${icon("alert")}<span><b>Not captured.</b> It looks like it has a password or a key in it. Take that out and send it again.</span></p>` : ""}<label class="field"><span class="vh">What to capture</span><textarea id="cap" rows="4" placeholder="What is it? A title and a sentence is enough."></textarea></label>
    ${at ? `<p class="cap-in"><span>Found in <b>${at.ref}</b> ${at.title}</span>${btn("", { ic: "x", kind: "quiet", attrs: `data-unfound aria-label="Not found in ${at.ref}"` })}</p>` : ""}<div class="field"><span>Project</span>${seg("cap-p", "Project", PROJECTS.map((p) => [p.key, p.name]), key)}</div><div class="field"><span>Is it a bug?</span><div>${seg("cap-b", "Is it a bug?", [["no", "No"], ["bug", "Bug"]], bug)}</div></div>${bug === "bug" ? `<div class="field"><span>Where</span><div>${seg("cap-w", "Where", [["staging", "Staging"], ["production", "Production"]], where)}</div></div><label class="opt"><input type="checkbox" id="cap-x"${blocks ? " checked" : ""}><span>It stops me using it</span></label>` : ""}
    <p class="note">${S.conn === "down" ? `BobNet can’t be reached now. It waits on this device, then goes to ${P(key).name}’s triage list.` : bug === "bug" && blocks ? "It also shows on Needs you until it is in a feature or closed." : `It goes to ${P(key).name}’s triage list, in your words. Release and feature are set there.`}</p><div class="dlg-f">${btn("Cancel", { attrs: "data-no" })}${btn("Capture", { kind: "primary", attrs: "data-yes" })}</div></form>`);
    $("#cap").value = text; $("#cap").focus(); d.oncancel = () => { d.onclick = null; };
    d.onclick = (e) => { if (e.target.id === "cap-x") { blocks = e.target.checked; return paint(); } const b = e.target.closest("button"); if (!b) return; const x = b.dataset; e.stopPropagation(); if (x.seg === "cap-p") { if (key !== x.v) at = null; key = x.v; } else if (x.seg === "cap-b") bug = x.v; else if (x.seg === "cap-w") where = x.v; else if ("unfound" in x) at = null; else if ("no" in x) { d.onclick = null; return d.close(); } else if ("yes" in x) return send(d); paint(); }; };
  const send = (d) => { text = $("#cap").value.trim(); if (!text) return $("#cap").focus(); d.onclick = null; d.close();
    if (S.conn === "down") return toast(`Captured on this device. It goes to ${P(key).name}’s triage list when BobNet is back.`);
    if (S.capture === "refused" && !back) return capture({ key, bug, where, blocks, text, at });
    const pre = BOARD[key].triage[0].ref.split("-")[0], ref = `${pre}-${Math.max(...[...BOARD[key].triage, ...BOARD[key].feats].map((t) => +t.ref.split("-")[1])) + 1}`, safe = text.replace(/&/g, "&amp;").replace(/</g, "&lt;");
    BOARD[key].triage.push({ ref, title: safe.split(/(?<=[.!?])\s|\n/)[0].slice(0, 300), type: bug === "bug" ? "bug" : "task", rel: null, days: 0, words: safe, blocks: bug === "bug" && blocks, where: bug === "bug" ? where : null, parent: at?.ref, now: true }); draw(); toast(`Captured as ${ref} in ${P(key).name}’s triage list.`); };
  paint();
}

// ---------- The prototype's own bar: not part of the design ----------
const SW = [["view", "This screen", [["full", "Full"], ["empty", "Empty"], ["loading", "Reading"], ["error", "Couldn’t read"]]], ["conn", "Connection", [["live", "Live"], ["down", "Lost"]]], ["capture", "Capture", [["ok", "Taken"], ["refused", "Refused"]]], ["library", "Library", [["fresh", "Up to date"], ["late", "Behind"]]], ["problems", "Problems", [["on", "Some"], ["off", "None"]]], ["week", "The week", [["hot", "Hot"], ["fine", "On pace"]]], ["helix", "Helix", [["now", "Build C"], ["ahead", "Build B"], ["final", "Final plan"], ["none", "No plan"], ["long", "Long"], ["idle", "None open"]]]];
let protoOpen = false;
function drawProto() {
  const changed = SW.some(([k]) => S[k] !== DEFAULTS[k]);
  $("#proto").innerHTML = protoOpen ? `<div class="pt"><div class="pt-h"><b>Prototype, sample data</b><button type="button" data-pt-close aria-label="Close the prototype’s bar">${icon("x")}</button></div>${SW.map(([k, say, o]) => `<div class="pt-s" role="group" aria-label="${say}"><span>${say}</span><div>${o.map(([v, t]) => `<button type="button" data-pt="${k}" data-v="${v}" aria-pressed="${S[k] === v}">${t}</button>`).join("")}</div></div>`).join("")}<p><a href="#components">Component sheet</a><button type="button" data-pt-reset>Start over</button></p></div>`
    : `<button type="button" class="pt-tab${changed ? " chg" : ""}" data-pt-open aria-label="Open the prototype’s bar: sample data, states">${icon("rules")}</button>`;
}
document.addEventListener("click", (e) => {
  if (e.target.closest("a[href^='#']")) { clicked = true; scrolls.set(shown, scrollY); }
  const b = e.target.closest("button"); if (!b) return; const d = b.dataset;
  if ("capture" in d) capture();
  else if (d.seg && ["project", "weigh", "span"].includes(d.seg)) { S[d.seg] = d.v; keep(); draw(); }
  else if ("retry" in d) { const was = S.view; Object.assign(S, { view: "loading" }); draw(); setTimeout(() => { Object.assign(S, { view: "full", conn: "live" }); keep(); draw(); }, was === "full" ? 300 : 900); }
  else if ("ptOpen" in d) { protoOpen = true; drawProto(); $("[data-pt-close]").focus(); } else if ("ptClose" in d) { protoOpen = false; drawProto(); $("[data-pt-open]").focus(); }
  else if (d.pt) { S[d.pt] = d.v; keep(); draw(); $(`[data-pt="${d.pt}"][data-v="${d.v}"]`)?.focus(); }
  else if ("ptReset" in d) { S.answered.clear(); S.more.clear(); Object.assign(S, DEFAULTS, { ff: "all", ft: "", tf: "all" }); keep(); protoOpen = false; draw(); }
});
addEventListener("scroll", () => shown && scrolls.set(shown, scrollY), { passive: true });
addEventListener("hashchange", () => draw(true));
let w = innerWidth; addEventListener("resize", () => { if (innerWidth !== w) { w = innerWidth; draw(); } });
needsEvents(draw); usageEvents(draw); gateEvents(draw); placeEvents(draw); sheetEvents(); draw(true); document.fonts?.ready.then(() => draw());
