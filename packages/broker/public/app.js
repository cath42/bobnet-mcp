// BobNet dashboard: one owner WebSocket, a full snapshot on connect, then live frames.
// Each laptop's supervisor reports a snapshot (its workers, every few seconds) and, when it
// changes, a board per project (backlog, sessions, past runs, commits, CI).
// Agent-supplied text is only ever set as textContent; a library's Markdown is rendered by markdown-it (library.js).

import { libHref, oldLink as oldLinkOf, projectHref, tabHref } from "./addresses.js";
import { libraryPages } from "./library.js";
import { PAGE_DAYS, projectPages } from "./project.js";
import { ageWords, agoWords, lengthOf } from "./ages.js";
import { agentPages } from "./agents.js";
import { efficiencyPage } from "./efficiency.js";
import { overviewPage } from "./overview.js";
import { piecesOn } from "./pieces.js";
import { ticksOn } from "./ticks.js";
import { stepName, trackDrawing } from "./track.js";

const state = {
  peers: [],
  laptops: new Map(),
  /** "laptop|project" → { laptop, at, board } */
  boards: new Map(),
  traffic: [],
  /** The project last looked at, kept on this device: what a link that names none opens. */
  project: null,
  open: new Set(),
  /** The steps view: folds Casper opened or shut, the agent line whose detail row is open, open context panels and history. */
  folds: new Map(),
  agentOpen: null,
  ctxOpen: new Map(),
  /** A feature's history: whether its tasks' changes are among it. */
  hist: new Map(),
  /** Triage's filter (all, bugs, none or a release) and whether past 25 rows show. */
  triage: { filter: "all", all: false },
  /** Features: which are listed, and the words they are found by. */
  features: { filter: "all", text: "" },
  /** Needs you: the project picked, and the one answer form open with what Casper has put in it so far (notes 40). */
  waitsProject: "all",
  /** Agents: the project picked. */
  agentsProject: "all",
  answering: null,
  /** Needs you items shown whole, and those with their context open ("ctx:" + id): kept for the tab's life (BOB-31). */
  whole: new Set(),
  /** Usage weighed by model (Sonnet-equivalent), or raw: the hash's, else this device's (ADR 0014; spec 2.9). */
  weigh: false,
  /** Usage's span in days, and each project's day picked on its graph ("YYYY-MM-DD"). */
  span: 30,
  usageDay: new Map(),
  /** Each graph's one tab stop: the day the keyboard was last on, and the part of it it is on ({ day, at }, bottom up). */
  usageStop: new Map(),
  usagePart: new Map(),
  /** The session open in a Usage card, by project ({ feature, kind, label }), and the agent picked in it (BOB-211). */
  usageSession: new Map(),
  usageAgent: new Map(),
  /** The opened days' details, by project: Total, or By agent and which role; and the card a link's day is scrolled to. */
  detail: new Map(),
  usageScroll: null,
  /** The ask a link names (`#needs/<ref>`), until it is drawn and scrolled to. */
  needsScroll: null,
  /** When the page last read the laptops whole (this device's clock), null before it has: what Needs you is up to date with. */
  refreshed: null,
  /** When this socket was welcomed (this device's clock): what was read before it may have changed while the page was cut off. */
  welcomed: 0,
};
/** Messages kept in the page, as many as the broker's snapshot has. */
const TRAFFIC_MAX = 50;
const ACTIVE = ["running", "waiting-approval", "waiting-answer"];
let ws = null;
let rid = 0;
let backoff = 1000;

const $ = (id) => document.getElementById(id);

/** What is open survives a redraw, a tab switch and a reload, in sessionStorage; a new tab starts folded (BOB-31). */
const WHOLE = "bobnet.open";
function loadWhole() {
  try { return new Set(JSON.parse(sessionStorage.getItem(WHOLE) ?? "[]")); } catch { return new Set(); }
}
function saveWhole() {
  try { sessionStorage.setItem(WHOLE, JSON.stringify([...state.whole])); } catch {}
}
state.whole = loadWhole();
/** A feature's page: what he opened or shut there, the same way. */
const FOLDS = "bobnet.folds", OURS = /^(sum|ran|moved|runs|consults|handoff|evidence|crit|words|plan|notes|done-tasks|history|task|unticked):/;
function loadFolds() {
  try {
    const was = JSON.parse(sessionStorage.getItem(FOLDS) ?? "{}");
    for (const [key, open] of was.folds ?? []) state.folds.set(key, open);
    for (const key of was.open ?? []) state.open.add(key);
    for (const [key, x] of was.ctx ?? []) state.ctxOpen.set(key, x);
  } catch {}
}
function saveFolds() {
  try { sessionStorage.setItem(FOLDS, JSON.stringify({ folds: [...state.folds].filter(([key]) => OURS.test(key)), open: [...state.open].filter((key) => OURS.test(key)), ctx: [...state.ctxOpen] })); } catch {}
}
loadFolds();
function toggleWhole(id) {
  state.whole.has(id) ? state.whole.delete(id) : state.whole.add(id);
  saveWhole();
  render();
}

/** The hash's path ("usage", "helix", a day), without its filters (`?weigh=1`). */
const hashPath = () => location.hash.slice(1).split("?")[0].split("/");
const hashFilter = (name) => new URLSearchParams(location.hash.split("?")[1] ?? "").get(name);

/** Builds an element; string children become text nodes, never HTML. A style goes through the element's own style: the page's content policy refuses the attribute. */
function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k === "style") el.style.cssText = v;
    else if (k === "dataset") Object.assign(el.dataset, v);
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const c of children.flat(Infinity)) if (c !== null && c !== undefined && c !== false) el.append(c instanceof Node ? c : String(c));
  return el;
}
const { ticks, ticksAndBlocks } = ticksOn(h);
/** The pieces every screen is made of (pieces.js). */
const ui = piecesOn({ h, s, button });
const NS = "http://www.w3.org/2000/svg";
function s(tag, attrs, ...children) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v === undefined || v === null) continue;
    if (k === "style") el.style.cssText = v;
    else el.setAttribute(k, v);
  }
  el.append(...children);
  return el;
}

// ---------- Actions ----------

/** Requests sent and not yet answered by the broker, by rid: the button, the toast its result reads as, if not the supervisor's, and what waits on it. */
const sentActions = new Map();
/** The same by the broker's action id, until its result: `done`, a text or what makes [text, tone] from the result; `settled`, called with whether it was taken. */
const actionToasts = new Map();
let toastTimer = null;

/** A toast (`ok`: true, false or "warn"); with `undo`, an Undo button that takes the change back. */
function toast(text, ok = true, undo = null, keep = false) {
  const el = $("toast");
  // `keep`: it stays until closed or the next tab change (BOB-33: I'm caught up's Undo).
  el.replaceChildren(ok === true ? "" : ui.icon("alert"), h("span", null, text), undo ? button("Undo", "undo", () => { el.hidden = true; undo(); }) : "", keep ? button("×", "close-t", () => (el.hidden = true)) : "");
  el.querySelector(".close-t")?.setAttribute("aria-label", "Close");
  el.dataset.ok = String(ok);
  el.dataset.keep = String(keep);
  el.hidden = false;
  clearTimeout(toastTimer);
  if (!keep) toastTimer = setTimeout(() => (el.hidden = true), 8000);
}

/**
 * Sends a dashboard action to a laptop's supervisor; the button stays disabled until it's settled. True once sent.
 * With `done`, its result's toast; `settled` hears whether it was taken: true, or false when it was refused.
 */
function act(laptop, action, button, done = null, settled = null) {
  if (!ws || ws.readyState !== WebSocket.OPEN) {
    toast("Not connected; try again in a moment.", false);
    return false;
  }
  const id = String(++rid);
  sentActions.set(id, { button, done, settled });
  if (button) button.disabled = true;
  ws.send(JSON.stringify({ t: "action", rid: id, laptop, action }));
  return true;
}

/** Takes away the question that is open, as a no; null while none is. */
let unask = null;
/**
 * Our own question before what can't be taken back (BOB-405; design/BOB-363/spec.md, 2.7). The page goes on under it: it is
 * drawn anew, and what is asked about may go. So `yes`, called once and only for a yes, looks again before it sends. Cancel,
 * Escape, a tap outside and leaving the page are a no. `says`: its name, then its lines, a command as { cmd }: plain, as it
 * runs (commandAsked). `word`: what yes is called; `from`: the `data-fk` of what asked, which has the focus again after either.
 */
function question(says, word, from, yes, cls = "primary") {
  unask?.();
  const dlg = $("confirm"), [title, ...lines] = says.filter(Boolean);
  let over = false, pressed = null;
  const end = (said) => {
    if (over) return;
    over = true;
    unask = null;
    for (const [type, f] of Object.entries(on)) dlg.removeEventListener(type, f);
    dlg.removeAttribute("aria-describedby");
    typeof dlg.close === "function" ? dlg.close() : dlg.removeAttribute("open");
    focusKey(from);
    if (said) yes();
  };
  const outside = (e) => { const r = dlg.getBoundingClientRect(); return e.target === dlg && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom); };
  const on = {
    keydown: (e) => { if (e.key === "Escape") { e.preventDefault(); end(false); } },
    // A phone's way back closes it too. One closed before this one opened may be heard of late.
    close: () => { if (!dlg.open) end(false); },
    // Text of the command selected past the edge isn't a tap outside: that begins there too.
    pointerdown: (e) => { pressed = outside(e); },
    click: (e) => { if (pressed !== false && outside(e)) end(false); pressed = null; },
  };
  for (const [type, f] of Object.entries(on)) dlg.addEventListener(type, f);
  const no = button("Cancel", "", () => end(false));
  dlg.setAttribute("aria-describedby", "confirm-d");
  dlg.replaceChildren(h("form", { method: "dialog", onsubmit: (e) => e.preventDefault() }, ui.heading(title, { id: "confirm-h" }),
    h("div", { class: "says", id: "confirm-d" }, lines.map((x) => (x.cmd === undefined ? h("p", null, x) : commandAsked(x)))),
    h("div", { class: "foot" }, no, button(word, cls, () => end(true)))));
  if (typeof dlg.showModal === "function") dlg.showModal();
  else dlg.setAttribute("open", "");
  measureAsked();
  // Enter pressed once too often is a no. What is said of the command is at the top, and in sight.
  no.focus({ preventScroll: true });
  dlg.scrollTop = 0;
  unask = () => end(false);
}
const CUT_THERE = "Cut at the laptop: too long to send whole.";
/**
 * The command a question is about, all that the laptop sent of it, folded at the 12 lines its item has. That it is cut is said
 * over it, where no button at the foot can hide it: by the fold, once that is known (measureAsked), and by the laptop (`cut`).
 */
function commandAsked({ cmd, cut }) {
  return [cut ? h("p", { class: "at-laptop" }, CUT_THERE) : null, h("pre", { class: "cmd", dataset: { cut: String(!!cut) } }, cmd)];
}
/** Whether the question's command goes past its fold: said, with what opens it there. After a phone turns, again. */
function measureAsked() {
  const pre = $("confirm").querySelector("pre.cmd");
  if (!pre || pre.classList.contains("all")) return;
  const cut = pre.dataset.cut === "true", over = pre.scrollHeight > pre.clientHeight + 1, had = pre.parentElement.querySelector(".cmd-fold");
  if (!over) return had?.remove();
  if (had) return;
  const line = h("p"), more = button("", "more-t", () => { pre.classList.toggle("all"); say(); });
  const say = () => {
    const all = pre.classList.contains("all");
    line.textContent = !all ? "This is only the start of the command." : cut ? "Scroll to read it to its end." : "This is the whole command. Scroll to read it to its end.";
    more.textContent = all ? "Show less of it" : "Show all of it";
    more.setAttribute("aria-expanded", String(all));
  };
  say();
  pre.parentElement.prepend(h("div", { class: "cmd-fold" }, line, more));
}
/** The control that has this `data-fk` now: a redraw makes another in its place. */
const keyed = (fk) => [...$("view").querySelectorAll("[data-fk]")].find((el) => el.getAttribute("data-fk") === fk) ?? null;

const ENDING = { stop: ["Stop", "It is interrupted, then ended."], reset: ["Reset", "It is stopped and a fresh worker starts the same task with no prior context."] };
/** An agent's Stop or Reset, asked about first. */
function endButton(w, kind) {
  const [word, what] = ENDING[kind], fk = `${kind}/${w.laptop}/${w.id}`;
  const b = button(word, kind === "stop" ? "danger" : "", () => question([`${word} ${w.name} (${w.id})?`, what], word, fk, () => {
    if (!workers().some((x) => x.id === w.id && x.laptop === w.laptop && !x.ended_at)) return toast(`${w.name} isn't running any more; nothing was sent.`, "warn");
    act(w.laptop, { kind, worker: w.id }, keyed(fk));
  }, "danger"));
  b.dataset.fk = fk;
  return b;
}

function button(label, cls, onClick) {
  const b = h("button", { type: "button", class: cls });
  b.textContent = label;
  b.addEventListener("click", (e) => {
    e.stopPropagation();
    onClick(b);
  });
  return b;
}

// ---------- Formatting ----------

const fmtInt = new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 });
const fmtTokens = (n) => (n >= 1e9 ? `${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : fmtInt.format(n));
const totalTokens = (t) => t.input + t.output + t.cache_read + t.cache_write;

/** How long since a time, by the broker's clock: a phone set wrong says no wrong age. NaN for no time. */
const passed = (iso) => (iso ? brokerNow() - Date.parse(iso) : NaN);
/** What an age says, by how it stands: "4 min ago"; alone in its place, "4 min"; after "for", "up" or "running", never "just now". */
const AGE = { ago: agoWords, age: ageWords, lasting: lengthOf };
/** One on the page: it ticks by itself (`data-ago`), and the exact time is in its `title`, unless what holds it says that (null). */
const aged = (form) => (iso, title = iso && stamp(iso)) => (iso ? h("span", { "data-ago": iso, "data-form": form === "ago" ? null : form, title }, AGE[form](passed(iso))) : "–");
const ago = aged("ago"), age = aged("age"), lasting = aged("lasting");
// One clock, 24-hour as the spec has it, whatever the browser's locale (Daisy, review E minor 1).
const clock = (iso) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const shortName = (address) => address.split("@")[0];
const fmtModel = (w) => `${w.model ?? "default"} · ${w.effort ?? "default"}`;
/** Bytes on disk, as df reads them: decimal units. */
const fmtBytes = (n) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : n >= 1e6 ? `${Math.round(n / 1e6)} MB` : n >= 1e3 ? `${Math.round(n / 1e3)} KB` : `${Math.max(0, n)} B`);
/** What a cleanup freed: the change in free space, or unknown when it couldn't be read (never 0 for that). */
const freedText = (n) => (n === null || n === undefined ? "unknown" : fmtBytes(n));
const CLEANUP_TRIGGER = { schedule: "scheduled", floor: "disk low", demand: "asked for" };

/** A board outbox is stuck once its oldest report has waited this long; below it the reports are in flight (ADR 0012 §3). */
const OUTBOX_STUCK_MS = 5 * 60_000;
/** A laptop's board reports it couldn't send (BOB-28; design/BOB-48/spec.md §2b): only when stuck, never "0", nothing from an older supervisor. */
function outboxLine(o) {
  if (!o || !o.count || !o.oldest_at || heardAt() - Date.parse(o.oldest_at) <= OUTBOX_STUCK_MS) return null;
  // While cut off nothing says how old it is by now (n3).
  const cut = cutOff();
  return h("div", { class: "outbox", title: `This laptop's supervisor has board reports it couldn't send since ${stamp(o.oldest_at)}. It retries every minute; the board on the dashboard is behind until they go through.` },
    h("b", null, "Board reports stuck"), ` · ${o.count} waiting`, cut ? null : [" · oldest ", lasting(o.oldest_at)], o.code ? ` · last error ${o.code}` : null);
}

/** A laptop's last cleanup on its row (BOB-123): when, what started it, what it freed per project (unknown said so), each failed or skipped step. */
function cleanupLine(c) {
  const attrs = { class: "cleanup", "data-l": "Disk" }, cut = cutOff(), when = (iso) => (cut ? atTime(iso) : ago(iso));
  if (!c) return h("div", attrs, "No cleanup yet");
  const why = CLEANUP_TRIGGER[c.trigger] ?? c.trigger;
  if (c.skipped) return h("div", { ...attrs, dataset: { skipped: "" } }, h("span", null, h("b", null, "Cleanup skipped"), ` · ${c.skipped === "busy" ? "the run slot was busy" : c.skipped} · ${why} · `, when(c.at), cut ? null : " · it tries again at the next check"));
  const parts = [...c.projects.map((p) => ({ name: p.project, freed: p.freed_bytes, steps: p.steps })), ...(c.steps?.length ? [{ name: "supervisor logs", freed: c.steps.reduce((a, s) => (a === null || s.freed_bytes === null ? null : a + s.freed_bytes), 0), steps: c.steps }] : [])];
  return h("div", attrs,
    h("span", null, h("b", null, "Last cleanup"), " ", when(c.at), ` · ${why} · freed `, h("span", { class: "num" }, freedText(c.freed_bytes))),
    parts.length ? h("ul", null, parts.map((p) => h("li", null,
      h("span", null, p.name, " ", h("span", { class: "num" }, freedText(p.freed))),
      p.steps.filter((s) => !s.ok || s.skipped).map((s) => h("span", { class: s.ok ? "skip" : "fail" }, s.ok ? `${s.step} skipped: ${s.skipped}` : `${s.step} failed: ${s.error ?? "no reason given"}`))))) : null);
}

// ---------- Data ----------

/** Every worker the supervisors report: running ones, and those that ended in the last 24 hours. */
const workers = () => [...state.laptops.values()].flatMap((l) => l.snapshot.workers.map((w) => ({ ...w, laptop: l.laptop })));
const running = () => workers().filter((w) => ACTIVE.includes(w.state));
const workerTokens = (w) => (typeof w.tokens === "number" ? w.tokens : totalTokens(w.tokens));

/**
 * The service's projects with a laptop's board, the one shown first being the one with a backlog and the
 * most recent work. A board of a project the service doesn't have is drawn nowhere (ADR 0012 §2), nor
 * any before the list is read: its row stays in the broker until the sweep.
 */
function projects() {
  const by = new Map(), listed = new Set((svc.projects ?? []).map((p) => p.key));
  for (const e of state.boards.values()) {
    if (!listed.has(e.board.project)) continue;
    const prev = by.get(e.board.project);
    if (!prev || e.at > prev.at) by.set(e.board.project, e);
  }
  return [...by.values()].sort((a, b) => Number(!!b.board.backlog) - Number(!!a.board.backlog) || (b.board.sessions.at(-1)?.started_at ?? "").localeCompare(a.board.sessions.at(-1)?.started_at ?? ""));
}
function current() {
  const all = projects();
  const e = all.find((x) => x.board.project === state.project) ?? all[0];
  return e ? { ...e.board, laptop: e.laptop } : null;
}
/** The project a link that names none opens: the one last looked at, else the first with a board; before the list is read, only the one last looked at. */
function lastProject() {
  if (!svc.projects) return state.project;
  const keys = svc.projects.map((p) => p.key);
  return [state.project, current()?.project, keys[0]].find((k) => keys.includes(k)) ?? null;
}
const LAST = "bobnet.project";
function lookedAt(key) {
  if (state.project === key || !svc.projects?.some((p) => p.key === key)) return;
  state.project = key;
  try { localStorage.setItem(LAST, key); } catch {}
}
/** A project's laptop board, none when no laptop has sent one. */
function laptopBoard(key) {
  const e = projects().find((x) => x.board.project === key);
  return e ? { ...e.board, laptop: e.laptop } : null;
}
/** The backlog items a worker or run is on, as its spawn named them (a supervisor before that sends only task_ref). */
const refsOf = (w) => (w.task_refs?.length ? w.task_refs : w.task_ref ? [w.task_ref] : []);

const boardDown = (text, retry = null) => ui.failed("Board unavailable", text, { retry });
/** Why the Overview's reads failed, or the list of projects' with none read yet. */
const boardError = () => ov.error ?? (svc.projects ? null : svc.error);
/** Before the list of projects is read: that it is being read, or why it couldn't be. */
const unread = () => (svc.error ? boardDown(svc.error) : ui.reading());
/** No project to show: the list isn't read yet, or has none. */
/** An address of a project where there is none, or none is read. */
const noProject = () => ui.screen({ up: ["#overview", "Overview"], title: "Projects" }, { body: [noProjects()] });
const noProjects = () => (svc.projects ? ui.empty("No project's board is in the service yet.") : unread());
// ---------- The steps view: a feature in the service, its sessions, outcomes and tasks (BOB-4) ----------

/** "<project>/<ref>" → { item, history, tasks, sessions, at, error }: read when opened, refetched on board_changed. `sessions` null: not read yet; `at`: when it was last read whole. */
const feats = new Map();
const featLoading = new Set(), featAgain = new Set();
/** "<project>/<task>" → { item, error }: a task's own record, read when its row is opened (BOB-340); refetched on board_changed. */
const taskItems = new Map(), taskReads = new Set();

async function loadTask(key, ref) {
  const id = `${key}/${ref}`;
  try {
    taskItems.set(id, { item: (await boardOp({ op: "get", project: key, ref })).item, error: null });
  } catch (err) {
    taskItems.set(id, { item: taskItems.get(id)?.item ?? null, error: err.message });
  }
  scheduleRender();
}

async function loadFeature(key, ref) {
  const id = `${key}/${ref}`;
  if (featLoading.has(id)) return void featAgain.add(id);
  featLoading.add(id);
  try {
    const [got, tasks] = await Promise.all([
      boardOp({ op: "get", project: key, ref, history: true, with_tasks: true }),
      listAll({ op: "list", project: key, of: "tasks", feature: ref }, "items"),
    ]);
    // A read for each session, ten seconds for the longest feature: what is there already is drawn meanwhile.
    if (!feats.get(id)?.item) {
      feats.set(id, { item: got.item, history: got.history ?? [], tasks, sessions: null, at: brokerNow(), error: null });
      if (viewName() === "feature") scheduleRender();
    }
    const sessions = await Promise.all(got.item.sessions.map(({ feature, kind, label }) => boardOp({ op: "get", project: key, session: { feature, kind, label }, ctx: true }).then((r) => r.session)));
    sessions.sort((a, b) => a.started_at.localeCompare(b.started_at));
    feats.set(id, { item: got.item, history: got.history ?? [], tasks, sessions, at: brokerNow(), error: null });
  } catch (err) {
    feats.set(id, { ...(feats.get(id) ?? { item: null, history: [], tasks: [], sessions: null }), error: err.message });
  } finally {
    featLoading.delete(id);
  }
  // Usage's session panel reads its feature the same way (BOB-211 §3).
  if (viewName() === "feature" || viewName() === "usage") scheduleRender();
  if (featAgain.delete(id)) await loadFeature(key, ref);
}

/** `#feature/<project>/<id>`; a bare `#feature/<id>` finds its project by prefix, or draft prefix (Toad, BOB-3 finding 2). */
function featureRoute() {
  const [, a, b] = hashPath();
  const ps = svc.projects ?? [];
  if (b) { const p = ps.find((x) => x.key === a); return p ? { p, ref: b } : null; }
  if (!a) return null;
  const p = ps.find((x) => a.startsWith(`${x.prefix}-`)) ?? ps.find((x) => x.draft_prefix && a.startsWith(`${x.draft_prefix}-`));
  return p ? { p, ref: a } : null;
}
/** A feature before it is read, or that isn't there: its ref on the band, and what is known. */
const early = (p, ref, what, sub = null) => ui.screen({ up: p ? [tabHref(p.key, "features"), `${p.name}'s features`] : ["#overview", "Overview"], title: ref, sub }, { body: [what] });
function viewFeature() {
  if (!svc.projects) return early(null, hashPath().at(-1), unread());
  const route = featureRoute();
  return route ? viewServiceFeature(route.p, route.ref) : early(null, hashPath().at(-1), ui.empty(`No project on BobNet has a feature ${hashPath().slice(1).join("/")}.`, null, { act: h("a", { href: "#features" }, "Features") }));
}

/** A feature's link: with its project when its board is in the service. */
const featureHref = (key, ref) => (knownProjects().some((p) => p.key === key) ? `#feature/${key}/${ref}` : `#feature/${ref}`);

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const day = (iso) => { const d = new Date(iso); return `${d.getDate()} ${MON[d.getMonth()]}`; };
/** "15 Nov"; of another year than this one, "15 Nov 2025". */
const dayOf = (iso) => { const y = new Date(iso).getFullYear(); return `${day(iso)}${y === new Date(brokerNow()).getFullYear() ? "" : ` ${y}`}`; };
/** "15 Nov 04:42" */
const stamp = (iso) => `${day(iso)} ${clock(iso)}`;
/** "15 Nov 05:31 to 06:10, 39 min"; running: "since 15 Nov 05:31, 39 min". */
function span(a, b) {
  if (!b) return [`since ${stamp(a)}, `, lasting(a)];
  return `${stamp(a)} to ${day(a) === day(b) ? clock(b) : stamp(b)}, ${lengthOf(Date.parse(b) - Date.parse(a), true)}`;
}
const sessionKey = (ss) => `${ss.feature} ${ss.kind} ${ss.label}`;
const stepId = (ss) => `step-${ss.kind}-${ss.label}`.replace(/\W+/g, "-");
/** A <details> open by default (or not) until Casper opens or shuts it; then as he left it. */
function fold(key, dflt, attrs, ...children) {
  const d = h("details", { ...attrs, open: (state.folds.get(key) ?? dflt) || null }, ...children);
  d.addEventListener("toggle", () => { state.folds.set(key, d.open); saveFolds(); });
  return d;
}

/** A session's runs: the board's, with the snapshot's live numbers for those still running, and live workers the board hasn't yet. */
function runsOf(key, ss) {
  const live = new Map(workers().filter((w) => w.project === key && w.session === sessionKey(ss) && (ACTIVE.includes(w.state) || w.ended_at)).map((w) => [w.id, w]));
  const ended = (r) => ({ calls: Math.max(r.calls ?? 0, r.ctx?.length ?? 0), pts: r.ctx ?? [] });
  const now = (w) => { const line = liveLine(w, 0); return { line, calls: line.calls, ctx: w.ctx ?? [], tokens: workerTokens(w) }; };
  const out = ss.runs.map((r) => {
    const w = live.get(r.id), line = ended(r);
    live.delete(r.id);
    if (w && !r.ended_at && w.ctx?.length) return { ...r, name: r.agent, ...now(w) };
    return { ...r, name: r.agent, line, calls: Math.max(line.calls, r.ended_at ? 0 : w?.calls ?? 0), tokens: w && !r.ended_at ? workerTokens(w) : totalTokens(r.tokens) };
  });
  for (const w of live.values()) out.push({ id: w.id, name: w.name, role: w.role, model: w.model, laptop: w.laptop, started_at: w.started_at, resumed: false, ...now(w), tasks: refsOf(w) });
  return out.sort((a, b) => (a.started_at ?? "").localeCompare(b.started_at ?? ""));
}

/** A run's context, one value per call: null where an older supervisor's report hasn't it, the rest then counting for those calls too (`k`). */
function callLine({ line }) {
  if (line.known) return { pts: [...new Array(line.known - 1).fill(null), ...line.pts], k: line.calls / line.pts.length };
  return { pts: line.pts.length ? perCall(line.pts, line.calls) : [], k: 1 };
}

/** The CI and slot runs an agent or session waits on now: running or queued, or failed and not run again since (notes 44-48). */
function waitingRuns(ss) {
  const runs = ss.ci_runs ?? [];
  return runs.filter((c) => c.status === "running" || c.status === "queued" || (c.status === "failed" && !runs.some((d) => d !== c && d.name === c.name && d.source === c.source && (d.started_at ?? "") > (c.started_at ?? ""))));
}
/** A run line: "Waiting on CI · 12 min · CI › e2e #4812 ↗ · source · usually about N min" (spec: Waiting on a run). */
function runLine(c) {
  const ms = c.started_at ? passed(c.started_at) : 0;
  const long = c.status === "running" && c.usual_ms && ms > c.usual_ms * 1.5;
  const slot = c.source === "slot";
  const name = slot ? h("span", { class: "run-link" }, `run slot on ${c.laptop ?? "a laptop"}: `, h("b", null, c.name)) : c.url ? h("a", { class: "run-link", href: c.url, target: "_blank", rel: "noopener" }, "CI", ui.icon("right"), ` ${c.name}`, ui.icon("out")) : h("span", { class: "run-link" }, "CI", ui.icon("right"), ` ${c.name}`);
  const head = c.status === "failed" ? "CI failed" : c.status === "queued" ? (slot ? "Queued for the run slot" : "Queued on CI") : slot ? "Waiting on a run" : "Waiting on CI";
  return h("div", { class: `runw${long ? " long" : ""}${c.status === "failed" ? " failed" : ""}${c.status === "queued" ? " queued" : ""}` }, h("i", { class: "ring", "aria-hidden": "true" }),
    h("span", null, h("b", null, slot && c.status === "failed" ? "Run failed" : head), c.started_at ? [" · ", lasting(c.started_at)] : null, " · ", name,
      h("span", { class: "muted" }, slot ? "" : ` · ${[c.source, c.repo, c.branch].filter(Boolean).join(", ")}`),
      c.usual_ms ? h("span", { class: "muted" }, ` · ${long ? "running long, " : ""}usually about ${lengthOf(c.usual_ms, true)}`) : null));
}

/** An agent's dot on a feature's lines, by its state (agents.js, stateOf). */
const dotOf = (st) => ui.dot(st, "line");
const leadName = (key) => { const l = knownProjects().find((p) => p.key === key)?.lead; return l ? shortName(l) : "the orchestrator"; };

/**
 * An agent's line that opens its detail row (spec, BOB-3 gap 2): one open at a time. `lead`: what
 * leads the line; `ctx`: what Context per call does, or null; `place`: which of its lines this is.
 */
function agentLine(w, lead, rest, ctx, place = "") {
  // The same agent shows in On it now and on its session's card: each line opens on its own.
  const key = `${place}${w.id}`, open = state.agentOpen === key;
  const toggle = () => { state.agentOpen = open ? null : key; render(); };
  return h("li", { class: `a-line${open ? " open" : ""}`, dataset: { state: w.state, worker: w.id } },
    h("div", { class: "a-btn", role: "button", tabindex: "0", "aria-expanded": String(open), onclick: (e) => { if (!e.target.closest("a")) toggle(); }, onkeydown: (e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), toggle()) }, lead, rest),
    open ? agentDetail(w, ctx) : null);
}

function agentDetail(w, ctx) {
  const asks = pendingAll().filter((x) => x.worker_id === w.id);
  const p = asks.find((x) => x.tier !== "human"), mine = asks.find((x) => x.tier === "human");
  return h("div", { class: "a-detail" },
    h("span", { class: "muted" }, `${fmtModel(w)} · ${w.laptop} · worked `, lasting(w.started_at), ` · context ${w.calls ? `${fmtTokens(w.context ?? 0)} · ${w.calls} calls` : "–"}`),
    w.checkpoint ? h("div", { class: "checkpoint" }, w.checkpoint) : null,
    spawnedLine(w),
    p ? askOf(w, p) : null,
    // Casper's own is answered on Needs you.
    mine ? h("div", { class: "ask-h" }, h("b", null, askTitle(mine)), h("span", { class: "muted" }, " · ", age(mine.created_at), " · "),
      h("a", { href: "#needs", onclick: () => (scrollAfter = `w-${permId(mine)}`) }, "on Needs you", ui.icon("arrow"))) : null,
    h("div", { class: "actions" },
      w.remote_url ? h("a", { href: w.remote_url, target: "_blank", rel: "noopener", title: "Follow it and type to it in Claude" }, "Open in Claude", ui.icon("out")) : null,
      h("a", { href: agentViews.agentHref(w) }, "Its page", ui.icon("arrow")), itsSession(w),
      ctx ? h("button", { type: "button", class: "ctx-btn", onclick: ctx }, "Context per call") : null),
    // Two groups, never Stop beside Deny (spec, BOB-4 as built).
    h("div", { class: "actions groups" },
      p ? leadButtons(w, p) : null,
      h("span", { class: "grp" },
        endButton(w, "stop"),
        endButton(w, "reset"))));
}
/** "Marvin asks", "Howard wants Bash". */
const askTitle = (p) => (p.kind === "question" ? `${p.name} asks` : `${p.name} wants ${p.tool}`);
/** Who answers a worker's request: "Helix's lead, Picard, answers", or whoever spawned it from another laptop. */
function whoAnswers(w) {
  const lead = knownProjects().find((x) => x.key === w.project)?.lead;
  return w.remote_by || !lead ? `${waitsOnName(w)} answers` : `${projectName(w.project)}'s lead, ${shortName(lead)}, answers`;
}
/** Requests a lead answers that he decided here and no supervisor has answered yet, by id: their buttons are off, over a draw too. */
const onItsWay = new Set();
/** Allow and Deny on a request that a lead answers, on the agent's opened line and on its page: Allow is asked about first, as on Needs you (BOB-426). */
function leadButtons(w, p) {
  const id = permId(p), allowKey = `allow/${id}`, who = waitsOnName(w);
  const send = (decision, by) => {
    if (onItsWay.has(id) || !sendDecision(p, decision, by, () => { onItsWay.delete(id); scheduleRender(); })) return;
    onItsWay.add(id);
    scheduleRender();
  };
  const one = (word, cls, press) => { const b = button(word, cls, press); b.disabled = onItsWay.has(id); return b; };
  // A question can be answered or denied, never allowed: the router refuses it.
  const allow = p.kind === "question" ? null : one("Allow", "primary", () => askAllow(p, allowKey, () => send("allow", keyed(allowKey)), [`${who.replace(/^the /, "The ")} usually answers this.`]));
  if (allow) allow.dataset.fk = allowKey;
  return h("span", { class: "grp" }, allow, one("Deny", "danger", (b) => send("deny", b)));
}
/** A worker's request that its lead answers, whole on the agent's row (BOB-51 AC1): folded to its first question until Show all. */
function askOf(w, p) {
  const id = permId(p), open = state.whole.has(id), qs = p.ask?.questions ?? [];
  // An option or a second question is always more; a long text is measured (measureAsks).
  const more = qs.length > 1 || qs.some((q) => q.options.length);
  return [
    h("div", { class: "ask-h" }, h("b", null, askTitle(p)), h("span", { class: "muted" }, " · ", age(p.created_at), ` · ${whoAnswers(w)}`)),
    askBlock(p, open),
    p.ask ? h("button", { type: "button", class: "more-t ask-more", hidden: !(open || more) || null, "aria-expanded": String(open), onclick: (e) => { e.stopPropagation(); toggleWhole(id); } }, open ? "Show less" : "Show all") : null,
    open && qs.length ? h("p", { class: "note later" }, `Picking an option here is BOB-161, planned for later. Today its lead answers it; Deny sends ${p.name} on without an answer.`) : null,
  ];
}
/** What a request asks, as its laptop sent it: a command, or each question with its header, how many to pick and the options. Read only. Without it, the preview. */
function askBlock(p, open) {
  const a = p.ask;
  if (!a) return h("div", { class: "ask" }, h("code", { class: "preview" }, p.preview), cutNote(p));
  const many = a.questions.length > 1;
  return h("div", { class: `ask${open ? "" : " folded"}` },
    a.questions.length ? (open ? a.questions : a.questions.slice(0, 1)).map((q, i) => h("div", { class: "aq" },
      q.header ? h("span", { class: "hd" }, many ? `${i + 1} · ${q.header}` : q.header) : null,
      h("div", { class: "qt" }, ticks(q.question)),
      open && q.options.length ? [h("span", { class: "pick" }, q.multi ? "Pick any" : "Pick one"),
        h("ul", { class: "opts" }, q.options.map((o) => h("li", null, h("span", { class: "lb" }, ticks(o.label)), o.description ? h("span", { class: "ds" }, ticks(o.description)) : null)))] : null))
      : h("code", { class: "preview" }, a.text),
    cutNote(p));
}
/** Whether its laptop cut what it asks; without `ask`, an older supervisor's, its preview's "…" says so. */
const cutThere = (p) => (p.ask ? !!p.ask.cut : p.preview.endsWith("…"));
const cutNote = (p) => (cutThere(p) ? h("span", { class: "cutnote" }, CUT_THERE) : null);
/** After each draw and on resize: a folded ask whose text is clamped, or a command over its 12 lines, has more to show. */
function measureAsks() {
  for (const el of document.querySelectorAll(".ask.folded")) {
    const t = el.querySelector(".qt, .preview"), more = el.parentElement.querySelector(".ask-more");
    if (more?.hidden && t && t.scrollHeight > t.clientHeight + 1) more.hidden = false;
  }
  for (const more of document.querySelectorAll('.goal-more[aria-expanded="false"]')) {
    const t = more.previousElementSibling;
    // Both ways: a phone that turns can give it the room. Less than a line over is a letter's foot, not more to read.
    more.hidden = t.scrollHeight <= t.clientHeight + 8;
  }
  for (const more of document.querySelectorAll(".cmd-more[hidden]")) {
    const t = more.closest("li").querySelector("code.cmd");
    if (t.scrollHeight > t.clientHeight + 1) more.hidden = false;
  }
  measureCrits();
  measureAsked();
}
/** A link to a worker's or a run's session, its card on its feature's page; null outside a session, or in a project the service doesn't have. */
function sessionLink(w, text) {
  const ss = sessionOf(w);
  if (!ss || !knownProjects().some((p) => p.key === w.project)) return null;
  const [kind, ...label] = ss.label.split(" "), step = stepId({ kind, label: label.join(" ") }), href = featureHref(w.project, ss.feature);
  // Already on that page, no page change will bring it into view.
  return h("a", { href, onclick: () => { if (location.hash === href) goStep(step); else scrollAfter = step; } }, text);
}
const itsSession = (w) => sessionLink(w, ["Its session", ui.icon("arrow")]);
/** "spawned by poe@mbp-1", for a worker spawned from another laptop (BOB-44): who answers its requests and gets its result. */
function spawnedLine(w) {
  const by = spawnerOf(w);
  return by && by.slice(by.indexOf("@") + 1) !== w.laptop ? h("div", { class: "muted spawned" }, `spawned by ${by}`) : null;
}
/** He comes to a session by a link: its summary is whole, who ran it and its tasks are open, and stay as he leaves them. */
function cameTo(step) {
  const at = featureRoute();
  if (!at) return;
  for (const what of ["ran", "moved"]) state.folds.set(`${what}:${at.p.key}/${at.ref}/${step}`, true);
  state.open.add(`sum:${at.p.key}/${at.ref}/${step}`);
  saveFolds();
}
/** To a session of the page he is on: no page changes, so it is brought into view here, and again by a draw, until he scrolls or taps. */
function goStep(step) {
  cameTo(step);
  place = { step, until: Date.now() + 15_000 };
  render();
}
const stateSpan = (st) => h("span", { class: "a-st", dataset: { tone: st.tone }, title: st.title ?? null }, st.text);
/** Opens a session card's context panel on an agent: on this page, or on its feature's. */
function openCtx(key, feature, session, agent) {
  state.ctxOpen.set(`${key}/${session}`, { agent });
  const to = featureHref(key, feature);
  if (location.hash !== to) location.hash = to;
  else render();
}

/** What the feature's state calls for next (steps-view 5): what waits on Casper, else what the lead's plan says comes, else the session that follows the last. */
function nextOf(p, f, sessions, track = null) {
  // A Done feature has no Next: the chain ends on its last session (spec, BOB-4 as built 1).
  if (f.status === "Done") return null;
  const waits = (ov.waits ?? []).filter((w) => w.project === p.key && (w.feature === f.ref || w.holds.items.includes(f.ref) || w.holds.sessions.some((s) => s.feature === f.ref) || w.waiting_sessions.some((s) => s.feature === f.ref)));
  if (waits.length) return { wait: waits[0], waits, more: waits.length - 1, you: true };
  // Not read yet: what follows the last isn't known.
  if (!sessions) return null;
  if (f.status === "Draft") return { text: `${poOf(p)} makes it Ready` };
  const last = sessions.at(-1);
  // The lead's plan says what is next; only without it, or past the end of one that may grow, is it the usual order (BOB-414, M1).
  const left = track?.plan ? track.sessions.find((x) => x.state === "planned") : null, ends = `${poOf(p)}'s acceptance`;
  if (!last) return { text: left ? stepName(left) : "a design session" };
  const after = left ? stepName(left) : track?.plan?.final && ["design", "build"].includes(last.kind) ? ends : { design: "a build session", build: "a review session", retro: "nothing more on this feature" }[last.kind]
    ?? (last.close && (last.close.majors.length || last.close.blockers.length || last.close.sent_back.length) ? "a build session for the fixes" : ends);
  if (!last.close) return { text: after, when: `once ${stepName(last)} closes` };
  if (last.close.need !== "none") return { text: `${stepName(last)} waits on ${last.close.need === "casper" ? "you" : "an answer"}`, refs: last.close.waits_on, you: last.close.need === "casper" };
  return { text: after };
}

/** Of a session's tokens, what is known, and whether any of it isn't: a run that was lost, or one going on that its laptop says nothing of. A session with no run has none to know. */
function sessionTokens(key, ss, weights) {
  const runs = withLive(key, ss, ss.runs);
  if (ss.close || ss.ended_at) {
    const sum = usageFigure({ raw: ss.tokens, weighted: ss.weighted ?? totalTokens(ss.tokens) });
    return { sum: sum || null, gaps: runs.filter((r) => r.outcome === "lost").length || (!sum && runs.length ? runs.length : 0) };
  }
  const byId = new Map(workers().map((w) => [w.id, w])), each = runs.map((r) => runFigure(r, byId.get(r.id), weights));
  return { sum: each.reduce((n, v) => n + (v ?? 0), 0) || null, gaps: each.filter((v) => v === null).length };
}

function viewServiceFeature(p, ref) {
  const data = roadmapOf(p.key);
  const id = `${p.key}/${ref}`, fd = feats.get(id), retry = () => { loadFeature(p.key, ref); render(); };
  if (!fd && !featLoading.has(id)) loadFeature(p.key, ref);
  if (!ov.waits && !ov.loading && !ov.error) loadOverview();
  if (!data) return early(p, ref, ui.reading(), "Reading…");
  const f = data.features.find((x) => x.ref === ref || x.ref === fd?.item?.ref);
  // There is no such feature only when the board's list is fresh and read without error (Toad, review E minor 2).
  if (!f && data.error) return early(p, ref, roadmapDown(p.key, data));
  if (!f && (data.stale || svc.loading.has(p.key) || (!fd?.item && !fd?.error))) return early(p, ref, ui.reading(), "Reading…");
  if (!f) return early(p, ref, ui.empty(`No feature ${ref} in ${p.name}.`));
  const r = data.releases.find((x) => x.ref === f.release), st = pages.featureState(p.key, f);
  const head = {
    at: "card", up: [tabHref(p.key, "features"), `${p.name}'s features`], title: f.title, open: featureState(f) === "open",
    line: h("span", null, h("span", { class: "id" }, f.ref), r ? ` in ${releaseName(r)}, ` : ", not in a release, ", h("a", { href: projectHref(p.key) }, p.name)), aside: ui.stands(st),
  };
  const item = fd?.item ?? null;
  if (!item && fd?.error) return ui.screen(head, { banners: cutBanner(), body: [ui.failed(`${f.ref} couldn't be read`, fd.error, { retry })] });
  const on = onFeature(p.key, f.ref), sessions = item ? fd.sessions : null, tasks = item ? fd.tasks : null, criteria = item && (item.criteria ?? []);
  const open = (criteria ?? []).filter((c) => c.state === "open" && !c.dropped);
  const nx = nextOf(p, f, sessions, item?.track);
  // A task some session moved, or a running agent is on, is in a session; the rest are in none yet: known once the sessions are read.
  const touched = sessions?.length ? new Set([...sessions.flatMap((ss) => ss.tasks_moved.map((m) => m.task)), ...on.flatMap(refsOf)]) : null;
  const runOf = (w) => (sessions ?? []).flatMap(waitingRuns).find((c) => c.worker === w.id) ?? null;
  const weights = state.weigh && sessions?.some((ss) => !ss.ended_at) ? weightsNow(p.key) : null;
  const live = (criteria ?? []).filter((c) => !c.dropped), met = live.filter((c) => c.state === "checked").length;
  return ui.screen(head, {
    banners: [cutBanner(), item && fd.error ? readAgain({ at: fd.at, error: fd.error }, retry) : null],
    body: [h("div", { class: "two" },
      h("div", { class: "ft-m" },
        nx?.wait ? waitsBanner(p, nx) : null,
        standsCard(p, f, item, live.length ? { met, total: live.length } : null, sessions, weights),
        nx && !nx.wait ? nextBanner(p, f, nx) : null,
        f.status === "Done" && open.length ? unticked(p, id, f, open) : null,
        on.length ? ui.section("On it now", { cls: "on-now", id: "on-now", card: true, level: 2, n: on.length },
          h("ul", { class: "lines" }, on.map((w) => {
            const ss = sessions?.find((x) => sessionKey(x) === w.session), run = runOf(w);
            const refs = taskRefs(w, f, tasks ?? []);
            // The arrow only before the tasks it is on: an agent on none has its step alone (Daisy, review E minor 5).
            return agentLine(w, agentWho(w, agentViews.stateOf(w, run)),
              [h("span", { class: "l-m" }, ss ? [stepName(ss), refs.length ? [ui.icon("right"), " "] : ""] : "", refs), run ? runLine(run) : null],
              ss ? () => openCtx(p.key, f.ref, sessionKey(ss), w.name) : null);
          }))) : null,
        ui.section("Sessions", { cls: "chain", n: sessions?.length || undefined },
          !sessions ? h("div", { class: "card" }, fd?.error ? ui.failed("Its sessions couldn't be read.", fd.error, { at: "card" }) : ui.reading(item ? "Reading its sessions…" : "Reading the board…", "card", 4))
            : sessions.length
              ? h("ol", { class: "steps" }, sessions.map((ss) => stepItem(p, f, id, ss, sessions, tasks, runOf, weights)), nx ? nextItem(nx) : null)
              : ui.empty("No session has run on this yet", `${live.length || f.status !== "Draft" ? "Its first one shows here when it opens." : "It needs criteria first."}`, { ic: "clock" }))),
      h("div", { class: "ft-s" },
        ui.section("Criteria", { cls: "crits", n: live.length ? `${met} of ${live.length} met` : undefined },
          !item ? h("div", { class: "card" }, ui.reading("Reading its criteria…", "card", 3)) : criteria.length ? criteriaCard(p.key, criteria, f.ref, false) : ui.empty("No criteria yet", `${poOf(p)} writes them before a session starts.`, { ic: "action" })),
        ui.section("Tasks", { cls: "ft-tasks", n: tasks?.length || undefined },
          !item ? h("div", { class: "card" }, ui.reading("Reading its tasks…", "card", 3)) : tasks.length ? tasksCard(p, id, tasks, touched, runOf) : ui.empty("No tasks yet", "Its tasks show here once they are written.", { ic: "action" })),
        item && itemDetails(p.key, item, "feature-details", (card) => ui.section("About", { cls: "about" }, card)),
        item && historySection(p, f, fd)))],
  });
}

/** Three figures: criteria met, tasks done, its sessions with their tokens; what the read doesn't give is left out, and what isn't known says so. Then its sessions drawn, and where it stands in words. */
function standsCard(p, f, item, crit, sessions, weights) {
  const own = f.own ?? f.progress, c = crit ?? (own.total ? { met: own.checked, total: own.total } : null), t = f.tasks;
  const each = (sessions ?? []).map((ss) => sessionTokens(p.key, ss, weights)), sum = each.reduce((n, x) => n + (x.sum ?? 0), 0), gaps = each.some((x) => x.gaps);
  const of = (n, total, words) => h("li", null, h("b", null, n, h("i", null, ` of ${total}`)), h("span", null, words));
  const track = item?.track, done = f.status === "Done", ran = track?.sessions.some((x) => x.state !== "planned");
  return h("section", { class: "card ft-w" }, ui.heading("Where it stands"),
    h("ul", { class: "h-f" },
      c ? of(c.met, c.total, "criteria met") : null,
      t?.total ? of(t.done, t.total, "tasks done") : null,
      h("li", null, h("b", null, sessions ? sessions.length : "–"), h("span", null, sessions?.length === 1 ? "session" : "sessions",
        sessions?.length ? `, ${sum ? `${gaps ? "at least " : ""}${fmtTokens(sum)}` : "tokens unknown"}` : ""))),
    track && (ran || (!done && (f.open_since || track.sessions.length)))
      ? drawing.sessions(track, { done, to: (x) => { const step = stepId(x); return !sessions || sessions.some((ss) => stepId(ss) === step) ? { href: featureHref(p.key, f.ref), "data-fk": `stop/${step}`, onclick: (e) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); goStep(step); } } : null; } }) : null,
    done || (!f.open_since && !ran && ["Ready", "Draft"].includes(f.status)) ? h("p", { class: "ft-say stands" }, whereStands(f)) : null);
}
/**
 * An item's own words (BOB-340): its description as Markdown, Casper's words, and what it depends on, then its plan and
 * notes, a fold each; only what it has. null when it has none of them. `around`: what stands round the card.
 */
function itemDetails(key, item, id = null, around = (card) => card) {
  const has = (t) => t?.trim(), folds = [["Plan", item.plan], ["Notes", item.notes]].filter(([, t]) => has(t));
  const deps = item.deps ?? [], at = `${key}/${item.ref}`, words = `words:${at}`, whole = state.open.has(words);
  if (!has(item.description) && !folds.length && !item.casper_words && !deps.length) return null;
  return around(h("section", { class: "card item-details", id },
    has(item.description) ? [ui.heading("Description", { level: 3 }), h("div", { class: `it-d${whole ? "" : " cut"}` }, library.itemText(item.description)),
      h("button", { type: "button", class: "more-t goal-more", hidden: !whole || null, "aria-expanded": String(whole), "data-fk": words, onclick: () => toggle(words) }, whole ? "Show less" : "Show all", ui.icon("down"))] : null,
    item.casper_words ? [ui.heading("Your words", { level: 3 }), h("blockquote", { class: "words" }, item.casper_words)] : null,
    deps.length ? [ui.heading("Depends on", { level: 3 }), h("ul", { class: "deps" }, deps.map((r) => h("li", null, depRef(key, r))))] : null,
    folds.map(([label, t]) => details(`${label.toLowerCase()}:${at}`, { class: "it-f" }, ui.summary(ui.heading(label, { level: 3 })), library.itemText(t)))));
}
/** A dep: a link when it is a feature on the roadmap, else its ref and the title the page knows. */
function depRef(key, ref) {
  const f = roadmapOf(key)?.features.find((x) => x.ref === ref);
  if (f) return h("a", { href: featureHref(key, ref) }, h("span", { class: "id" }, ref), ` ${f.title}`);
  const t = [...feats.values()].flatMap((fd) => fd.tasks ?? []).find((x) => x.ref === ref);
  return [h("span", { class: "id" }, ref), t ? ` ${t.title}` : null];
}
/** An opened task's row: its own words and criteria, read when it opens. */
function taskMore(key, t) {
  const got = taskItems.get(`${key}/${t.ref}`);
  if (!got) return ui.reading("Reading the task…", "task");
  if (!got.item) return ui.failed(`The task couldn't be read: ${got.error}`, null, { at: "task-failed" });
  return h("div", { class: "t-more" },
    got.error ? ui.dated(`Showing what it last said. ${got.error}`, "text") : null,
    itemDetails(key, got.item) ?? ui.empty("No description, plan or notes.", null, { at: "card" }),
    criteriaCard(key, got.item.criteria ?? [], t.ref));
}

/** "AC 1", "DoD 2". */
const critName = (c) => `${c.section === "dod" ? "DoD" : "AC"} ${c.n}`;
/** A Done feature's criteria that aren't ticked: each one's text, which says where it went, and what the board has against it. */
function unticked(p, id, f, open) {
  return details(`unticked:${id}`, { class: "card unticked" },
    ui.summary(`Done${f.done_at ? ` ${day(f.done_at)}` : ""}, with ${plural(open.length, "criterion", "criteria")} not ticked`),
    h("ul", null, open.map((c) => h("li", null, h("b", null, critName(c)), ` ${c.text}`, c.evidence ? h("span", { class: "muted" }, ` ${c.evidence}`) : null))),
    h("p", { class: "note" }, `${p.name}'s PO closed it with these open; the board keeps them as they were.`));
}
/**
 * Criteria: each with its disc or ring, its text, its evidence under it. One dropped or moved away (ADR 0018) is muted
 * after the live ones and counts nowhere; an act on Casper's ruling says his words and who acted. `said`: how many are
 * met, where no heading says it. A met one's long text and evidence are cut until it is tapped (`measureCrits`); an open one is whole.
 */
function criteriaCard(key, criteria, ref, said = true) {
  if (!criteria.length) return h("div", { class: "card crit-list" }, ui.empty("No criteria yet.", null, { at: "card" }));
  const live = criteria.filter((c) => !c.dropped), dropped = criteria.filter((c) => c.dropped);
  const met = live.filter((c) => c.state === "checked").length;
  const mark = (c) => ui.criterion(c.dropped ? (c.dropped.moved_to ? "moved" : "dropped") : c.state === "checked" ? "checked" : "open");
  return h("div", { class: "card crit-list" }, said ? h("p", { class: "muted" }, `${met} of ${plural(live.length, "criterion", "criteria")} met`) : null,
    h("ul", null, [...live, ...dropped].map((c) => {
      const id = `crit:${key}/${ref}/${critName(c)}`, whole = state.open.has(id), cut = !whole && (c.state === "checked" || !!c.dropped);
      return h("li", { class: cut ? "cut" : null, dataset: { done: String(c.state === "checked"), ...(c.dropped ? { dropped: "true" } : {}) },
        onclick: (e) => { if (e.target.closest("a, button, .crit-said.cut") || String(window.getSelection?.() ?? "")) return; const b = e.currentTarget.querySelector(".cr-more"); if (!b.hidden) toggle(id); } },
        mark(c), h("div", { class: "cr-b" }, h("span", { class: "cr-t" }, h("b", null, critName(c)), ` ${c.text}`),
          c.evidence ? h("span", { class: "cr-ev" }, c.evidence) : null,
          c.moved_from ? h("span", { class: "crit-sub" }, "from ", critRef(key, c.moved_from)) : null,
          c.dropped ? h("span", { class: "crit-sub" }, c.dropped.moved_to ? ["moved to ", critRef(key, c.dropped.moved_to)] : `dropped: ${c.dropped.reason}`) : null,
          (c.rulings ?? []).map((r) => rulingLine(key, r))),
        h("button", { type: "button", class: "cr-more", hidden: !whole || null, "aria-expanded": String(whole), "aria-label": `All of ${critName(c)}`, "data-fk": id, onclick: () => toggle(id) }, ui.icon("down")));
    })));
}
/** After each draw and on resize: a met criterion's text over four lines is cut at three, its evidence at one; one with either has more to show. Measured beside its arrow, which takes room from the lines. */
function measureCrits() {
  const lis = [...document.querySelectorAll(".crit-list li.cut")];
  for (const li of lis) { li.querySelector(".cr-more").hidden = false; li.querySelector(".cr-t").classList.remove("all"); }
  const cuts = lis.map((li) => {
    const t = li.querySelector(".cr-t"), ev = li.querySelector(".cr-ev"), line = t.clientHeight && parseFloat(getComputedStyle(t).lineHeight);
    return { li, t, long: line ? t.scrollHeight > line * 4.5 : false, more: ev ? ev.scrollHeight > ev.clientHeight + 1 : false };
  });
  for (const { li, t, long, more } of cuts) { t.classList.toggle("all", !long); li.querySelector(".cr-more").hidden = !long && !more; }
}
/** "LAND-258 ac #3" as "LAND-258 AC 3", the ref a link when it is a feature the page can open. */
function critRef(key, named) {
  const m = /^(\S+) (ac|dod) #(\d+)$/.exec(named);
  if (!m) return named;
  const name = critName({ section: m[2], n: m[3] });
  return roadmapOf(key)?.features.some((f) => f.ref === m[1]) ? h("a", { href: featureHref(key, m[1]) }, `${m[1]} ${name}`) : `${m[1]} ${name}`;
}
const RULING_ACT = { check: "checked", uncheck: "unchecked", ungate: "your gate ended", drop: "dropped", move: "moved" };
const SAID_CUT = 200;
/** An act on Casper's ruling: what was done, on which of his words, and who did it. Long words open in full on a tap. Once he took the cited answer back it says so, and its ref leads to the ask as it is now (BOB-262). */
function rulingLine(key, r) {
  // A done mark without a note comes as "done", which he never said: once it is taken back it isn't quoted.
  const back = r.answer, unsaid = !!back && /^A-/.test(r.ref ?? "") && r.words === "done";
  const cut = r.words.length > SAID_CUT ? `${r.words.slice(0, SAID_CUT).trimEnd()}…` : null;
  const said = h("q", cut ? { class: "crit-said cut", tabindex: "0", onclick: (x) => { const q = x.currentTarget; q.textContent = q.textContent === cut ? r.words : cut; } } : { class: "crit-said" }, cut ?? r.words);
  return h("span", { class: "crit-sub ruling" }, `${RULING_ACT[r.act] ?? r.act} on your ${unsaid ? "done mark" : "words"}: `,
    r.ref ? [back ? h("a", { href: `#needs/${r.ref}?project=${key}` }, r.ref) : h("b", null, r.ref), unsaid ? null : " "] : null, unsaid ? null : said, r.where ? ` (${r.where}, ${r.when})` : null, ` · by ${shortName(r.by)}`,
    back ? [" · ", h("b", null, back.again_at ? `you took this answer back and gave another ${stamp(back.again_at)}` : `you took this answer back ${stamp(back.undone_at)}`)] : null);
}
/** Runs of a session: each one's agent, model, outcome and tokens, as the switch on Usage shows them. */
function runsTable(key, runs, weights) {
  const byId = new Map(workers().map((w) => [w.id, w]));
  return h("table", { class: "runs-t" },
    h("thead", null, h("tr", null, h("th", null, "Agent"), h("th", null, "Model"), h("th", null, "Outcome"), h("th", { class: "num" }, state.weigh ? "Sonnet-equivalent" : "Tokens"))),
    h("tbody", null, runs.map((r) => h("tr", { dataset: { run: r.id } },
      h("td", null, ranName(r, key), h("span", { class: "muted" }, ` ${r.role}`)),
      h("td", { class: "muted" }, `${r.model ?? "default model"}${r.effort ? ` · ${r.effort}` : ""}`),
      h("td", null, runOutcome(r)),
      h("td", { class: "num" }, runTokens(r, byId.get(r.id), weights, "unknown"))))));
}
/** A run that only answered another's question: a call and some tokens. */
const isConsult = (r) => r.outcome === "stopped" && r.outcome_reason === "consult answered";
const RUNS_SHOWN = 10;
/** Who ran a session, a shut fold: when it was, as a phone shows no `title`, then the first ten and Show all; its consults one line for them all, last (BOB-200 c1). */
function whoRan(key, at, ss, runs, weights) {
  if (!runs.length) return null;
  const consults = runs.filter(isConsult), work = runs.filter((r) => !isConsult(r)), id = `runs:${at}`, all = state.open.has(id) || work.length <= RUNS_SHOWN;
  const used = consults.map((r) => runFigure(r, null, weights));
  return fold(`ran:${at}`, false, { class: "ran" }, ui.summary("Who ran", work.length ? [" ", h("span", { class: "n" }, work.length)] : null),
    h("p", { class: "ran-at" }, ss.ended_at ? span(ss.started_at, ss.ended_at) : `since ${stamp(ss.started_at)}`),
    work.length ? runsTable(key, all ? work : work.slice(0, RUNS_SHOWN), weights) : null,
    all ? null : h("button", { type: "button", class: "more-t", "data-fk": id, onclick: () => toggle(id) }, `Show all ${work.length}`, ui.icon("down")),
    consults.length ? details(`consults:${at}`, { class: "consults" }, ui.summary(plural(consults.length, "consult"), h("span", { class: "muted" }, ` · ${used.some((v) => v === null) ? "tokens unknown" : fmtTokens(used.reduce((n, v) => n + v, 0))}`)), runsTable(key, consults, weights)) : null);
}
/** A review's evidence, from its close: what it found, and the files its handoff names (its reports and shots). */
function reviewEvidence(p, c, byRef) {
  const found = [["Blockers", c.blockers], ["Majors", c.majors], ["Sent back", c.sent_back]].filter(([, refs]) => refs.length);
  const files = [...new Set(`${c.summary ?? ""}\n${c.handoff_text ?? ""}`.match(/(?<![\w/.~-])(?:[\w.-]+\/)+(?:[\w.@-]+\.(?:md|png|jpe?g|html)\b|shots[\w.-]*)/g) ?? [])].slice(0, 40);
  const repo = p.repos?.[0];
  // Two folders deep it is a path from the repo's root; less may be a handoff's shorthand.
  const file = (path) => (repo && c.commit && path.split("/").length > 2 ? h("a", { href: `https://github.com/${repo}/tree/${c.commit}/${path}`, target: "_blank", rel: "noopener" }, path, ui.icon("out")) : h("code", null, path));
  return h("div", { class: "evidence" },
    found.length ? found.map(([label, refs]) => h("div", null, h("b", null, label), h("ul", null, refs.map((r) => h("li", null, h("span", { class: "id" }, r), ` ${byRef.get(r)?.title ?? ""}`))))) : h("p", { class: "muted" }, "It found no blocker and no major, and sent nothing back."),
    c.minors_fixed ? h("p", { class: "muted" }, `${plural(c.minors_fixed, "minor")} fixed`) : null,
    files.length ? h("div", null, h("b", null, "Reports and shots its close names"), h("ul", null, files.map((x) => h("li", null, file(x))))) : h("p", { class: "muted" }, "Its close names no report or shot."));
}

const agentWho = (w, st) => h("span", { class: "l-who" }, dotOf(st), whoName(w), h("span", { class: "muted" }, ` ${w.role} · `), stateSpan(st), h("span", { class: "muted" }, ` · ${fmtTokens(workerTokens(w))} tokens`));
/** The tasks an agent's spawn named, with their titles; the feature itself is no task. */
const taskRefs = (w, f, tasks) => refsOf(w).filter((r) => r !== f.ref).map((r, i) => [i ? h("span", { class: "muted tsep" }, " · ") : null, h("span", { class: "tref" }, h("span", { class: "id" }, r), tasks.find((t) => t.ref === r)?.title ?? "")]);

/** What waits on him in this feature: the ask itself, and the way to answer it. */
function waitsBanner(p, nx) {
  return ui.banner("next-you", "Waits on you", [[`${nx.wait.ref} · `, ticks(nx.wait.text)], nx.more ? `and ${nx.more} more waiting on you for this feature` : null],
    { href: needsHref(p.key, nx.wait.ref), act: h("span", { class: "btn primary" }, "Answer") });
}
/** What comes next, a row that leads to its place in the list. */
function nextBanner(p, f, nx) {
  const go = (e) => { e.preventDefault(); $("next")?.scrollIntoView({ block: "center" }); };
  return ui.banner(nx.you ? "next-you" : "next", "Next", [[nx.text, nx.when ? h("span", { class: "muted" }, `, ${nx.when}`) : null, nx.refs?.length ? ` (${nx.refs.join(", ")})` : ""]], { href: featureHref(p.key, f.ref), "data-fk": "next", onclick: go });
}

function nextItem(nx) {
  const w = nx.wait;
  return h("li", { class: `step next${nx.you ? " you" : ""}`, id: "next" }, ui.mark(nx.you ? "waiting" : "planned"),
    h("div", { class: "card" },
      h("div", { class: "top" }, h("span", { class: "kind" }, "Next"), h("b", null, w ? "Waits on you" : nx.text)),
      w ? [h("div", { class: "nx-q" }, h("span", { class: "id" }, w.ref), " ", h("b", null, ticks(w.text))),
          w.recommended ? h("div", { class: "sub" }, "Recommended: ", ticks(w.recommended.text)) : null,
          w.edits?.length ? h("div", { class: "meta" }, editsOf(w, "item")) : null,
          nx.more ? h("div", { class: "sub muted" }, `and ${nx.more} more waiting on you for this feature`) : null]
        : [nx.when ? h("div", { class: "sub muted" }, nx.when[0].toUpperCase() + nx.when.slice(1)) : null, nx.refs?.length ? h("div", { class: "sub" }, `Waits on ${nx.refs.join(", ")}`) : null]));
}

/** A task's row: id, title, status and criteria now, where a session `left` it if that is another, and the agents on it now (steps-view 4, 8). */
function taskLi(key, t, withSession, { anchor = false, runOf = () => null, loose = false, left = null } = {}) {
  const ws = running().filter((w) => w.project === key && refsOf(w).includes(t.ref));
  const { checked, total } = t.progress;
  // Tapping the row opens the task: its words and criteria (BOB-340).
  const tk = `task:${key}/${t.ref}`, opened = state.open.has(tk);
  const toggle = (e) => {
    if (e.target.closest(".t-more, a")) return;
    toggleOpen();
  };
  const toggleOpen = () => { opened ? state.open.delete(tk) : state.open.add(tk); saveFolds(); render(); };
  // Open after a reload too: read then.
  if (opened && !taskItems.has(`${key}/${t.ref}`) && !taskReads.has(tk)) { taskReads.add(tk); loadTask(key, t.ref).finally(() => taskReads.delete(tk)); }
  return h("li", { class: `${ws.length ? "on " : ""}t-row${opened ? " opened" : ""}`, id: anchor ? `task-${t.ref}` : null, onclick: toggle }, h("span", { class: "id" }, t.ref), h("button", { type: "button", class: "tt", title: t.title, "aria-expanded": String(opened), "data-fk": `${anchor ? "all/" : ""}${tk}` }, t.title), ui.icon("down"),
    h("span", { class: "t-m" }, ui.standing("task", t.status), total ? h("span", { class: "ac", title: `${checked} of ${plural(total, "criterion", "criteria")} met` }, `${checked}/${total}`) : null, left && left !== t.status ? h("span", { class: "t-left" }, `left ${left.toLowerCase()} here`) : null, loose ? h("span", { class: "no-s" }, t.status === "Done" ? "in no session" : "in no session yet") : null),
    // One state per agent: the same state, dot and colour as On it now (spec, BOB-4 as built).
    ws.length ? h("span", { class: "on-it" }, ws.map((w) => { const st = agentViews.stateOf(w, runOf(w)); return h("span", { class: "who", dataset: { tone: st.tone } }, dotOf(st), whoName(w), ` ${w.role} · `, stateSpan(st), ` · ${fmtTokens(workerTokens(w))} tokens`, withSession && sessionOf(w) ? ` · ${declaredStep(w)}` : ""); })) : null,
    opened ? taskMore(key, t) : null);
}

/** A feature's tasks as the board has them now, one list: all of them under a dozen, else the done ones in a fold. `touched`: those some session has been on, null while that isn't known. */
const TASKS_WHOLE = 12;
function tasksCard(p, id, tasks, touched, runOf) {
  const li = (t) => taskLi(p.key, t, true, { anchor: true, runOf, loose: !!touched && !touched.has(t.ref) });
  const done = tasks.filter((t) => t.status === "Done"), split = tasks.length >= TASKS_WHOLE && done.length, left = split ? tasks.filter((t) => t.status !== "Done") : tasks;
  return h("div", { class: "card", id: "all-tasks" },
    left.length ? h("ul", { class: "tasks" }, left.map(li)) : ui.empty(`All ${tasks.length} are done.`, null, { at: "card", good: true }),
    split ? fold(`done-tasks:${id}`, false, { class: "t-done" }, ui.summary(ui.mark("done", "s"), h("b", null, done.length), " done"), h("ul", { class: "tasks" }, done.map(li))) : null);
}

/** One session: what it was, when and what it used; then what it needed and found, its summary, and behind a word each who ran, its tasks, what a review found, its handoff and its context. `id`: the feature's, for what he opened. */
function stepItem(p, f, id, ss, sessions, tasks, runOf, weights) {
  const agents = inSession(p.key, ss);
  const c = ss.close, ended = c || ss.ended_at;
  // Open is going on, with somebody on it or not; that nobody is, is said beside it.
  const st = ended ? "closed" : agents.some((w) => w.state === "running") ? "running" : "waiting";
  const byRef = new Map(tasks.map((t) => [t.ref, t]));
  const runs = runsOf(p.key, ss);
  const calls = runs.reduce((n, r) => n + r.calls, 0);
  // Running: the tasks its agents' spawns named, then any it moved; else those it moved. Each as the board has it now, and where the session left it if that is another. One that isn't in this feature's list is left out.
  const on = st === "running" ? [...new Set([...agents.flatMap(refsOf), ...ss.tasks_moved.map((m) => m.task)])].filter((r) => byRef.has(r)) : [];
  const left = new Map(ss.tasks_moved.map((m) => [m.task, m.status]));
  const moved = (st === "running" ? on : [...left.keys()].filter((r) => byRef.has(r))).map((r) => taskLi(p.key, byRef.get(r), false, { runOf, left: left.get(r) }));
  const n = ss.tasks_moved.length, closedN = ss.tasks_moved.filter((m) => m.status === "Done").length, allDone = n > 0 && closedN === n;
  const rc = runs.find((r) => r.remote_url)?.remote_url ?? agents.find((w) => w.remote_url)?.remote_url;
  const step = stepId(ss), at = `${id}/${step}`, panelKey = `${p.key}/${sessionKey(ss)}`;
  const repo = svc.projects.find((x) => x.key === p.key)?.repos?.[0];
  const loose = waitingRuns(ss).filter((r) => !agents.some((w) => w.id === r.worker));
  const ran = withLive(p.key, ss, ss.runs), used = sessionTokens(p.key, ss, weights);
  /** A word that opens what stands under it, drawn only then. */
  const behind = (word, count, open, flip, title, panel) => [h("button", { type: "button", class: "ctx-btn", "aria-expanded": String(open), title, "data-fk": `${word}/${at}`, onclick: () => { flip(); saveFolds(); render(); } }, word, count ? [" ", h("span", { class: "n" }, count)] : null, ui.icon("down")), open ? panel() : null];
  const kept = (what, word, title, panel) => { const key = `${what}:${panelKey}`; return behind(word, null, state.open.has(key), () => { if (!state.open.delete(key)) state.open.add(key); }, title, panel); };
  // Its tokens without those of a lost run aren't all of them.
  const part = used.sum && used.gaps ? h("span", { class: "tok-x" }, `tokens of ${plural(used.gaps, "run")} unknown`) : null;
  const found = c ? [c.blockers.length ? plural(c.blockers.length, "blocker") : null, c.majors.length ? plural(c.majors.length, "major") : null].filter(Boolean) : [];
  return h("li", { class: "step", id: step, dataset: { kind: ss.kind, state: st } }, ui.mark(ended ? "closed" : "going"),
    h("div", { class: "card" },
      h("div", { class: "top" }, ui.heading([ui.work(ss.kind), " ", h("b", null, ss.label)], { level: 3 }), ui.standing("session", st, ended ? "closed" : "going on now"),
        ended ? h("span", { class: "when", title: span(ss.started_at, ss.ended_at) }, wordDay(localDay(Date.parse(ss.ended_at ?? ss.started_at)))) : h("span", { class: "when", title: `since ${stamp(ss.started_at)}` }, "open for ", lasting(ss.started_at)),
        !ended && nobodyOn(p.key, ss) ? h("span", { class: "when" }, "nobody on it now") : null,
        used.sum || used.gaps ? h("span", { class: "tok muted" }, used.sum ? `${fmtTokens(used.sum)} ${tokensWord()}${ended ? "" : " so far"}` : "tokens unknown") : null,
        c ? null : part),
      c ? h("div", { class: "outcome" },
        h("span", { class: "need", dataset: { need: c.need } }, `needed ${{ none: "nothing", answer: "an answer", casper: "an answer from you" }[c.need]}`, c.waits_on.length ? ` (${c.waits_on.join(", ")})` : ""),
        found.length ? found.map((x) => h("b", { class: "found" }, x)) : ss.kind === "review" ? h("span", null, "no blocker, no major") : null,
        c.minors_fixed ? h("span", null, `${plural(c.minors_fixed, "minor")} fixed`) : null,
        c.sent_back.length ? h("span", null, `${c.sent_back.length} sent back`) : null,
        h("span", null, !n ? "moved no task" : closedN ? `closed ${plural(closedN, "task")}` : `moved ${plural(n, "task")}`), part) : null,
      c?.summary ? h("button", { type: "button", class: `sub${state.open.has(`sum:${at}`) ? "" : " cut"}`, "aria-expanded": String(state.open.has(`sum:${at}`)), "data-fk": `sum:${at}`, onclick: () => { if (!String(window.getSelection?.() ?? "")) toggle(`sum:${at}`); } }, c.summary) : null,
      agents.length ? h("ul", { class: "lines s-agents" }, agents.map((w) => {
        const run = runOf(w);
        return agentLine(w, agentWho(w, agentViews.stateOf(w, run)),
          [h("span", { class: "l-m" }, taskRefs(w, f, tasks)), run ? runLine(run) : null, w.checkpoint ? h("span", { class: "l-m cp" }, w.checkpoint) : null],
          () => openCtx(p.key, f.ref, sessionKey(ss), w.name), "step:");
      })) : null,
      loose.map(runLine),
      h("div", { class: "links" },
        h("div", { class: "fos" },
          whoRan(p.key, at, ss, ran, weights),
          moved.length ? fold(`moved:${at}`, st === "running", { class: "moved" }, ui.summary(st === "running" ? "Tasks it is on" : allDone ? "Tasks closed" : "Tasks moved", " ", h("span", { class: "n" }, moved.length)), h("ul", { class: "tasks" }, moved)) : null,
          c && ss.kind === "review" ? kept("evidence", "What it found", null, () => reviewEvidence(p, c, byRef)) : null,
          c?.handoff_text ? kept("handoff", "Handoff", c.handoff_path ?? "", () => h("pre", { class: "handoff", tabindex: "0" }, c.handoff_text))
            : ended ? h("span", { class: "off", title: c?.handoff_path ?? null }, c?.handoff_path ? "Handoff on its laptop" : "No handoff") : null,
          behind("Context", callsSaid(calls), state.ctxOpen.has(panelKey), () => { if (!state.ctxOpen.delete(panelKey)) state.ctxOpen.set(panelKey, { agent: null }); }, null, () => ctxPanel(p.key, ss, sessions, runs, panelKey))),
        c?.commit ? (repo ? h("a", { href: `https://github.com/${repo}/commit/${c.commit}`, target: "_blank", rel: "noopener" }, `Closed at ${c.commit.slice(0, 7)}`, ui.icon("out")) : h("span", null, `Closed at ${c.commit.slice(0, 7)}`)) : null,
        rc ? h("a", { href: rc, target: "_blank", rel: "noopener" }, "Remote Control", ui.icon("out")) : null)));
}

/** Context per call inside a session card (notes 36-39): the whole session cumulative, or one agent's runs as one line. */
function ctxPanel(key, ss, sessions, runs, panelKey) {
  const pick = state.ctxOpen.get(panelKey).agent;
  const names = [...new Set(runs.map((r) => r.name))], cut = runs.filter((r) => r.line.known).map((r) => r.name);
  const set = (agent) => { state.ctxOpen.set(panelKey, { agent }); render(); };
  const prev = sessions.filter((x) => x.kind === ss.kind && x.started_at < ss.started_at).at(-1);
  const cum = (rs) => { let t = 0; return rs.map(callLine).flatMap(({ pts, k }) => pts.map((v) => (v === null ? null : (t += v * k)))); };
  let series, band = null, note;
  if (!pick) {
    series = [{ name: `${stepName(ss)}${ss.close ? "" : " so far"}`, pts: cum(runs), color: "var(--brand)", style: "solid", w: 2.5 },
      prev ? { name: stepName(prev), pts: cum(runsOf(key, prev)), color: "var(--muted)", style: "dash", w: 2 } : null].filter(Boolean);
    note = "Every call in the session, in order, across all its agents, with its context summed. A steeper line means each call carries more context.";
  } else {
    const mine = runs.filter((r) => r.name === pick);
    const line = roleLine(mine);
    const role = mine[0]?.role;
    // Earlier runs of that role on the feature: the middle half and median at each call, once three reach it.
    const earlier = sessions.filter((x) => x.started_at < ss.started_at).flatMap((x) => runsOf(key, x)).filter((r) => r.role === role && r.ctx?.length);
    const lines = earlier.map((r) => callLine(r).pts);
    band = [];
    for (let i = 0; ; i++) { const v = lines.map((pts) => pts[i] ?? undefined).filter((x) => x !== undefined); if (v.length < 3) break; band.push([quantile(v, 0.25), quantile(v, 0.5), quantile(v, 0.75)]); }
    const laps = [...new Set(mine.map((r) => r.laptop).filter(Boolean))];
    series = [{ name: `${pick}, ${stepName(ss)}`, tip: laps.length === 1 ? `${whoText({ name: pick, laptop: laps[0] }, key)}, ${stepName(ss)}` : null, pts: line.pts, resets: line.resets, color: "var(--brand)", style: "solid", w: 2.5 }];
    note = `${pick}'s runs in the session, one after another; a new worker starts again from a small context (dotted). ${band.length ? `The grey band is the middle half of ${earlier.length} earlier ${pick} runs on this feature at the same call.` : `No band: fewer than three earlier ${pick} runs on this feature.`}`;
  }
  const { svg, tip, wrap } = plotChart(series, band?.length ? band : null);
  const key2 = series.map((sr) => h("span", null, h("i", { class: sr.style === "solid" ? "" : sr.style, style: `--k:${sr.color}` }), `${sr.name} · ${callsSaid(sr.pts.length)}`));
  if (band?.length) key2.push(h("span", null, h("i", { class: "band", style: "--k:var(--idle)" }), "earlier runs, middle half and median"));
  wrap.append(svg, h("div", { class: "key" }, key2), tip);
  const rows = names.map((nm) => {
    const rs = runs.filter((r) => r.name === nm);
    const laps = [...new Set(rs.map((r) => r.laptop).filter(Boolean))];
    return { nm, laptop: laps.length === 1 ? laps[0] : null, model: rs.at(-1)?.model ?? "default", runs: rs.length, calls: rs.reduce((n, r) => n + r.calls, 0), peak: Math.max(0, ...rs.flatMap((r) => r.ctx ?? [])), tokens: rs.reduce((n, r) => n + r.tokens, 0) };
  });
  const top = Math.max(1, ...rows.map((x) => x.peak));
  return h("div", { class: "ctxp" },
    h("span", { class: "seg" }, h("button", { type: "button", "aria-pressed": String(!pick), onclick: () => set(null) }, "Whole session"), names.map((nm) => h("button", { type: "button", "aria-pressed": String(pick === nm), onclick: () => set(nm) }, nm))),
    wrap, h("p", { class: "note", style: "margin:0" }, note),
    !pick && cut.length ? h("p", { class: "note ud-approx", style: "margin:0" }, `The session's line is approximate while ${andList(cut)} ${cut.length === 1 ? "runs" : "run"}: ${cut.length === 1 ? "its" : "their"} laptop's supervisor reports only the last 400 calls.`) : null,
    h("div", { class: "table-wrap" }, h("table", { class: "stack ctx-agents" },
      h("thead", null, h("tr", null, h("th", null, "Agent"), h("th", null, "Model"), h("th", { class: "num" }, "Runs"), h("th", { class: "num" }, "Calls"), h("th", { class: "num" }, "Peak context"), h("th", null, ""), h("th", { class: "num" }, "Tokens"))),
      h("tbody", null, rows.map((x) => h("tr", { class: `pick${pick === x.nm ? " sel" : ""}`, tabindex: "0", onclick: () => set(x.nm), onkeydown: (e) => e.key === "Enter" && set(x.nm) },
          h("td", null, whoName({ name: x.nm, laptop: x.laptop }, true, key)), h("td", { "data-label": "Model" }, x.model), h("td", { class: "num", "data-label": "Runs" }, String(x.runs)), h("td", { class: "num", "data-label": "Calls" }, String(x.calls)),
          h("td", { class: "num", "data-label": "Peak" }, fmtTokens(x.peak)), h("td", { class: "bar" }, meterOf(x.peak, top)), h("td", { class: "num", "data-label": "Tokens" }, fmtTokens(x.tokens)))),
        h("tr", { class: "total" }, h("td", null, h("b", null, "Session")), h("td", { "data-label": "Model" }, ""), h("td", { class: "num", "data-label": "Runs" }, String(runs.length)),
          h("td", { class: "num", "data-label": "Calls" }, String(rows.reduce((n, x) => n + x.calls, 0))), h("td", { class: "num", "data-label": "Peak" }, fmtTokens(Math.max(0, ...rows.map((x) => x.peak)))), h("td", { class: "bar" }),
          h("td", { class: "num", "data-label": "Tokens" }, fmtTokens(totalTokens(ss.tokens) || rows.reduce((n, x) => n + x.tokens, 0))))))));
}

// ---------- History: the board's events for a feature, and its tasks' (BOB-14 #5; spec: Feature, History) ----------

/** How many changes show before Show the older. */
const HISTORY_FEW = 5;
const CRIT = /^(ac|dod) #(\d+) (state|evidence|text)$/;
const actorName = (a) => (a.kind === "owner" ? "Casper" : a.kind === "ci" ? "CI" : a.kind === "board" ? "the board" : shortName(a.who));
/** "Peach, PO"; a role that is only the agent's own name says nothing more. */
function actorWho(a) {
  const nm = actorName(a);
  if (a.kind !== "agent" || !a.role || a.role.toLowerCase() === nm.toLowerCase()) return nm;
  return `${nm}, ${a.role === "po" ? "PO" : a.role}`;
}

/** An event's changes in words, one line each (spec: History, What). */
function changeLines(e, mutedRef) {
  if (e.op === "import") return [];
  if (e.op === "create" || e.op === "capture") return [h("span", null, e.op === "capture" ? "captured" : "created")];
  if (e.op === "archive") return [h("span", null, "archived")];
  if (e.op === "restore") return [h("span", null, "restored")];
  if (e.op === "undo") return [h("span", null, `${actorName(e.actor)} took back ${e.actor.kind === "owner" ? "his" : "the"} change of ${mutedRef ? stamp(mutedRef.at) : `event ${e.undo_of}`}`)];
  const out = [];
  const evidence = new Map(e.changes.filter((c) => CRIT.exec(c.field)?.[3] === "evidence").map((c) => [c.field.replace(/evidence$/, "state"), c.new]));
  for (const c of e.changes) {
    const m = CRIT.exec(c.field);
    if (m) {
      const what = `${m[1] === "ac" ? "criterion" : "DoD"} ${m[2]}`;
      if (m[3] === "state") {
        const ev = evidence.get(c.field);
        out.push(h("span", null, `${what} ${c.new === "checked" ? "checked" : c.new === "open" ? "unchecked" : c.new}`, ev ? h("span", { class: "ev", tabindex: "0", onclick: (x) => x.currentTarget.classList.toggle("all") }, ev) : null));
      } else if (m[3] === "text") out.push(showChange(`${what} changed`, c));
      else if (!e.changes.some((d) => d.field === c.field.replace(/evidence$/, "state"))) out.push(h("span", null, `${what} evidence`, h("span", { class: "ev", tabindex: "0", onclick: (x) => x.currentTarget.classList.toggle("all") }, c.new ?? "–")));
      continue;
    }
    if (["title", "description", "notes", "plan", "casper_words"].includes(c.field)) out.push(showChange(`${c.field.replace("_", " ")} changed`, c));
    else if (c.field === "label") out.push(h("span", null, c.new ? `label ${c.new} added` : `label ${c.old} removed`));
    else if (c.field === "dep") out.push(h("span", null, c.new ? `depends on ${c.new}` : `no longer depends on ${c.old}`));
    else if (c.field === "ord") out.push(h("span", null, "moved in the order"));
    else if (c.field === "open_since") out.push(h("span", null, c.new ? "opened: a session is on it" : "no longer open"));
    else out.push(h("span", null, `${c.field.replace("_", " ")} ${c.old ?? "none"} → ${c.new ?? "none"}`));
  }
  return out.length ? out : [h("span", { class: "muted" }, e.op.replace("_", " "))];
}
/** "title changed", with Show opening old and new, old struck through. */
function showChange(label, c) {
  const d = h("details", { class: "chg" }, ui.summary(label, " ", h("span", { class: "show" }, "Show")),
    h("del", { class: "muted" }, c.old ?? "–"), h("div", { class: "new" }, c.new ?? "–"));
  return d;
}

function historySection(p, f, fd) {
  const all = fd.history;
  if (!all.length) return null;
  const id = `${p.key}/${f.ref}`, older = `history:${id}`, withTasks = state.hist.get(id) ?? false;
  const pick = (tasks) => () => { state.hist.set(id, tasks); render(); };
  const own = all.filter((e) => e.record.table !== "items" || e.record.ref === fd.item.ref);
  const lines = [...(withTasks ? all : own)].reverse(), shown = state.open.has(older) ? lines : lines.slice(0, HISTORY_FEW);
  const bySeq = new Map(all.map((e) => [e.seq, e]));
  const undone = new Set(all.filter((e) => e.op === "undo" && e.undo_of).map((e) => e.undo_of));
  // With its tasks, the task id gets its own column, as wide as the longest, empty on the feature's own lines (as built 5).
  const idw = Math.max(0, ...all.filter((e) => e.record.table === "items" && e.record.ref !== fd.item.ref).map((e) => e.record.ref.length));
  const toTask = (ref) => (ev) => { ev.preventDefault(); state.folds.set(`done-tasks:${id}`, true); render(); $(`task-${ref}`)?.scrollIntoView({ block: "center" }); };
  const toStep = (ss) => (ev) => { ev.preventDefault(); goStep(stepId(ss)); };
  const here = featureHref(p.key, f.ref), side = (tasks, words, n) => h("button", { type: "button", "aria-pressed": String(withTasks === tasks), "data-fk": `hist/${tasks}`, onclick: pick(tasks) }, words, " ", h("span", { class: "count" }, n));
  return ui.section("History", { cls: "hist" },
    h("span", { class: "seg", role: "group", "aria-label": "Which changes" }, side(false, "This feature", own.length), side(true, "With its tasks", all.length)),
    h("div", { class: "card" }, h("ol", { class: `events${withTasks ? " with-tasks" : ""}`, style: withTasks ? `--idw:${idw}ch` : null }, shown.map((e) => {
      if (e.op === "import") {
        const src = /^imported from (.+?) \(/.exec(e.reason ?? "")?.[1] ?? "";
        const sha = /\bat \S+ ([0-9a-f]{7,40})\b/.exec(src)?.[1];
        return h("li", { class: "ev-import muted" }, /^Backlog\.md/.test(src) || !src
          ? `Came over from Backlog.md in the import, ${day(e.at)} ${new Date(e.at).getFullYear()}. Its history before that is in git${sha ? ` (${sha})` : ""}.`
          : `Came over in the import from ${src}, ${day(e.at)} ${new Date(e.at).getFullYear()}.`);
      }
      const ss = e.actor.session;
      const task = e.record.table === "items" && e.record.ref !== fd.item.ref ? e.record.ref : null;
      return h("li", { class: undone.has(e.seq) ? "undone" : null, dataset: { seq: e.seq } },
        h("div", { class: "ev-h" },
          withTasks ? h("span", { class: "ev-task" }, task ? h("a", { class: "id", href: here, onclick: toTask(task) }, task) : null) : null,
          h("span", { class: "ev-at", title: new Date(e.at).toString() }, stamp(e.at)),
          h("span", { class: "ev-who" }, actorWho(e.actor), ss ? [" · ", ss.feature === fd.item.ref ? h("a", { href: here, onclick: toStep(ss) }, stepName(ss)) : `${ss.feature} ${stepName(ss)}`] : null)),
        h("div", { class: "ev-what" }, changeLines(e, e.undo_of ? bySeq.get(e.undo_of) : null)),
        e.reason ? h("div", { class: "ev-why muted" }, `“${e.reason}”`) : null);
    })),
    lines.length > shown.length ? h("button", { type: "button", class: "more-t more-btn", "data-fk": older, onclick: () => toggle(older) }, `Show the ${lines.length - shown.length} older`, ui.icon("down")) : null));
}

/** A <details> that stays open or closed across re-renders. */
function details(key, attrs, ...children) {
  const d = h("details", { ...attrs, open: state.open.has(key) || null }, ...children);
  d.addEventListener("toggle", () => { d.open ? state.open.add(key) : state.open.delete(key); saveFolds(); });
  return d;
}

// ---------- The board service: the roadmap and Casper's gates ----------

/**
 * The service's projects (ADR 0001), read over the owner's socket. Casper's gates (board-writes 4, 5; design/BOB-1/spec.md) are his
 * own writes: each saves at once, with Undo in its toast.
 */
/** `projects`: the service's, null until read; `error`: why the last read of them failed. */
const svc = { projects: null, error: null, roadmaps: new Map(), loading: new Set(), again: new Set() };
/** Board operations sent and not yet answered, by rid; a write keeps its frame, to resend under its key. */
const sentOps = new Map();

function boardOp(op, write = false) {
  if (!ws || ws.readyState !== WebSocket.OPEN) return Promise.reject(new Error("Not connected; try again in a moment."));
  const id = String(++rid);
  // A write carries a key, made once per write, so the board takes it once (ADR 0001 §12).
  const frame = JSON.stringify({ t: "board_op", rid: id, op, ...(write ? { key: crypto.randomUUID() } : {}) });
  ws.send(frame);
  return new Promise((resolve, reject) => sentOps.set(id, { resolve, reject, frame: write ? frame : null }));
}

async function listAll(op, field) {
  const out = [];
  let cursor = null;
  do {
    const r = await boardOp(cursor ? { ...op, cursor } : op);
    out.push(...(r[field] ?? []));
    cursor = r.cursor;
  } while (cursor);
  return out;
}

async function loadProjects() {
  try {
    svc.projects = (await boardOp({ op: "projects" })).projects;
    svc.error = null;
    followOldLink();
  } catch (err) {
    // Every view lists by it: a failed read keeps the last list, never an empty one (ADR 0012 §2).
    svc.error = err.message;
  }
  roadmapsChanged();
  for (const key of backlogs.keys()) loadBacklog(key);
  if (rules.rows || rules.error) loadRules();
  // What waits on Casper counts on the tab, on every view (waiting-on-casper 3).
  // A failed list doesn't hold back the overview and the waits, which are read on their own (BOB-176 m2).
  if (svc.projects?.length || ov.rows || svc.error) loadOverview();
  // So does usage, and today's open detail, read again where it shows: the page may have been cut off.
  usageDayChanged();
  readsChanged();
  // The Status tab's dot and the Overview's line read from the start, on every view.
  scheduleRender();
}

/** Whether the page that shows draws a project's roadmap. */
function roadmapShown(key) {
  const v = screen();
  return ["progress", "roadmap", "features"].includes(v) ? pages.shows(key) : v === "feature" && featureRoute()?.p.key === key;
}
/** A project's releases and features, read once and kept: again when a page that draws them shows and they have changed since. */
function roadmapOf(key) {
  const d = svc.roadmaps.get(key);
  // Only the Roadmap draws the counts in no release and the current release: the overview they are in is a long read (Toad, review D minor 2).
  if (!svc.loading.has(key) && (!d || d.stale || (screen() === "roadmap" && !d.counted))) loadRoadmap(key);
  return d;
}
/** The board changed (one project's, or any after a reconnect): what shows is read again now, the rest when it next shows. */
function roadmapsChanged(project = null) {
  // A read in flight, a project's first among them, answers with what was before the change: it reads again once done (Toad, review E minor 1).
  const keys = new Set([...svc.roadmaps.keys(), ...[...svc.loading].filter((k) => !k.startsWith("triage:"))]);
  for (const key of keys) {
    if (project !== null && key !== project) continue;
    if (svc.loading.has(key)) svc.again.add(key);
    else if (roadmapShown(key)) loadRoadmap(key);
    else svc.roadmaps.get(key).stale = true;
  }
}
async function loadRoadmap(key) {
  // A change while it reads: read again once it is done.
  if (svc.loading.has(key)) return void svc.again.add(key);
  svc.loading.add(key);
  const counted = screen() === "roadmap";
  try {
    const [releases, features, o] = await Promise.all([listAll({ op: "list", project: key, of: "releases" }, "releases"), listAll({ op: "list", project: key, of: "features" }, "items"), counted ? boardOp({ op: "overview", project: key }) : null]);
    const row = o?.projects[0];
    // Backlog items in no release: a broker before BOB-3 doesn't count them, and the line is left out (spec: Roadmap).
    svc.roadmaps.set(key, { releases, features, none: row?.no_release ?? null, current: row?.release?.ref ?? null, counted, stale: false, error: null, at: brokerNow() });
  } catch (err) {
    svc.roadmaps.set(key, { ...(svc.roadmaps.get(key) ?? { releases: [], features: [] }), counted, stale: false, error: err.message });
  } finally {
    svc.loading.delete(key);
  }
  if (["feature", "project"].includes(viewName())) scheduleRender();
  if (svc.again.delete(key)) await loadRoadmap(key);
}

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const meterOf = (done, total, cls = "ok") => h("div", { class: "meter", role: "img", "aria-label": `${done} of ${total}` }, h("i", { class: cls, style: `width:${total ? (done / total) * 100 : 0}%` }));
/** "1 to 19, 21 to 22" */
function ranges(ns) {
  const out = [];
  let a = null, b = null;
  for (const n of ns) {
    if (a !== null && n === b + 1) b = n;
    else { if (a !== null) out.push(a === b ? `${a}` : `${a} to ${b}`); a = b = n; }
  }
  if (a !== null) out.push(a === b ? `${a}` : `${a} to ${b}`);
  return out.join(", ");
}
/** Read once and failed since: what shows is from then, `data.at` by the broker's clock. */
const readAgain = (data, retry) => ui.failed("The board couldn't be read again", `What is shown is from ${stClock(new Date(data.at).toISOString())}. ${data.error}`, { retry });
/** A roadmap's read failed: what shows is what it last said, if anything, and Retry. */
const roadmapDown = (key, data) => (!data.error ? null : data.features.length || data.releases.length ? readAgain(data, () => { loadRoadmap(key); render(); }) : boardDown(data.error, () => { loadRoadmap(key); render(); }));
/** Nothing read yet but an error: no counts and no empty box, which would say the board has none (Daisy, review E minor 18). */
const nothingRead = (data) => data.error && !data.releases.length && !data.features.length;
/** open: a session is on it (the board's open feature) and it isn't Done (notes 15). */
const featureState = (f) => (f.status === "Done" ? "done" : f.open_since ? "open" : f.status.toLowerCase());
const cap = (text) => text[0].toUpperCase() + text.slice(1);
const poOf = (p) => (p?.po ? shortName(p.po) : "the project's PO");

/** What opens and folds again, over a redraw and by its key. */
const toggle = (id) => { if (!state.open.delete(id)) state.open.add(id); saveFolds(); render(); };
/** Into a tab's gates, and out of them again. */
const gatesButton = (key, tab, edit) => h("button", { type: "button", class: `gates-btn${edit ? " primary" : ""}`, "data-fk": "gates", onclick: () => (location.hash = tabHref(key, tab, !edit)) }, edit ? "Done" : [ui.icon("pencil"), "Edit your gates"]);
/** A tab while his gates are open, one part: what they are stays under the header while its rest scrolls. */
const gated = (key, tab, words, ...parts) => [h("div", { class: "gated" }, ui.banner("gates", "Your gates", [words], { act: gatesButton(key, tab, true) }), ...parts)];

/** A project's Roadmap tab; with `edit`, Casper's gates. */
function viewRoadmap(p, edit) {
  const key = p.key;
  const data = roadmapOf(key);
  const rels = data?.releases ?? [];
  if (!data) return [ui.reading(undefined, "page", 6)];
  if (nothingRead(data)) return [roadmapDown(key, data)];
  const out = [];
  if (!edit && (rels.length || data.features.length)) {
    out.push(h("div", { class: "bar-row" }, h("span", { class: "muted" }, `${plural(rels.length, "release")} · ${plural(data.features.length, "feature")}`), gatesButton(key, "roadmap", false)));
  }
  if (data.error) out.push(roadmapDown(key, data));
  if (!rels.length) out.push(ui.empty(`${p.name} has no releases yet.`, "Its PO makes the first one.", { ic: "flag" }));
  rels.forEach((r, i) => out.push(releaseSection(key, data, r, i, edit)));
  const none = data.features.filter((f) => f.release === null);
  if (none.length || data.none?.items) out.push(releaseSection(key, data, null, null, edit));
  out.push(h("p", { class: "note" }, `Order inside a release is ${poOf(p)}'s; the order of releases is yours and ${poOf(p)}'s. A number in italics: the board has no order for it, so it follows the ordered ones by id. Where it stands: a feature not done says how many of its own criteria and tasks are left; a done one says when it was done. The feature's page lists any criteria it closed without.`));
  return edit ? gated(key, "roadmap", `Move a feature to another release, change the order of releases, close or reopen one. It saves as you go, as yours. Each can be undone but a reopen: close it again. Anything else is a request to ${poOf(p)}.`, ...out) : out;
}

// ---------- Features: a project's features from the board, by state or by words (BOB-121 spec 2.7) ----------

const FEATURE_RANK = { "In Progress": 1, "In Review": 1, Ready: 2, Draft: 3, Done: 4 };
const FEATURE_FILTERS = [["all", "All", () => true], ["open", "Open now", (f) => featureState(f) === "open"], ["ready", "Ready", (f) => f.status === "Ready"], ["draft", "Draft", (f) => f.status === "Draft"], ["done", "Done", (f) => f.status === "Done"]];
/** Every word of `text` is in the feature's id or title. */
const featureHas = (f, text) => text.toLowerCase().split(/\s+/).every((w) => `${f.ref} ${f.title}`.toLowerCase().includes(w));
/** Open first, then Ready, Draft and Done, the oldest done first; else in the Roadmap's order. */
function featuresInOrder(data) {
  const rank = (f) => (featureState(f) === "open" ? 0 : FEATURE_RANK[f.status] ?? 3);
  const rel = (f) => { const i = data.releases.findIndex((r) => r.ref === f.release); return i < 0 ? data.releases.length : i; };
  return [...data.features].sort((a, b) => rank(a) - rank(b) || (a.status === "Done" ? (a.done_at ?? "~").localeCompare(b.done_at ?? "~") : 0) || rel(a) - rel(b));
}
/** One feature, as on Progress, with its release and what of it waits on him. */
function featureLi(key, data, f) {
  const asks = (ov.waits ?? []).filter((w) => w.project === key && (w.feature === f.ref || w.holds.items.includes(f.ref))).map((w) => w.ref);
  return pages.featureRow(key, f, { asks, release: data.releases.find((x) => x.ref === f.release) ?? null });
}

/** A project's Features tab. */
function viewFeatures(p) {
  const { key, name } = p;
  if (!ov.waits && !ov.loading && !ov.error) loadOverview();
  const data = roadmapOf(key), fx = state.features, words = fx.text.trim();
  const find = h("input", { type: "search", class: "find", id: "find", placeholder: "Find a feature: id or words", "aria-label": "Find a feature: id or words", value: fx.text, autocomplete: "off",
    oninput: (e) => { fx.text = e.target.value; render(); } });
  const bar = h("div", { class: "bar-row find-row" }, h("span", { class: "find-f" }, ui.icon("search"), find));
  const list = (...kids) => [bar, h("div", { id: "features-list" }, ...kids)];
  if (!data) return list(ui.reading(undefined, "page", 6));
  const down = roadmapDown(key, data);
  if (data.error && !data.features.length) return list(down);
  const found = featuresInOrder(data).filter((f) => !words || featureHas(f, words));
  const [, label, match] = FEATURE_FILTERS.find(([k]) => k === fx.filter) ?? FEATURE_FILTERS[0];
  const fs = found.filter(match), kind = fx.filter === "all" ? "" : `${label === "Open now" ? "open" : label.toLowerCase()} `;
  const all = fx.filter === "all" && !words ? null : button("Show all", "more-t", () => { Object.assign(fx, { filter: "all", text: "" }); render(); });
  return list(
    h("div", { class: "bar-row which" }, h("span", { class: "seg filters", role: "group", "aria-label": "Which features" }, FEATURE_FILTERS.map(([k, l, m]) =>
      h("button", { type: "button", "aria-pressed": String(fx.filter === k), "data-fk": `features/${k}`, onclick: () => { fx.filter = k; render(); } }, l, " ", h("span", { class: "count" }, String(found.filter(m).length)))))), down,
    fs.length ? h("ul", { class: "flist big card" }, fs.map((f) => featureLi(key, data, f)))
      : ui.empty(words ? `No ${kind}feature of ${name}'s matches “${words}”.` : `${name} has no ${kind}feature${fx.filter === "all" ? " yet" : ""}.`, data.features.length || kind || words ? null : `${cap(poOf(p))} writes the first one.`, { act: all, ic: "search" }),
    h("p", { class: "note" }, `Every feature on ${name}'s board, archived ones left out. The `, h("a", { href: tabHref(key, "roadmap") }, "Roadmap"), " shows them by release, in order."));
}

/** Its state, one chip: closed and when; all done, which waits for his close; the board's current one; else the board's own word. */
function releaseChip(data, r, done) {
  if (r.status === "closed") return ui.standing("release", "closed", r.closed_at ? `closed ${dayOf(r.closed_at)}` : "closed");
  if (done) return ui.standing("release", "all done", "waits for your close");
  // A planned one hasn't started.
  return r.ref === data.current && r.status === "open" ? ui.tag("current") : ui.standing("release", r.status);
}
/** A fold's line in a release: `kids` say what it holds; `ul`, the list it opens. */
const releaseFold = (id, open, ul, ...kids) => h("div", { class: "fold" }, h("button", { type: "button", "aria-expanded": String(open), "aria-controls": ul, "data-fk": id, onclick: () => toggle(id) }, ui.mark("done", "s"), h("span", null, ...kids), ui.icon("down")));

/** One release, a card: its name and state, his gates, its goal, how far it is, then its features in their order; `r` null is "Not in a release". */
function releaseSection(key, data, r, i, edit) {
  const fs = data.features.filter((f) => f.release === (r?.ref ?? null)), ref = r?.ref ?? "none";
  const done = fs.filter((f) => f.status === "Done").length, allDone = fs.length > 0 && done === fs.length;
  const closed = r?.status === "closed", rels = data.releases, ul = `rel-${ref}-features`;
  // A closed release stays on the roadmap, folded (notes 21); more than three done features fold into one row (notes 10).
  const id = closed ? `rel:${key}:${ref}` : `done:${key}:${r?.ref ?? "-"}`, open = state.open.has(id), shut = closed && !open, folds = !closed && done > 3;
  const fold = closed && fs.length ? releaseFold(id, open, ul, h("b", null, fs.length), ` ${fs.length === 1 ? "feature" : "features"}`)
    : folds ? releaseFold(id, open, ul, h("b", null, done), " done", allDone ? null : `, numbers ${ranges(fs.flatMap((f, j) => (f.status === "Done" ? [j + 1] : [])))}`) : null;
  const rows = shut ? [] : fs.flatMap((f, j) => (folds && !open && f.status === "Done" ? [] : [roadmapRow(key, data, r, f, j + 1, edit)]));
  const move = (d, name, word) => h("button", { type: "button", class: "ord-btn", disabled: (d < 0 ? i === 0 : i === rels.length - 1) || null, "aria-label": `Move ${r.title} ${word.toLowerCase()}`, "data-fk": `${name}/${ref}`, onclick: () => moveRelease(key, rels, i, d) }, ui.icon(name), h("span", { class: "vh" }, word));
  // All done and not closed: his close is all it waits for, so it is at hand without the gates (spec 2.6).
  const gate = edit && r ? h("div", { class: "gate" }, h("span", { class: "ords" }, move(-1, "up", "Earlier"), move(1, "down", "Later")),
    closed ? button("Reopen", "", () => reopenRelease(key, r)) : button("Close release", "danger", () => closeRelease(key, data, r)))
    : r && !closed && allDone ? h("div", { class: "gate" }, button(`Close ${ref}`, "primary", () => closeRelease(key, data, r))) : null;
  const goal = r?.goal && !shut ? `goal:${key}:${ref}` : null, whole = goal && state.open.has(goal), b = r ? r.backlog : data.none;
  return h("section", { class: "release card", id: `rel-${ref}`, dataset: { s: closed ? "closed" : null } },
    h("div", { class: "rel-h" },
      h("div", { class: "rel-t" }, h("b", null, r ? releaseTitle(r) : "Not in a release"), r ? releaseChip(data, r, allDone) : null),
      goal ? h("p", { class: `rel-goal${whole ? "" : " cut"}`, id: `goal-${ref}` }, r.goal) : null,
      // Shown once it is known to be cut (measureAsks).
      goal ? h("button", { type: "button", class: "more-t goal-more", hidden: !whole || null, "aria-expanded": String(!!whole), "aria-controls": `goal-${ref}`, "data-fk": goal, onclick: () => toggle(goal) }, whole ? "Less" : "More") : null,
      h("div", { class: "rel-n" }, r ? releaseCount(r) : fs.length ? h("span", { class: "muted" }, plural(fs.length, "feature")) : null,
        r && !closed && fs.length ? h("span", { class: "rel-b", "aria-hidden": "true" }, fs.map((f) => h("i", { dataset: f.status === "Done" ? { t: "done" } : f.open_since ? { t: "work" } : {} }))) : null,
        b?.items ? countsLine(key, b, ref) : null),
      gate),
    fold,
    fs.length ? h("ul", { class: `flist rm${r ? "" : " loose"}`, id: ul }, rows) : closed ? null : ui.empty(r ? "No features in this release yet." : "No features out of a release.", null, { at: "card", ic: "flag" }));
}
/** "R2 Edit and audit", its ref in the ref's colour, as `releaseName`. */
const releaseTitle = (r) => [h("span", { class: "rel-r" }, r.ref), releaseName(r).slice(r.ref.length)];

/** A release's items in triage, the bugs among them and the oldest; it opens the triage list on that release (roadmap-view 7). No bug isn't written. */
const countsLine = (key, c, filter) => h("span", { class: "counts-line" },
  h("a", { href: tabHref(key, "triage"), onclick: () => (state.triage = { filter, all: false }) }, `${plural(c.items, "item")} in triage`, c.bugs ? `, ${plural(c.bugs, "bug")}` : null, c.oldest ? [", the oldest ", age(c.oldest)] : null));

/** How far a release is: a closed one never reads "0 of 0" (Daisy, spec at 249115d). Of a closed one all done its fold says it too. */
function releaseCount(r) {
  const { done, total } = r.features;
  if (!total) return h("span", { class: "muted" }, "No features");
  if (r.status === "closed" && done === total) return h("span", { class: "muted vh" }, `${plural(total, "feature")}, all done`);
  return h("span", { class: "muted" }, h("b", null, done), " of ", h("b", null, total), h("span", { class: "vh" }, total === 1 ? " feature" : " features"), " done");
}

/** A feature on the Roadmap: its number in front; with `edit`, the release it is in is a list. */
function roadmapRow(key, data, r, f, n, edit) {
  const ord = h("span", { class: `ord${f.ord === null || !r ? " unset" : ""}`, title: f.ord === null || !r ? "No order on the board: after the ordered ones, by id" : `Order ${n}` }, r ? n : "·");
  // A closed release drops out of the move selects (notes 21), except as where a feature in it is now.
  const options = [...data.releases.filter((x) => x.status !== "closed" || x.ref === r?.ref).map((x) => [x.ref, releaseName(x)]), ["", "No release"]];
  return pages.featureRow(key, f, { ord, pick: edit ? h("select", { class: "move", "aria-label": `Release of ${f.ref}`, "data-fk": `move/${f.ref}`, onchange: (e) => moveFeature(key, data, f, e.target.value || null, e.target) },
    options.map(([v, label]) => h("option", { value: v, selected: v === (r?.ref ?? "") || null }, label))) : null });
}

// ---------- Casper's gates: each saves at once, Undo in the toast ----------

/** Sends a gate, then refreshes the project; a refusal says why, in red. */
async function gate(key, op, said, undoOp) {
  try {
    const res = await boardOp(op, true);
    // seq 0: the board wrote nothing (a stale view, a repeat), so there is nothing to undo.
    toast(said, true, res.seq === 0 || !undoOp ? null : () => undoGate(key, typeof undoOp === "function" ? undoOp(res) : undoOp));
  } catch (err) {
    toast(err.message, false);
  }
  await loadRoadmap(key);
}

async function undoGate(key, op) {
  try {
    await boardOp(op, true);
    toast("Undone.");
  } catch (err) {
    toast(err.message, false);
  }
  await loadRoadmap(key);
}

function moveFeature(key, data, f, to, select) {
  if (select) select.disabled = true;
  const dest = data.releases.find((x) => x.ref === to);
  const po = poOf(svc.projects.find((x) => x.key === key));
  // A moved feature goes last in its new release; the PO orders it (notes 19).
  gate(key, { op: "set_release", project: key, ref: f.ref, release: to }, `Moved ${f.ref} to ${dest ? `“${dest.title}”` : "no release"}, last in its order (${po} orders it). Recorded as yours.`,
    (res) => ({ op: "undo", project: key, seq: res.seq }));
}

/** Its Undo is the order before, sent again: an order of releases isn't the board's `undo`. */
function moveRelease(key, rels, i, d) {
  const before = rels.map((x) => x.ref);
  const after = [...before];
  const j = i + d;
  [after[i], after[j]] = [after[j], after[i]];
  gate(key, { op: "order_releases", project: key, refs: after }, `${rels[i].title} is now release ${j + 1}.`, { op: "order_releases", project: key, refs: before });
}

/** A reopen has no Undo: closing it again is the way back (Daisy, BOB-189). */
function reopenRelease(key, r) {
  gate(key, { op: "reopen_release", project: key, ref: r.ref }, `Reopened ${r.title}.`, null);
}

/** Closing names each feature not Done and where it goes (board-writes 5): by default the next open release (notes 20). */
function closeRelease(key, data, r) {
  const open = data.features.filter((f) => f.release === r.ref && f.status !== "Done");
  const others = data.releases.filter((x) => x.ref !== r.ref && x.status !== "closed");
  const i = data.releases.indexOf(r);
  const next = data.releases.slice(i + 1).find((x) => x.status !== "closed") ?? null;
  const dlg = $("confirm");
  const finish = () => {
    const moves = open.map((f) => ({ feature: f.ref, to: dlg.querySelector(`select[data-ref="${f.ref}"]`).value || null }));
    dlg.close();
    gate(key, { op: "close_release", project: key, ref: r.ref, moves }, `Closed ${r.title}${open.length ? `; ${plural(open.length, "open feature")} moved` : ""}.`, (res) => ({ op: "undo", project: key, seq: res.seq }));
  };
  dlg.replaceChildren(h("form", { method: "dialog", onsubmit: (e) => { e.preventDefault(); finish(); } },
    ui.heading(`Close ${r.title}?`, { id: "confirm-h" }),
    open.length
      ? [h("p", null, `${plural(open.length, "feature")} in it ${open.length === 1 ? "isn't" : "aren't"} done. Each goes where you pick:`),
         h("ul", { class: "dest" }, open.map((f) => h("li", null,
           h("span", null, h("span", { class: "id" }, f.ref), f.title, " ", ui.stands(pages.featureState(key, f), "s")),
           h("select", { "data-ref": f.ref, "aria-label": `Where ${f.ref} goes` },
             others.map((x) => h("option", { value: x.ref, selected: x === next || null }, `To ${x.title}`)),
             h("option", { value: "", selected: next === null || null }, "Out of any release")))))]
      : h("p", null, `${r.features.total ? "Every feature in it is done." : "It has no features."} Closing it records that ${r.title} is finished; it stays on the roadmap, folded, and takes no features.`),
    h("div", { class: "foot" }, button("Cancel", "", () => dlg.close()), h("button", { type: "submit", class: "primary" }, `Close ${r.ref}`))));
  if (typeof dlg.showModal === "function") dlg.showModal();
  else dlg.setAttribute("open", "");
}

// ---------- Overview: what needs Casper, who is working on what, where each project stands (spec: Overview; notes 31-34) ----------

/** The service's overview rows and what waits on Casper, null until read; `at`: when they last were (this device's clock). Refetched on board_changed. */
const ov = { rows: null, waits: null, answered: [], error: null, at: null, loading: false, again: false };
/** Ids no longer waiting leave what is open; a permission's only once a laptop has reported, so a reload keeps it. */
function pruneWhole() {
  const live = new Set([...(ov.waits ?? []).map(waitId), ...pendingAll().map(permId)]);
  const reported = state.laptops.size > 0;
  const before = state.whole.size;
  for (const id of state.whole) {
    const of = id.replace(/^ctx:/, "");
    if (!live.has(of) && (reported || !of.startsWith("perm/"))) state.whole.delete(id);
  }
  if (state.whole.size !== before) saveWhole();
}
/** Casper's day starts at his midnight, which only the dashboard knows: "Answered today" counts from it. */
const midnight = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.toISOString(); };

/** From when the answers are read: his midnight, and a day back, as one by voice can be undone for up to a day (ADR 0023 §4). */
const answeredSince = () => [midnight(), new Date(brokerNow() - 24 * 3600_000).toISOString()].sort()[0];

async function loadOverview() {
  if (ov.loading) return void (ov.again = true);
  ov.loading = true;
  try {
    const [o, w] = await Promise.all([boardOp({ op: "overview" }), boardOp({ op: "waits", since: answeredSince() })]);
    Object.assign(ov, { rows: o.projects, waits: w.waits, answered: w.answered ?? [], error: null, at: Date.now() });
    pruneWhole();
    noteEditedUnderForm();
    void closeWithdrawnForm();
  } catch (err) {
    // What was read before stays; with nothing read yet it stays unread, never "none".
    ov.error = err.message;
  } finally {
    ov.loading = false;
  }
  // The tab's count shows on every view.
  scheduleRender();
  if (ov.again) {
    ov.again = false;
    await loadOverview();
  }
}

/** A worker's session as its spawn declared it ("BOB-3 build A"): the feature, then the rest as its label. */
function sessionOf(w) {
  if (!w.session) return null;
  const [feature, ...rest] = w.session.split(" ");
  return { feature, label: rest.join(" ") };
}
/** A declared session's step name ("build A", "Fixes"), from "<feature> <kind> <label>" (spec, BOB-3 gap 5). */
function declaredStep(w) {
  const ss = sessionOf(w);
  if (!ss) return null;
  const [kind, ...label] = ss.label.split(" ");
  return label.length ? stepName({ kind, label: label.join(" ") }) : ss.label;
}
/** The agents on a feature now, from their declared sessions; nothing is guessed from a brief (roadmap-view 5). */
const onFeature = (key, ref) => running().filter((w) => w.project === key && sessionOf(w)?.feature === ref);
/**
 * How far this device's clock runs ahead of the broker's: a report's `at` is the broker's, and a phone
 * set a few minutes off would otherwise call every laptop stale (Toad, BOB-26 minor 6). Taken from the
 * dashboard reply's `now`, then from each live report, which the broker stamps as it sends.
 */
let skew = 0;
const brokerNow = () => Date.now() - skew;
const FRESH_MS = 3 * 60_000;
/** The page itself is cut off (BOB-390): no socket, or no read of who runs for three minutes, as after a phone's sleep. What shows is from `state.refreshed`; no laptop is to blame, and nothing is "now". */
const cutOff = () => $("conn").dataset.state !== "live" || Date.now() - (state.refreshed ?? 0) > FRESH_MS;
/** The time, by the broker's clock, that what the laptops said is true at: now, or while cut off when the page last heard. */
const heardAt = () => (cutOff() && state.refreshed !== null ? state.refreshed - skew : brokerNow());
/** That time as the page says it, "04:22"; "Thu 04:22" from another day. */
const heardWhen = () => stClock(new Date(heardAt()).toISOString());
/** The one banner of a screen whose parts don't say it themselves; none before anything was read, when each part says so. */
const cutBanner = () => (cutOff() && state.refreshed !== null ? ui.banner("cut", "BobNet can’t be reached.", [`This is from ${heardWhen()}.`]) : null);
/** A laptop whose supervisor hasn't reported for three heartbeats (60 s each): it is down or cut off, so its last report is history. While the page is cut off, whether it was so when the page last heard. */
const staleReport = (l) => heardAt() - Date.parse(l.at) > FRESH_MS;
/** A request lives a day wherever it is shown: the supervisor's ORPHAN_TTL_MS, applied here too for an older supervisor or a stale report (ADR 0012 §1). */
const REQUEST_MAX_AGE_MS = 24 * 3600_000;
/**
 * The worker of an orphaned request: one of Casper's own, asked before its laptop's supervisor last started, its
 * worker stopped by that restart and its role not run again since, on any laptop. Answering it starts the worker
 * again (BOB-176 c14). A quiet laptop's last report counts only if it was made after the worker ended: one from before
 * can't show its replacement (c16). Null for any other request.
 */
function orphanOf(l, p) {
  if (p.tier !== "human" || Date.parse(p.created_at) >= Date.parse(l.snapshot.supervisor.started_at)) return null;
  const w = l.snapshot.workers.find((y) => y.id === p.worker_id);
  if (w?.state !== "failed" || !w.ended_at) return null;
  const tells = (name) => {
    const r = state.laptops.get(name);
    return !staleReport(r) || Date.parse(r.at) > Date.parse(w.ended_at);
  };
  const again = workers().some((y) => y.id !== w.id && tells(y.laptop) && y.project === w.project && y.role === w.role
    && (y.state === "queued" || ACTIVE.includes(y.state) || (y.started_at && Date.parse(y.started_at) > Date.parse(w.ended_at))));
  return again ? null : w;
}
/**
 * Whether a request's worker can still take its answer: it runs, or it is an orphan. Listed and not active, it stopped.
 * Absent from the report's 100 it is unknown: its request stays, unless it is from before the supervisor's start (Toad, review C minor 1).
 */
function answerable(l, p) {
  const w = l.snapshot.workers.find((y) => y.id === p.worker_id);
  if (!w) return Date.parse(p.created_at) >= Date.parse(l.snapshot.supervisor.started_at);
  return ACTIVE.includes(w.state) || !!orphanOf(l, p);
}
/** Requests decided from this page, by id, whose laptop's report still has them: they left when the supervisor took the answer. */
const decidedHere = new Set();
/** Once a report drops one, it is the report's again. */
function pruneDecidedHere() {
  if (!decidedHere.size) return;
  const listed = new Set([...state.laptops.values()].flatMap((l) => l.snapshot.pending.map((p) => permId({ ...p, laptop: l.laptop }))));
  for (const id of decidedHere) if (!listed.has(id)) decidedHere.delete(id);
}
/** A laptop's pending rows under a day old, by the broker's clock, not just decided here, that an answer still reaches (spec 2.2). */
const livePending = (l) => l.snapshot.pending.filter((p) => brokerNow() - Date.parse(p.created_at) <= REQUEST_MAX_AGE_MS
  && !decidedHere.has(permId({ ...p, laptop: l.laptop })) && answerable(l, p));
/** Requests a live supervisor can still act on: a stale laptop's last list is never offered (BOB-26). `orphan`: the worker its answer starts again. */
const pendingAll = () => [...state.laptops.values()].filter((l) => !staleReport(l)).flatMap((l) => livePending(l).map((p) => ({ ...p, laptop: l.laptop, orphan: orphanOf(l, p) })));
/** The service's projects, or while its list can't be read the overview's, which are the same. */
const knownProjects = () => svc.projects ?? ov.rows?.map((r) => r.project) ?? [];
const projectName = (key) => knownProjects().find((p) => p.key === key)?.name ?? key;
/** The laptops a project runs on: its supervisor's board, and its agents'. */
const laptopsOf = (key) => [...new Set([...projects().filter((e) => e.board.project === key).map((e) => e.laptop), ...workers().filter((w) => w.project === key).map((w) => w.laptop)])];

/**
 * A worker's laptop after its name, "Luigi@ubu1" (BOB-44; design/BOB-44/laptop-mark.md): only once its project has run on
 * more than one laptop, and always while its laptop has gone quiet. `key`: its project, for a board run that names none.
 */
function lapMark(w, key = w.project) {
  if (!w?.laptop) return null;
  const l = state.laptops.get(w.laptop);
  if (l && staleReport(l)) {
    const quiet = lengthOf(heardAt() - Date.parse(l.at));
    return [h("span", { class: "lap stale", title: `Runs on ${w.laptop}; no report for ${quiet}` }, `@${w.laptop}`), h("span", { class: "lap-age" }, ` · no report ${quiet}`)];
  }
  return laptopsOf(key).length > 1 ? h("span", { class: "lap", title: `Runs on ${w.laptop}` }, `@${w.laptop}`) : null;
}
/** A run's agent and its laptop: an ended one's is only where it ran, whatever the laptop does since (review D, m8). */
const ranName = (r, key) => (r.ended_at ? h("span", { class: "who-at" }, h("b", null, r.agent), r.laptop && laptopsOf(key).length > 1 ? h("span", { class: "lap", title: `Ran on ${r.laptop}` }, `@${r.laptop}`) : null) : whoName({ name: r.agent, laptop: r.laptop }, true, key));
/** A worker's name and its mark, kept on one line. */
const whoName = (w, bold = true, key = w.project) => h("span", { class: "who-at" }, bold ? h("b", null, w.name) : w.name, lapMark(w, key));
/** The same with its laptop's name alone, where the line itself says how long that has been quiet (BOB-393 m8). */
const whoOnly = (w) => { const mark = lapMark(w); return h("span", { class: "who-at" }, h("b", null, w.name), Array.isArray(mark) ? mark[0] : mark); };
/** Workers' names with their marks: "Luigi@ubu1, Toad@mbp-1". */
const whoNames = (ws, bold = false) => ws.map((w, i) => [i ? ", " : null, whoName(w, bold)]);
/** The text form, for a tooltip or a chart's key: "Luigi@ubu1" when the mark would show. */
const whoText = (w, key = w.project) => (w.laptop && laptopsOf(key).length > 1 ? `${w.name}@${w.laptop}` : w.name);
/** Who spawned a worker from another laptop, "poe@mbp-1" (ADR 0007 §7), or its sender when it named none; null for a local spawn or an older supervisor's. */
function spawnerOf(w) {
  if (!w.remote_from) return null;
  return w.remote_by ? `${w.remote_by}@${w.remote_from.slice(w.remote_from.indexOf("@") + 1)}` : w.remote_from;
}
/** Whom its requests wait on: a v: 2 remote spawn's spawner (ADR 0007 §4), its laptop said when it isn't the worker's; else the project's lead. */
function waitsOnName(w) {
  if (!w.remote_from || !w.remote_by) return leadName(w.project);
  const lap = w.remote_from.slice(w.remote_from.indexOf("@") + 1);
  return lap === w.laptop ? w.remote_by : `${w.remote_by}@${lap}`;
}

/** On the Overview, a kind in a word. */
const WAIT_KIND = { question: ["question", "question"], action: ["action", "action"], review_gate: ["review", "review gate"], bug: ["bug", "bug · blocks use"] };
/** A wait's badge: a bug whose fix landed no longer blocks use (BOB-49 spec a). */
const waitKind = (w) => (w.kind === "bug" && w.fix ? ["fixed", "bug · fix landed"] : WAIT_KIND[w.kind]);
/** That nobody is on an open session: only while every laptop is heard, else it isn't known. */
const nobodyOn = (key, ss) => !cutOff() && !quietLaptops().length && !inSession(key, ss).length;
/** The agents in a board session, from their declared sessions. */
const inSession = (key, ss) => running().filter((w) => w.project === key && w.session === `${ss.feature} ${ss.kind} ${ss.label}`);
/** An agent a wait holds up, with its live dot. */
const heldAgent = (w) => h("span", { class: "who-live" }, whoName(w, false));
/** Agents in a session, each with its dot, then the step: "● Howard, ● Marvin (Fixes)". */
const heldIn = (ws, step) => [ws.map((w, i) => [i ? ", " : null, heldAgent(w)]), step ? ` (${step})` : null];

/** What a wait holds up: its sessions, its own feature's first, then items; a feature and its own session count once. */
function heldBy(w) {
  const sessions = [...new Map([...w.holds.sessions, ...w.waiting_sessions].map((ss) => [`${ss.feature} ${ss.kind} ${ss.label}`, ss])).values()]
    .sort((a, b) => (b.feature === w.feature) - (a.feature === w.feature));
  return { sessions, items: w.holds.items.filter((ref) => !sessions.some((ss) => ss.feature === ref)) };
}
/** The same in words, on Needs you (spec, BOB-3 gap 5; BOB-121 spec 2.2): a session by who is in it, then items, then releases; two, then "+N more". */
function heldParts(w) {
  const { sessions, items } = heldBy(w);
  const parts = [
    ...sessions.map((ss) => {
      const step = ss.feature === w.feature ? stepName(ss) : `${ss.feature} ${stepName(ss)}`;
      const who = inSession(w.project, ss);
      return who.length ? heldIn(who, step) : step;
    }),
    ...items,
    ...(w.holds.releases ?? []).map((ref) => `release ${ref}`),
  ];
  if (!parts.length) parts.push(w.feature ?? projectName(w.project));
  return [parts.slice(0, 2).map((x, i) => [i ? ", " : null, x]), parts.length > 2 ? ` +${parts.length - 2} more` : null];
}

/** The laptops that stopped reporting within a day, oldest report first; none while the page itself is cut off, for whether they still are isn't known. */
const quietLaptops = () => (cutOff() ? [] : [...state.laptops.values()]).filter((l) => staleReport(l) && brokerNow() - Date.parse(l.at) < REQUEST_MAX_AGE_MS).sort((a, b) => a.at.localeCompare(b.at));
/**
 * A laptop that stopped reporting, at the top of Needs you and a project's page (design/BOB-48/spec.md §1): one banner each, oldest
 * report first, or one for three or more. Only for a report under a day old, and never while this page itself is cut off.
 */
function staleBanners() {
  const quiet = quietLaptops();
  if (!quiet.length) return null;
  const forYou = (l) => livePending(l).filter((p) => p.tier === "human").length;
  const waits = (n, one) => (n ? `${plural(n, "request")} for you from ${one ? "it" : "them"} wait${n === 1 ? "s" : ""} until ${one ? "it reports" : "they report"} again` : null);
  const link = () => h("a", { class: "h-link", href: "#laptops" }, "Laptops", ui.icon("arrow"));
  const when = (l) => stamp(l.at);
  const banners = quiet.length < 3
    ? quiet.map((l) => ui.banner("quiet", `${l.laptop} stopped reporting`, [["last report ", ago(l.at)], waits(forYou(l), true)],
      { title: `No report from ${l.laptop}'s supervisor since ${when(l)}. Its requests are not offered here until it reports; nothing is lost.`, act: link() }))
    : [ui.banner("quiet", `${quiet.length} laptops stopped reporting`, [quiet.map((l, i) => [i ? " · " : null, `${l.laptop} `, lasting(l.at)]), waits(quiet.reduce((n, l) => n + forYou(l), 0), false)],
      { title: `No report from ${quiet.map((l) => `${l.laptop} since ${when(l)}`).join(", ")}. Their requests are not offered here until they report; nothing is lost.`, act: link() })];
  return h("div", { class: "stale-banners" }, banners);
}

/** When a CI run was, for its age: its end once it has one, else its start; null before it has started. */
const ciAt = (r) => r.ended_at ?? r.started_at;
/** A workflow's latest run in words: "passed 52 min ago", "running 4 min · usually 9 min". */
function ciWords(wf) {
  const r = wf.runs[0], at = ciAt(r);
  if (r.status === "running") return [at ? ["running ", lasting(r.started_at ?? at)] : "running", wf.usual_ms ? ` · usually ${lengthOf(wf.usual_ms, true)}` : null];
  if (r.status === "queued") return at ? ["queued ", lasting(at)] : "queued";
  return at ? [`${r.status} `, ago(at)] : r.status;
}
/** One workflow: its latest run, then the runs before it as dots, newest first. */
function ciRow(wf) {
  const r = wf.runs[0];
  const link = (cls, ...kids) => h("a", { class: cls, href: r.url, target: "_blank", rel: "noopener" }, ...kids);
  const name = [ui.ci.mark(r.status), h("span", { class: "ci-name", title: `${wf.name}${r.branch ? ` on ${r.branch}` : ""}` }, h("b", null, wf.name), r.branch ? h("span", { class: "muted" }, ` on ${r.branch}`) : null)];
  return h("li", { class: "ci-row", dataset: { tone: ui.ci.tone(r.status), status: r.status } },
    r.url ? link("ci-wf", ...name) : h("span", { class: "ci-wf" }, ...name),
    h("span", { class: "ci-st" }, h("span", { class: "ci-word" }, ciWords(wf)),
      h("span", { class: "muted" }, r.sha ? ` · ${r.sha.slice(0, 7)}` : "", r.agent ? ` · ${shortName(r.agent)}'s land` : "")),
    h("span", { class: "ci-hist" }, wf.runs.slice(1, 6).map((x) => {
      const said = [x.status, x.sha?.slice(0, 7), ciAt(x) ? agoWords(passed(ciAt(x))) : null].filter(Boolean).join(" · ");
      return ui.ci.dot(x.status, said);
    })),
    r.url ? link("ci-link", "Run", ui.icon("out")) : null);
}
/** "2 queued: Luigi, Toad" (spec, BOB-3 gap 2). */
const queuedLine = (key = null) => { const q = workers().filter((w) => w.state === "queued" && (key === null || w.project === key)); return q.length ? h("p", { class: "more queued" }, `${q.length} queued: `, whoNames(q)) : null; };

// ---------- Needs you: what waits on Casper, across projects, and his answers from here (BOB-121 spec 2.2; notes 22-24, 35, 40-43) ----------

/** Casper's own permission requests, not the orchestrator's: a stale laptop's are never offered (BOB-26). */
const humanPerms = () => pendingAll().filter((p) => p.tier === "human");
/** What the tab and Needs you count: the board's waits and his permissions. */
const waitCount = () => humanPerms().length + (ov.waits?.length ?? 0);
const waitId = (w) => `${w.project}/${w.ref}`;
/** What holds work comes first, what holds it and is urgent before the rest of it, then what is only urgent, then what can wait (ADR 0022 §4). */
const tierOf = (x) => (x.blocking ? "hold" : x.urgent ? "urgent" : "rest");
const TIER_ORDER = { hold: 0, urgent: 1, rest: 2 };
/** Permissions and the board's waits in one list, in that order, oldest first in each group, as { p } or { w }. */
const needsItems = () => [...humanPerms().map((p) => ({ p, project: permProject(p), since: p.created_at, blocking: true, urgent: false })), ...(ov.waits ?? []).map((w) => ({ w, project: w.project, since: w.since, blocking: w.blocking, urgent: !!w.urgent }))]
  .sort((a, b) => TIER_ORDER[tierOf(a)] - TIER_ORDER[tierOf(b)] || b.urgent - a.urgent || a.since.localeCompare(b.since));
/** An ask's address, `#needs/<ref>`; with its project when another's has the same ref. */
const needsHref = (key, ref) => `#needs/${ref}${(ov.waits ?? []).some((w) => w.ref === ref && w.project !== key) ? `?project=${key}` : ""}`;
const permId = (p) => `perm/${p.laptop}/${p.id}`;
/** "Howard wants Bash: " and its command in monospace, or "Howard asks: " and its question. The whole ask when the laptop sends it, else its preview. */
const permText = (p, whole = false) => (p.kind === "question" ? [`${p.name} asks: `, ticks(p.ask?.text ?? p.preview)] : [`${p.name} wants ${p.tool}: `, h("code", { class: "cmd" }, whole ? inLines(p.ask?.text ?? p.preview) : p.ask?.text ?? p.preview)]);
/** Where a patch begins in a command. */
const PATCH = /^(diff --git |@@ |\*\*\* Begin Patch)/m;
/** A command as it runs; of a patch in it, what it adds and takes away is coloured. */
function inLines(text) {
  const from = text.search(PATCH);
  if (from < 0) return text;
  return [text.slice(0, from), text.slice(from).split("\n").map((x, i) => [i ? "\n" : null, /^[+-]/.test(x) ? h("span", { class: x[0] === "+" ? "add" : "cut" }, x) : x])];
}
/** A command shorter than this never needs more than the 12 lines it is shown in. */
const LONG_COMMAND = 200;
const ANSWER_VERB = { question: "Answer", action: "Mark done", permission: "Allow or deny" };
/** Who asked: an agent by name; the owner's sign-in is an email (a domain with a dot), and that is Casper himself. */
const askedBy = (a) => (/@[^@]*\./.test(a) ? "you" : shortName(a));
/** "Mario, BobNet's lead," before "gets a message" (BOB-5 as built). */
const leadOf = (key) => `${leadName(key)}, ${projectName(key)}'s lead,`;
/** Names as a sentence lists them: "Bob", "Bob and Peach", "Bob, Peach and poe". */
const andList = (addrs) => { const n = addrs.map(shortName); return n.length < 2 ? n.join("") : `${n.slice(0, -1).join(", ")} and ${n.at(-1)}`; };
/**
 * Who got an answer's message, from the board's reply: "sent to" (Daisy), never "heard by"; whom it waits for,
 * and a project no supervisor runs (ADR 0009 §5). A reply without `supervisor` (an older broker) says neither.
 */
const sentTo = (res, project) => (res?.told?.length ? `; sent to ${andList(res.told)}` : "")
  + (res?.waiting?.length ? `; waiting for ${andList(res.waiting)} to come online` : "")
  + (res?.supervisor === null ? `; no supervisor runs ${projectName(project)}` : "");

/**
 * A question's record, with its options, read when its form opens: "<project>/<ref>" → record, or { error }.
 * `edits`: how many edits Waits counts on it now; a record read before the last of them is read again, the old one shown meanwhile (BOB-119).
 * `answeredAt`: the record is needed as of the answer given then; one that is read for it already isn't read for it again, also where that failed.
 */
const questions = new Map();
const questionReads = new Set(), answersRead = new Set();
async function loadQuestion(key, ref, edits = 0, answeredAt = null) {
  const id = `${key}/${ref}`;
  const had = questions.get(id);
  if (questionReads.has(id) || (answeredAt ? answersRead.has(`${id}@${answeredAt}`) : had && (had.error || (had.edits_seen ?? 0) >= edits))) return;
  if (answeredAt) answersRead.add(`${id}@${answeredAt}`);
  questionReads.add(id);
  if (!had) questions.set(id, null);
  try {
    const q = (await boardOp({ op: "get", project: key, ref })).question;
    questions.set(id, q ? { ...q, edits_seen: edits } : { error: `${ref} isn't on the board` });
  } catch (err) {
    // A record that the answer form can still use isn't lost to a read for the row.
    if (!answeredAt || !had) questions.set(id, { error: err.message });
  }
  questionReads.delete(id);
  // The options come in under the box he may be typing in: draw them now, and give him the box back.
  if (!document.activeElement?.closest?.("form.answer")) return scheduleRender();
  render();
}

/** The button that opens an item's answer form; one form is open at a time (notes 40). */
function answerToggle(id, verb) {
  const open = state.answering?.id === id;
  return h("button", { type: "button", class: "answer-btn", "data-fk": `open/${id}`, "aria-expanded": String(open), disabled: (open && state.answering.sending) || null, onclick: (e) => {
    e.stopPropagation();
    state.answering = open ? null : { id, pick: null, words: "" };
    // He answers what he has read: the form opens the line whole too (BOB-31).
    if (!open) { state.whole.add(id); saveWhole(); }
    render();
    if (open) return;
    // A permission is read first: its top comes under the header, and no keyboard covers the command.
    if (id.startsWith("perm/")) { underHeader($(`w-${id}`)); return $(`t-${id}`)?.focus({ preventScroll: true }); }
    $("view").querySelector("form.answer")?.querySelector("input, textarea")?.focus();
  } }, open ? "Close" : verb);
}
/** Brings an element's top just under the header, which is as tall as its tabs need. */
function underHeader(el) {
  if (el) window.scrollBy(0, el.getBoundingClientRect().top - document.querySelector("header").getBoundingClientRect().bottom - 8);
}

/** The form under a question or an action (notes 41, 42): his words go to the board verbatim; the lead gets a message. */
function answerForm(w) {
  const a = state.answering, qid = waitId(w);
  const q = questions.get(qid) ?? null;
  // An action's record too: one filed before BOB-187 may have options to show.
  loadQuestion(w.project, w.ref, w.edits?.length ?? 0);
  const close = () => { state.answering = null; render(); focusKey(`open/${qid}`); };
  const form = h("form", { class: "answer", onsubmit: (e) => { e.preventDefault(); send(); } });
  const options = q?.options ? [...q.options].sort((x, y) => y.recommended - x.recommended) : [];
  const ready = () => !!(a.pick || a.words.trim());
  const check = () => { const b = form.querySelector('button[type="submit"]'); if (b && w.kind === "question") b.disabled = !ready(); };
  const words = (label, placeholder) => h("label", { class: "words" }, h("span", null, label),
    h("textarea", { rows: 2, placeholder, oninput: (e) => { a.words = e.target.value; check(); } }, a.words));
  const foot = (...btns) => h("div", { class: "foot" }, h("span", { class: "who-gets" }, `Recorded on ${w.ref} as yours, word for word; ${leadOf(w.project)} gets a message.`),
    h("button", { type: "button", onclick: close }, "Cancel"), ...btns);
  async function send() {
    if (w.kind === "question" && !ready()) return;
    for (const b of form.querySelectorAll("button")) b.disabled = true;
    const said = a.words.trim() || undefined;
    const op = w.kind === "question" ? { op: "answer_question", project: w.project, ref: w.ref, ...(a.pick ? { key: a.pick } : {}), ...(said ? { words: said } : {}) }
      : { op: "mark_done", project: w.project, ref: w.ref, ...(said ? { note: said } : {}) };
    try {
      // One write, one key: a resend after a drop goes under the same key, and the board takes it once (ADR 0001 §12).
      const res = await boardOp(op, true);
      state.answering = null;
      // It leaves its group at once, and the counts drop; the board's next read says the same.
      ov.waits = (ov.waits ?? []).filter((x) => waitId(x) !== qid);
      render();
      toast(`${w.kind === "question" ? `Answered ${w.ref}` : `Marked ${w.ref} done`}. Recorded as your words${sentTo(res, w.project)}.`, true,
        res.seq ? () => undoAnswer(w, res.seq) : null);
    } catch (err) {
      for (const b of form.querySelectorAll("button")) b.disabled = false;
      check();
      toast(err.message, false);
    }
    await loadOverview();
  }
  // His draft stays; the note says the question moved under it (BOB-119). Its option keys are stable, so the answer still goes.
  const note = a.edited ? editedNote() : null;
  if (w.kind === "action") {
    // An action is done or not, never picked from (BOB-187): one that was filed with options shows them as text.
    const filed = q?.options?.length ? q.options : null;
    form.append(note ?? "",
      filed ? h("div", { class: "filed" }, h("p", { class: "muted" }, "It was filed with these options:"), h("ul", null, filed.map((o) => h("li", null, ticks(o.text), o.recommended ? " (recommended)" : "")))) : "",
      words(filed ? "Note (optional): if you chose one, say which" : "Note (optional)", "Anything they should know"), foot(h("button", { type: "submit", class: "primary" }, "Mark done")));
    return form;
  }
  form.append(
    note ?? "",
    !q ? ui.reading("Reading its options…", "form")
      : q.error ? ui.failed(q.error, null, { at: "form" })
      : options.length ? h("fieldset", null, h("legend", null, "Pick one"),
          options.map((o) => h("label", { class: "opt-row" },
            h("input", { type: "radio", name: `o-${qid}`, value: o.key, checked: a.pick === o.key || null, onchange: () => { a.pick = o.key; check(); } }),
            h("span", null, ticks(o.text), o.recommended ? ui.tag("recommended") : null))))
      : null,
    words(options.length ? "Your words (optional with an option; enough on their own)" : "Your answer", "Write what you want them to read."),
    foot(h("button", { type: "submit", class: "primary", disabled: !ready() || null }, "Send answer")));
  return form;
}

/** Whether the board still takes an answer back: by the time it gives itself, on its own clock, so on any device and after a reload (ADR 0023 §4). */
const canUndo = (x) => !!x.undo && brokerNow() < Date.parse(x.undo.until);
/** The answers being taken back, by project and event: their Undo waits for the board's word. */
const undoing = new Set();
/** His answer or done mark, taken back while the board allows it (§7; ADR 0023 §4): the question opens again, and the lead hears. */
async function undoAnswer(w, seq) {
  const id = `${w.project}/${seq}`;
  if (undoing.has(id)) return;
  undoing.add(id);
  const isIt = (x) => x.project === w.project && x.undo?.seq === seq, until = ov.answered.find(isIt)?.undo.until;
  render();
  try {
    const res = await boardOp({ op: "undo", project: w.project, seq }, true);
    // It leaves the list at once; the board's next read says the same.
    ov.answered = ov.answered.filter((x) => !isIt(x));
    toast(`Undone: ${w.ref} waits on you again${sentTo(res, w.project)}.`);
  } catch (err) {
    toast(err.code !== "conflict" || !until ? err.message
      : brokerNow() >= Date.parse(until) ? `Too late to undo ${w.ref}: it could be undone until ${stClock(until)}. Ask ${leadName(w.project)} to open it again.`
      : `${w.ref} was already taken back, or answered again since. Nothing changed.`, false);
  }
  await loadOverview();
  undoing.delete(id);
  scheduleRender();
}

/** Whether a laptop's supervisor sends a note with Allow (ADR 0013 §2): an older one, whose report has no `decided`, drops it. */
const takesNotes = (laptop) => state.laptops.get(laptop)?.snapshot.decided !== undefined;

/** A supervisor that hasn't answered by now may have gone: his form is his again. */
const ANSWER_WAIT_MS = 30_000;

/** Sends his decision on a request. `settled` hears once it was taken, or that it wasn't: refused, or no word in time. Whether it was sent. */
function sendDecision(p, decision, by, settled, message = "", done = null) {
  let timer = null;
  const end = (ok) => {
    clearTimeout(timer);
    if (ok) decidedHere.add(permId(p));
    settled(ok);
  };
  if (!act(p.laptop, { kind: "answer", request: p.id, decision, ...(message ? { message } : {}) }, by, done, end)) return false;
  timer = setTimeout(() => {
    end(false);
    toast(`${p.laptop}'s supervisor hasn't answered yet.`, "warn");
  }, ANSWER_WAIT_MS);
  return true;
}
/**
 * The question before Allow, wherever Allow is. It is the last thing he reads: it has all that the laptop sent, and says when
 * that isn't the whole command (Toad, review C minor 4). `more`: what else it says, under the command. `from`: Allow's `data-fk`.
 */
function askAllow(p, from, send, more) {
  question([`Allow ${p.name} to run ${p.tool}?`, { cmd: p.ask?.text ?? p.preview, cut: cutThere(p) }, ...more], "Allow", from, () => {
    // The page went on under the question: the request may be gone, or its laptop quiet, by the time he says yes.
    const l = state.laptops.get(p.laptop);
    if (l && staleReport(l) && livePending(l).some((x) => x.id === p.id)) return toast(`${p.laptop} stopped reporting: ${p.name}'s request waits until it reports again. Nothing was sent.`, "warn");
    if (!pendingAll().some((x) => x.id === p.id && x.laptop === p.laptop)) return toast(`${p.name}'s request is no longer waiting; nothing was sent.`, "warn");
    send();
  });
}

/**
 * A permission's form (notes 42; BOB-51): a note, then Deny or Allow, with a confirmation for Allow. On an older
 * supervisor's laptop the note goes only with Deny. The supervisor's answer can't be taken back: no Undo. Sent, it
 * stays as it is, its buttons off, until the result: taken, the request leaves with it; refused, his words are kept.
 */
function permissionForm(p) {
  const a = state.answering, asks = p.kind === "question", notes = takesNotes(p.laptop), orphan = !!p.orphan;
  const close = () => { state.answering = null; render(); focusKey(`open/${permId(p)}`); }, allowKey = `allow/${permId(p)}`;
  const what = `${p.name}'s ${asks ? "question" : p.tool}`;
  const again = orphan ? `; it starts again on ${p.laptop}` : "";
  const buttons = () => [...($(`w-${permId(p)}`)?.querySelectorAll("form.answer button, .acts .answer-btn") ?? [])];
  const decide = (decision, b) => {
    const message = decision === "deny" || notes ? a.words.trim() : "";
    const did = `${decision === "deny" ? "Denied" : "Allowed"} ${what}${again}`;
    const noted = orphan ? ", with your note" : `; your note went to ${p.name}`;
    // A deny takes its note with it: only one sent with Allow may not arrive (ADR 0013 §3).
    const done = !message || decision === "deny" ? `${did}${message ? noted : ""}.`
      : (f) => f.note_delivered ? [`${did}${noted}.`]
        : f.note_delivered === false ? [`${did}, but your note didn't reach ${p.name} (it had stopped).`, "warn"]
        : [`${did}, but ${p.laptop}'s supervisor is older and dropped your note.`, "warn"];
    const settled = (ok) => {
      a.sending = false;
      if (!ok) {
        for (const x of buttons()) x.disabled = false;
        return;
      }
      if (state.answering !== a) return scheduleRender();
      state.answering = null;
      render();
    };
    const send = (by) => {
      if (a.sending || !sendDecision(p, decision, by, settled, message, done)) return;
      a.sending = true;
      for (const x of buttons()) x.disabled = true;
    };
    if (decision === "deny") return send(b);
    askAllow(p, allowKey, () => send(keyed(allowKey)), [orphan ? `${p.name} stopped when ${p.laptop} restarted. Allow starts it again.` : null, message ? "Your note goes with it." : null]);
  };
  const who = orphan
    ? `${p.name} stopped when ${p.laptop} restarted. ${asks ? "Deny" : "Allow or Deny"} starts it again, with ${asks ? "your note" : notes ? "your decision and your note" : "your decision; a note goes only with Deny"}. It can't be taken back.`
    : asks ? `Answer it through the orchestrator, or deny it here; ${p.name} gets your note. It can't be taken back.`
    : notes ? `${p.name} gets your decision, and your note as its next message. It can't be taken back.`
    : `${p.name} gets your decision; a note goes only with Deny. It can't be taken back.`;
  const off = (b) => { b.disabled = !!a.sending; return b; };
  const allow = () => { const b = button("Allow", "primary", (x) => decide("allow", x)); b.dataset.fk = allowKey; return b; };
  return h("form", { class: "answer", onsubmit: (e) => e.preventDefault() },
    h("label", { class: "words" }, h("span", null, notes ? `Note to ${p.name} (optional)` : `Note to ${p.name}, sent with Deny (optional)`),
      h("textarea", { rows: 2, placeholder: notes && !asks ? "e.g. fine, but use the pool's stop script next time" : "e.g. not that process; use the pool's stop script", oninput: (e) => (a.words = e.target.value) }, a.words)),
    h("div", { class: "foot" },
      h("span", { class: "who-gets" }, who),
      off(h("button", { type: "button", onclick: close }, "Cancel")),
      off(button("Deny", "danger", (b) => decide("deny", b))),
      asks ? null : off(allow())));
}

/** "needed before …": an item, a release or a few words (notes 35). */
function neededBefore(w) {
  const nb = w.needed_before;
  if (!nb) return null;
  const what = "item" in nb ? h("a", { href: featureHref(w.project, nb.item) }, nb.item)
    : "release" in nb ? h("a", { href: tabHref(w.project, "roadmap") }, svc.roadmaps.get(w.project)?.releases.find((r) => r.ref === nb.release)?.title ?? nb.release)
    : nb.text;
  return h("span", { class: "needed" }, "needed before ", what);
}

/** Where a bug or a review is looked at: its button is a link (notes 43). */
function waitLink(w) {
  if (w.kind === "bug") return h("a", { class: "answer-btn", href: tabHref(w.project, "triage") }, "Open in triage");
  return w.kind === "review_gate" ? h("a", { class: "answer-btn", href: featureHref(w.project, w.feature ?? w.ref) }, `Open ${w.ref}`) : null;
}

/**
 * Whether the question changed under his open answer form with a draft in it (BOB-119): then the form keeps the
 * draft and says so, and its edits open. An untouched form just takes the question as it is now.
 */
function editedUnderForm(w) {
  const a = state.answering, n = w.edits?.length ?? 0;
  if (a?.id !== waitId(w)) return false;
  a.seen ??= n;
  if (n > a.seen) {
    if (a.pick || a.words.trim()) a.edited = true;
    else a.seen = n;
  }
  return !!a.edited;
}

/**
 * His open answer form's question left Waits: if its asker withdrew it, the form closes and a toast says so, with
 * the start of his draft so his words aren't lost silently (BOB-49 spec b). Answered elsewhere, it is left as it is.
 */
async function closeWithdrawnForm() {
  const a = state.answering;
  if (!a || a.id.startsWith("perm/") || (ov.waits ?? []).some((x) => waitId(x) === a.id)) return;
  const [key, ref] = a.id.split("/");
  let q;
  try {
    q = (await boardOp({ op: "get", project: key, ref })).question;
  } catch {
    return;
  }
  if (q?.state !== "withdrawn" || state.answering !== a) return;
  const draft = a.words.trim();
  state.answering = null;
  toast(`${ref} was withdrawn by ${q.asked_by ? askedBy(q.asked_by) : "its asker"}; it no longer waits on you.${draft ? ` Your draft: “${draft.length > 80 ? `${draft.slice(0, 80)}…` : draft}”` : ""}`, true, null, !!draft);
  render();
}

/** While he is in his form the page doesn't redraw: the note goes into it now, and the rest follows on the next redraw. */
function noteEditedUnderForm() {
  const a = state.answering, w = a && (ov.waits ?? []).find((x) => waitId(x) === a.id);
  if (!w || !editedUnderForm(w)) return;
  state.folds.set(`edits:waits:${a.id}`, true);
  const form = $("view").querySelector("form.answer");
  if (form && !form.querySelector(".edited-note")) form.prepend(editedNote());
}
const editedNote = () => h("p", { class: "edited-note" }, ui.icon("alert"), "Question edited since you opened this");

/** What an edit changed, by field, as its line names them. */
const EDIT_FIELD = { text: "text", context: "context", needed_before: "needed before", holds: "holds", holds_sessions: "sessions held", options: "options" };
const editField = (f) => EDIT_FIELD[f.startsWith("option") ? "options" : f] ?? f.replace(/_/g, " ");

/**
 * A question's or action's edits (BOB-119), one render for Needs you and the item page: "edited ×n", muted after
 * its text, opening its edits newest first: when, who and what, the reason on its own line, the old text struck
 * through. None when it was never edited, or on an older broker's waits. `opened` opens it whatever he left it as.
 */
function editsOf(w, where, opened = false) {
  const edits = w.edits ?? [];
  if (!edits.length) return null;
  const key = `edits:${where}:${waitId(w)}`;
  if (opened) state.folds.set(key, true);
  const change = (c) => c.field === "text" || c.field === "context"
    ? (c.old ? h("del", { class: "muted" }, ticks(c.old)) : null)
    : h("div", { class: "muted" }, `${c.field.startsWith("option ") ? c.field : editField(c.field)}: `, ticks(c.old ?? "none"), " → ", ticks(c.new ?? "none"));
  return fold(key, where === "item" && edits.length <= 2, { class: "edits" },
    ui.summary(`edited ×${edits.length}`),
    h("ol", null, [...edits].reverse().map((e) => h("li", { dataset: { seq: e.seq } },
      h("div", { class: "ed-h" }, h("span", { title: new Date(e.at).toString() }, stamp(e.at)), ` · ${askedBy(e.by)} · ${[...new Set(e.changes.map((c) => editField(c.field)))].join(", ")}`),
      e.reason ? h("div", { class: "ed-why" }, "“", ticks(e.reason), "”") : null,
      e.changes.map(change)))));
}

/** Who closes a fixed bug: the project's PO, else its lead (BOB-49 spec a). */
function closerOf(key) {
  const p = knownProjects().find((x) => x.key === key);
  return p?.po ? shortName(p.po) : p?.lead ? shortName(p.lead) : "its PO";
}

/** A fixed bug's line: the commit, its release when one is known, and who closes it (BOB-49 spec a). */
function fixLine(w) {
  const f = w.fix;
  if (!f) return null;
  const where = f.release ? `, in ${f.release}` : f.tags_known ? ", not in a release yet" : "";
  return h("div", { class: "fix" }, "Fix landed ", h("span", { class: "sha", title: f.subject }, f.sha.slice(0, 7)), where,
    h("span", { class: "muted" }, ` · waits on ${closerOf(w.project)} to close it`));
}

/** How long a row has waited unchanged, and whom the board asked to check it; else its owner's latest keep (BOB-49 spec b). */
function staleSpan(w) {
  const s = w.stale;
  if (s) {
    const tail = !s.owner ? ", nobody to ask" : s.flagged_at ? [`, ${askedBy(s.owner)} asked to check it `, ago(s.flagged_at)] : `, ${askedBy(s.owner)} is asked within the hour`;
    return h("span", { class: "stale" }, "Unchanged for ", lasting(s.changed_at), tail);
  }
  const k = w.kept;
  return k ? h("span", { class: "kept" }, `Kept by ${askedBy(k.by)} `, ago(k.at), ": “", ticks(k.reason), "”") : null;
}

/**
 * One thing that needs him (spec 2.2), the same wherever it is listed: badge, text, age, where it is and what it holds
 * up, and its one action. `compact`: no button, opened in place; `page`: the Needs you page, where its context opens
 * too; `project` false leaves its name out.
 */
function needItem(x, { compact = false, page = false, project = true } = {}) {
  const { p, w } = x;
  const id = p ? permId(p) : waitId(w), since = p ? p.created_at : w.since;
  const open = state.whole.has(id), answering = !compact && state.answering?.id === id;
  const worker = p && workers().find((y) => y.id === p.worker_id), ss = worker && sessionOf(worker);
  const key = p ? worker?.project : w.project, feature = p ? ss?.feature : w.feature;
  const [st, label] = p ? ["permission", "permission"] : waitKind(w);
  const edited = !!w && editedUnderForm(w);
  const text = p ? permText(p, open) : ticks(w.text), said = p?.ask?.text ?? p?.preview ?? w.text, command = open && p && p.kind !== "question" && (said.length > LONG_COMMAND || said.split("\n").length > 12), all = state.whole.has(`cmd:${id}`);
  const toggle = () => toggleWhole(id);
  // Needs you may be showing another project's: the item is on it all the same.
  const listed = () => { if (state.waitsProject !== x.project) state.waitsProject = "all"; };
  const where = [project ? (key ? projectName(key) : p.laptop) : null, feature && feature !== w?.ref ? h("a", { class: "id", href: featureHref(key, feature) }, feature) : null].filter(Boolean);
  // Each stands by itself; what is between them is in the text only, for what copies it (style.css).
  const sep = (x) => h("span", { class: "sep" }, x), piece = (...x) => h("span", null, ...x);
  const closed = w ? w.waiting_sessions.map((y) => `${y.feature === w.feature ? stepName(y) : `${y.feature} ${stepName(y)}`}`) : [];
  const holds = p?.orphan ? null : p ? ["holds up ", worker ? heldIn([worker], ss ? declaredStep(worker) : null) : p.name] : w.kind === "bug" ? "blocks use" : ["holds up ", heldParts(w)];
  const meta = [
    where.length ? where.map((y, i) => [i ? sep(" › ") : null, piece(y)]) : null,
    p?.orphan ? h("span", { class: "stopped" }, "stopped by a restart ", ago(p.orphan.ended_at)) : x.blocking ? h("span", { class: "holds" }, ui.icon("hold"), piece(holds)) : null,
    x.urgent ? h("span", { class: "urgent" }, ui.icon("flag"), h("span", { class: "kd-w" }, "urgent")) : null,
    w?.asked_by ? piece(`from ${askedBy(w.asked_by)}`) : null,
    w ? neededBefore(w) : null,
    p ? piece(`on ${p.laptop}`) : null,
    // Opened, it says it whole, once.
    compact && !open && w?.stale ? piece("unchanged ", lasting(w.stale.changed_at)) : null,
    closed.length ? piece(`${upTo2(closed)} closed on it (need: casper)`) : null,
  ].filter(Boolean);
  const whole = open ? [
    // Shown once it is known to be cut (measureAsks).
    command ? h("button", { type: "button", class: "more-t cmd-more", hidden: !all || null, "data-fk": `cmd/${id}`, "aria-expanded": String(all), onclick: () => toggleWhole(`cmd:${id}`) }, all ? "Show less of it" : "Show all of it") : null,
    p?.ask?.questions.length ? askBlock(p, true) : p ? cutNote(p) : null,
    w?.recommended ? h("div", { class: "rec" }, h("b", null, "Recommended "), ticks(w.recommended.text)) : null,
    compact && w ? staleSpan(w) : null,
  ].filter(Boolean) : [];
  const links = open ? [
    // The context stays on the Needs you page, where it opens: it can be pages long (BOB-31).
    !page && w?.context ? h("a", { href: "#needs", class: "more-t", onclick: () => { state.whole.add(`ctx:${id}`); saveWhole(); scrollAfter = `c-${id}`; listed(); } }, "Its context, on Needs you →") : null,
    compact ? h("a", { href: "#needs", class: "more-t", onclick: () => { scrollAfter = `w-${id}`; listed(); } }, w?.kind === "bug" || w?.kind === "review_gate" ? "On Needs you →" : "Answer it on Needs you →") : null,
  ].filter(Boolean) : [];
  const unchanged = !compact && w ? staleSpan(w) : null;
  const act = compact ? null : p ? answerToggle(id, ANSWER_VERB.permission) : ANSWER_VERB[w.kind] ? answerToggle(id, ANSWER_VERB[w.kind]) : waitLink(w);
  return h("li", { id: `w-${id}`, class: `need${open ? " open" : ""}${compact ? " compact" : ""}`, dataset: { id, ref: p ? p.id : w.ref, kind: p ? "permission" : w.kind, blocking: String(!!x.blocking), tier: tierOf(x), ...(all ? { cmd: "all" } : {}) } },
    h("span", { class: "n-b" }, ui.kind(st, label), w ? h("span", { class: "id" }, w.ref) : null),
    h("span", { class: "l-h" },
      h("span", { class: "l-t", id: `t-${id}`, "data-fk": `t/${id}`, role: "button", tabindex: "0", "aria-expanded": String(open), title: open ? null : "Show all",
        // Not while he is selecting the text to copy it.
        onclick: () => { if (!String(getSelection() ?? "")) toggle(); },
        onkeydown: (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); $(`t-${id}`)?.focus(); } } }, h("span", { class: `l-c${w && said.length > 400 ? " long" : ""}` }, text)),
      w && (!compact || open) ? editsOf(w, "waits", edited) : null),
    h("span", { class: "age", title: `${p ? "asked" : "since"} ${stamp(since)}` }, age(since, null)),
    w ? fixLine(w) : null,
    whole.length ? h("div", { class: "whole" }, whole) : null,
    h("div", { class: "m-row" }, h("span", { class: "l-m" }, meta.map((y, i) => [i ? sep(" · ") : null, y])),
      // On its own line under them (style.css).
      unchanged, act ? h("span", { class: "acts" }, act) : null),
    links.length ? h("div", { class: "n-links" }, links) : null,
    page && w ? contextRow(w, id) : null,
    answering ? (p ? permissionForm(p) : answerForm(w)) : null);
}
/** Several names: at most two, then "+N more". */
const upTo2 = (names) => (names.length > 2 ? `${names.slice(0, 2).join(", ")} +${names.length - 2} more` : names.join(", "));

/** Needs you's groups and what they are up to date with (spec 2.2; BOB-374): the urgent one only when it has any. */
function needsBody(items) {
  const unreadWaits = !ov.waits;
  const down = unreadWaits && boardError() ? ui.failed("What waits on you couldn't be read.", boardError(), { retry: loadOverview }) : null;
  if (unreadWaits && !items.length) return [down ?? ui.reading()];
  // Behind, what there is shows; that there is no more isn't said.
  const late = pageLate();
  if (!items.length) return [late ? null : ui.empty(h("b", null, "Nothing needs you."), "Anything new shows here within a minute.", { at: "group", good: true, ic: "check" }), freshLine()];
  const of = (tier) => items.filter((x) => tierOf(x) === tier), urgent = of("urgent");
  const group = (id, tone, name, list, none) => late && !list.length ? null : h("div", { class: "ngrp", id: `needs-${id}`, dataset: { tone } }, ui.heading(name, { level: 3, n: (!unreadWaits && list.length) || "" }),
    list.length ? h("ul", { class: "lines", id: id === "holding" ? "needs" : null }, list.map((x) => needItem(x, { page: true }))) : ui.empty(none, null, { at: "group" }));
  return [
    // What laptops ask is known without the board; how many there are in all isn't.
    down,
    group("holding", "bad", "Holds work up", of("hold"), "Nothing is held up by you."),
    urgent.length ? group("urgent", "warn", "Urgent", urgent) : null,
    unreadWaits ? (down ? null : ui.reading(undefined, "group")) : group("rest", "", "When you have time", of("rest"), "Nothing else waits on you."),
    freshLine(),
  ];
}

/** The waits were last read before this socket's welcome: a change while it was cut off isn't in them (Toad, review C minor 2). */
const waitsBehind = () => ov.at !== null && ov.at < state.welcomed;
/** Whether what the board said may be behind: the page is cut off, or it isn't and the board's own read failed or hasn't come again yet. */
const pageLate = () => cutOff() || !!ov.error || waitsBehind();
/** When what the board said is from, while that is behind; null when nothing was read. */
const lateSince = () => (ov.error || waitsBehind() ? ov.at : state.refreshed);
/** When a read came that this device's clock stamped `at`, by the broker's: "04:22", "Thu 04:22" from another day (BOB-428). */
const readWhen = (at) => stClock(new Date(at - skew).toISOString());
/** From when a read is that came at `at` on this device's clock. */
const fromWords = (at) => `This is from ${at ? readWhen(at) : "before this page opened"}.`;
/** From when what the board said is, while that is behind. */
const lateWords = () => fromWords(lateSince());
/** What Needs you is up to date with: each laptop that reports, or from when it is while the page itself is behind (spec 2.2; BOB-363 2.4). */
function freshLine() {
  if (!ov.waits) return null;
  if (pageLate()) {
    return h("p", { class: "fresh late", dataset: { late: "true" } }, ui.icon("cloud"), lateWords());
  }
  const live = [...state.laptops.values()].filter((l) => !staleReport(l));
  return h("p", { class: "fresh", dataset: { late: "false" } }, live.length ? ["Up to date: ", live.map((l, i) => [i ? ", " : null, `${l.laptop} reported `, ago(l.at)]), "."] : "Up to date. No laptop is reporting.",
    " An item leaves when it's answered or its worker stops for good.");
}

/** Show context / Hide context, and the asker's context whole under it; none without one (BOB-31). An older broker sends no field. */
function contextRow(w, id) {
  const context = w.context ?? null;
  if (!context) return null;
  const open = state.whole.has(`ctx:${id}`);
  return h("div", { class: "ctx-row" },
    h("button", { type: "button", class: "more-t", "aria-expanded": String(open), "aria-controls": `c-${id}`, "data-fk": `ctx/${id}`, onclick: () => toggleWhole(`ctx:${id}`) }, open ? "Hide context" : "Show context"),
    open ? h("div", { class: "ctx", id: `c-${id}` }, ticksAndBlocks(context)) : null);
}

function undoButton(x, seq) {
  const b = button("Undo", "answer-btn", () => undoAnswer(x, seq));
  b.disabled = undoing.has(`${x.project}/${seq}`);
  b.prepend(ui.icon("undo"));
  b.dataset.fk = `undo/${x.project}/${x.ref}`;
  return b;
}
/** How an answer by voice came, by whom the broker says he spoke to; null for any other. */
const byVoice = (a) => (a.via === "voice" ? `by voice, through ${a.through}` : null);
/** His words as a quote; by voice they are as they were heard. */
const saidQuote = (a) => (a.words ? h("blockquote", null, `${byVoice(a) ? "as heard: " : ""}“${a.words}”`) : null);
/** "tomorrow 21:14" once it is past his next midnight, else "21:14". */
const untilWords = (iso) => `${new Date(iso).setHours(0, 0, 0, 0) > Date.parse(midnight()) ? "tomorrow " : ""}${clock(iso)}`;
/** One answer or done mark he gave from here or by voice (notes 43; design/BOB-365/wordings.md): the question muted, the option he picked, his words exactly. */
function answeredItem(x) {
  // An option's text can be edited between two answers: only a record read since this answer has the one he picked.
  const read = questions.get(`${x.project}/${x.ref}`), q = read?.answer?.at === x.at ? read : null;
  if (x.key && !q) loadQuestion(x.project, x.ref, 0, x.at);
  const option = x.key ? (q?.options?.find((o) => o.key === x.key)?.text ?? x.key) : null;
  return h("li", { class: "answered", dataset: { ref: x.ref } },
    h("div", { class: "top" }, ui.badge(x.kind === "action" ? "done" : "answered"), h("span", { class: "id" }, x.ref),
      h("span", { class: "muted" }, projectName(x.project)), h("span", { class: "age" }, `${x.at >= midnight() ? "today" : "yesterday"} ${clock(x.at)}`)),
    h("div", { class: "q" }, ticks(x.text)),
    h("div", { class: "said" }, option ? h("div", null, h("span", { class: "muted" }, "You picked "), ticks(option)) : null,
      saidQuote(x)),
    h("div", { class: "meta" }, h("span", null, `${leadOf(x.project)} got a message`), h("span", null, byVoice(x) ?? "from the dashboard"),
      canUndo(x) ? [h("span", null, `can be undone until ${untilWords(x.undo.until)}`), undoButton(x, x.undo.seq)] : null));
}

/** The requests he decided from the dashboard since midnight, from every laptop's report; an older supervisor's adds none (ADR 0013 §2). */
function decidedToday() {
  const by = new Map(), from = Date.parse(midnight());
  for (const l of state.laptops.values()) for (const d of l.snapshot.decided ?? []) if (Date.parse(d.decided_at) >= from) by.set(`${l.laptop}/${d.id}`, { ...d, laptop: l.laptop });
  return [...by.values()];
}
/** One of them: what it wanted, what he decided, his note. Never whether the note arrived (the report doesn't say), and no Undo. */
function decidedItem(d) {
  const allowed = d.decision === "allow";
  return h("li", { class: "answered", dataset: { ref: d.id, decision: d.decision } },
    h("div", { class: "top" }, ui.badge(allowed ? "allowed" : "denied"), h("span", { class: "id" }, d.tool),
      h("span", { class: "muted" }, projectName(d.project)), h("span", { class: "age" }, `today ${clock(d.decided_at)}`)),
    h("div", { class: "q" }, d.kind === "question" ? [`${d.name} asked: `, ticks(d.preview)] : [`${d.name} wanted ${d.tool}: `, h("code", null, d.preview)]),
    h("div", { class: "said" }, h("div", null, `You ${allowed ? "allowed" : "denied"} it`, h("span", { class: "muted" }, ` · on ${d.laptop}`)), d.note ? h("blockquote", null, `your note: “${d.note}”`) : null));
}

function viewNeeds() {
  if (svc.projects && !ov.waits && !ov.loading && !ov.error) loadOverview();
  const keys = knownProjects().map((p) => p.key);
  const all = needsItems();
  const pick = state.waitsProject !== "all" && keys.includes(state.waitsProject) ? state.waitsProject : "all";
  const of = (k) => all.filter((x) => k === "all" || x.project === k);
  const shown = of(pick);
  // One of yesterday stays while it can still be undone.
  const today = [...ov.answered.filter((x) => x.at >= midnight() || canUndo(x)).map((x) => ({ at: x.at, project: x.project, el: () => answeredItem(x) })), ...decidedToday().map((d) => ({ at: d.decided_at, project: d.project, el: () => decidedItem(d) }))]
    .filter((x) => pick === "all" || x.project === pick).sort((a, b) => b.at.localeCompare(a.at));
  // Not read: how many is not known, and is never said to be none (Daisy, review B m1).
  const n = (k) => (ov.waits ? ` ${of(k).length}` : "");
  const seg = (v, label) => h("button", { type: "button", "aria-pressed": String(pick === v), "data-fk": `waits/${v}`, onclick: () => { state.waitsProject = v; render(); } }, label, n(v));
  // The band counts all of them, whatever project is picked; nothing while that isn't known, or may be behind.
  const holding = all.filter((x) => tierOf(x) === "hold").length;
  const sub = !ov.waits ? (boardError() ? "Not known right now." : "Reading…") : pageLate() ? [ui.icon("cloud"), lateWords()]
    : all.length ? `${plural(all.length, "item")}, ${holding ? `${holding} ${holding === 1 ? "holds" : "hold"} work up` : "none holds work up"}` : "Nothing waits on you.";
  return ui.screen({ title: "Needs you", sub: h("p", null, sub) }, { banners: [ov.waits && !svc.projects && svc.error ? boardDown(svc.error) : null, staleBanners()], body: [
    h("div", { class: "bar-row" },
      keys.length > 1 ? h("span", { class: "seg filters", role: "group", "aria-label": "Project" }, seg("all", "All projects"), keys.map((k) => seg(k, projectName(k)))) : null,
      // Beside the choices, which count them, only for who can't see those.
      ov.waits ? h("span", { class: `muted${keys.length > 1 ? " vh" : ""}` }, plural(shown.length, "item")) : null),
    namedAsk(),
    h("section", { class: "card needs-page" }, needsBody(shown)),
    today.length ? ui.section("Answered today", { id: "needs-answered", n: ov.waits ? today.length : null },
      h("ul", { class: "list waits" }, today.map((x) => x.el()))) : null,
    h("p", { class: "note" }, "In each group what is urgent first, then the oldest. Answer here, by voice or in the project's conversation: your answer is kept on the item word for word, and the project's lead gets a message. A permission request shows for a day at most, until its worker stops for good; a quiet laptop's requests wait under its banner. A review and a bug open where they are looked at."),
  ] });
}

/** `#needs/<ref>[?project=<key>]` names an ask: whatever project was picked, it is listed, and scrolled to once. */
function needsAddress() {
  state.needsScroll = viewName() === "needs" ? hashPath()[1] || null : null;
  named = null;
  if (state.needsScroll) state.waitsProject = "all";
}
function needsScroll() {
  if (!state.needsScroll) return;
  const all = [...$("view").querySelectorAll("li.need, .named-ask")].filter((el) => el.dataset.ref === state.needsScroll), key = hashFilter("project");
  const el = all.find((x) => x.dataset.id === `${key}/${state.needsScroll}`) ?? all[0];
  if (!el) return;
  state.needsScroll = null;
  underHeader(el);
  named = { id: el.id, y: window.scrollY };
}
/** The ask the address names, once scrolled to, and where the page stood then: his until the page stands elsewhere, which is his scrolling. */
let named = null;
/** Which Needs you was drawn last: its address and the project picked. Another one starts anew. */
let needsDrawn = null;
const needsNow = () => (viewName() === "needs" ? `${location.hash} ${state.waitsProject}` : null);
/**
 * What he is at on Needs you keeps its place on the screen over a draw, whatever comes in or goes above it (BOB-363 2.7). Called
 * before one; what it gives is called after it. That is the ask whose form is open, else the one the address names until he
 * scrolls, else, once the page is scrolled, the first in sight. One that is gone after the draw holds nothing: the next does.
 */
function holdNeeds() {
  const now = needsNow(), same = now !== null && now === needsDrawn;
  needsDrawn = now;
  if (!same) return () => {};
  const y = window.scrollY, top = document.querySelector("header").getBoundingClientRect().bottom;
  if (named && Math.abs(y - named.y) > 1) named = null;
  const seen = [...$("view").querySelectorAll("li.need")].map((el) => ({ id: el.id, at: el.getBoundingClientRect() })).filter(({ at }) => at.bottom > top && at.top < window.innerHeight);
  const first = [state.answering && `w-${state.answering.id}`, named?.id].map((id) => seen.find((x) => x.id === id)).filter(Boolean);
  const held = first.length || y > 0 ? [...first, ...seen] : [];
  return () => {
    const it = held.find((x) => $(x.id)), by = it ? $(it.id).getBoundingClientRect().top - it.at.top : 0;
    if (Math.abs(by) > 0.5) window.scrollBy({ top: by, behavior: "instant" });
    if (named) named.y = window.scrollY;
  };
}
/** The named ask's events, "<project>/<ref>" → oldest first; `askRead`: which ask was read, and with which read of what waits. */
const askEvents = new Map();
let askRead = { id: null, waits: null };
/** Its record as the board has it now, with its events. Where that can't be read, the card has the record alone. */
async function loadAsk(key, ref) {
  const id = `${key}/${ref}`;
  if (askRead.id === id && askRead.waits === ov.waits) return;
  askRead = { id, waits: ov.waits };
  try {
    const got = await boardOp({ op: "get", project: key, ref, history: true });
    if (!got.question) throw new Error(`${ref} isn't on the board`);
    questions.set(id, { ...got.question, edits_seen: questions.get(id)?.edits_seen ?? 0 });
    askEvents.set(id, got.history ?? []);
  } catch {
    askEvents.delete(id);
    return void loadQuestion(key, ref);
  }
  scheduleRender();
}
const ASK_ACT = { ask: "asked", supervisor_ask: "asked", question_edited: "edited", keep: "kept", withdraw: "withdrawn" };
/**
 * An ask's events in the form of a feature's History. An answer by voice is Casper's, whoever wrote it: his words (ADR 0023 §6).
 * So is the undo of one that a tools name wrote, a take-back or a correction by voice: only there does an agent take back an answer (§3).
 */
function askHistory(id, ref, events) {
  const bySeq = new Map(events.map((e) => [e.seq, e])), undone = new Set(events.map((e) => e.undo_of).filter(Boolean));
  const now = (e, field) => e.changes.find((c) => c.field === field)?.new ?? null;
  const spoken = (e) => (e.op === "undo" && e.actor.kind === "agent" ? e.changes.find((c) => c.field === "voice_through")?.old ?? null : null);
  const what = (e) => (e.op === "undo" ? spoken(e) ? `took back his ${bySeq.get(e.undo_of) ? `answer of ${stamp(bySeq.get(e.undo_of).at)}` : "answer"}` : changeLines(e, bySeq.get(e.undo_of))
    : ASK_ACT[e.op] ?? `${e.op === "record_answer" ? "recorded: " : ""}${now(e, "state") === "done" ? `marked ${ref} done` : `answered ${ref}`}`);
  return details(`asked:${id}`, null, ui.summary("History"), h("ol", { class: "events" }, [...events].reverse().map((e) => {
    const how = spoken(e) ? byVoice({ via: "voice", through: spoken(e) }) : byVoice({ via: now(e, "answered_via"), through: now(e, "voice_through") });
    return h("li", { class: undone.has(e.seq) ? "undone" : null, dataset: { seq: e.seq } },
      h("div", { class: "ev-h" }, h("span", { class: "ev-at", title: new Date(e.at).toString() }, stamp(e.at)),
        h("span", { class: "ev-who", title: how ? e.actor.who : null }, how ? `Casper · ${how}` : actorWho(e.actor))),
      h("div", { class: "ev-what" }, what(e)),
      e.reason ? h("div", { class: "ev-why muted" }, `“${e.reason}”`) : null);
  })));
}
/** Where an answer that isn't by voice came from. */
const ANSWERED_VIA = { dashboard: "from the dashboard", conversation: "in the project's conversation" };
/** An ask the address names with its project and that no longer waits: what it was, what he said and how, and its history. */
function namedAsk() {
  const ref = hashPath()[1], key = hashFilter("project");
  if (!ref || !key || !ov.waits || ov.waits.some((w) => w.project === key && w.ref === ref)) return null;
  const id = `${key}/${ref}`;
  loadAsk(key, ref);
  const q = questions.get(id), a = q?.answer, how = a && (byVoice(a) ?? ANSWERED_VIA[a.via]), events = askEvents.get(id);
  const option = a?.key ? q.options?.find((o) => o.key === a.key)?.text ?? a.key : null;
  return h("section", { class: "card waits named-ask", dataset: { ref, id } }, h("div", { class: "top" }, h("b", { class: "id" }, ref), h("span", { class: "muted" }, projectName(key)),
    q && !q.error && q.state !== "open" ? ui.badge("settled", q.state) : null, a ? h("span", { class: "age" }, ago(a.at)) : null),
    !q ? ui.reading(undefined, "card") : q.error ? ui.failed(`${ref} couldn't be read: ${q.error}`, null, { at: "card" })
      : [h("div", { class: "q" }, ticks(q.text)), option ? h("div", null, h("span", { class: "muted" }, "You picked "), ticks(option)) : null, a ? saidQuote(a) : null,
        how ? h("p", { class: "muted" }, `${q.kind === "action" ? "Marked done" : "Answered"} ${how}`) : null, events?.length ? askHistory(id, ref, events) : null]);
}

/** The asks of a project that hold work up, the oldest first; none while they aren't known. */
const holdingAsks = (key) => (ov.waits ?? []).filter((w) => w.project === key && w.blocking).sort((a, b) => a.since.localeCompare(b.since));
/** How far a project is, drawn: on its row here, and on its Progress (track.js). */
const drawing = trackDrawing({ h, s, ui, featureHref, needsHref });
const projectRow = (o) => drawing.row(o, holdingAsks(o.project.key));

// ---------- What is stuck and what settled, as the Overview and a project's Progress say them (BOB-33; ADR 0005) ----------

/** Times as the page says them: "23:10" today, "Sun 23:10" this week, "Mon 9 Nov" before. */
const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const pad2 = (n) => String(n).padStart(2, "0");
function stClock(iso) {
  const d = new Date(iso), now = new Date(brokerNow());
  const hm = `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  const midnightOf = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const back = Math.round((midnightOf(now) - midnightOf(d)) / 86_400_000);
  if (back <= 0) return hm;
  if (back < 7) return `${WD[d.getDay()]} ${hm}`;
  return `${WD[d.getDay()]} ${d.getDate()} ${MON[d.getMonth()]}`;
}
/** A list's whole length: what came and what the board left out past 100. */
const whole = (row, path, list) => list.length + (row.more?.[path] ?? 0);
const sessName = (ss) => `${ss.feature} ${stepName(ss)}`;
const permProject = (p) => workers().find((w) => w.id === p.worker_id)?.project ?? null;

/** A stuck thing in words: its label, the feature it is on, what happened and since when. */
function stuckRun(r) {
  const on = r.session ? sessName(r.session) : "other work";
  const said = { failed: ["Run failed", "bad", "failed"], stopped: ["Run stopped", "warn", "was stopped"], lost: ["Run lost", "warn", "was lost"] }[r.outcome];
  return { tone: said[1], label: said[0], ref: r.session?.feature ?? null, text: `${r.agent}'s run on ${on} ${said[2]}`,
    // The laptop it ran on, from a broker that says it (BOB-44); a lost run is that laptop's restart.
    meta: [r.laptop ? `on ${r.laptop}` : null, r.outcome === "lost" ? "Running when its supervisor restarted; nobody has started it again." : r.reason].filter(Boolean).join(" · ") || null, at: r.ended_at };
}
function stuckCi(c) {
  // Placed on another laptop it is named for it, "land@ubu1" (ADR 0020).
  const land = c.source === "slot" ? /^land(?:@(.+))?$/.exec(c.name) : null;
  const sha = c.sha ? (c.url ? h("a", { href: c.url, target: "_blank", rel: "noopener" }, c.sha.slice(0, 8)) : c.sha.slice(0, 8)) : null;
  const who = c.worker ? workers().find((w) => w.id === c.worker)?.name ?? null : null;
  return land
    ? { tone: "bad", label: "Land failed", ref: c.session?.feature ?? null, text: `${who ? `${who}'s land` : "A land"}${land[1] ? ` on ${land[1]}` : ""} failed`, meta: [[c.name, c.branch].filter(Boolean).join(" · "), sha ? [" · ", sha] : null], at: c.ended_at }
    : { tone: "bad", label: "CI red", ref: c.session?.feature ?? null, text: `${c.name} failed${c.branch ? ` on ${c.branch}` : ""}`, meta: [who, sha ? [who ? " · " : "", sha] : null], at: c.ended_at, ci: true };
}
const stuckAnswered = (x) => ({ tone: "warn", label: "Answered, still holding", ref: x.feature, text: [`${x.ref} was answered `, ago(x.answered_at), `; nothing has started${x.feature ? ` on ${x.feature}` : ""}`], meta: null, at: x.answered_at });
const settledOf = (x) => (x.kind === "runs" ? stuckRun(x.entry) : x.kind === "ci" ? stuckCi(x.entry) : stuckAnswered(x.entry));
const cutLine = (n, newer, link) => h("p", { class: "note cut" }, `and ${n} more, ${newer ? "newer" : "older"}. The board lists ${newer ? "the oldest" : "the newest"} 100.`, link ? [" ", link] : null);

const featLink = (k, ref, label = ref) => h("a", { class: "id", href: featureHref(k, ref) }, label);
// ---------- Triage: a project's backlog items, bugs first (capture 4, 5; spec: Triage) ----------

/** "<project>" → { items, releases, error }: the whole triage list, read once and refetched on board_changed. */
const backlogs = new Map();
/** Items captured from this page, marked "just captured" on the list. */
const capturedHere = new Set();

async function loadBacklog(key) {
  const busy = `triage:${key}`;
  if (svc.loading.has(busy)) return void svc.again.add(busy);
  svc.loading.add(busy);
  try {
    const [releases, items] = await Promise.all([listAll({ op: "list", project: key, of: "releases" }, "releases"), listAll({ op: "list", project: key, of: "backlog" }, "items")]);
    backlogs.set(key, { releases, items, read: true, error: null, at: brokerNow() });
  } catch (err) {
    backlogs.set(key, { ...(backlogs.get(key) ?? { releases: [], items: [], read: false }), error: err.message });
  } finally {
    svc.loading.delete(busy);
  }
  if (screen() === "triage") scheduleRender();
  if (svc.again.delete(busy)) await loadBacklog(key);
}

const DAY = 86_400_000;
const isBug = (d) => d.type === "bug";
/** What an item is: the tone and icon of its tile. */
const ITEM = { bug: ["bad", "bug"], task: ["idle", "action"], chore: ["idle", "rules"], spike: ["idle", "question"] };

/** A project's Triage tab: backlog health on top (`ready`: its `line`, what of it the project's page says; whether that is `known`; and to read it `again`), then its items; with `edit`, Casper's gates. */
function viewTriage(p, edit, ready) {
  const key = p.key;
  const data = backlogs.get(key);
  if (!data && !svc.loading.has(`triage:${key}`)) loadBacklog(key);
  // One that is Done waits for nobody's triage.
  const all = (data?.items ?? []).filter((d) => d.status !== "Done");
  // Releases to filter by and move into: those still open, and any a listed item names.
  const rels = (data?.releases ?? []).filter((r) => r.status !== "closed" || all.some((d) => d.release === r.ref));
  const f = rels.some((r) => r.ref === state.triage.filter) || ["all", "bugs", "none"].includes(state.triage.filter) ? state.triage.filter : "all";
  const pick = (v, label, n) => h("button", { type: "button", "aria-pressed": String(f === v), "data-fk": `triage/${v}`, onclick: () => { state.triage = { filter: v, all: false }; render(); } }, label, " ", h("span", { class: "count" }, n));
  const health = (...figures) => ui.section("Backlog health", { cls: "card health", level: 3 }, ...figures, ready.line);
  const bar = h("div", { class: "bar-row tr-bar" },
    all.length ? h("span", { class: "seg filters", role: "group", "aria-label": "Which items" }, pick("all", "All", all.length), pick("bugs", "Bugs", all.filter(isBug).length),
      rels.map((r) => pick(r.ref, r.ref, all.filter((d) => d.release === r.ref).length)), pick("none", "No release", all.filter((d) => !d.release).length)) : null,
    all.length && rels.length && !edit ? gatesButton(key, "triage", false) : null);
  const done = (out) => (edit ? gated(key, "triage", `Put an item in a release or take it out. Everything else on an item is ${poOf(p)}'s triage.`, ...out) : out);
  // The room of its figures, so the list doesn't move when they come.
  if (!data) return [health(h("div", { class: "totals bones", "aria-hidden": "true" }, h("span", { class: "bone" }, h("i")))), ui.reading(undefined, "page", 6)];
  const out = [];
  if (data.error) { const retry = () => { loadBacklog(key); if (!data.read && !ready.known) ready.again(); render(); }; out.push(data.read ? readAgain(data, retry) : boardDown(data.error, retry)); }
  // Never read: how many there are isn't known, and is never said to be none. What is ready to start still is, when that was read.
  if (!data.read) return done(ready.known ? [...out, health()] : out);
  if (!all.length) {
    out.push(health(), ui.empty(`Nothing to triage in ${p.name}.`, "Capture something with + Capture; it lands here."));
    return done(out);
  }
  const shown = all.filter((d) => f === "all" || (f === "bugs" ? isBug(d) : f === "none" ? !d.release : d.release === f))
    .sort((a, c) => isBug(c) - isBug(a) || a.created_at.localeCompare(c.created_at) || a.ref.localeCompare(c.ref, undefined, { numeric: true }));
  const cut = state.triage.all ? shown : shown.slice(0, 25);
  const ages = all.map((d) => passed(d.created_at)).sort((a, c) => a - c);
  const bugs = all.filter(isBug).length;
  out.push(health(h("div", { class: "totals" },
    h("div", null, h("b", null, all.length), h("span", null, "to triage")),
    h("div", { class: bugs ? "hot" : "" }, h("b", null, bugs), h("span", null, "open bugs")),
    h("div", null, h("b", null, ageWords(ages.at(-1))), h("span", null, "oldest")),
    h("div", null, h("b", null, ageWords(ages[Math.floor(ages.length / 2)])), h("span", null, "median age")),
    h("div", null, h("b", null, ages.filter((ms) => ms < 7 * DAY).length), h("span", null, "captured this week")))), bar);
  const options = [...rels.filter((r) => r.status !== "closed").map((r) => [r.ref, releaseName(r)]), ["", "No release"]];
  // An item in a closed release shows it, selected and not to be picked again (Toad, BOB-8 review 3).
  const optionsOf = (d) => {
    const closed = rels.find((r) => r.ref === d.release && r.status === "closed");
    return closed ? [[closed.ref, releaseName(closed), true], ...options] : options;
  };
  /** One item: what kind it is, its id and title, his words, its release, where it may belong, its age; with `edit` its release is a list. */
  const item = (d) => {
    const fresh = capturedHere.has(`${key}:${d.ref}`), [tone, name] = ITEM[d.type] ?? ITEM.task;
    return h("li", { class: fresh ? "is-open" : null, dataset: { ref: d.ref } }, ui.tile(tone, name),
      h("div", { class: "tr-m" }, h("div", { class: "tr-t" }, h("span", { class: "id" }, d.ref), h("span", { class: "title" }, d.title)),
        d.casper_words ? h("div", { class: "sub said-w" }, h("span", { class: "vh" }, "Casper: "), `“${d.casper_words}”`) : null,
        h("div", { class: "tr-i" }, isBug(d) ? ui.bug(d.blocks_use ? "bug, blocks use" : "bug") : h("span", null, d.type),
          edit ? null : h("span", null, d.release ?? "no release"),
          d.parent_hint ? h("span", { class: "sub" }, "may belong to ", h("a", { href: featureHref(key, d.parent_hint) }, d.parent_hint)) : null,
          fresh ? h("span", { class: "now" }, "just captured, from the dashboard") : null)),
      h("span", { class: "age", title: stamp(d.created_at) }, age(d.created_at)),
      edit ? h("select", { class: "move", "aria-label": `Release of ${d.ref}`, "data-fk": `move/${d.ref}`, onchange: (e) => moveItem(key, data, d, e.target.value || null, e.target) },
        optionsOf(d).map(([v, label, off]) => h("option", { value: v, selected: v === (d.release ?? "") || null, disabled: off || null }, label))) : null);
  };
  out.push(shown.length
    ? h("div", { class: "card tri" }, h("ul", { class: "triage" }, cut.map(item)),
        shown.length > cut.length ? h("div", { class: "fold" }, h("button", { type: "button", onclick: () => { state.triage.all = true; render(); } }, `Show all ${shown.length}`, ui.icon("down"))) : null)
    : ui.empty("No items here.", null, { ic: "search" }));
  out.push(h("p", { class: "note" }, `Bugs first, then oldest first. Triage is ${poOf(p)}'s, with the board tools: slot into a feature, make it a feature, put it in a release or take it out, drop it with a reason; each keeps its id. Putting one in a release is also yours, under Edit your gates.`));
  return done(out);
}

/** Casper's gate on a backlog item: its release (notes 26). Its Undo puts the release before back. */
async function moveItem(key, data, d, to, select) {
  if (select) select.disabled = true;
  const before = d.release ?? null;
  const name = (ref) => (ref ? `in “${data.releases.find((r) => r.ref === ref)?.title ?? ref}”` : "in no release");
  const send = async (release, said, undo) => {
    try {
      const res = await boardOp({ op: "update", project: key, ref: d.ref, set: { release } }, true);
      toast(said, true, undo && res.seq ? undo : null);
    } catch (err) {
      toast(err.message, false);
    }
    await loadBacklog(key);
  };
  await send(to, `${d.ref} is ${name(to)}. Recorded as yours.`, () => send(before, "Undone.", null));
}

// ---------- Capture: one field, on any screen (capture 6; spec: Capture) ----------

/** Captures made while the board was away, sent on the next welcome (README C4). */
const QUEUE = "bobnet.captures";
const queued = () => { try { return JSON.parse(localStorage.getItem(QUEUE) ?? "[]"); } catch { return []; } };
const setQueued = (ops) => (ops.length ? localStorage.setItem(QUEUE, JSON.stringify(ops)) : localStorage.removeItem(QUEUE));
/** The board refused these as they stand: they never go as they are, so each comes back in the dialog (Toad, BOB-8 review 1). */
const REFUSED = new Set(["invalid", "forbidden", "conflict", "bad_frame", "frame_too_large", "secret_detected"]);
const refused = (err) => REFUSED.has(err.code);

/** The first sentence, or line, is the title; the whole text is kept as Casper's words. */
const titleOf = (text) => text.split(/(?<=[.!?])\s|\n/)[0].trim().slice(0, 300);

/** The project on screen, else the one last picked on a page, else the first. */
function captureProject() {
  const keys = (svc.projects ?? []).map((p) => p.key);
  const [v, key] = hashPath();
  if (["project", "library", "usage"].includes(v) && keys.includes(key)) return key;
  return (v === "feature" ? featureRoute()?.p.key : null) ?? (keys.includes(state.project) ? state.project : keys[0]);
}

/** The feature on screen, for a capture's found in: only on the Feature view. */
function foundHere() {
  if (viewName() !== "feature") return null;
  const route = featureRoute();
  if (!route) return null;
  const f = feats.get(`${route.p.key}/${route.ref}`)?.item ?? svc.roadmaps.get(route.p.key)?.features.find((x) => x.ref === route.ref);
  return f ? { ref: f.ref, title: f.title } : null;
}

/** With `back`, a refused capture, its text and choices as Casper made them, and why it was refused. */
function openCapture(back = null) {
  const dlg = $("capture");
  let key = back?.op.project ?? captureProject();
  let bug = back?.op.type === "bug", where = back?.op.bug_where ?? "staging", blocks = !!back?.op.blocks_use;
  // Opened on a feature, it is found there (spec: Capture from the Feature view); every other screen leaves it empty.
  let found = back ? (back.op.found_in ? { ref: back.op.found_in, title: null } : null) : foundHere();
  const nameOf = (k) => svc.projects.find((p) => p.key === k)?.name ?? k;
  const seen = () => { for (const seg of dlg.querySelectorAll(".seg")) showChosen(seg); };
  const keep = (fn) => { const v = $("cap-text")?.value ?? ""; fn(); $("cap-text").value = v; $("cap-text").focus(); seen(); };
  const draw = () => dlg.replaceChildren(h("form", { method: "dialog", onsubmit: (e) => { e.preventDefault(); submit(); } },
    ui.heading("Capture", { id: "capture-h" }),
    back ? h("p", { class: "note refused", role: "alert" }, ui.icon("alert"), h("span", null, `Not captured: ${back.message}`)) : null,
    h("textarea", { id: "cap-text", rows: 4, "aria-label": "What to capture", placeholder: "What is it? A title and a sentence is enough.", required: true }),
    found ? h("p", { class: "found-in" }, h("span", null, `Found in ${found.ref}${found.title ? ` · ${found.title}` : ""}`),
      h("button", { type: "button", class: "x", "aria-label": `Not found in ${found.ref}`, onclick: () => keep(() => { found = null; draw(); }) }, "×")) : null,
    svc.projects.length > 1 ? h("div", { class: "opt" }, h("span", null, "Project"), h("span", { class: "seg", role: "group", "aria-label": "Project" }, svc.projects.map((p) => h("button", { type: "button", "aria-pressed": String(p.key === key), onclick: () => keep(() => { if (p.key !== key) found = null; key = p.key; draw(); }) }, p.name)))) : null,
    h("div", { class: "opt" }, h("span", null, "Is it a bug?"), h("span", { class: "seg", role: "group", "aria-label": "Is it a bug?" },
      h("button", { type: "button", "aria-pressed": String(!bug), onclick: () => keep(() => { bug = false; draw(); }) }, "No"),
      h("button", { type: "button", "aria-pressed": String(bug), onclick: () => keep(() => { bug = true; draw(); }) }, "Bug"))),
    bug ? h("div", { class: "opt" }, h("span", null, "Where"), h("span", { class: "seg", role: "group", "aria-label": "Where" }, ["staging", "production"].map((w) => h("button", { type: "button", "aria-pressed": String(where === w), onclick: () => keep(() => { where = w; draw(); }) }, w))),
      h("label", { class: "check" }, h("input", { type: "checkbox", id: "cap-blocks", checked: blocks || null, onchange: (e) => keep(() => { blocks = e.target.checked; draw(); }) }), "Blocks use")) : null,
    h("p", { class: "note" }, bug && blocks ? "A bug that blocks use also goes on Needs you until it is slotted or closed." : `It goes to ${nameOf(key)}'s triage list, with your words as you typed them. Release and feature are set at triage.`),
    h("div", { class: "foot" }, button("Cancel", "", () => dlg.close()), h("button", { type: "submit", class: "primary" }, "Capture"))));
  const submit = () => {
    const text = $("cap-text").value.trim();
    if (!text) return $("cap-text").focus();
    dlg.close();
    capture(key, nameOf(key), {
      op: "capture", project: key, capture_id: crypto.randomUUID(), title: titleOf(text), casper_words: text, type: bug ? "bug" : "task",
      ...(bug ? { bug_where: where, ...(blocks ? { blocks_use: true } : {}) } : {}),
      ...(found ? { found_in: found.ref } : {}),
    });
  };
  draw();
  if (back) $("cap-text").value = back.op.casper_words;
  if (typeof dlg.showModal === "function") dlg.showModal();
  else dlg.setAttribute("open", "");
  seen();
  $("cap-text").focus();
}

/** Never asks back: with the board away, it waits on this device and goes when the board is back. */
async function capture(key, name, op) {
  // A bug that blocks use also waits on Casper (spec: Capture; BOB-8 as built, gap 3).
  const also = op.blocks_use ? ", and on Needs you" : "";
  if (!ws || ws.readyState !== WebSocket.OPEN) {
    setQueued([...queued(), op]);
    return toast(`Captured. It waits on this device and goes to ${name}'s triage list when the board is back.`);
  }
  try {
    const res = await boardOp(op, true);
    capturedHere.add(`${key}:${res.ref}`);
    toast(`Captured as ${res.ref} in ${name}'s triage list${also}.`);
  } catch (err) {
    if (refused(err)) return openCapture({ op, message: err.message });
    // The board away, or the socket: it waits here under its capture_id, which the board takes once.
    setQueued([...queued(), op]);
    return toast(`Captured. It waits on this device and goes to ${name}'s triage list when the board is back.`);
  }
  if (backlogs.has(key)) await loadBacklog(key);
}

/** Sends what waited on this device; each leaves the queue once the board has answered it. */
async function flushCaptures() {
  const ops = queued();
  let sent = 0;
  for (const op of ops) {
    try {
      const res = await boardOp(op, true);
      capturedHere.add(`${op.project}:${res.ref}`);
      sent++;
    } catch (err) {
      // Still away: the rest wait for the next welcome.
      if (!refused(err)) return;
      setQueued(queued().filter((x) => x.capture_id !== op.capture_id));
      // One refusal at a time in the dialog; once Casper has sent it again or let it go, the rest go.
      if (sent) toast(`Sent ${plural(sent, "capture")} that waited on this device.`);
      const dlg = $("capture");
      const show = () => {
        dlg.addEventListener("close", () => flushCaptures(), { once: true });
        openCapture({ op, message: err.message });
      };
      // Not over a capture Casper is typing (Toad, BOB-10 review 6): it opens once he has closed that one.
      if (dlg.open) dlg.addEventListener("close", show, { once: true });
      else show();
      return;
    }
    setQueued(queued().filter((x) => x.capture_id !== op.capture_id));
    if (backlogs.has(op.project)) loadBacklog(op.project);
  }
  if (sent) toast(`Sent ${plural(sent, "capture")} that waited on this device.`);
}

// ---------- Rendering: usage ----------

const quantile = (xs, q) => { const v = [...xs].sort((a, c) => a - c); const i = (v.length - 1) * q; return v[Math.floor(i)] + (v[Math.ceil(i)] - v[Math.floor(i)]) * (i % 1); };
function niceStep(max, n = 4) { const step0 = max / n, mag = 10 ** Math.floor(Math.log10(step0 || 1)); return [1, 2, 2.5, 5, 10].map((x) => x * mag).find((x) => x >= step0); }
/** The chart's drawing width: the page's column less the card's padding, so its text stays at its set size. */
function chartWidth() { const w = ($("view")?.clientWidth || 760) - (window.innerWidth <= 760 ? 24 : 32) - 30; return Math.max(280, Math.min(720, Math.round(w))); }

/** A role's runs as one line: the call count carries on, and each new worker starts from a small context again. */
function roleLine(runs) {
  const pts = [], resets = [];
  for (const r of runs.filter((x) => x.ctx?.length)) { if (pts.length) resets.push({ at: pts.length + 1, resumed: !!r.resumed }); for (const v of callLine(r).pts) pts.push(v); }
  return { pts, resets };
}

/** Pauses re-rendering while the pointer is over a chart, so its tooltip isn't rebuilt from under it. */
let holdRender = false;

/** The context-per-call chart itself: lines, the band, labels at line ends and a tooltip; the caller adds its controls and key. */
function plotChart(series, band) {
  const W = chartWidth(), H = W < 500 ? 240 : 260, L = 46, R = W < 500 ? 16 : 140, T = 14, B = 28;
  const xMax = Math.max(10, ...series.map((x) => x.pts.length), band?.length ?? 0);
  const yMax0 = [...series.flatMap((x) => x.pts), ...(band ?? []).map((x) => x[2])].reduce((a, b) => Math.max(a, b ?? 0), 1);
  const step = niceStep(yMax0), yMax = Math.ceil(yMax0 / step) * step;
  const yt = Array.from({ length: Math.round(yMax / step) + 1 }, (_, i) => i * step);
  const xs = niceStep(xMax, W < 500 ? 4 : 6), xt = Array.from({ length: Math.floor(xMax / xs) + 1 }, (_, i) => i * xs);
  const x = (i) => L + (i / xMax) * (W - L - R), y = (v) => T + (1 - v / yMax) * (H - T - B);
  const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "Context size per call" });
  svg.append(s("g", { class: "grid" }, ...yt.map((v) => s("line", { x1: L, x2: W - R, y1: y(v), y2: y(v) }))));
  svg.append(s("g", { class: "axis" }, ...yt.map((v) => s("text", { x: L - 6, y: y(v) + 4, "text-anchor": "end" }, fmtTokens(v))), ...xt.map((v) => s("text", { x: x(v), y: H - 8, "text-anchor": "middle" }, String(v))), s("text", { x: W - R, y: H - 8, dx: 6 }, "calls")));
  if (band?.length) {
    svg.append(s("polygon", { points: [...band.map((q, i) => `${x(i + 1)},${y(q[2])}`), ...band.map((q, i) => `${x(i + 1)},${y(q[0])}`).reverse()].join(" "), fill: "var(--idle)", "fill-opacity": 0.18 }));
    svg.append(s("polyline", { points: band.map((q, i) => `${x(i + 1)},${y(q[1])}`).join(" "), fill: "none", stroke: "var(--idle)", "stroke-width": 1.5 }));
  }
  const dash = { solid: null, dash: "6 4", dot: "1.5 4" };
  const labels = [];
  for (const sr of series) {
    if (!sr.pts.length) continue;
    // A role's line breaks at each new worker, so the drop reads as a restart, not a fall.
    const cuts = [0, ...(sr.resets ?? []).map((r) => r.at - 1), sr.pts.length];
    for (let k = 0; k < cuts.length - 1; k++) {
      svg.append(s("polyline", { points: thin(sr.pts.slice(cuts[k], cuts[k + 1]).map((v, j) => [cuts[k] + j + 1, v]).filter(([, v]) => v !== null)).map(([c, v]) => `${x(c)},${y(v)}`).join(" "), fill: "none", stroke: sr.color, "stroke-width": sr.w, "stroke-dasharray": dash[sr.style], "stroke-linejoin": "round", "stroke-linecap": "round", "stroke-opacity": sr.op ?? 1 }));
    }
    for (const r of sr.resets ?? []) svg.append(s("line", { x1: x(r.at - 0.5), x2: x(r.at - 0.5), y1: T, y2: H - B, stroke: sr.color, "stroke-width": 1, "stroke-dasharray": "2 3", "stroke-opacity": 0.6 }));
    labels.push({ y: y(sr.pts.at(-1)), x: x(sr.pts.length), text: sr.name, m: sr.style !== "solid" });
  }
  // Direct labels at line ends when there are few enough to read, nudged apart; the key carries them otherwise.
  if (labels.length <= 4 && R > 60) {
    labels.sort((a, c) => a.y - c.y);
    for (let i = 1; i < labels.length; i++) if (labels[i].y - labels[i - 1].y < 14) labels[i].y = labels[i - 1].y + 14;
    for (const l of labels) svg.append(s("text", { class: `lab${l.m ? " m" : ""}`, x: l.x + 6, y: l.y + 4 }, l.text));
  }
  const cross = s("line", { y1: T, y2: H - B, stroke: "var(--muted)", "stroke-width": 1, visibility: "hidden" });
  const hit = s("rect", { x: L, y: T, width: W - L - R, height: H - T - B, fill: "transparent" });
  svg.append(cross, hit);
  const tip = h("div", { class: "tip", hidden: true });
  const wrap = h("div", { class: "chart" });
  const leave = () => { tip.hidden = true; cross.setAttribute("visibility", "hidden"); holdRender = false; };
  const move = (ev) => {
    holdRender = true;
    const r = svg.getBoundingClientRect(), px = ((ev.clientX - r.left) / r.width) * W;
    const i = Math.round(((px - L) / (W - L - R)) * xMax);
    if (i < 1 || i > xMax) return leave();
    cross.setAttribute("x1", x(i)); cross.setAttribute("x2", x(i)); cross.setAttribute("visibility", "visible");
    const rows = series.filter((sr) => sr.pts.length >= i && sr.pts[i - 1] !== null).map((sr) => [sr, sr.pts[i - 1]]).sort((a, c) => c[1] - a[1]).slice(0, 6);
    tip.replaceChildren(h("b", null, `Call ${i}`), ...rows.map(([sr, v]) => h("div", { class: "row" }, h("span", null, h("i", { class: sr.style === "solid" ? "" : "dash", style: `--k:${sr.color}` }), sr.tip ?? sr.name), h("span", null, fmtTokens(v)))),
      band?.[i - 1] ? h("div", { class: "row muted" }, h("span", null, "earlier runs, median"), h("span", null, fmtTokens(band[i - 1][1]))) : null);
    tip.hidden = false;
    const wr = wrap.getBoundingClientRect();
    tip.style.left = `${Math.min(ev.clientX - wr.left + 14, wr.width - 200)}px`;
    tip.style.top = `${ev.clientY - wr.top + 10}px`;
  };
  hit.addEventListener("pointermove", move);
  hit.addEventListener("pointerdown", move);
  hit.addEventListener("pointerleave", leave);
  return { svg, tip, wrap };
}

// ---------- Usage: a graph per project, weighed, what runs now, a day's detail (BOB-121 spec 2.9; ADR 0014) ----------

const WEIGH = "bobnet.weigh";
const SPANS = [14, 30];
/** A link's weighing and span hold for the page, and don't change the device's. */
function hashFilters() {
  const of = hashFilter("weigh"), span = Number(hashFilter("days"));
  if (of !== null) state.weigh = of === "1";
  if (SPANS.includes(span)) state.span = span;
  // `#usage/<project>/<day>` opens that day's detail, and the card it is in is scrolled to; with
  // `/<feature>/<kind>/<label>[/<agent>]`, each part encoded, that session's panel and agent (BOB-211 §2.8).
  const [v, key, d, feature, kind, label, agent] = hashPath().map((x) => { try { return decodeURIComponent(x); } catch { return x; } });
  if (v !== "usage" || !key) return;
  state.usageScroll = key;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d ?? "")) return;
  state.usageDay.set(key, d);
  if (feature && kind && label) state.usageSession.set(key, { feature, kind, label });
  else state.usageSession.delete(key);
  if (feature && kind && label && agent) state.usageAgent.set(key, agent);
  else state.usageAgent.delete(key);
}
/** Usage's path for a project's card as it stands: its day, the session open and the agent picked, each part encoded. */
function usagePath(key) {
  const day = state.usageDay.get(key), ss = day && state.usageSession.get(key), agent = ss && state.usageAgent.get(key);
  return ["usage", ...(day ? [key, day] : []), ...(ss ? [ss.feature, ss.kind, ss.label] : []), ...(agent ? [agent] : [])].map(encodeURIComponent).join("/");
}
/** Sets one of the hash's filters, in place, and keeps the others and the path. */
function setFilter(name, value) {
  const q = new URLSearchParams(location.hash.split("?")[1] ?? "");
  q.set(name, value);
  history.replaceState(null, "", `#${hashPath().join("/")}?${q}`);
}
/** Takes another path in place, and keeps the filters. */
function setPath(path) {
  const q = location.hash.split("?")[1];
  history.replaceState(null, "", `#${path}${q ? `?${q}` : ""}`);
}
function setWeigh(on) {
  state.weigh = on;
  try { localStorage.setItem(WEIGH, on ? "1" : "0"); } catch {}
  setFilter("weigh", on ? 1 : 0);
  render();
}
function setSpan(days) {
  state.span = days;
  // A day before the new period has nothing to show in it.
  const first = new Date(brokerNow());
  first.setDate(first.getDate() - days + 1);
  for (const [key, day] of state.usageDay) {
    if (day >= localDay(first)) continue;
    state.usageDay.delete(key);
    state.usageSession.delete(key);
    state.usageAgent.delete(key);
    if (hashPath()[1] === key) setPath("usage");
  }
  setFilter("days", days);
  render();
}
/** A usage figure as the toggle shows it: a point, or a by_model, by_role or top row (whose `raw` is one number). */
const usageFigure = (x) => (state.weigh ? x.weighted : typeof x.raw === "number" ? x.raw : totalTokens(x.raw));

const TOKEN_KINDS = ["input", "output", "cache_read", "cache_write"];
/** A model's row of the read's weights, by the board's rule: its full id, an alias, its family's current model; else null. */
function weightRow(model, rows) {
  const m = (model ?? "").trim().toLowerCase().replace(/\[[^\]]*\]$/, "");
  const alias = rows.find((r) => r.alias !== null && r.alias === m);
  if (alias) return alias;
  const id = /^claude-([a-z]+)-(\d{1,2}(?:-\d{1,2})?)(?:-\d{8})?$/.exec(m);
  return id ? (rows.find((r) => r.model === `claude-${id[1]}-${id[2]}`) ?? rows.find((r) => r.alias === id[1]) ?? null) : null;
}
/** Tokens weighed as the board weighs them; an unknown model's count at ×1. */
function weighTokens(tokens, model, rows) {
  const row = weightRow(model, rows), raw = totalTokens(tokens);
  return row ? { weighted: TOKEN_KINDS.reduce((sum, k) => sum + tokens[k] * row[k], 0), unknown: 0 } : { weighted: raw, unknown: raw };
}

/** The zone the usage reads are asked in: this device's, so a day starts at its own midnight. */
const usageTz = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const dayStart = (day) => new Date(`${day}T00:00:00`).getTime();
function localDay(t) {
  const d = new Date(t), two = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}

/** A project's workers whose run the board doesn't have yet: the laptop reports' running, queued and waiting. */
const liveWorkers = (key) => workers().filter((w) => w.project === key && [...ACTIVE, "queued"].includes(w.state));
/** How much of a running worker came before today, 0 to 1, by wall time to its laptop's last report: what a quiet laptop last said is not today's (Toad, review B minor 5). */
function beforeToday(w, today) {
  const start = Date.parse(w.started_at), midnight = dayStart(today);
  const at = Math.min(brokerNow(), Date.parse(state.laptops.get(w.laptop)?.at ?? "") || Infinity);
  return at > start ? Math.min(1, Math.max(0, (midnight - start) / (at - start))) : start < midnight ? 1 : 0;
}

/** A worker's declared session as a session ref, null with none or one that names no kind ("<feature> <kind> <label>"). */
function declaredRef(w) {
  const ss = sessionOf(w), [kind, ...label] = ss?.label.split(" ") ?? [];
  return ss && label.length ? { feature: ss.feature, kind, label: label.join(" ") } : null;
}
/** A feature's title, from what the page has read: a usage day's `top`, the feature's own read, its roadmap; else null. */
function featureTitle(key, ref, series = null) {
  const top = series?.points.flatMap((pt) => pt.top).find((t) => t.session?.feature === ref && t.feature_title);
  return top?.feature_title ?? feats.get(`${key}/${ref}`)?.item?.title ?? svc.roadmaps.get(key)?.features?.find((f) => f.ref === ref)?.title ?? null;
}

/**
 * A project's series with what runs now in today's point (`so_far`): each worker's share of today, by
 * wall time, weighed with the read's own table. `top` keeps the board's, of runs that ended, and a
 * worker's declared session takes its share too (`live`); work that declared none is the bar's rest
 * (BOB-211 §3). A reply from before midnight has no today in it, and takes none.
 */
function usageSoFar(reply, key) {
  const series = reply.projects.find((p) => p.project === key);
  const today = reply.days.at(-1);
  if (!series || today !== localDay(brokerNow())) return series ?? null;
  const last = series.points.at(-1);
  const pt = { ...last, raw: { ...last.raw }, by_model: last.by_model.map((m) => ({ ...m })), by_role: last.by_role.map((r) => ({ ...r })), top: last.top.map((t) => ({ ...t })), so_far: true };
  const add = (list, field, name, row) => {
    const e = list.find((x) => x[field] === name) ?? list[list.push({ [field]: name, raw: 0, weighted: 0, ...(field === "role" ? { calls: 0 } : {}) }) - 1];
    for (const [k, v] of Object.entries(row)) e[k] += v;
  };
  for (const w of liveWorkers(key)) {
    if (!w.started_at) continue;
    const before = beforeToday(w, today);
    const part = (n) => n - Math.round(n * before);
    const whole = typeof w.tokens === "number" ? { input: w.tokens, output: 0, cache_read: 0, cache_write: 0 } : w.tokens;
    const tokens = Object.fromEntries(TOKEN_KINDS.map((k) => [k, part(whole[k])]));
    const raw = totalTokens(tokens), calls = part(w.calls ?? 0);
    const { weighted, unknown } = weighTokens(tokens, w.model, reply.weights.rows);
    for (const k of TOKEN_KINDS) pt.raw[k] += tokens[k];
    pt.weighted += weighted;
    pt.unknown += unknown;
    pt.calls += calls;
    if (raw) add(pt.by_model, "model", weightRow(w.model, reply.weights.rows)?.model ?? (w.model || "unknown"), { raw, weighted });
    if (raw || calls) add(pt.by_role, "role", w.role, { raw, weighted, calls });
    const ref = declaredRef(w);
    if (!ref || !raw) continue;
    const e = pt.top.find((t) => t.session && partId(t.session) === partId(ref)) ?? pt.top[pt.top.push({ session: ref, feature_title: featureTitle(key, ref.feature, series), raw: 0, weighted: 0 }) - 1];
    Object.assign(e, { raw: e.raw + raw, weighted: e.weighted + weighted, live: true });
  }
  for (const x of [pt, ...pt.by_model, ...pt.by_role, ...pt.top]) x.weighted = Math.round(x.weighted);
  for (const list of [pt.by_model, pt.by_role]) list.sort((a, b) => b.raw - a.raw || b.weighted - a.weighted);
  return { ...series, points: [...series.points.slice(0, -1), pt] };
}

/** Board reads a page keeps, by id: { op, project (null: every one), shown, reply, error, code (the error's), loading, old, at (asked), read, day }. */
const reads = new Map();
const READ_AGAIN_MS = 30_000;
/** A read asked once and kept; `again` is Retry's. Read again once the board has changed, and when the day turns. */
function keptRead(op, project, shown, again = false) {
  const id = JSON.stringify(op), today = localDay(brokerNow());
  const e = reads.get(id) ?? { op, project, shown, reply: null, error: null, loading: false, old: true, at: 0, read: 0, day: today };
  reads.set(id, e);
  const turned = e.reply && e.day !== today && Date.now() - e.at > READ_AGAIN_MS;
  if (!e.loading && (again || e.old || turned)) void readKept(e);
  return e;
}
/** What was read of it, without reading it. */
const keptReply = (op) => reads.get(JSON.stringify(op))?.reply ?? null;
async function readKept(e) {
  Object.assign(e, { loading: true, old: false, at: Date.now() });
  try {
    const reply = await boardOp(e.op);
    Object.assign(e, { reply, error: null, read: Date.now(), day: localDay(brokerNow()) });
  } catch (err) {
    // What was read stays; with nothing read yet it is said, never drawn as none.
    Object.assign(e, { error: err.message, code: err.code ?? null });
  } finally {
    e.loading = false;
  }
  scheduleRender();
  // A change while it read: read again, if a page still shows it.
  if (e.old && e.shown()) await readKept(e);
}
/** A run that ended leaves its laptop's report for the board: its project's reads are read again, those that show at once (Toad, review B minor 5). */
function readsChanged(project = null) {
  for (const e of reads.values()) {
    if (project !== null && e.project !== null && e.project !== project) continue;
    e.old = true;
    if (e.shown() && !e.loading) void readKept(e);
  }
}
/** The usage read of every project (key null), as Usage shows it, or of one, as its page does. */
const usageRead = (key, days, again = false) => keptRead({ op: "usage", ...(key ? { project: key } : {}), days, tz: usageTz() }, key,
  key ? () => pages.shows(key) && screen() === "progress" : () => viewName() === "usage" && days === state.span, again);

const dayDate = (d) => new Date(`${d}T00:00:00`);
/** A usage day in words: "13 Nov", "Fri 13 Nov". */
const shortDay = (d) => `${dayDate(d).getDate()} ${MON[dayDate(d).getMonth()]}`;
const wordDay = (d) => `${WD[dayDate(d).getDay()]} ${shortDay(d)}`;
/** "Opus 5.5" from the table's id; another name as it is. */
const modelLabel = (id) => id.replace(/^claude-([a-z])([a-z]+)-(\d+)(?:-(\d+))?$/, (_, a, rest, n, m) => `${a.toUpperCase()}${rest} ${n}${m ? `.${m}` : ""}`);
/** A model in a day's split: its alias ("opus"), else its id without "claude-"; the undeclared "unnamed model". */
const modelShort = (model, rows) => (model === "unknown" ? "unnamed model" : rows.find((r) => r.model === model)?.alias ?? model.replace(/^claude-/, ""));
const tokensWord = () => (state.weigh ? "Sonnet-equivalent tokens" : "tokens");

/** The median day of those with work (ADR 0014 §3a), null under three: a day with none isn't one to compare with. */
const medianDay = (worked) => (worked.length < 3 ? null : quantile(worked, 0.5));
/** A series' figures as the switch shows them: each day's, their total, the median day (of the days with raw tokens), and the spikes (over twice it, and over 4M). */
function usageFigures(series, days) {
  const vals = series.points.map(usageFigure), median = medianDay(vals.filter((_, i) => totalTokens(series.points[i].raw) > 0));
  return { vals, median, total: vals.reduce((a, b) => a + b, 0), spikes: median === null ? [] : days.map((d, i) => ({ day: d, v: vals[i] })).filter((x) => x.v > 2 * median && x.v > 4e6) };
}

/** What the figures are, in Toad's words (ADR 0014 §1); the ratios from the read's own table. */
function weighSays(weights) {
  const of = (alias) => weights.rows.find((r) => r.alias === alias);
  if (!state.weigh) return "Raw tokens: input, output, cache reads and writes as reported, every model counted the same.";
  const each = ["opus", "haiku", "fable"].map(of).filter(Boolean).map((r) => `${modelLabel(r.model)} ×${r.input}`).join(", ");
  return `Sonnet-equivalent: each model's tokens count at its list-price ratio to ${modelLabel(of("sonnet")?.model ?? "Sonnet")} (${each}). Effort isn't weighted: higher effort already shows as more tokens. Tokens only, nothing is priced.`;
}
/** The table the figures are weighed with, drawn from the read, so the page and the board can't disagree. */
function whatsFactored(weights) {
  return details("factored", { class: "factored" }, ui.summary("What's factored"),
    h("div", { class: "table-wrap" }, h("table", null,
      h("thead", null, h("tr", null, ["Model", "Input", "Output", "Cache write", "Cache read"].map((t, i) => h("th", { class: i ? "num" : null }, t)))),
      h("tbody", null, weights.rows.map((r) => h("tr", null, h("td", null, modelLabel(r.model), r.alias ? h("span", { class: "muted" }, ` (${r.alias})`) : null),
        [r.input, r.output, r.cache_write, r.cache_read].map((v) => h("td", { class: "num" }, `×${v}`))))))),
    h("p", { class: "note" }, `Ratios of each model's list price to Sonnet 5.5's, per kind of token, read ${weights.read_at}. Effort is ×1 at every level. A model not in the table counts ×1 and is named under its graph.`));
}
/** The table to weigh a running worker's tokens by: of any usage read kept, else this project's. */
const weightsNow = (key) => ([...reads.values()].find((e) => e.reply?.weights)?.reply ?? usageRead(key, PAGE_DAYS).reply)?.weights ?? null;
const weighSwitch = () => h("span", { class: "seg weigh", role: "group", "aria-label": "Weigh by model" },
  [[false, "Raw tokens"], [true, "Sonnet-equivalent"]].map(([on, label]) => h("button", { type: "button", "aria-pressed": String(state.weigh === on), "data-fk": `weigh/${on}`, onclick: () => setWeigh(on) }, label)));

/** The graph's drawing width in a column of the page (`cols` of them), so its text stays at its set size. */
function usageWidth(cols) {
  // tokens.css's --page and --gutter, .ugrid's gap and a card's own room.
  const gutter = window.innerWidth >= 1200 ? 32 : window.innerWidth >= 760 ? 24 : 16;
  const page = Math.min(1240, ($("view")?.clientWidth || 760) - 2 * gutter);
  return Math.max(260, Math.round((page - 16 * (cols - 1)) / cols) - 32);
}
/** Picks a day on a project's graph, or lets it go: a tap or Enter on its bar, or its spike's button. On Usage the day is in the link. */
function pickDay(key, day) {
  // Its bar again lets the day go; with a session open, it closes that and keeps the day.
  if (state.usageDay.get(key) === day && !state.usageSession.has(key)) return letDayGo(key);
  state.usageDay.set(key, day);
  state.usageSession.delete(key);
  state.usageAgent.delete(key);
  setPath(usagePath(key));
  render();
}
/** Lets a project's picked day go, its detail with it; the keyboard goes back to its bar. */
function letDayGo(key) {
  const day = state.usageDay.get(key);
  state.usageDay.delete(key);
  state.usageSession.delete(key);
  state.usageAgent.delete(key);
  if (viewName() === "usage" && hashPath()[1] === key) setPath("usage");
  render();
  focusKey(`bar/${key}/${day}`);
}
/** Opens a session's panel in a Usage card, on its day (BOB-211 §2.3): the keyboard goes to its ×, or stays on the bar it came from. */
function openSession(key, day, ref, keys = false) {
  state.usageDay.set(key, day);
  state.usageStop.set(key, day);
  state.usageSession.set(key, { feature: ref.feature, kind: ref.kind, label: ref.label });
  state.usageAgent.delete(key);
  setPath(usagePath(key));
  render();
  if (keys) return focusKey(`bar/${key}/${day}`);
  focusKey(`sp-x/${key}`);
  $("view").querySelector(`.ucard[data-project="${CSS.escape(key)}"] .sp`)?.scrollIntoView?.({ block: "nearest" });
}
/** Closes a card's session panel, the day's detail back in its place; the keyboard goes to the session's row. */
function closeSession(key) {
  const ref = state.usageSession.get(key);
  state.usageSession.delete(key);
  state.usageAgent.delete(key);
  setPath(usagePath(key));
  render();
  if (ref) focusKey(`ss/${key}/${partId(ref)}`);
}
/** Picks an agent in a session's panel, or All agents (null, or the picked one again); `fk` keeps the keyboard where it was. */
function pickAgent(key, name, fk) {
  if (name && name !== state.usageAgent.get(key)) state.usageAgent.set(key, name);
  else state.usageAgent.delete(key);
  setPath(usagePath(key));
  render();
  focusKey(fk);
}
/** Brings a link's card into view, once it is drawn. */
function usageScroll() {
  if (!state.usageScroll || viewName() !== "usage") return;
  const el = [...$("view").querySelectorAll(".ucard")].find((c) => c.dataset.project === state.usageScroll);
  if (!el) return;
  state.usageScroll = null;
  underHeader(el);
}

/** A tick: "1.5k" under 10k, so two ticks never read the same. */
const fmtTick = (n) => (n >= 1e3 && n < 1e4 && n % 1e3 ? `${+(n / 1e3).toFixed(2)}k` : fmtTokens(n));
/** The day before or after the picked one: its ‹ and ›, for a phone where a bar is 9 px wide. */
function stepDay(key, days, by) {
  const day = days[days.indexOf(state.usageDay.get(key)) + by];
  if (!day) return;
  state.usageDay.set(key, day);
  state.usageStop.set(key, day);
  state.usageSession.delete(key);
  state.usageAgent.delete(key);
  setPath(usagePath(key));
  render();
  // At an end its own button is off: the other keeps the keyboard.
  if (!days[days.indexOf(day) + by]) focusKey(`step/${key}/${-by}`);
}
/** A session's id in a day's parts and in Usage's link: "<feature>/<kind>/<label>". */
const partId = (ss) => `${ss.feature}/${ss.kind}/${ss.label}`;
/** The strength of a bar's parts: its three sessions, biggest first, and the rest (BOB-211 §2.1). */
const PART_SHADE = { 0: 1, 1: 0.66, 2: 0.42, rest: 0.34 };
/**
 * A day's bar in parts, bottom up (BOB-211 §2.1): the 3 biggest of `top` by the figure shown, then the
 * rest of the day, clamped at 0 (the read rounds each entry). Work outside any session among the three
 * is its own part, never the rest's.
 */
function dayParts(pt) {
  const named = pt.top.map((e) => ({ ...e, v: usageFigure(e) })).filter((e) => e.v > 0).sort((a, b) => b.v - a.v).slice(0, 3);
  const rest = Math.max(0, usageFigure(pt) - named.reduce((n, e) => n + e.v, 0));
  return [...named.map((e, rank) => ({ ...e, rank, id: e.session ? partId(e.session) : "none" })), ...(rest > 0 ? [{ session: null, rest: true, v: rest, rank: 3, id: "rest" }] : [])];
}
/** The room at a chart's left for its scale: "800.0M" in the page's font, whole. 46 cut its first digit (BOB-403). */
const SCALE_W = 54;
/** One project's days as bars, on its own scale, each in its sessions' parts: a spike with an amber foot and its value, today's lighter, the picked one outlined; the median day dashed. */
function usageBars(key, series, days, W) {
  const { vals, spikes, median } = usageFigures(series, days);
  const max = Math.max(1, ...vals) * 1.12, step = niceStep(max, 4), top = Math.ceil(max / step) * step;
  const H = 160, L = SCALE_W, R = 8, B = 22, T = 18, bw = (W - L - R) / days.length;
  const x = (i) => L + i * bw, y = (v) => T + (1 - v / top) * (H - T - B);
  const any = vals.some((v) => v > 0), picked = state.usageDay.get(key), today = localDay(brokerNow());
  if (!any) return h("p", { class: "u-none" }, `No tokens in these ${days.length} days.`);
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
  // A spike's value is on top of it, left out where it would be over a taller bar; of two that would meet, the larger's shows.
  const half = 22, labelled = [];
  const overBar = (i, cx) => vals.some((v, j) => j !== i && v > vals[i] && x(j) + bw * 0.85 > cx - half && x(j) + bw * 0.15 < cx + half);
  for (const sp of [...spikes].sort((a, b) => b.v - a.v)) {
    const i = days.indexOf(sp.day), cx = Math.min(W - half, Math.max(L + half, x(i) + bw / 2));
    if (!overBar(i, cx) && !labelled.some((l) => Math.abs(l.cx - cx) < 2 * half + 4 && Math.abs(y(l.v) - y(sp.v)) < 16)) labelled.push({ i, cx, v: sp.v });
  }
  // A graph is one tab stop: the day last on, else the picked one, else the last.
  const stop = [state.usageStop.get(key), picked, days.at(-1)].find((d) => days.includes(d));
  // With a mouse each part is its own target, the column's width, and names its session in a tip; on a touch screen
  // the bar is one target (a phone's is 9 px wide), and a tap lists the day's sessions under it (BOB-211 §2.1).
  const fine = finePointer(), open = state.usageSession.get(key);
  const wrap = h("div", { class: "ugraph" }), tip = h("div", { class: "tip u-tip", role: "status", hidden: true });
  const showTip = (p, i, yTop) => {
    tip.replaceChildren(...partTip(key, series, days, p, i));
    tip.hidden = false;
    // Beside the bar, never over it: to its right, else to its left; level with the part, inside the graph.
    const cw = wrap.clientWidth || W, k = cw / W, tw = Math.min(240, cw), right = (x(i) + bw * 0.85) * k + 8, left = (x(i) + bw * 0.15) * k - 8 - tw;
    tip.style.left = `${right + tw <= cw ? right : Math.max(0, left)}px`;
    tip.style.top = `${Math.max(0, Math.min(yTop * k - 20, H * k - 130))}px`;
    lightParts(wrap, p.session ? p.id : null);
  };
  const hideTip = () => { tip.hidden = true; lightParts(wrap, null); };
  const bars = days.map((d, i) => {
    const v = vals[i], spike = spikes.some((sp) => sp.day === d), so = d === today, parts = dayParts(series.points[i]);
    const named = parts.filter((p) => !p.rest).map((p) => `${p.session ? sessName(p.session) : "outside any session"} ${fmtTokens(p.v)}`);
    const said = `${wordDay(d)}${so ? ", so far" : ""}: ${fmtTokens(v)} ${tokensWord()}${spike ? ", a spike" : ""}${named.length ? `; ${named.join(", ")}` : ""}`;
    // The parts bottom up, the biggest at the foot; they fill the bar and no more (the read rounds each).
    let base = 0;
    const tops = [], segs = [], hits = [];
    for (const p of parts) {
      const lo = Math.min(base, v), hi = Math.min((base += p.v), v);
      tops.push(y(hi));
      segs.push(s("rect", { class: ["sg", p.rest ? "rest" : p.session ? `r${p.rank}` : "none", open && p.session && p.id === partId(open) && "open"].filter(Boolean).join(" "), x: x(i) + bw * 0.15, y: y(hi), width: bw * 0.7, height: Math.max(0, y(lo) - y(hi)), "data-sid": p.id, "fill-opacity": p.rest ? PART_SHADE.rest : p.session ? PART_SHADE[p.rank] : null }));
      if (!fine) continue;
      const hit = s("rect", { class: "shit", x: x(i), y: y(hi), width: bw, height: Math.max(0, y(lo) - y(hi)), "data-sid": p.id });
      hit.addEventListener("pointerenter", () => { holdRender = true; showTip(p, i, y(hi)); });
      hit.addEventListener("pointerleave", () => { holdRender = false; hideTip(); });
      // A session's part opens its agents; the rest, outside any session and above the bar pick the day, as before.
      hit.addEventListener("click", (e) => {
        e.stopPropagation();
        state.usageStop.set(key, d);
        if (p.session) openSession(key, d, p.session);
        else pickDay(key, d);
      });
      hits.push(hit);
    }
    const g = s("g", { class: ["bar", spike && "spike", so && "today", picked === d && "sel"].filter(Boolean).join(" "), tabindex: d === stop ? "0" : "-1", role: "button", "aria-label": said, "aria-pressed": String(picked === d), "data-day": d, "data-fk": `bar/${key}/${d}` },
      ...(fine ? [] : [s("title", null, said)]),
      s("rect", { class: "hit", x: x(i), y: 0, width: bw, height: H }),
      ...segs,
      ...(spike ? [s("rect", { class: "foot", x: x(i) + bw * 0.15, y: y(0), width: bw * 0.7, height: 4 })] : []),
      s("rect", { class: "b", x: x(i) + bw * 0.15, y: y(v), width: bw * 0.7, height: Math.max(v > 0 ? 1 : 0, y(0) - y(v)), rx: Math.min(2, bw * 0.2) }),
      ...hits);
    // Up and Down go through the day's parts, bottom up, the tip naming each; the part the keyboard is on.
    const onPart = () => { const at = state.usagePart.get(key); return at?.day === d ? at.at : -1; };
    const markPart = (k) => { segs.forEach((r, j) => r.classList.toggle("kf", j === k)); if (k >= 0) showTip(parts[k], i, tops[k]); };
    g.addEventListener("click", () => { state.usageStop.set(key, d); pickDay(key, d); });
    g.addEventListener("blur", () => { if (g.isConnected) { state.usagePart.delete(key); markPart(-1); hideTip(); } });
    g.addEventListener("keydown", (e) => {
      const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key], to = by && bars[i + by];
      if (by) e.preventDefault();
      if (to) {
        state.usageStop.set(key, days[i + by]);
        state.usagePart.delete(key);
        g.setAttribute("tabindex", "-1");
        to.setAttribute("tabindex", "0");
        to.focus();
      }
      const up = { ArrowUp: 1, ArrowDown: -1 }[e.key];
      if (up && parts.length) {
        e.preventDefault();
        const k = Math.max(0, Math.min(parts.length - 1, onPart() + up));
        state.usagePart.set(key, { day: d, at: k });
        markPart(k);
        return;
      }
      if (e.key !== "Enter" && e.key !== " ") return;
      e.preventDefault();
      // Enter on a session's part opens its agents, the keyboard staying on the bar; elsewhere it picks the day.
      const p = parts[onPart()];
      if (p?.session) openSession(key, d, p.session, true);
      else pickDay(key, d);
    });
    return g;
  });
  const every = Math.ceil(days.length / (W < 420 ? 4 : 6));
  wrap.append(s("svg", { viewBox: `0 0 ${W} ${H}`, role: "group", "aria-label": `${series.name}: ${tokensWord()} per day, the last ${days.length} days, each day in its sessions` },
    s("g", { class: "grid" }, ...ticks.map((v) => s("line", { x1: L, x2: W - R, y1: y(v), y2: y(v) }))),
    ...bars,
    ...(median === null ? [] : [s("line", { class: "med", x1: L, x2: W - R, y1: y(median), y2: y(median) }, s("title", null, `the median day, ${fmtTokens(median)}`))]),
    s("g", { class: "axis" }, ...ticks.map((v) => s("text", { x: L - 6, y: y(v) + 4, "text-anchor": "end" }, fmtTick(v))),
      ...days.map((d, i) => ((days.length - 1 - i) % every ? "" : s("text", { x: Math.min(W - 18, x(i) + bw / 2), y: H - 5, "text-anchor": "middle" }, d === today ? "today" : shortDay(d))))),
    ...labelled.map((l) => s("text", { class: "spike-lab", x: l.cx, y: y(l.v) - 4, "text-anchor": "middle" }, fmtTokens(l.v)))), tip);
  return wrap;
}
/** Whether this device points finely, with hover: a mouse or a trackpad, not a finger (BOB-211 §2.1). */
const finePointer = () => window.matchMedia?.("(hover: hover) and (pointer: fine)").matches ?? false;
/** Lights a session's parts on every day of a graph, and dims the rest; null lets them go. */
function lightParts(graph, pid) {
  if (!graph) return;
  for (const el of graph.querySelectorAll(".sg")) el.classList.toggle("hl", pid !== null && el.getAttribute("data-sid") === pid);
  graph.classList.toggle("dim", pid !== null);
}
/** A session's figure over the period, as the bars have it (on the days they name it), or as its runs do once its feature is read; its days, and whether it runs. */
function wholeSession(key, series, days, ref) {
  const rec = sessionRecord(key, ref), id = partId(ref);
  const on = days.filter((d, i) => series.points[i].top.some((t) => t.session && partId(t.session) === id));
  const live = liveWorkers(key).some((w) => w.session === sessionKey(ref)) || series.points.at(-1).top.some((t) => t.live && t.session && partId(t.session) === id);
  if (!rec) return { v: series.points.reduce((n, pt) => n + pt.top.filter((t) => t.session && partId(t.session) === id).reduce((m, t) => m + usageFigure(t), 0), 0), on, running: live, read: false };
  const from = localDay(Date.parse(rec.started_at)), to = localDay(rec.ended_at ? Date.parse(rec.ended_at) : brokerNow());
  return { v: sessionSpend(key, rec).total, from, to, n: Math.round((dayStart(to) - dayStart(from)) / DAY) + 1, running: live || !rec.ended_at, read: true };
}
/** The days the bars name a session on, before its runs are read: "25 Nov", "25–26 Nov", or "23, 25 Nov" with a gap; no count (BOB-222). */
function namedSaid(on) {
  const run = on.every((d, i) => !i || Math.round((dayStart(d) - dayStart(on[i - 1])) / DAY) === 1);
  if (on.length > 1 && run) return ranSaid({ from: on[0], to: on.at(-1), n: on.length }).replace(/^ran /, "").replace(/, \d+ days$/, "");
  return on.map((d, i) => (i < on.length - 1 && dayDate(d).getMonth() === dayDate(on[i + 1]).getMonth() ? String(dayDate(d).getDate()) : shortDay(d))).join(", ");
}
/** "ran 23 Nov", "ran 23–26 Nov, 3 days", "ran 30 Nov–2 Dec, 3 days". */
function ranSaid({ from, to, n }) {
  if (!from) return "";
  if (from === to) return `ran ${shortDay(from)}`;
  const a = dayDate(from), b = dayDate(to);
  return `ran ${a.getMonth() === b.getMonth() ? a.getDate() : shortDay(from)}–${shortDay(to)}, ${n} days`;
}
/** A part's tip (BOB-211 §2.1): which session, its title, that day's share, the whole session; the rest's and outside any's say what they are. */
function partTip(key, series, days, p, i) {
  const d = days[i], pt = series.points[i], all = usageFigure(pt), share = all ? Math.round((p.v / all) * 100) : 0;
  const line = h("span", null, `${wordDay(d)}${pt.so_far ? ", so far" : ""}: ${fmtTokens(p.v)} ${tokensWord()} · ${share}% of the day`);
  if (p.rest) return [h("b", null, "The rest"), line, h("span", { class: "muted" }, "Smaller sessions, and work outside any. The day's three biggest are named.")];
  if (!p.session) return [h("b", null, "Outside any session"), line, h("span", { class: "muted" }, "Runs that declared no session: fix passes, board moves, consults.")];
  const w = wholeSession(key, series, days, p.session), title = p.feature_title ?? featureTitle(key, p.session.feature, series);
  return [
    h("b", null, sessName(p.session), w.running ? h("span", { class: "t-run" }, " · running") : null),
    title ? h("span", { class: "t-title" }, title) : null,
    line,
    // Before the feature is read the bars' sum can miss a day the session fell out of the top six: not the whole session.
    h("span", null, w.read ? `Whole session: ${fmtTokens(w.v)}${w.running ? " so far" : ""} · ${ranSaid(w)}` : `Named on ${namedSaid(w.on)}: ${fmtTokens(w.v)} · click for the whole session`),
    h("span", { class: "muted" }, "Click for its agents"),
  ];
}

/**
 * Under a graph: the picked day's total, its split by model, and its sessions as a list in the bar's order, the
 * bar's key (BOB-211 §2.2): a session's row opens its panel.
 */
function usageDayLine(key, series, days, weights) {
  const day = state.usageDay.get(key), pt = series.points[days.indexOf(day)];
  if (!pt) return null;
  const models = pt.by_model.map((m) => [modelShort(m.model, weights.rows), usageFigure(m)]).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const parts = dayParts(pt), open = state.usageSession.get(key);
  const at = days.indexOf(day), go = (by, mark, word) => h("button", { type: "button", class: "u-step", "aria-label": `The day ${word}`, "data-fk": `step/${key}/${by}`, disabled: !days[at + by] || null, onclick: () => stepDay(key, days, by) }, mark);
  // Pointing at a row, or the keyboard on it, lights its parts on the graph above.
  const light = (pid) => (e) => lightParts(e.currentTarget.closest(".card")?.querySelector(".ugraph"), pid);
  const row = (p) => {
    const sw = h("i", { class: `sw ${p.rest ? "rest" : p.session ? `r${p.rank}` : "none"}`, "aria-hidden": "true" }), v = h("span", { class: "v" }, fmtTokens(p.v));
    if (!p.session) return h("li", { class: "u-s quiet" }, sw, h("span", { class: "n" }, p.rest ? "The rest" : "Outside any session"), h("span", { class: "t" }, p.rest ? "smaller sessions, and work outside any" : "runs that declared no session"), v);
    const on = open && partId(open) === p.id, title = p.feature_title ?? featureTitle(key, p.session.feature, series);
    const kids = [sw, h("span", { class: "n" }, h("span", { class: "id" }, p.session.feature), " ", stepName(p.session), p.live ? h("span", { class: "run-dot", title: "running" }, " ●") : null),
      h("span", { class: "t" }, title ?? ""), v, h("span", { class: "go", "aria-hidden": "true" }, "›")];
    const hover = { onpointerenter: light(p.id), onpointerleave: light(null), onfocus: light(p.id), onblur: light(null) };
    return h("li", null, h("button", { type: "button", class: "u-s", "aria-pressed": String(!!on), "aria-label": `${sessName(p.session)}${title ? `, ${title}` : ""}: ${fmtTokens(p.v)} ${tokensWord()}${p.live ? ", running" : ""}`, "data-fk": `ss/${key}/${p.id}`, onclick: () => (on ? closeSession(key) : openSession(key, day, p.session)), ...hover }, kids));
  };
  return h("div", { class: "uday" },
    h("div", { class: "u-day-h" }, go(-1, "‹", "before"), go(1, "›", "after"), h("b", null, `${wordDay(day)}${pt.so_far ? ", so far" : ""}: ${fmtTokens(usageFigure(pt))} ${tokensWord()}`)),
    models.length ? h("span", { class: "muted" }, models.map(([m, v]) => `${m} ${fmtTokens(v)}`).join(" · ")) : null,
    parts.length ? h("ul", { class: "u-ss", "aria-label": `${wordDay(day)}'s sessions, biggest first` }, parts.map(row)) : null);
}
/** Under a graph: its spikes, each a button that picks its day, and what isn't counted or is counted at ×1. */
function usageNotes(key, series, days) {
  const { spikes } = usageFigures(series, days);
  const unknown = series.points.reduce((n, pt) => n + pt.unknown, 0);
  return [
    spikes.length ? h("p", { class: "u-spike" }, ui.spikes(plural(spikes.length, "spike")), " over twice the median day: ", spikes.map((sp, i) => h("span", { class: "big-s" },
      h("button", { type: "button", class: "more-t", "data-fk": `spike/${key}/${sp.day}`, "aria-pressed": String(state.usageDay.get(key) === sp.day), onclick: () => pickDay(key, sp.day) }, `${shortDay(sp.day)} ${fmtTokens(sp.v)}`), i < spikes.length - 1 ? h("span", { class: "sep" }, ", ") : null))) : null,
    unknown ? h("p", { class: "muted u-unk" }, `${fmtTokens(unknown)} tokens on an unnamed model, counted at ×1`) : null,
    series.lost ? h("p", { class: "muted u-lost" }, `${plural(series.lost, "run")} lost, tokens unknown: not counted`) : null,
  ];
}
/** At most 800 of a line's points, first and last kept: more than a graph has pixels, and it is drawn at each report. */
const thin = (ps) => (ps.length <= 800 ? ps : Array.from({ length: 800 }, (_, i) => ps[Math.round((i * (ps.length - 1)) / 799)]));
const callsSaid = (n) => `${fmtInt.format(n)} ${n === 1 ? "call" : "calls"}`;
/** A day's lines drawn by call: the day's (broken where a new run starts), the baseline's dashed, the band. `x` is a call, 1-based. */
function callGraph({ fk, said, calls, line, resets = [], base, band, W, H, unit, summed }) {
  const L = SCALE_W, R = 10, T = 10, B = 22, xMax = Math.max(2, calls, base.calls, band?.[2].calls ?? 0);
  const pts = (l) => l.pts.map((v, i) => [callAt(l, i), v]);
  const basePts = pts(base), lo = band ? pts(band[0]) : [], hi = band ? pts(band[2]) : [];
  const yMax0 = Math.max(1, ...line.map((p) => p.v), ...basePts.map((p) => p[1]), ...hi.map((p) => p[1]));
  const step = niceStep(yMax0, 2), top = Math.ceil(yMax0 / step) * step;
  const x = (c) => L + ((c - 1) / (xMax - 1)) * (W - L - R), y = (v) => T + (1 - v / top) * (H - T - B);
  const at = (ps) => ps.map(([c, v]) => `${x(c).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": said, tabindex: "0", "data-fk": fk });
  svg.append(threeTicks(top, L, W - R, y), s("g", { class: "axis" },
    s("text", { x: L, y: H - 5, "text-anchor": "start" }, "1"), s("text", { x: W - R, y: H - 5, "text-anchor": "end" }, `${fmtInt.format(xMax)} calls`)));
  if (hi.length) svg.append(s("polygon", { class: "band", points: `${at(hi)} ${at([...lo].reverse())}`, fill: "var(--idle)", "fill-opacity": 0.18 }));
  // A role's line breaks at each new run, so the drop reads as a restart, not a fall.
  const cuts = [1, ...resets, Infinity];
  for (let k = 0; k < cuts.length - 1; k++) {
    const part = line.filter((p) => p.call >= cuts[k] && p.call < cuts[k + 1]);
    if (part.length) svg.append(s("polyline", { class: "day", points: at(thin(part.map((p) => [p.call, p.v]))), fill: "none", stroke: "var(--brand)", "stroke-width": 2.5, "stroke-linejoin": "round", "stroke-linecap": "round" }));
  }
  for (const r of resets) svg.append(s("line", { class: "reset", x1: x(r - 0.5), x2: x(r - 0.5), y1: T, y2: H - B, stroke: "var(--brand)", "stroke-dasharray": "2 3", "stroke-opacity": 0.6 }));
  if (basePts.length) svg.append(s("polyline", { class: "base", points: at(basePts), fill: "none", stroke: "var(--muted)", "stroke-width": 2, "stroke-dasharray": "6 4" }));
  const cross = s("line", { class: "cross", y1: T, y2: H - B, stroke: "var(--muted)", visibility: "hidden" });
  const hit = s("rect", { class: "hit", x: L, y: 0, width: W - L - R, height: H, fill: "transparent" });
  svg.append(cross, hit);
  const tip = h("div", { class: "tip", role: "status", hidden: true });
  const wrap = h("div", { class: "ud-plot" }, svg, tip);
  // The nearest of the day's points, and the baseline's where it reaches.
  const near = (ps, c) => ps.reduce((a, p) => (Math.abs(p[0] - c) < Math.abs(a[0] - c) ? p : a), ps[0]);
  const show = (call) => {
    const c = Math.round(Math.min(xMax, Math.max(1, call)));
    const own = line.length && c <= line.at(-1).call ? near(line.map((p) => [p.call, p.v]), c) : null;
    const med = basePts.length && c <= base.calls ? near(basePts, c) : null;
    if (!own && !med) return hide();
    tip.textContent = [`call ${fmtInt.format(c)}`, own ? `${fmtTokens(Math.round(own[1]))} context${summed ? " summed" : ""}` : null, med ? `median ${fmtTokens(Math.round(med[1]))}` : null].filter(Boolean).join(" · ");
    cross.setAttribute("x1", x(c)); cross.setAttribute("x2", x(c)); cross.setAttribute("visibility", "visible");
    tip.hidden = false;
    const room = (wrap.clientWidth || W) - 210;
    tip.style.left = `${Math.max(0, Math.min(room, (x(c) / W) * (wrap.clientWidth || W) + 10))}px`;
    tip.style.top = `${T}px`;
    svg.dataset.call = String(c);
  };
  const hide = () => { tip.hidden = true; cross.setAttribute("visibility", "hidden"); };
  const move = (ev) => {
    holdRender = true;
    const r = svg.getBoundingClientRect();
    show(1 + ((((ev.clientX - r.left) / (r.width || W)) * W - L) / (W - L - R)) * (xMax - 1));
  };
  hit.addEventListener("pointermove", move);
  hit.addEventListener("pointerdown", move);
  hit.addEventListener("pointerleave", () => { holdRender = false; hide(); });
  // By keyboard: the arrows go along the calls, from the last.
  svg.addEventListener("focus", () => show(Number(svg.dataset.call ?? detailCall.get(fk) ?? calls)));
  svg.addEventListener("blur", hide);
  svg.addEventListener("keydown", (e) => {
    const c = Number(svg.dataset.call ?? calls), far = Math.max(1, Math.round(xMax / 40));
    const to = { ArrowLeft: c - far, ArrowRight: c + far, Home: 1, End: xMax }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    show(to);
    detailCall.set(fk, Number(svg.dataset.call));
  });
  return wrap;
}
/** Where the keyboard was on a detail's graph, so a redraw leaves it there. */
const detailCall = new Map();
/** A graph's y axis, three labels: 0, half and the top. */
const threeTicks = (top, x1, x2, y) => s("g", null, ...[0, top / 2, top].flatMap((v) => [s("line", { class: "gl", x1, x2, y1: y(v), y2: y(v) }), s("text", { x: x1 - 6, y: y(v) + 4, "text-anchor": "end" }, fmtTick(v))]));

/** Calls per day over the period: the day's line, the median day across it (0: none), the tapped day's dot with its value, today's hollow. */
function callsGraph({ days, vals, median, day, W, H, said }) {
  const L = 38, R = 16, T = 18, B = 22, step = niceStep(Math.max(1, median, ...vals), 2), top = Math.max(2, Math.ceil(Math.max(1, median, ...vals) / step) * step);
  const x = (i) => L + (i / Math.max(1, days.length - 1)) * (W - L - R), y = (v) => T + (1 - v / top) * (H - T - B);
  const i = days.indexOf(day), last = days.length - 1, today = days[last] === localDay(brokerNow());
  const dot = (k, hollow) => s("circle", { class: `dot${hollow ? " hollow" : ""}${k === i ? " picked" : ""}`, cx: x(k), cy: y(vals[k]), r: 4 });
  return s("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": said },
    threeTicks(top, L, W - R, y),
    s("g", { class: "axis" }, s("text", { x: L, y: H - 5, "text-anchor": "start" }, shortDay(days[0])), s("text", { x: W - R, y: H - 5, "text-anchor": "end" }, today ? "today" : shortDay(days[last]))),
    ...(median ? [s("line", { class: "median", x1: L, x2: W - R, y1: y(median), y2: y(median), stroke: "var(--muted)", "stroke-width": 2, "stroke-dasharray": "6 4" })] : []),
    s("polyline", { class: "day", points: vals.map((v, k) => `${x(k).toFixed(1)},${y(v).toFixed(1)}`).join(" "), fill: "none", stroke: "var(--brand)", "stroke-width": 2, "stroke-linejoin": "round" }),
    ...(today && i !== last ? [dot(last, true)] : []),
    ...(i >= 0 ? [dot(i, today && i === last), s("text", { class: "val", x: Math.min(W - R, Math.max(L + 8, x(i))), y: y(vals[i]) - 8, "text-anchor": i === last ? "end" : "middle" }, fmtInt.format(vals[i]))] : []));
}

/** A tapped day's context per call and calls per day, Total or By agent, against the period's median (spec 2.9, after Q-13). */
function dayDetail(key, series, days, W) {
  const day = state.usageDay.get(key);
  if (!day || !days.includes(day)) return null;
  const name = wordDay(day), n = days.length, e = usageDay(key, day, state.span), r = e.reply;
  const d = state.detail.get(key) ?? { mode: "total", role: null };
  const set = (over) => { state.detail.set(key, { ...d, ...over }); render(); };
  const side = W >= 760, H = window.innerWidth <= 600 ? 180 : 220;
  const W1 = side ? Math.floor((W - 16) * 0.6) : W, W2 = side ? W - 16 - W1 : W;
  const runs = r ? dayRuns(r) : [], lost = r?.lost ?? 0, none = !!r && !runs.some((x) => x.ctx.calls > 0);
  const lostNote = lost ? h("p", { class: "muted u-lost" }, `${plural(lost, "run")} lost: no context recorded`) : null;
  // Drawn where the graphs will be, as tall, so nothing jumps when they come.
  const frame = (...kids) => h("div", { class: "ud-frame", style: `min-height:${side ? H + 26 : 2 * (H + 26) + 12}px` }, ...kids);
  const head = h("div", { class: "ud-h" }, ui.heading(`${name} in detail`, { level: 3 }),
    none ? null : h("span", { class: "seg", role: "group", "aria-label": "Total or By agent" }, [["total", "Total"], ["agent", "By agent"]].map(([m, label]) => h("button", { type: "button", "aria-pressed": String(d.mode === m), "data-fk": `mode/${key}/${m}`, onclick: () => set({ mode: m }) }, label))),
    h("button", { type: "button", class: "ud-x", "aria-label": `Close ${name}'s detail`, "data-fk": `close/${key}`, onclick: () => letDayGo(key) }, "×"));
  const box = (...kids) => h("div", { class: "ud", dataset: { day } }, head, ...kids);
  if (!r) {
    return box(e.error
      ? frame(h("p", null, `Couldn't load ${name}'s calls.`), button("Retry", "", () => { usageDay(key, day, state.span, true); render(); }))
      : frame(h("p", { class: "muted" }, `Loading ${name}'s calls…`)));
  }
  if (none) return box(h("div", { class: "ud-frame short" }, h("p", null, `No calls on ${name}.`)), lostNote);

  const byRole = new Map();
  for (const x of runs) byRole.set(x.role, [...(byRole.get(x.role) ?? []), x]);
  const callsOf = (xs) => xs.reduce((sum, x) => sum + x.ctx.calls, 0);
  const roles = [...byRole].map(([role, xs]) => ({ role, runs: xs, calls: callsOf(xs) })).filter((x) => x.calls > 0).sort((a, b) => b.calls - a.calls || a.role.localeCompare(b.role));
  const total = d.mode === "total", one = total ? null : roles.find((x) => x.role === d.role) ?? roles[0];
  const roleOf = (pt) => pt.by_role.find((x) => x.role === one.role)?.calls ?? 0;
  const vals = series.points.map((pt) => (total ? pt.calls : roleOf(pt)));
  const empty = { calls: 0, pts: [] }, b = total ? r.baseline.total : r.baseline.roles.find((x) => x.role === one.role);
  const median = Math.round(b ? b.calls : medianDay(vals.filter((v) => v > 0)) ?? 0), base = b?.p50 ?? empty, band = !total && b?.p25.pts.length ? [b.p25, b.p50, b.p75] : null;
  const calls = total ? callsOf(runs) : one.calls;
  let line, resets = [];
  if (total) line = totalLine(runs).map((p) => ({ call: p.call, v: p.sum }));
  else {
    // The role's runs one after another: the count of calls carries on, and a new run starts again from a small context.
    line = [];
    let done = 0;
    for (const { ctx } of one.runs) {
      if (done && ctx.pts.length) resets.push(done + 1);
      ctx.pts.forEach((v, i) => line.push({ call: done + callAt(ctx, i), v }));
      done += ctx.calls;
    }
  }
  const so = day === localDay(brokerNow()), label = `${name}${so ? " so far" : ""}`, whose = total ? "" : `${one.role}'s `;
  const said = callsSaid(calls);
  const note = base.pts.length
    ? `Dashed: the median over these ${n} days. Total: a day's calls, call by call. By agent: ${total ? "a role's" : `${one.role}'s`} runs at the same call, the band their middle half. A line above it carried more context per call than usual.`
    : total ? `No dashed line: fewer than 3 days in these ${n} to compare with.` : `No dashed line: fewer than 3 ${one.role} runs in these ${n} days.`;
  // A live worker's report from an older supervisor has its last 400 calls only (BOB-195): Total rises too steeply until it ends.
  const cut = total ? runs.filter((x) => x.ctx.known) : [];
  return box(
    total ? null : h("div", { class: "seg ud-roles", role: "group", "aria-label": "Agent" }, roles.map((x) => h("button", { type: "button", "aria-pressed": String(x.role === one.role), "data-fk": `role/${key}/${x.role}`, onclick: () => set({ role: x.role }) }, `${x.role} · ${callsSaid(x.calls)}`))),
    h("div", { class: `ud-graphs${side ? " side" : ""}` },
      h("figure", null, h("figcaption", null, total ? "Context, summed call by call" : "Context per call"), callGraph({ fk: `ctx/${key}/${day}/${total ? "" : one.role}`, said: `${label}, ${whose}context per call, ${said}`, calls, line, resets, base, band, W: W1, H, summed: total })),
      h("figure", null, h("figcaption", null, "Calls per day"), callsGraph({ days, vals, median, day, W: W2, H, said: `${whose}calls per day, the last ${n} days; ${label} ${said}${median ? `, the median day ${fmtInt.format(median)}` : ""}` }))),
    h("div", { class: "key" },
      h("span", { class: "k-day" }, h("i", { style: "--k:var(--brand)" }), `${label} · ${said}`),
      h("span", { class: "k-med" }, h("i", { class: "dash", style: "--k:var(--muted)" }), median ? `median day · ${callsSaid(median)}` : "median day –"),
      band ? h("span", { class: "k-band" }, h("i", { class: "band", style: "--k:var(--idle)" }), `${one.role}'s runs, middle half`) : null,
      resets.length ? h("span", null, h("i", { class: "dot", style: "--k:var(--brand)" }), "a new run starts") : null),
    h("p", { class: "note ud-note" }, note),
    state.weigh ? h("p", { class: "note ud-raw" }, "Context is raw tokens: weighing applies to the bars.") : null,
    cut.length ? h("p", { class: "note ud-approx" }, `Total is approximate while ${andList(cut.map((x) => x.agent))} ${cut.length === 1 ? "runs" : "run"}: ${cut.length === 1 ? "its" : "their"} laptop's supervisor reports only the last 400 calls.`) : null,
    lostNote);
}

// ---------- A session's panel on Usage: spend per agent, and context per call, all agents or one (BOB-211 §2.3-2.6) ----------

/** A session's record from its feature's read (the feature page's), or null before that is read. */
const sessionRecord = (key, ref) => feats.get(`${key}/${ref.feature}`)?.sessions?.find((x) => x.kind === ref.kind && x.label === ref.label) ?? null;
/** An agent's colour in a session's panel, by its place in the spend chart (biggest first); a 7th and on are idle. */
const agentColor = (i) => (i < 6 ? `var(--c${i + 1})` : "var(--idle-fill)");
/** A run's figure as the switch shows it, a running one's weighed from its laptop's report; null for a lost run, whose tokens are unknown. */
function spendFigure(key, r, raw) {
  if (r.outcome === "lost") return null;
  if (!state.weigh || raw) return r.tokens;
  const w = r.ended_at ? null : workers().find((x) => x.id === r.id && x.project === key), rows = weightsNow(key)?.rows;
  if (w && rows) return Math.round(weighTokens(typeof w.tokens === "number" ? { input: w.tokens, output: 0, cache_read: 0, cache_write: 0 } : w.tokens, w.model, rows).weighted);
  return typeof r.weighted === "number" ? r.weighted : r.tokens;
}
/**
 * A session's spend by agent: its runs (the board's, and its laptops' live ones, as its card has them), summed by
 * agent, biggest first, each with its colour. `total` is their sum, the session's tokens (`ss.weighted` weighed);
 * a lost run is in no sum. `raw`: an older broker's runs carry no weighted figure, so raw shows.
 */
function sessionSpend(key, rec) {
  const runs = runsOf(key, rec), raw = runs.some((r) => r.ended_at && r.outcome !== "lost" && typeof r.weighted !== "number");
  const by = new Map();
  for (const r of runs) {
    const a = by.get(r.name) ?? by.set(r.name, { name: r.name, role: r.role, model: null, runs: [], v: 0, calls: 0 }).get(r.name), v = spendFigure(key, r, raw);
    a.runs.push({ ...r, v });
    a.v += v ?? 0;
    a.calls += r.calls ?? 0;
    a.model = r.model ?? a.model;
  }
  const agents = [...by.values()].sort((a, b) => b.v - a.v || a.name.localeCompare(b.name)).map((a, i) => ({ ...a, color: agentColor(i), known: a.runs.some((r) => r.v !== null) }));
  return { runs, agents, raw, total: agents.reduce((n, a) => n + a.v, 0), lost: runs.filter((r) => r.outcome === "lost").length };
}
/** "Mon 23 Nov 20:13". */
const dayClock = (iso) => `${wordDay(localDay(Date.parse(iso)))} ${clock(iso)}`;
/** A run in words, for its part of an agent's bar: "20:13–20:16 · stopped: by the orchestrator · 1.4M · 13 calls". */
function runSaid(r) {
  const how = !r.ended_at ? "running" : r.outcome === "stopped" ? `stopped${r.outcome_reason ? `: ${r.outcome_reason}` : ""}` : r.outcome === "failed" ? `failed${r.outcome_reason ? `: ${r.outcome_reason}` : ""}` : "done";
  return [r.started_at ? `${clock(r.started_at)}${r.ended_at ? `–${clock(r.ended_at)}` : ""}` : null, how, fmtTokens(r.v), callsSaid(r.calls ?? 0)].filter(Boolean).join(" · ");
}
const ORDINAL = ["first", "second", "third", "fourth", "fifth"];

/** A Usage card's open session, in the place of the day's detail: its head, what it spent by agent, and its context per call. */
function sessionPanel(key, series, days, W) {
  const ref = state.usageSession.get(key), day = state.usageDay.get(key);
  if (!ref || !days.includes(day)) return null;
  const name = sessName(ref), fid = `${key}/${ref.feature}`, fd = feats.get(fid), reading = featLoading.has(fid);
  // One read of its feature, as its page reads it, kept and read again when the board changes; never before it is opened.
  if (!fd && !reading) loadFeature(key, ref.feature);
  const part = series.points[days.indexOf(day)].top.find((t) => t.session && partId(t.session) === partId(ref));
  const onDay = part ? usageFigure(part) : null, title = fd?.item?.title ?? part?.feature_title ?? featureTitle(key, ref.feature, series);
  // A session only running now, that the board's read hasn't yet, is its laptops' workers.
  const live = liveWorkers(key).filter((w) => w.session === sessionKey(ref) && w.started_at);
  const rec = sessionRecord(key, ref) ?? (fd?.item && live.length ? { ...ref, started_at: live.map((w) => w.started_at).sort()[0], ended_at: null, close: null, runs: [], tokens: { input: 0, output: 0, cache_read: 0, cache_write: 0 } } : null);
  const open = rec ? !rec.ended_at : !!part?.live, H = window.innerWidth <= 600 ? 190 : 220;
  const head = h("div", { class: "sp-h" },
    h("span", { class: "kind", dataset: { kind: ref.kind } }, ref.kind),
    ui.heading([h("a", { class: "id", href: featureHref(key, ref.feature), onclick: () => (scrollAfter = stepId(ref)) }, ref.feature), " ", h("span", { class: "lb" }, stepName(ref)),
      open ? ui.standing("session", "running") : null], { level: 3 }),
    h("button", { type: "button", class: "ud-x", "aria-label": `Close ${name}`, "data-fk": `sp-x/${key}`, onclick: () => closeSession(key) }, "×"));
  const box = (...kids) => h("section", { class: "sp", "aria-label": `${name}: spend per agent and context per call`, dataset: { session: partId(ref) } }, head, ...kids);
  if (!rec) {
    // What the bar knows shows at once; the rest in a frame as tall as the graph, so nothing jumps.
    const frame = (...kids) => h("div", { class: "ud-frame sp-frame", style: `min-height:${H + 60}px` }, ...kids);
    const meta = h("div", { class: "sp-m" }, title ? h("p", { class: "sp-title" }, title) : null, onDay !== null ? h("p", { class: "muted" }, `${wordDay(day)}: ${fmtTokens(onDay)} of it`) : null);
    if (reading || !fd) return box(meta, frame(ui.reading(`Reading ${name}'s agents…`, "card")));
    if (fd.error) return box(meta, frame(ui.failed(`Couldn't read ${name}'s agents.`, null, { at: "frame" }), button("Retry", "", () => { loadFeature(key, ref.feature); render(); })));
    return box(meta, frame(ui.empty(`${ref.feature}'s board has no ${stepName(ref)}.`, null, { at: "frame" })));
  }
  const sp = sessionSpend(key, rec), pick = sp.agents.find((a) => a.known && a.name === state.usageAgent.get(key)) ?? null;
  const calls = sp.runs.reduce((n, r) => n + (r.calls ?? 0), 0), end = rec.ended_at ? Date.parse(rec.ended_at) : brokerNow();
  const many = open || localDay(Date.parse(rec.started_at)) !== localDay(end);
  const meta = h("div", { class: "sp-m" },
    title ? h("p", { class: "sp-title" }, title) : null,
    h("p", { class: "muted" }, `${dayClock(rec.started_at)} – ${rec.ended_at ? dayClock(rec.ended_at) : "now"} · ${plural(sp.agents.length, "agent")} · ${plural(sp.runs.length, "run")}${sp.lost ? ` · ${plural(sp.lost, "run")} lost` : ""} · ${callsSaid(calls)}`),
    h("p", { class: "sp-tot" }, h("b", null, `${fmtTokens(sp.total)} ${sp.raw ? "tokens" : tokensWord()}`), open ? " so far" : "", ", whole session",
      many && onDay !== null ? h("span", { class: "muted" }, ` · ${wordDay(day)}: ${fmtTokens(onDay)} of it`) : null),
    state.weigh && sp.raw ? h("p", { class: "note" }, "This session's runs aren't weighed: raw tokens.") : null);
  const side = W >= 820, set = (nm, fk) => pickAgent(key, nm, fk);
  return box(meta,
    h("div", { class: `sp-body${side ? " side" : ""}` }, spendChart(key, sp, pick, set), sessionCtx(key, ref, rec, fd, sp, pick, set, side ? Math.round((W - 20) * 0.58) : W, H)),
    h("p", { class: "note sp-foot" }, `Tokens are the whole session's, every run's, as its card on ${ref.feature}'s page has them. `,
      h("a", { href: featureHref(key, ref.feature), onclick: () => (scrollAfter = stepId(ref)) }, `${ref.feature}'s page ›`)));
}

/** Spend per agent: a row each, biggest first, its bar's parts the agent's runs in start order; the rows add up to the session. */
function spendChart(key, sp, pick, set) {
  const max = Math.max(1, ...sp.agents.map((a) => a.v)), rows = weightsNow(key)?.rows ?? [];
  return h("div", { class: "sp-spend" },
    ui.heading("Spend per agent", { level: 4 }),
    h("ul", { class: "sp-rows" }, sp.agents.map((a) => {
      const known = a.runs.filter((r) => r.v !== null), lost = a.runs.length - known.length, stopped = a.runs.filter((r) => r.outcome === "stopped").length;
      const live = a.runs.some((r) => !r.ended_at), n = a.runs.length, model = a.model ? weightRow(a.model, rows)?.alias ?? a.model : null;
      const runsSaid = `${plural(n, "run")}${stopped ? (n === 1 ? ", stopped" : `, ${stopped} stopped`) : ""}`;
      const fk = `ag/${key}/${a.name}`, figure = known.length ? fmtTokens(a.v) : "tokens unknown";
      const kids = [
        h("span", { class: "who" }, h("i", { class: "sw", "aria-hidden": "true" }), h("b", null, a.name), h("span", { class: "muted" }, ` ${[model, runsSaid].filter(Boolean).join(" · ")}${live ? " · running" : ""}`),
          lost && known.length ? h("span", { class: "warn-t" }, ` · tokens unknown for ${plural(lost, "run")}`) : null),
        h("span", { class: "sp-bar", "aria-hidden": "true" }, known.map((r) => h("i", { style: `width:${(r.v / max) * 100}%`, title: runSaid(r) }))),
        h("span", { class: known.length ? "v" : "v warn-t" }, figure, live && known.length ? h("small", null, " so far") : null)];
      // An agent whose every run was lost has its row, and nothing to pick.
      if (!known.length) return h("li", null, h("div", { class: "sp-row", style: `--k:${a.color}` }, kids));
      return h("li", null, h("button", { type: "button", class: "sp-row", "aria-pressed": String(pick?.name === a.name), "aria-label": `${a.name}: ${figure} ${tokensWord()}, ${runsSaid}, ${callsSaid(a.calls)}`, "data-fk": fk, style: `--k:${a.color}`, onclick: () => set(a.name, fk) }, kids));
    })),
    h("div", { class: "sp-sum" }, h("span", null, "Session"), h("b", null, fmtTokens(sp.total))),
    h("p", { class: "note" }, sp.agents.length > 1 ? "Pick an agent for its own context per call; pick it again for all of them." : "Pick the agent for its own context per call, against its earlier runs."));
}

/**
 * A session's context per call (BOB-211 §2.4). All agents: every call, its runs in start order, context summed as
 * they go (the feature page's Whole session), each run's stretch in its agent's colour, the session of the same kind
 * before it dashed. One agent: its runs one after another, each call's own context, against the middle half and
 * median of its role's earlier runs on the feature while three reach the call.
 */
function sessionCtx(key, ref, rec, fd, sp, pick, set, W, H) {
  const L = SCALE_W, R = 10, T = 10, B = 22, color = new Map(sp.agents.map((a) => [a.name, a.color]));
  const earlierOf = (x) => x.started_at < rec.started_at && !(x.kind === ref.kind && x.label === ref.label);
  const sessions = (fd?.sessions ?? []).filter(earlierOf);
  const runs = sp.runs.filter((r) => r.outcome !== "lost" && (!pick || r.name === pick.name));
  let lines = [], base = [], band = null, resets = [], who = [], keyItems, note, prevName = null;
  if (!pick) {
    let t = 0, done = 0, last = null;
    for (const r of runs) {
      const { pts, k } = callLine(r), ps = [];
      pts.forEach((v, j) => { if (v !== null) ps.push([done + j + 1, (t += v * k)]); });
      if (pts.length) who.push({ from: done + 1, to: done + pts.length, agent: r.name });
      if (ps.length) { lines.push({ pts: last ? [last, ...ps] : ps, color: color.get(r.name), agent: r.name }); last = ps.at(-1); }
      done += pts.length;
    }
    const prev = sessions.filter((x) => x.kind === ref.kind).at(-1);
    if (prev) { let u = 0; runsOf(key, prev).map(callLine).flatMap(({ pts, k }) => pts.map((v) => (v === null ? null : (u += v * k)))).forEach((v, i) => v !== null && base.push([i + 1, v])); }
    keyItems = [...sp.agents.filter((a) => a.known).map((a) => h("span", null, h("i", { style: `--k:${a.color}` }), `${a.name} · ${callsSaid(a.calls)}`)),
      prev ? h("span", null, h("i", { class: "dash", style: "--k:var(--muted)" }), `${stepName(prev)} · ${callsSaid(base.length)}`) : null];
    note = `Every call in the session, its runs in the order they started, with context summed as they go; each stretch is the agent whose call it was. ${prev ? `Dashed: ${stepName(prev)}, the ${ref.kind} before it.` : `No dashed line: no ${ref.kind} on ${ref.feature} before it.`}`;
    prevName = prev ? stepName(prev) : null;
  } else {
    const line = roleLine(runs), cuts = [1, ...line.resets.map((r) => r.at), Infinity];
    resets = line.resets.map((r) => r.at);
    for (let k = 0; k < cuts.length - 1; k++) {
      const ps = [];
      for (let c = cuts[k]; c < Math.min(cuts[k + 1], line.pts.length + 1); c++) if (line.pts[c - 1] !== null) ps.push([c, line.pts[c - 1]]);
      if (ps.length) lines.push({ pts: ps, color: pick.color, agent: pick.name });
    }
    // Its role's earlier runs on the feature: their middle half and median at each call, while three reach it.
    const earlier = sessions.flatMap((x) => runsOf(key, x)).filter((r) => r.role === pick.role && r.ctx?.length), ls = earlier.map((r) => callLine(r).pts);
    const b = [];
    for (let i = 0; ; i++) { const v = ls.map((p) => p[i] ?? undefined).filter((x) => x !== undefined && x !== null); if (v.length < 3) break; b.push([quantile(v, 0.25), quantile(v, 0.5), quantile(v, 0.75)]); }
    if (b.length) { band = b; base = b.map((q, i) => [i + 1, q[1]]); }
    keyItems = [h("span", null, h("i", { style: `--k:${pick.color}` }), `${pick.name} · ${callsSaid(pick.calls)}`),
      band ? h("span", null, h("i", { class: "band", style: "--k:var(--idle)" }), `earlier ${pick.name} runs on ${ref.feature}, middle half`) : null,
      band ? h("span", null, h("i", { class: "dash", style: "--k:var(--muted)" }), "their median") : null,
      resets.length ? h("span", null, h("i", { class: "dot", style: `--k:${pick.color}` }), "a new run starts") : null];
    const n = runs.length;
    note = `${pick.name}'s ${n > 1 ? `${n} runs in the session, one after another; each new run starts again from a small context (dotted)` : "run in the session"}. ${band ? `The grey band is the middle half of ${earlier.length} earlier ${pick.name} runs on ${ref.feature} at the same call, dashed their median. A line above it carried more context per call than usual.` : `No band: fewer than 3 earlier ${pick.name} runs on ${ref.feature}.`}`;
  }
  const flat = lines.flatMap((l) => l.pts.map(([c, v]) => ({ c, v, agent: l.agent })));
  const xMax = Math.max(2, ...flat.map((p) => p.c), base.length ? base.at(-1)[0] : 0);
  const yMax0 = Math.max(1, ...flat.map((p) => p.v), ...base.map((p) => p[1]), ...(band ?? []).map((q) => q[2]));
  const step = niceStep(yMax0, 2), top = Math.ceil(yMax0 / step) * step;
  const x = (c) => L + ((c - 1) / (xMax - 1)) * (W - L - R), y = (v) => T + (1 - v / top) * (H - T - B);
  const at = (ps) => thin(ps).map(([c, v]) => `${x(c).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const said = pick ? `${pick.name}'s context per call in ${sessName(ref)}, ${callsSaid(pick.calls)}` : `${sessName(ref)}: context summed call by call, every agent, ${callsSaid(who.at(-1)?.to ?? 0)}`;
  const fk = `ctx/${key}/${pick?.name ?? ""}`;
  const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": said, tabindex: "0", "data-fk": fk });
  svg.append(threeTicks(top, L, W - R, y), s("g", { class: "axis" },
    s("text", { x: L, y: H - 5, "text-anchor": "start" }, "1"), s("text", { x: W - R, y: H - 5, "text-anchor": "end" }, `${fmtInt.format(xMax)} calls`)));
  if (band) svg.append(s("polygon", { class: "band", points: `${at(band.map((q, i) => [i + 1, q[2]]))} ${at(band.map((q, i) => [i + 1, q[0]]).reverse())}`, fill: "var(--idle)", "fill-opacity": 0.18 }));
  if (base.length) svg.append(s("polyline", { class: "base", points: at(base), fill: "none", stroke: "var(--muted)", "stroke-width": 2, "stroke-dasharray": "6 4" }));
  for (const l of lines) svg.append(s("polyline", { class: "ln", "data-agent": l.agent, points: at(l.pts), fill: "none", stroke: l.color, "stroke-width": 2.5, "stroke-linejoin": "round", "stroke-linecap": "round" }));
  for (const r of resets) svg.append(s("line", { class: "reset", x1: x(r - 0.5), x2: x(r - 0.5), y1: T, y2: H - B, stroke: pick.color, "stroke-dasharray": "2 3", "stroke-opacity": 0.7 }));
  const cross = s("line", { class: "cross", y1: T, y2: H - B, stroke: "var(--muted)", visibility: "hidden" });
  const hit = s("rect", { class: "hit", x: L, y: 0, width: W - L - R, height: H, fill: "transparent", style: pick ? null : "cursor:pointer" });
  svg.append(cross, hit);
  const tip = h("div", { class: "tip", role: "status", hidden: true }), wrap = h("div", { class: "ud-plot" }, svg, tip);
  const near = (ps, c) => ps.reduce((a, p) => (Math.abs(p[0] - c) < Math.abs(a[0] - c) ? p : a), ps[0]);
  const show = (call) => {
    const c = Math.round(Math.min(xMax, Math.max(1, call)));
    const own = flat.length && c <= flat.at(-1).c ? flat.reduce((a, p) => (Math.abs(p.c - c) < Math.abs(a.c - c) ? p : a), flat[0]) : null;
    const med = base.length && c <= base.at(-1)[0] ? near(base, c) : null;
    if (!own && !med) return hide();
    tip.textContent = [`call ${fmtInt.format(c)}`, own && !pick ? own.agent : null, own ? `${fmtTokens(Math.round(own.v))} context${pick ? "" : " summed"}` : null, med ? `${pick ? "median" : prevName} ${fmtTokens(Math.round(med[1]))}` : null].filter(Boolean).join(" · ");
    cross.setAttribute("x1", x(c)); cross.setAttribute("x2", x(c)); cross.setAttribute("visibility", "visible");
    tip.hidden = false;
    const cw = wrap.clientWidth || W;
    tip.style.left = `${Math.max(0, Math.min(cw - 220, (x(c) / W) * cw + 10))}px`;
    tip.style.top = `${T}px`;
    svg.dataset.call = String(c);
  };
  const hide = () => { tip.hidden = true; cross.setAttribute("visibility", "hidden"); };
  const callOf = (ev) => { const r = svg.getBoundingClientRect(); return 1 + ((((ev.clientX - r.left) / (r.width || W)) * W - L) / (W - L - R)) * (xMax - 1); };
  // All agents: a click on a stretch, or Enter at a call, picks the agent whose call it was.
  const pickAt = (c) => { const w = who.find((x) => c >= x.from && c <= x.to); if (w) set(w.agent, `ctx/${key}/${w.agent}`); };
  hit.addEventListener("pointermove", (ev) => { holdRender = true; show(callOf(ev)); });
  hit.addEventListener("pointerdown", (ev) => show(callOf(ev)));
  hit.addEventListener("pointerleave", () => { holdRender = false; hide(); });
  if (!pick) hit.addEventListener("click", (ev) => pickAt(Math.round(Math.min(xMax, Math.max(1, callOf(ev))))));
  svg.addEventListener("focus", () => show(Number(svg.dataset.call ?? detailCall.get(fk) ?? xMax)));
  svg.addEventListener("blur", hide);
  svg.addEventListener("keydown", (e) => {
    const c = Number(svg.dataset.call ?? xMax), far = Math.max(1, Math.round(xMax / 40));
    if (e.key === "Enter" && !pick) { e.preventDefault(); return pickAt(c); }
    const to = { ArrowLeft: c - far, ArrowRight: c + far, Home: 1, End: xMax }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    show(to);
    detailCall.set(fk, Number(svg.dataset.call));
  });
  // What the line leaves out, and why: a run with no context, an older supervisor's last 400 calls, the calls running now.
  const blank = runs.filter((r) => r.ended_at && (r.calls ?? 0) > 0 && !r.ctx?.length).map((r) => {
    const mine = sp.runs.filter((x) => x.name === r.name);
    const i = mine.findIndex((x) => x.id === r.id);
    return mine.length === 1 ? `${r.name}'s run` : ORDINAL[i] ? `${r.name}'s ${ORDINAL[i]} run` : `${r.name}'s run ${i + 1}`;
  });
  const cut = [...new Set(runs.filter((r) => r.line?.known).map((r) => r.name))], live = runs.filter((r) => !r.ended_at);
  const laps = [...new Set(live.map((r) => r.laptop).filter(Boolean))];
  const picker = h("span", { class: "seg sp-pick", role: "group", "aria-label": "Context per call of" },
    h("button", { type: "button", "aria-pressed": String(!pick), "data-fk": `pick/${key}/`, onclick: () => set(null, `pick/${key}/`) }, "All agents"),
    sp.agents.filter((a) => a.known).map((a) => h("button", { type: "button", "aria-pressed": String(pick?.name === a.name), "data-fk": `pick/${key}/${a.name}`, style: `--k:${a.color}`, onclick: () => set(a.name, `pick/${key}/${a.name}`) }, h("i", { class: "sw", "aria-hidden": "true" }), a.name)));
  return h("div", { class: "sp-ctx" },
    h("div", { class: "sp-ctx-h" }, ui.heading(pick ? `${pick.name}'s context per call` : "Context, summed call by call", { level: 4 }), picker),
    h("figure", null, wrap),
    h("div", { class: "key" }, keyItems),
    h("p", { class: "note sp-note" }, note),
    blank.length ? h("p", { class: "note sp-blank" }, `${blank.join(", ")} ${blank.length === 1 ? "has" : "have"} no context recorded.`) : null,
    state.weigh ? h("p", { class: "note ud-raw" }, "Context is raw tokens: weighing applies to the bars.") : null,
    cut.length ? h("p", { class: "note ud-approx" }, `The session's line is approximate while ${andList(cut)} ${cut.length === 1 ? "runs" : "run"}: ${cut.length === 1 ? "its" : "their"} laptop's supervisor reports only the last 400 calls.`) : null,
    live.length ? h("p", { class: "note sp-live" }, `Running: ${andList([...new Set(live.map((r) => r.name))])}'s calls so far, from ${laps.length ? laps.join(" and ") : "its laptop"}'s last report.`) : null);
}

/** Today's figure is short by what a quiet laptop's workers used since it last reported: which laptop's, and as of when (review D; Peach). */
function quietSince(key) {
  const on = new Set(liveWorkers(key).filter((w) => w.started_at).map((w) => w.laptop));
  return [...state.laptops.values()].filter((l) => on.has(l.laptop) && staleReport(l)).sort((a, b) => a.at.localeCompare(b.at)).map((l) => h("span", { class: "bad-t" }, `, ${l.laptop}'s as of `, cutOff() ? h("span", { title: stamp(l.at) }, stClock(l.at)) : ago(l.at)));
}
/** A project's card on Usage: its total, its days, the picked day, its spikes. */
function usageCard(reply, p, W) {
  const series = usageSoFar(reply, p.project), days = reply.days, { vals, median, total } = usageFigures(series, days);
  const runsToday = days.at(-1) === localDay(brokerNow());
  // Escape in the card closes what is open in it, the innermost first: a session's panel, then the day.
  const esc = (e) => {
    if (e.key !== "Escape") return;
    if (state.usageSession.has(p.project)) closeSession(p.project);
    else if (state.usageDay.has(p.project)) letDayGo(p.project);
  };
  return h("section", { class: "card ucard", dataset: { project: p.project }, onkeydown: esc },
    h("div", { class: "u-h" }, h("a", { class: "u-name", href: projectHref(p.project) }, p.name),
      h("span", { class: "u-tot" }, h("b", null, fmtTokens(total)), h("span", { class: "muted" }, ` ${tokensWord()}, ${days.length} days`)),
      h("span", { class: "muted u-today" }, runsToday ? [`today so far ${fmtTokens(vals.at(-1))}`, quietSince(p.project), " · "] : null, h("span", { class: median === null ? null : "u-med" }, `median day ${median === null ? "–" : fmtTokens(median)}`))),
    usageBars(p.project, series, days, W),
    usageDayLine(p.project, series, days, reply.weights),
    state.usageSession.has(p.project) ? sessionPanel(p.project, series, days, W) : dayDetail(p.project, series, days, W),
    usageNotes(p.project, series, days));
}

function viewUsage() {
  // A first read waits for the socket; a list that failed doesn't hold it back.
  // Where the Overview's week line leads (BOB-359 AC 17).
  const head = { title: "Usage", under: overview.week() };
  if (!svc.projects && !svc.error) return ui.screen(head, { body: [unread()] });
  const r = usageRead(null, state.span), weights = r.reply?.weights;
  const retry = () => { usageRead(null, state.span, true); render(); };
  return ui.screen(head, { banners: [cutBanner(), svc.projects ? null : boardDown(svc.error),
    r.error ? ui.failed("Usage couldn't be read", r.reply ? `${r.error} What shows is from ${readWhen(r.read)}.` : r.error, { retry }) : null], body: [
    h("section", { class: "card u-bar", "aria-label": "How usage is shown" },
      h("div", null, h("span", { class: "u-lab" }, "Weigh by model"), weighSwitch()),
      h("div", null, h("span", { class: "u-lab" }, "Days"), h("span", { class: "seg", role: "group", "aria-label": "Span" }, SPANS.map((n) => h("button", { type: "button", "aria-pressed": String(state.span === n), "data-fk": `span/${n}`, onclick: () => setSpan(n) }, `${n} days`)))),
      weights ? h("div", { class: "u-says" }, h("p", null, weighSays(weights)), whatsFactored(weights)) : null),
    r.reply ? h("div", { class: "ugrid" }, r.reply.projects.map((p) => usageCard(r.reply, p, usageWidth(window.innerWidth >= 1100 ? 2 : 1)))) : r.error ? null : h("div", { class: "u-wait" }, ui.reading("Reading usage…", "page", 0, (svc.projects ?? []).map(() => 330))),
    r.reply && !r.reply.projects.length ? ui.empty("No project's board is in the service yet.") : null,
    r.reply ? h("p", { class: "note" }, "Each bar is its day's sessions, the biggest at its foot: point at a part, or tap the day, to see which session it is; open one for its agents. A run's tokens are spread over the days it ran; today's include the workers running now, so far.") : null,
  ] });
}

/** "<project>|<day>|<days>|<tz>" → { reply, error, loading, at, old }: a day's detail, read on the tap and kept. */
const usageDays = new Map();
const USAGE_DAY_AGAIN_MS = 30_000;
/**
 * A day's detail: asked once and kept; `again` is Retry's. Today's is asked again, at most twice a
 * minute, once the board has changed (a run that ended leaves the laptop's report for the board), and
 * any day's once its period has moved on; what shows stays until the reply.
 */
function usageDay(key, day, days, again = false) {
  const tz = usageTz(), id = [key, day, days, tz].join("|");
  const e = usageDays.get(id) ?? { reply: null, error: null, loading: false, at: 0, old: false };
  const today = localDay(brokerNow());
  const old = e.reply && (e.reply.days.at(-1) !== today || (e.old && day === today)) && Date.now() - e.at > USAGE_DAY_AGAIN_MS;
  if (e.loading || (usageDays.has(id) && !again && !old)) return e;
  usageDays.set(id, e);
  Object.assign(e, { loading: true, error: null, at: Date.now(), old: false });
  boardOp({ op: "usage_day", project: key, day, days, tz })
    .then((reply) => (e.reply = reply), (err) => (e.error = err.message))
    .finally(() => {
      e.loading = false;
      scheduleRender();
    });
  return e;
}
function usageDayChanged(key = null) {
  for (const [id, e] of usageDays) if (key === null || id.startsWith(`${key}|`)) e.old = true;
}

/** A context line's points as one per call, a call between two points taking the nearer (the board's `perCall`). */
function perCall(pts, calls) {
  if (pts.length < 2 || pts.length >= calls) return pts.length === 1 ? new Array(calls).fill(pts[0]) : pts;
  return Array.from({ length: calls }, (_, j) => pts[Math.round((j * (pts.length - 1)) / (calls - 1))]);
}
/**
 * Context at each of a running worker's calls from `from` (0-based). With `ctx_even` its points are evenly
 * taken, a line as an ended run's, split over days as the board splits one. An older supervisor's report
 * has the last 400 calls: `known` is the first it has.
 */
function liveLine(w, from) {
  const calls = Math.max(w.calls ?? 0, w.ctx?.length ?? 0), n = w.ctx?.length ?? 0;
  if (w.ctx_even) return { calls: calls - from, pts: from ? perCall(w.ctx, calls).slice(from) : w.ctx };
  const lead = Math.max(0, calls - n - from);
  return { calls: calls - from, pts: (w.ctx ?? []).slice(Math.max(0, from - (calls - n))), ...(n && lead ? { known: lead + 1 } : {}) };
}
/** A day's runs, by start: the reply's, and today's running workers as runs (`live`, `ended_at` null). */
function dayRuns(reply) {
  if (reply.day !== localDay(brokerNow())) return reply.runs;
  const have = new Set(reply.runs.map((r) => r.id));
  const live = liveWorkers(reply.project).filter((w) => w.started_at && !have.has(w.id)).map((w) => {
    const from = Math.round(Math.max(w.calls ?? 0, w.ctx?.length ?? 0) * beforeToday(w, reply.day));
    return { id: w.id, agent: w.name, role: w.role, session: null, declared: w.session ?? null, model: w.model ?? null, started_at: w.started_at, ended_at: null, resumed: false, first: from + 1, ctx: liveLine(w, from), live: true };
  }).filter((r) => r.ctx.calls > 0);
  return [...reply.runs, ...live].sort((a, b) => Date.parse(a.started_at) - Date.parse(b.started_at));
}
/** The call (1-based) a line's point i is at: evenly taken over its calls, first and last kept; with `known`, its last. */
function callAt(line, i) {
  if (line.known) return line.known + i;
  return line.pts.length > 1 ? 1 + Math.round((i * (line.calls - 1)) / (line.pts.length - 1)) : 1;
}
/** Total: runs in start order, their context summed as they go; a point counts for the calls it stands for. A run with no context draws nothing. */
function totalLine(runs) {
  const out = [];
  let sum = 0, done = 0;
  for (const { ctx } of runs) {
    if (!ctx.pts.length) continue;
    ctx.pts.forEach((v, i) => out.push({ call: done + callAt(ctx, i), sum: (sum += v * (ctx.calls / ctx.pts.length)) }));
    done += ctx.calls;
  }
  return out;
}

// ---------- A project's page and its library: project.js and library.js, on this page's helpers ----------

/** A release by its ref and title, which often starts with it: "R2 Edit and audit". */
const releaseName = (r) => (r.title.startsWith(r.ref) ? r.title : `${r.ref} ${r.title}`);
/** Where a feature stands, in words (spec 2.6): a done one when, an open one what is left, a Ready or a Draft one what it has. */
function whereStands(f) {
  const c = f.own ?? f.progress, t = f.tasks ?? { done: 0, total: 0 }, left = c.total - c.checked, tasks = t.total - t.done;
  if (f.status === "Done") return h("span", { class: "muted" }, f.done_at ? `done ${day(f.done_at)}` : "done");
  // An open feature reads as open whatever its status (spec 2.6; Daisy, review E minor 2).
  if (f.status === "Draft" && !f.open_since) {
    return h("span", { class: "muted" }, "draft · ", !c.total ? "no criteria yet" : c.checked ? `${left} of ${plural(c.total, "criterion", "criteria")} left` : `${plural(c.total, "criterion", "criteria")} written`);
  }
  if (f.status === "Ready" && !f.open_since) return h("span", { class: "muted" }, `ready · ${c.total ? `${plural(left, "criterion", "criteria")} to meet` : "no criteria yet"}`);
  if (!left && !tasks) return h("span", { class: "left" }, c.total ? `${c.total === 1 ? "its criterion is" : `all ${c.total} criteria are`} met` : "no criteria yet");
  return h("span", { class: "left" }, [c.total ? `${left} of ${plural(c.total, "criterion", "criteria")}` : null, t.total ? `${tasks} of ${plural(t.total, "task")}` : null].filter(Boolean).join(" and "), " left");
}
/** Who ran last in a project with nobody running: from the laptops' reports and boards, and from its page's sessions when they are read. */
function lastRun(key, page = null) {
  const ran = [
    ...workers().filter((w) => w.project === key && w.ended_at).map((w) => ({ name: w.name, laptop: w.laptop, session: w.session, at: w.ended_at })),
    ...(laptopBoard(key)?.runs ?? []).filter((r) => r.ended_at && !r.id.startsWith("orchestrator:")).map((r) => ({ name: r.name, session: r.session, at: r.ended_at })),
    ...(page?.sessions ?? []).flatMap((ss) => ss.runs.filter((r) => r.ended_at).map((r) => ({ name: r.agent, laptop: r.laptop, session: sessionKey(ss.session), at: r.ended_at }))),
    ...(page?.other_runs ?? []).map((r) => ({ name: r.agent, laptop: r.laptop, session: null, at: r.ended_at })),
  ];
  return ran.reduce((a, r) => (!a || Date.parse(r.at) > Date.parse(a.at) ? r : a), null);
}
/** A project's agents now, or that nobody runs and who ran last; then its queued ones. */
function runningOf(key, page = null) {
  const on = running().filter((w) => w.project === key);
  const last = on.length ? null : lastRun(key, page), ss = last && sessionOf(last);
  return [
    on.length ? agentViews.lines(on, { project: false })
      : h("p", { class: "nobody" }, "Nobody is running.", last ? [" Last: ", h("b", null, last.name),
        ss ? [" on ", h("a", { class: "id", href: featureHref(key, ss.feature) }, ss.feature), declaredStep(last)] : null, ", ended ", ago(last.at), "."] : null),
    queuedLine(key),
  ];
}

/** A run's tokens as the switch shows them: a running one's from its laptop's report, so far; null when they aren't known. */
function runFigure(r, w, weights) {
  if (r.outcome === "lost") return null;
  if (r.ended_at) return usageFigure({ raw: r.tokens, weighted: r.weighted });
  if (!w) return null;
  if (!state.weigh) return workerTokens(w);
  const tokens = typeof w.tokens === "number" ? { input: w.tokens, output: 0, cache_read: 0, cache_write: 0 } : w.tokens;
  return weights ? Math.round(weighTokens(tokens, w.model, weights.rows).weighted) : null;
}
/** A session's runs, and the workers the board has no run of yet: they run too. */
function withLive(key, ss, runs) {
  return [...runs, ...running().filter((w) => w.project === key && w.session === sessionKey(ss) && !runs.some((r) => r.id === w.id))
    .map((w) => ({ id: w.id, agent: w.name, role: w.role, laptop: w.laptop, model: w.model, effort: w.effort, started_at: w.started_at, ended_at: null, outcome: null, outcome_reason: null }))];
}
/** How a run ended, or that it runs. */
function runOutcome(r) {
  if (!r.ended_at) return ui.word("running");
  if (r.outcome === "failed" || r.outcome === "lost") return ui.word(r.outcome, `${r.outcome}${r.outcome_reason ? `: ${r.outcome_reason}` : ""}`);
  return r.outcome === "stopped" ? `stopped${r.outcome_reason ? `: ${r.outcome_reason}` : ""}` : r.outcome ?? "ended";
}
/** A run's tokens in words; a running one the switch can't weigh yet says its raw ones. */
function runTokens(r, w, weights, unknown = "tokens unknown") {
  const n = runFigure(r, w, weights), live = !r.ended_at;
  if (n !== null) return `${fmtTokens(n)}${live ? " so far" : ""}`;
  if (live && w) return `${fmtTokens(workerTokens(w))} raw so far`;
  return h("span", { class: "muted" }, live ? "no report" : unknown);
}
const library = libraryPages({ h, ui, keptRead, scheduleRender, toast, brokerNow: () => brokerNow(), cutOff: () => cutOff(), ago });
const pages = projectPages({
  h, ui, button, state, svc, ov, library, drawing, holdingAsks, tabs: { roadmap: viewRoadmap, features: viewFeatures, triage: viewTriage }, workers, running, keptRead, usageRead, usageTz,
  render, loadOverview, loadRoadmap, roadmapOf, unread, noProjects, boardError, staleBanners, cutOff, cutBanner, fromWords, readWhen, knownProjects, shortName, poOf, plural, releaseName,
  whereStands, onFeature, whoNames, ranName, featureHref, featLink, runningOf, needsItems, needItem, ciRow, cutLine, whole, settledOf, sessionKey, stepName, span, lasting,
  clock, stClock, details, localDay, dayStart, brokerNow, wordDay, fmtTokens, tokensWord, usageSoFar, usageFigures, weighSwitch, runOutcome, runFigure, runTokens, workerTokens, withLive,
  upTo2, nobodyOn, toSession: (ss) => (scrollAfter = stepId(ss)),
});

// ---------- Laptops: the supervisors, the agents, the rules and who messaged whom (BOB-121 spec 2.11) ----------

/** Which client an agent runs: "supervisor 0.2.0 · protocol 1". */
const clientLabel = (c) => c ? `${c.package.replace(/^@bobnet\//, "")} ${c.version} · protocol ${c.protocol}` : "client version unknown";

/** A laptop's supervisor version, from an agent of its supervisor: "supervisor 2.0.0-rc.55"; null when none says it. */
function supervisorVersion(laptop) {
  const of = state.peers.filter((p) => p.laptop === laptop && p.client?.package.endsWith("/supervisor"));
  const p = of.find((x) => x.online) ?? of[0];
  return p ? `supervisor ${p.client.version}` : null;
}

/** When it was, on Laptops while the page is cut off, not how long ago (BOB-401, n3): "at 07:09" today, "Sun 22 Nov" and "Thu 04:22" before. */
const atTime = (iso) => { const says = stClock(iso); return [/^\d/.test(says) ? "at " : null, h("span", { title: stamp(iso) }, says)]; };

/** A laptop's load and run slot (BOB-295; ADR 0020 §5): each line only when its fields are all there, nothing for an older supervisor; holders dropped when the report is stale. */
function loadBlock(sup, stale) {
  const platform = sup.platform === "darwin" ? "macOS" : sup.platform === "linux" ? "Linux" : sup.platform;
  // Its line's name stands before it (style.css, data-l): the words that would say it twice are there for a screen reader.
  const said = (words) => h("span", { class: "vh" }, words);
  const load = sup.load_per_core != null && sup.cpus != null
    ? h("span", { class: "fact", "data-l": "Load" }, h("span", null, said("load "), [`${sup.load_per_core.toFixed(2)}/core`, plural(sup.cpus, "core"), platform].filter(Boolean).join(" · ")))
    : null;
  const s = sup.slots;
  const slot = s ? h("span", { class: "fact", "data-l": s.size > 1 ? "Run slots" : "Run slot" }, h("span", null, said(s.size > 1 ? "run slots " : "run slot "), [s.size > 1 ? `${s.busy} of ${s.size} busy` : s.busy ? "busy" : "free", s.queued ? `${s.queued} queued` : null].filter(Boolean).join(" · "))) : null;
  if (!load && !slot) return null;
  const holders = s && !stale ? (s.holders ?? []).map((x) => h("span", { class: "holder" }, `${x.label} · `, lasting(x.since))) : [];
  return h("div", { class: "load", dataset: stale ? { stale: "" } : {} }, load, slot, holders);
}

/** A laptop: its disc, its name and when it reported, then a line for each of its facts. */
function laptopCard(l) {
  // While the page is cut off whether it still reports isn't known, nor who holds its slots now.
  const sup = l.snapshot.supervisor, cut = cutOff(), stale = !cut && staleReport(l), n = livePending(l).length, version = supervisorVersion(l.laptop);
  const said = (words) => h("span", { class: "vh" }, words), state = cut ? "unknown" : stale ? "quiet" : "online";
  return h("div", { class: "card lap-c", dataset: { state } },
    h("div", { class: "top" }, h("span", { class: "name" }, l.laptop), stale ? ui.onCard(state, ["quiet for ", lasting(l.at)]) : cut ? ui.onCard(state, "not known") : ui.onCard(state, "supervisor up", true)),
    h("div", { class: "meta" }, stale ? null : h("span", { class: cut ? "lap-w" : "lap-r" }, "reported ", cut ? atTime(l.at) : ago(l.at)),
      stale ? h("span", { class: "lap-w" }, "What follows is from its last report.") : null,
      stale && n ? h("span", { class: "lap-w" }, `${plural(n, "request")} wait${n === 1 ? "s" : ""} until it reports again`) : null,
      h("span", { class: "fact", "data-l": "Slots" }, h("span", null, `${sup.active} of ${sup.concurrency}`, said(" slots"), ` busy · ${sup.queued} queued`)),
      cut && !version ? null : h("span", { class: "fact lap-up", "data-l": cut ? "Version" : "Up" }, h("span", null, cut ? null : [said("up "), lasting(sup.started_at), version ? " · " : null], version))),
    loadBlock(sup, cut || stale),
    outboxLine(l.snapshot.board_outbox),
    cleanupLine(l.snapshot.cleanup ?? null));
}

/** The one page with the laptops and the rules (BOB-363 2.3): the way back, its name, its two tabs. Both are drawn from what is loaded, so a change of tab reads nothing. */
function placesScreen(now, sub, body, failed = null) {
  if (svc.projects?.length && rules.rows === null && !rules.error) loadRules();
  const tab = (href, words) => h("a", { href, "aria-current": href === now ? "page" : null, "data-fk": `tab/${href}` }, words);
  return ui.screen({ up: ["#agents", "Agents"], title: "Laptops and rules", sub: h("p", null, sub),
    tabs: h("div", { class: "p-tabs" }, h("nav", { "aria-label": "Laptops and rules' pages" }, tab("#laptops", "Laptops"), tab("#rules", "Rules"))) },
  { banners: [cutBanner(), svc.projects || !svc.error ? null : boardDown(svc.error), failed], body });
}

/** Not in the menu: the header's connection and a quiet laptop's banner lead here. */
function viewLaptops() {
  const peers = [...state.peers].sort((a, c) => Number(c.online) - Number(a.online) || a.address.localeCompare(c.address));
  // Before the first read there is nothing to say of them, not even none.
  const unheard = state.refreshed === null, cut = cutOff(), down = unheard && $("conn").dataset.state === "down";
  return placesScreen("#laptops", "Where agents run, and who is on BobNet.", [
    ui.section("Laptops", {}, h("div", { class: "cards laps", id: "laptops" },
      state.laptops.size ? [...state.laptops.values()].map(laptopCard) : down ? ui.failed("The laptops couldn't be read", "BobNet can’t be reached.", { at: "page" })
        : unheard ? ui.reading("Reading the laptops…", "page", 0, [250, 250]) : ui.empty("No laptop has reported in the last 30 days.", null, { at: "cards", ic: "laptop" }))),
    down ? null : ui.section("On BobNet", { n: unheard || !peers.length ? "" : cut ? peers.length : `${peers.filter((p) => p.online).length} online of ${peers.length}`, countId: "agents-count" },
      unheard ? ui.reading("Reading who is on BobNet…") : !peers.length ? ui.empty("No agent is on BobNet.", "One shows here once it connects.", { ic: "agents" })
      : h("div", { class: "table-wrap" }, h("table", { class: "rowed", id: "agents" },
        h("thead", null, h("tr", null, ["Agent", "Status", "Up", "In and out, 24 hours", "Unread"].map((x) => h("th", null, x)))),
        h("tbody", null, peers.map((p) => h("tr", null,
          h("td", { class: "wide" }, ui.dot(cut ? "unknown" : p.online ? "online" : "off", "peer"), h("span", { class: "addr" }, p.address), !cut && p.online ? h("span", { class: "is-on" }, "online") : null, p.tools_for || p.team ? h("div", { class: "team" }, p.tools_for ? p.purpose : p.team) : null, h("div", { class: "client" }, clientLabel(p.client))),
          h("td", { class: "p-st" }, p.status ?? (p.online ? "" : ["last seen ", cut && p.last_seen ? atTime(p.last_seen) : ago(p.last_seen)])),
          h("td", { class: "p-up" }, !cut && p.online && p.connected_at ? lasting(p.connected_at) : "–"),
          h("td", null, `${p.stats.received_24h} in, ${p.stats.sent_24h} out`),
          h("td", null, p.stats.inbox ? `${p.stats.inbox} unread` : ""))))))),
    down ? null : details("messages", { class: "card msgs" },
      ui.summary("Messages in the last 24 hours ", h("span", { class: "count" }, unheard ? "" : state.traffic.length < TRAFFIC_MAX ? state.traffic.length : `the latest ${TRAFFIC_MAX}`)),
      h("ul", { class: "feed", id: "traffic" }, state.traffic.length
        ? state.traffic.map((t) => h("li", null, h("time", { datetime: t.at, title: t.at }, clock(t.at)), h("span", null, t.from, t.type === "broadcast" ? ` broadcast to ${t.to.length}` : ` → ${t.to.join(", ")}`, t.urgent ? " (urgent)" : "")))
        : unheard ? ui.reading("Reading the messages…", "feed") : ui.empty("No messages in the last 24 hours.", null, { at: "feed" })),
      h("p", { class: "note" }, "Who messaged whom, never what was said.")),
  ]);
}

// ---------- Rules for every project: Casper makes an agent global admin (BOB-118) ----------

/** The '*' rules, read through the first project's grants (every project's answer includes them). */
const rules = { rows: null, error: null, loading: false, busy: false, read: null, who: "poe@mbp-1" };

async function loadRules() {
  if (rules.loading) return;
  const key = svc.projects?.[0]?.key;
  if (!key) return;
  rules.loading = true;
  try {
    rules.rows = (await boardOp({ op: "grants", project: key })).grants.filter((g) => g.project === "*");
    Object.assign(rules, { error: null, read: Date.now() });
  } catch (err) {
    rules.error = err.message;
  } finally {
    rules.loading = false;
    scheduleRender();
  }
}

/** Admin on or off for one agent@laptop on every project. A rule it already has keeps the rest; a new one reads and writes no items. */
async function setGlobalAdmin(who, admin) {
  const m = /^([^@\s]+)@([^@\s]+)$/.exec(who.trim());
  if (!m) return toast(`${who} is not name@laptop`, false);
  const [, agent, laptop] = m;
  const old = rules.rows?.find((g) => g.agent.toLowerCase() === agent.toLowerCase() && g.laptop.toLowerCase() === laptop.toLowerCase());
  const rule = old ? { role: old.role, read: old.read || admin, items: old.items, fields: old.fields, sessions: old.sessions, questions: old.questions } : { role: "admin", read: true, items: "none", fields: [], sessions: false, questions: false };
  rules.busy = true;
  render();
  try {
    await boardOp({ op: "grant", project: "*", agent, laptop, ...rule, admin }, true);
    toast(admin ? `${agent}@${laptop} is admin on every project: it can set any project's rules.` : `${agent}@${laptop} is no longer admin on every project.`);
  } catch (err) {
    toast(err.message, false);
  }
  rules.busy = false;
  await loadRules();
}

/** What a rule lets its agent write, by the board's own word for it. */
const WRITES = { all: "writes every item", open_feature: "writes items of the feature it is on", any_open_feature: "writes items of any open feature", not_open_feature: "writes items outside open features", none: "writes no items" };

/** The other tab: a row per rule for every project, then the form that makes one. */
function viewRules() {
  const rows = rules.rows ?? [], retry = () => { void loadRules(); render(); };
  const known = !svc.projects ? (svc.error ? null : unread()) : !svc.projects.length ? noProjects() : null;
  const turn = (g) => { const b = button(g.admin ? "Take admin away" : "Make admin", "", () => setGlobalAdmin(`${g.agent}@${g.laptop}`, !g.admin)); b.disabled = rules.busy; b.dataset.fk = `rule/${g.agent}@${g.laptop}`; return b; };
  return placesScreen("#rules", "What an agent may do on every project.", [h("div", { class: "rules" },
    ui.section("Rules for every project", { n: rules.rows ? String(rows.length) : "" },
      known ?? [
        rules.error && !rules.rows ? ui.failed("The rules couldn't be read", rules.error, { retry, at: "page" }) : null,
        rows.length
          ? h("div", { class: "table-wrap" }, h("table", { class: "rowed", id: "global-rules" },
            h("thead", null, h("tr", null, ["Agent", "Role", "Reads", "Writes", "Admin", "Change"].map((x) => h("th", null, x)))),
            h("tbody", null, rows.map((g) => h("tr", null,
              h("td", { class: "wide" }, h("i", { class: "tile", dataset: { t: g.admin ? "brand" : "idle" }, "aria-hidden": "true" }, ui.icon(g.admin ? "shield" : "rules")), h("b", { class: "addr" }, `${g.agent}@${g.laptop}`)),
              h("td", null, g.role),
              h("td", null, g.read ? "reads every board" : "reads no board by this rule"),
              h("td", null, WRITES[g.items] ?? g.items, g.fields.length ? `: ${g.fields.join(", ")}` : null),
              h("td", { class: "adm" }, g.admin ? h("b", null, "admin on every project") : ""),
              h("td", { class: "act" }, turn(g)))))))
          : rules.rows ? ui.empty("No rule for every project yet.", "Each project has its own rules until one is made here.", { ic: "rules" }) : rules.error || !svc.projects ? null : ui.reading("Reading the rules…", "page", 3),
      ],
      h("p", { class: "note" }, "A rule here holds on every project. Admin lets that agent set any project's rules, so you need not.")),
    ui.section("Make an agent global admin", {},
      h("div", { class: "card" }, h("p", { class: "muted" }, "Admin, reads every board, writes no items. A rule the agent already has keeps the rest. Only you can do this."),
        h("form", { class: "rule-form", onsubmit: (e) => { e.preventDefault(); setGlobalAdmin(e.target.elements.who.value, true); } },
          h("label", { for: "rule-who" }, "Agent and laptop"),
          h("input", { id: "rule-who", name: "who", value: rules.who, oninput: (e) => (rules.who = e.target.value), autocomplete: "off", autocapitalize: "off", spellcheck: "false", required: true, pattern: "[^@\\s]+@[^@\\s]+", placeholder: "name@laptop" }),
          h("button", { type: "submit", class: "primary", disabled: rules.busy || !rules.rows || null }, "Make global admin")))))],
  // Read once and failed since: what was read stays, under it.
  rules.error && rules.rows ? ui.failed("The rules couldn't be read again", `What is shown is from ${readWhen(rules.read)}. ${rules.error}`, { retry }) : null);
}

// ---------- Who runs: their lines, the Agents screen and an agent's page (agents.js) ----------

const agentViews = agentPages({
  h, s, ui, button, state, ov, boardOp, scheduleRender, render, endButton, leadButtons, brokerNow, atTime, staleReport, cutOff, heardAt, heardWhen, readWhen, cutBanner, running, workers, workerTokens, pendingAll, knownProjects, projectName, projectHref,
  whoOnly, waitsOnName, sessionOf, declaredStep, sessionLink, refsOf, spawnedLine, queuedLine, askOf, permId, permText, quietLaptops, usageTz, liveLine, callAt, modelLabel, fmtTokens, plural, clock, stClock, ago, age, lasting, efficiencyShare: () => efficiency.shareRead(),
});

const efficiency = efficiencyPage({ h, ui, state, workers, svc, keptRead, keptReply, unread, cutBanner, render, setPath, hashPath, viewName: () => viewName(), projectName, modelLabel, fmtTokens, plural, readWhen });

// ---------- The Overview (overview.js), and where a link to a session leads ----------

/** The session (`step`) to bring into view on its feature's page while that is still read, for a few seconds, until he scrolls or taps. */
let place = null;
for (const type of ["wheel", "touchmove", "keydown", "pointerdown"]) window.addEventListener(type, () => { place = null; }, { passive: true });
function placeScroll() {
  if (!place || screen() !== "feature") return;
  if (Date.now() > place.until) return void (place = null);
  underHeader($(place.step));
}
const overview = overviewPage({
  h, ui, button, state, svc, ov, boardOp, boardDown, boardError, loadProjects, loadOverview, scheduleRender, render, brokerNow, cutOff, staleReport, pageLate, fromWords, lateWords, projectName, clock, WD,
  running, agentsPart: agentViews.part, projectRow, andList, ago, age, featureHref, viewName: () => viewName(),
});

// ---------- Views ----------

/** Every address that draws, with the menu's item it is under. A link from before them is followed first (addresses.js). */
const VIEWS = {
  overview: [overview.view, "overview"], agents: [agentViews.viewAgents, "agents"], agent: [agentViews.viewAgent, "agents"], efficiency: [efficiency.view, "agents"], needs: [viewNeeds, "needs"], usage: [viewUsage, "usage"],
  project: [pages.view, "overview"], library: [pages.viewLibrary, "overview"], feature: [viewFeature, "overview"], laptops: [viewLaptops, "agents"], rules: [viewRules, "agents"],
  // Of the project last looked at, once the projects are read and say which.
  roadmap: [noProject, "overview"], features: [noProject, "overview"], triage: [noProject, "overview"],
};
// The header's icons, from the one set.
document.querySelector("header h1 a").prepend(ui.logo());
$("capture-open").prepend(ui.icon("plus"));
for (const [i, name] of ["overview", "agents", "hand", "usage"].entries()) $("tabs").children[i].prepend(ui.icon(name));
// What was measured before the typeface came is measured again: a folded text, a graph's width.
void document.fonts?.ready.then(() => { measureAsks(); scheduleRender(); });
const viewName = () => (VIEWS[hashPath()[0]] ? hashPath()[0] : "overview");
/** The screen that shows: a view, or on a project's page its tab. */
const screen = () => (viewName() === "project" ? pages.route().tab : viewName());

/** Whether the page was cut off, and the board behind, at the last draw. */
let drawnLate = "";
const lateNow = () => `${cutOff()} ${pageLate()}`;

function render() {
  // A chart drawn away gets no pointerleave; one still pointed at holds again as the pointer moves.
  holdRender = false;
  const v = viewName(), [draw, under] = VIEWS[v];
  document.title = "BobNet";
  if (v === "project" || v === "library") lookedAt(hashPath()[1]);
  for (const a of $("tabs").querySelectorAll("a")) a.getAttribute("href") === `#${under}` ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current");
  // Every screen is one width now; a test names the class.
  $("view").classList.add("wide");
  // Nothing waits: the count leaves the tab.
  $("needs-n").textContent = (!pageLate() && waitCount()) || "";
  drawConn();
  // Capture always has a project (Casper, 2026-11-13): only once the service has one.
  $("capture-open").hidden = !svc.projects?.length;
  // The find box keeps its place and caret while he types and while the laptops report: what it finds is drawn under it.
  const find = document.activeElement;
  if (screen() === "features" && find?.id === "find") {
    const list = h("div", null, ...draw().filter(Boolean)).querySelector("#features-list");
    keepSegs(() => $("features-list")?.replaceWith(list));
    return;
  }
  // The answer box he is typing in keeps its focus and caret across a draw.
  const box = document.activeElement?.closest?.("form.answer") ? document.activeElement : null;
  const at = box?.selectionStart;
  // So does a control that names itself (a graph's bar, its detail's buttons): a live frame must not take the keyboard's place.
  const fk = document.activeElement?.getAttribute?.("data-fk"), unkeyed = fk ? null : focusPlace();
  const els = draw().filter(Boolean), hold = holdNeeds();
  keepSegs(() => drawView(els));
  drawnLate = lateNow();
  // Before the focus goes back: its line can have it.
  agentViews.drawn();
  measureAsks();
  hold();
  usageScroll();
  needsScroll();
  placeScroll();
  if (fk && keyed(fk)) focusKey(fk);
  else if (box) {
    const again = $("view").querySelector("form.answer textarea");
    again?.focus({ preventScroll: true });
    if (again && at !== undefined && at !== null) again.setSelectionRange(at, at);
  } else unkeyed?.()?.focus({ preventScroll: true });
}
/** Where the focus is on a link or a fold's line that has no `data-fk`: the link by its address, the line by its place in its item. What stands there after a draw, or null. */
function focusPlace() {
  const on = document.activeElement, view = $("view");
  if (!view.contains(on)) return null;
  const href = on.getAttribute("href"), item = on.closest("[id]").id;
  const alike = href !== null ? () => [...view.querySelectorAll("a[href]")].filter((a) => a.getAttribute("href") === href)
    : on.tagName === "SUMMARY" ? () => [...($(item)?.querySelectorAll("summary") ?? [])] : null;
  const n = alike?.().indexOf(on);
  return alike && (() => (on.isConnected ? null : alike()[n] ?? null));
}
/**
 * Puts a view's elements in the page. One that is there already and holds a viewer's frame (the library's diagrams)
 * stays where it is, the rest drawn around it: an iframe taken out of the page and put back loads anew.
 */
function drawView(els) {
  const view = $("view"), keep = els.find((el) => el.parentNode === view && el.querySelector?.("iframe"));
  if (!keep) return view.replaceChildren(...els);
  for (const el of [...view.childNodes]) if (el !== keep) el.remove();
  const at = els.indexOf(keep);
  keep.before(...els.slice(0, at));
  keep.after(...els.slice(at + 1));
}
/** What is chosen of a "one of a few", and its word without the count, which changes. */
const chosenIn = (seg) => seg.querySelector(':scope > :is([aria-pressed="true"], [aria-current])');
const chosenWord = (seg) => chosenIn(seg)?.textContent.trim().replace(/\s+\d+$/, "");
/** Brings what is chosen into view inside its "one of a few", its neighbour's edge beside it; the page itself doesn't move. */
function showChosen(seg) {
  const on = chosenIn(seg);
  if (!on) return;
  const room = seg.getBoundingClientRect(), it = on.getBoundingClientRect(), edge = 24;
  if (it.left < room.left + edge) seg.scrollLeft -= room.left + edge - it.left;
  else if (it.right > room.right - edge) seg.scrollLeft += Math.min(it.right - room.right + edge, it.left - room.left - edge);
}
/** The screen whose "one of a few" stand in the page. */
let segsOf = "";
/** Draws, and each "one of a few" that scrolls stands where he left it; one whose choice is another, or that wasn't there, shows its choice. */
function keepSegs(draw) {
  // A day or a panel opened on Usage is the same screen.
  const here = hashPath().slice(0, viewName() === "usage" ? 2 : 3).join("/"), was = new Map();
  /** Each with its name: its class, its label, and which of those it is. */
  const segs = () => { const n = {}; return [...$("view").querySelectorAll(".seg")].map((seg) => { const id = `${seg.className} ${seg.getAttribute("aria-label")}`; n[id] = (n[id] ?? 0) + 1; return [`${id} ${n[id]}`, seg]; }); };
  if (here === segsOf) for (const [id, seg] of segs()) was.set(id, { left: seg.scrollLeft, word: chosenWord(seg) });
  draw();
  segsOf = here;
  for (const [id, seg] of segs()) {
    const old = was.get(id);
    if (old) seg.scrollLeft = old.left;
    if (!old || old.word !== chosenWord(seg)) showChosen(seg);
  }
}
// One that marks its choice without a draw (the library's cards).
$("view").addEventListener("click", (e) => { const seg = e.target.closest?.(".seg"); if (seg?.isConnected) showChosen(seg); });
/** Focuses the control a redraw made in the place of the one that had `fk`, where the page is scrolled. */
function focusKey(fk) {
  keyed(fk)?.focus({ preventScroll: true });
}

/** Where a link from before today's addresses goes (addresses.js), or null. */
const oldLink = (hash) => oldLinkOf(hash, { projects: svc.projects, last: lastProject() });
/** Takes the page from an old link to where it goes, in the same history entry; a feature's once the projects are read. */
function followOldLink() {
  const old = oldLink(location.hash);
  if (!old) return;
  history.replaceState(null, "", old.to);
  if (old.toast) toast(old.toast);
}

/** Live frames re-render at most a few times a second, and not while a chart is pointed at or a menu is open. */
let renderTimer = null;
function scheduleRender() {
  clearTimeout(renderTimer);
  renderTimer = setTimeout(() => {
    renderTimer = null;
    // Not while he writes an answer: a live frame would take the box from under his typing.
    // On Allow he isn't: it has the focus back after its question, and a draw gives it that again.
    const on = document.activeElement;
    if (holdRender || on?.tagName === "SELECT" || (on?.closest?.("form.answer, form.rule-form") && !on.dataset.fk?.startsWith("allow/"))) return scheduleRender();
    render();
  }, 250);
}

$("capture-open").addEventListener("click", () => openCapture());
/** An element to bring into view after the next view change: the Overview's context link lands on it (BOB-31). */
let scrollAfter = null;
let lastView = viewName();
/** Where the page stood when he followed a link from it, kept on its history entry: Back returns to that place. */
document.addEventListener("click", (e) => { if (e.target.closest?.('a[href^="#"]')) history.replaceState({ y: window.scrollY }, ""); }, true);
window.addEventListener("hashchange", (e) => {
  holdRender = false;
  unask?.();
  followOldLink();
  hashFilters();
  needsAddress();
  // A toast that stays goes with the tab it was made on.
  if (viewName() !== lastView && $("toast").dataset.keep === "true") $("toast").hidden = true;
  lastView = viewName();
  if (scrollAfter?.startsWith("step-")) cameTo(scrollAfter);
  render();
  // Back or Forward between two views of one diagram moves the frame, not the page.
  if (!library.inPlace(e.oldURL ?? "", location.href)) window.scrollTo(0, history.state?.y ?? 0);
  if (viewName() === "usage" && hashPath()[1]) state.usageScroll = hashPath()[1];
  usageScroll();
  if (viewName() === "needs") { needsAddress(); needsScroll(); }
  place = null;
  if (scrollAfter) $(scrollAfter)?.closest("li")?.scrollIntoView({ block: "start" });
  // The longest feature takes ten seconds to read: its sessions come after the page does.
  if (scrollAfter?.startsWith("step-")) place = { step: scrollAfter, until: Date.now() + 15_000 };
  scrollAfter = null;
  placeScroll();
});
let lastWidth = window.innerWidth;
window.addEventListener("resize", () => {
  // A phone turning clamps or unclamps a folded ask: measured again at once.
  measureAsks();
  if (Math.abs(window.innerWidth - lastWidth) < 20) return;
  lastWidth = window.innerWidth;
  scheduleRender();
});

// Durations tick without a re-render.
setInterval(() => {
  for (const el of document.querySelectorAll("[data-ago]")) {
    const says = AGE[el.dataset.form ?? "ago"](passed(el.dataset.ago));
    // Only what changed: words he is selecting stay selected.
    if (el.textContent !== says) el.textContent = says;
  }
  // An answer's Undo goes once the board no longer takes it back.
  if (viewName() === "needs" && ov.answered.some((x) => x.undo && !canUndo(x))) {
    ov.answered = ov.answered.map((x) => (x.undo && !canUndo(x) ? { ...x, undo: null } : x));
    scheduleRender();
  }
  // The page itself gone late, with no frame to say so (a phone that slept): every screen says it.
  // So has the week's reading grown old, by the clock alone.
  if (renderTimer === null && (drawnLate !== lateNow() || overview.weekTurned())) scheduleRender();
}, 1000);

// ---------- Socket ----------

function setConn(st) {
  // Leaving live hides the stale banners (design/BOB-48/spec.md §1): every laptop looks stale to a page cut off.
  if ($("conn").dataset.state === "live" && st !== "live") scheduleRender();
  $("conn").dataset.state = st;
  drawConn();
}
/** The connection, a link to Laptops: "live · 2 laptops", or "1 quiet" in warn while one has stopped reporting (spec 2.0). */
function drawConn() {
  const el = $("conn"), st = el.dataset.state;
  // The socket stands but nothing came for three minutes: neither "live" nor how many laptops is known.
  const mute = st === "live" && cutOff(), quiet = st === "live" ? quietLaptops().length : 0;
  const up = mute ? 0 : [...state.laptops.values()].filter((l) => !staleReport(l)).length;
  el.toggleAttribute("data-quiet", quiet > 0);
  el.toggleAttribute("data-mute", mute);
  el.replaceChildren(quiet ? `${quiet} quiet` : mute ? "no answer" : st === "live" ? "live" : st === "down" ? "reconnecting" : "connecting",
    st === "live" && !quiet && up ? h("span", { class: "lap-n" }, ` · ${plural(up, "laptop")}`) : "");
}

function request(t) {
  const id = String(++rid);
  ws?.send(JSON.stringify({ t, rid: id }));
  return id;
}

let dashboardRid = null;

function connect() {
  setConn("connecting");
  ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/v1/ws`);
  ws.addEventListener("message", (e) => {
    if (e.data === '{"t":"pong"}') return;
    const f = JSON.parse(e.data);
    switch (f.t) {
      case "welcome":
        backoff = 1000;
        state.welcomed = Date.now();
        dashboardRid = request("dashboard");
        // A write the drop cut off goes again under its key: the board answers a repeat with its first reply (Toad, BOB-7 review).
        for (const op of sentOps.values()) if (op.frame) ws.send(op.frame);
        loadProjects();
        flushCaptures();
        break;
      case "error":
        if (sentOps.has(f.rid)) {
          sentOps.get(f.rid).reject(Object.assign(new Error(f.message), { code: f.code }));
          sentOps.delete(f.rid);
          break;
        }
        if (sentActions.has(f.rid)) {
          const { button: b, settled } = sentActions.get(f.rid);
          sentActions.delete(f.rid);
          if (b) b.disabled = false;
          settled?.(false);
          toast(f.message, false);
        }
        break;
      case "action_result":
        {
          const sent = actionToasts.get(f.id), done = f.ok ? sent?.done : null;
          actionToasts.delete(f.id);
          sent?.settled?.(f.ok);
          toast(...(typeof done === "function" ? done(f) : [done ?? f.message, f.ok]));
        }
        break;
      case "ok":
        if (sentOps.has(f.rid)) {
          sentOps.get(f.rid).resolve(f.result);
          sentOps.delete(f.rid);
          break;
        }
        if (sentActions.has(f.rid)) {
          const { done, settled } = sentActions.get(f.rid);
          sentActions.delete(f.rid);
          if ((done || settled) && f.result?.id) actionToasts.set(f.result.id, { done, settled });
          toast("Sent; waiting for the supervisor…");
          break;
        }
        if (f.rid === dashboardRid) {
          state.refreshed = Date.now();
          if (f.result.now) skew = Date.now() - Date.parse(f.result.now);
          state.peers = f.result.peers;
          state.laptops = new Map(f.result.laptops.map((l) => [l.laptop, l]));
          state.boards = new Map((f.result.boards ?? []).map((b) => [`${b.laptop}|${b.board.project}`, b]));
          state.traffic = f.result.traffic;
          pruneDecidedHere();
          // Live before the render: the stale banners draw only on a live page.
          setConn("live");
          render();
        }
        break;
      case "presence": {
        const i = state.peers.findIndex((p) => p.address === f.peer.address);
        const prev = i === -1 ? { stats: { sent_24h: 0, received_24h: 0, inbox: 0 }, connected_at: null } : state.peers[i];
        const next = { ...prev, ...f.peer, connected_at: f.event === "joined" ? new Date().toISOString() : f.peer.online ? prev.connected_at : null };
        if (i === -1) state.peers.push(next);
        else state.peers[i] = next;
        if (["laptops", "agents", "agent"].includes(screen())) scheduleRender();
        break;
      }
      case "report":
        // It came, so the page isn't cut off, and what it shows is from now.
        if ($("conn").dataset.state === "live") state.refreshed = Date.now();
        skew = Date.now() - Date.parse(f.at);
        state.laptops.set(f.laptop, { laptop: f.laptop, at: f.at, snapshot: f.snapshot });
        pruneDecidedHere();
        scheduleRender();
        break;
      case "board":
        state.boards.set(`${f.laptop}|${f.board.project}`, { laptop: f.laptop, at: f.at, board: f.board });
        scheduleRender();
        break;
      case "board_changed":
        // A library is a cache of main (BOB-212): its pages read it again, and the projects for the menu's lines.
        if (f.refs?.length === 1 && f.refs[0] === "library") {
          loadProjects();
          readsChanged(f.project);
          break;
        }
        if (!svc.projects?.some((p) => p.key === f.project)) loadProjects();
        else {
          roadmapsChanged(f.project);
          if (backlogs.has(f.project)) loadBacklog(f.project);
          for (const id of feats.keys()) if (id.startsWith(`${f.project}/`)) loadFeature(f.project, id.slice(f.project.length + 1));
          for (const id of taskItems.keys()) if (id.startsWith(`${f.project}/`)) loadTask(f.project, id.slice(f.project.length + 1));
        }
        usageDayChanged(f.project);
        readsChanged(f.project);
        // One during the first read too: it is read again when that ends (Toad, review C minor 5).
        if (ov.rows || ov.error || ov.loading) loadOverview();
        if (rules.rows) loadRules();
        overview.changed();
        break;
      case "traffic":
        state.traffic = [f.item, ...state.traffic].slice(0, TRAFFIC_MAX);
        if (screen() === "laptops") scheduleRender();
        break;
    }
  });
  ws.addEventListener("close", () => {
    setConn("down");
    for (const [id, op] of sentOps) {
      if (op.frame) continue;
      op.reject(new Error("The connection dropped; try again in a moment."));
      sentOps.delete(id);
    }
    // An answer sent and not answered: his form is his again. Its result may still come over the next socket.
    const cut = [...sentActions, ...actionToasts].filter(([, a]) => a.settled);
    for (const [id, a] of cut) {
      sentActions.delete(id);
      a.settled(false);
    }
    if (cut.length) toast("The connection dropped before the supervisor answered.", "warn");
    setTimeout(connect, backoff);
    backoff = Math.min(backoff * 2, 30_000);
  });
}

try { state.weigh = localStorage.getItem(WEIGH) === "1"; } catch {}
try { state.project = localStorage.getItem(LAST); } catch {}
followOldLink();
hashFilters();
needsAddress();
render();
connect();
// Keepalive, and a full refresh every minute for the 24-hour counts.
setInterval(() => ws?.readyState === WebSocket.OPEN && ws.send('{"t":"ping"}'), 30_000);
setInterval(() => ws?.readyState === WebSocket.OPEN && (dashboardRid = request("dashboard")), 60_000);
// A list of projects or an overview that couldn't be read is tried again each minute.
setInterval(() => ws?.readyState === WebSocket.OPEN && (svc.projects ? (ov.error ? loadOverview() : null) : loadProjects()), 60_000);
// A kept read that failed is tried again while a page shows it.
setInterval(() => { for (const e of reads.values()) if (e.error && e.shown() && !e.loading && ws?.readyState === WebSocket.OPEN) void readKept(e); }, 60_000);
// Waits, hourly: a row goes stale and is flagged with no change on the board to say so (ADR 0011 §2; review A m3).
setInterval(() => ws?.readyState === WebSocket.OPEN && svc.projects && loadOverview(), 60 * 60_000);

// For the tests: what the views read that has no screen of its own yet.
export { state, usageFigure, setWeigh, usageRead, weighTokens, usageSoFar, usageDay, dayRuns, callAt, totalLine, oldLink, dayParts };
