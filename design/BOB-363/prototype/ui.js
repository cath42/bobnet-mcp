// The shared pieces every screen is made of (BOB-363): icons, states, and the components in components.css. Each returns HTML as text.
export const $ = (s, r = document) => r.querySelector(s);
export const cap = (s) => s[0].toUpperCase() + s.slice(1);
export const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** Millions of tokens. */
export const M = (x) => (x >= 100 ? `${Math.round(x)}M` : x >= 1 ? `${x.toFixed(1)}M` : `${Math.round(x * 1000)}k`);

// ---------- Icons: one set, 24 grid, 1.8 line, round ends ----------
const I = {
  overview: `<path d="M4 13a8 8 0 0 1 16 0"/><path d="M12 13l3.6-4"/><circle cx="12" cy="13" r="1.6"/><path d="M6 18h12"/>`,
  agents: `<circle cx="12" cy="6" r="2.6"/><circle cx="5.6" cy="17" r="2.6"/><circle cx="18.4" cy="17" r="2.6"/><path d="M10.7 8.3l-3.8 6.4M13.3 8.3l3.8 6.4M8.2 17h7.6"/>`,
  hand: `<path d="M8 12.2V6.4a1.4 1.4 0 0 1 2.8 0V11M10.8 10.8V4.9a1.4 1.4 0 0 1 2.8 0V11M13.6 11V6.2a1.4 1.4 0 0 1 2.8 0v6.3"/><path d="M16.4 10.3a1.4 1.4 0 0 1 2.8 0v4.1c0 3.8-2.5 6.4-6 6.4-3 0-4.4-1.3-5.7-3.7L5 13a1.5 1.5 0 0 1 2.5-1.5l.7.9"/>`,
  usage: `<path d="M5 20v-6M10 20V9M15 20v-8M20 20V4"/>`,
  plus: `<path d="M12 5v14M5 12h14"/>`, minus: `<path d="M6 12h12"/>`, x: `<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>`, check: `<path d="M5.5 12.6l4.3 4.3 8.7-9.3"/>`,
  play: `<path d="M9 6.8v10.4l8.4-5.2z" fill="currentColor"/>`, right: `<path d="M9.5 6l6 6-6 6"/>`, left: `<path d="M14.5 6l-6 6 6 6"/>`, down: `<path d="M6 9.5l6 6 6-6"/>`, up: `<path d="M6 14.5l6-6 6 6"/>`,
  arrow: `<path d="M5 12h14M13 6l6 6-6 6"/>`, out: `<path d="M8 16L17 7M9.5 7H17v7.5"/>`, clock: `<circle cx="12" cy="12" r="8"/><path d="M12 7.5V12l3 2"/>`,
  alert: `<path d="M12 7v6.5"/><path d="M12 17.2v.1"/>`, warn: `<path d="M12 4.2l8.7 15.3H3.3z"/><path d="M12 10v4.2M12 16.9v.1"/>`,
  shield: `<path d="M12 3.8l7 2.5v5.3c0 4.2-2.9 7.2-7 8.6-4.1-1.4-7-4.4-7-8.6V6.3z"/><path d="M9.2 12l2 2 3.7-4"/>`,
  question: `<path d="M8.8 9.2a3.3 3.3 0 1 1 4.9 2.9c-1.2.7-1.7 1.3-1.7 2.5"/><path d="M12 18v.1"/>`, action: `<rect x="4.5" y="4.5" width="15" height="15" rx="4"/><path d="M8.6 12.2l2.4 2.4 4.5-4.9"/>`,
  bug: `<rect x="8" y="8.5" width="8" height="11" rx="4"/><path d="M9.5 8.5a2.5 2.5 0 0 1 5 0M4.5 13H8M16 13h3.5M5.5 19l2.7-2M18.5 19l-2.7-2M5.5 8l2.7 2M18.5 8l-2.7 2"/>`,
  review: `<circle cx="11" cy="11" r="6"/><path d="M15.5 15.5L20 20"/>`, hold: `<path d="M9.5 14.5l5-5M10.5 7l1.3-1.3a4 4 0 0 1 5.7 5.7L16 13M8 11l-1.5 1.6a4 4 0 0 0 5.7 5.7L13.5 17"/>`,
  bolt: `<path d="M13 3.5L5.5 13.5H12l-1 7 7.5-10H12z"/>`, stack: `<path d="M12 4l8 4-8 4-8-4zM4 12l8 4 8-4M4 16l8 4 8-4"/>`, rise: `<path d="M4 17l5.5-5.5 3.5 3.5L20 8M14.5 8H20v5.5"/>`,
  laptop: `<rect x="5" y="5" width="14" height="10" rx="2"/><path d="M3 19h18"/>`, quiet: `<path d="M8.5 5H17a2 2 0 0 1 2 2v7M15 15H7a2 2 0 0 1-2-2V7M3 19h18M4 4l16 16"/>`,
  lock: `<rect x="6" y="11" width="12" height="8.5" rx="2.5"/><path d="M8.5 11V8.5a3.5 3.5 0 0 1 7 0V11"/>`, land: `<path d="M12 4v11M7 10.5l5 5 5-5M5 20h14"/>`, ci: `<path d="M12 4a8 8 0 1 0 8 8"/><path d="M12 8v4l2.5 2.5M16 4h4v4"/>`,
  flag: `<path d="M6 21V4"/><path d="M6 4.5h12l-3.5 4 3.5 4H6z"/>`, book: `<path d="M12 6.5C10.3 5.3 8 4.8 4.5 5v13c3.5-.2 5.8.3 7.5 1.5 1.7-1.2 4-1.7 7.5-1.5V5C16 4.8 13.7 5.3 12 6.5zM12 6.5v13"/>`, rules: `<path d="M4 8h9M19 8h1M4 16h1M11 16h9"/><circle cx="16" cy="8" r="2.5"/><circle cx="8" cy="16" r="2.5"/>`,
  undo: `<path d="M8.5 5L4.5 9l4 4"/><path d="M4.5 9H14a5 5 0 0 1 0 10h-4"/>`, retry: `<path d="M19 12a7 7 0 1 1-2.2-5.1"/><path d="M19.5 4v4.5H15"/>`, cloud: `<path d="M4 4l16 16M9.5 6.8A6 6 0 0 1 17.5 11a4 4 0 0 1 2.8 5.8M6.8 10A4.3 4.3 0 0 0 7.5 18.5H15"/>`,
  table: `<rect x="4" y="5" width="16" height="14" rx="3"/><path d="M4 10h16M10 10v9"/>`, person: `<circle cx="12" cy="8" r="3.5"/><path d="M5.5 19.5c.6-3.6 3-5.5 6.5-5.5s5.900 1.900 6.500 5.500"/>`, words: `<path d="M4 17l4-10 4 10M5.500 13.500h5M15 8h5l-5 9h5"/>`,
  off: `<path d="M12 4.5v6.5"/><path d="M7.5 7.5a6.5 6.5 0 1 0 9 0"/>`, pencil: `<path d="M5 19l1-4L16 5l3 3L9 18z"/>`, search: `<circle cx="11" cy="11" r="6"/><path d="M15.5 15.5L20 20"/>`, info: `<circle cx="12" cy="12" r="8"/><path d="M12 11v5M12 8v.1"/>`,
};
export const ICONS = Object.keys(I);
export const icon = (n, cls = "") => `<svg class="i${cls ? ` ${cls}` : ""}" viewBox="0 0 24 24" aria-hidden="true">${I[n]}</svg>`;
/** The mark: a B drawn as a line with two nodes on it, the lower one live. */
export const MARK = `<svg class="mark" viewBox="0 0 32 32" aria-hidden="true"><path d="M7 4.5v23"/><circle cx="14.6" cy="10" r="5"/><circle class="live" cx="16" cy="21.6" r="6"/></svg>`;

// ---------- States: one colour, one icon, one word each, wherever it shows ----------
export const STATE = {
  working: ["work", "play", "working"], waiting: ["you", "hand", "waits on you"], queued: ["idle", "clock", "waits for the run slot"],
  stalled: ["bad", "alert", "stalled"], failed: ["bad", "x", "failed"], held: ["bad", "lock", "held"], quiet: ["bad", "quiet", "quiet"],
  done: ["done", "check", "done"], planned: ["plan", "", "planned"], off: ["idle", "off", "not running"], online: ["idle", "check", "online"],
};
/** A state's mark: a filled disc with its icon. Size: s 20, m 28, l 36. */
export const mark = (s, size = "m") => `<span class="mk mk-${size}" data-t="${STATE[s][0]}" aria-hidden="true">${STATE[s][1] ? icon(STATE[s][1]) : ""}</span>`;
/** A state in words, in its colour. `say` adds to the word, never replaces what it means. */
export const state = (s, say = STATE[s][2]) => `<span class="st" data-t="${STATE[s][0]}">${say}</span>`;
export const badge = (s, say = STATE[s][2]) => `<span class="chip" data-t="${STATE[s][0]}">${STATE[s][1] ? icon(STATE[s][1]) : ""}${say}</span>`;
export const chip = (t, ic, say) => `<span class="chip" data-t="${t}">${ic ? icon(ic) : ""}${say}</span>`;
/** A square with an icon: what kind of thing a row is, in the colour of how much it matters. */
export const tile = (t, ic) => `<span class="tile" data-t="${t}" aria-hidden="true">${icon(ic)}</span>`;

// ---------- Components ----------
/** The top of a screen, on the band: `up` [href, name] is where it hangs from; `aside` stands beside the name; `foot` (tabs) at the band's edge. */
export const band = ({ title, sub = "", up = null, aside = "", foot = "", more = "" }) => `<div class="band${foot ? " has-foot" : ""}"><div class="wrap">
  ${up ? `<a class="up" href="${up[0]}">${icon("left")}${up[1]}</a>` : ""}<div class="band-h"><div class="band-t"><h1>${title}</h1>${sub ? `<p>${sub}</p>` : ""}</div>${aside}</div>${more}${foot}</div></div>`;
export const page = (top, body, cls = "") => `${top}<div class="wrap body ${cls}">${body}</div>`;
export const section = (title, body, { n = "", link = null, cls = "", id = "", t = "" } = {}) => `<section class="sec ${cls}"${id ? ` id="${id}"` : ""}><div class="sec-h"><h2${t ? ` data-t="${t}"` : ""}>${title}${n !== "" ? ` <span class="n">${n}</span>` : ""}</h2>${link ? `<a class="more" href="${link[0]}">${link[1]}${icon("arrow")}</a>` : ""}</div>${body}</section>`;
export const card = (body, cls = "") => `<div class="card ${cls}">${body}</div>`;
export const btn = (say, { kind = "", ic = "", attrs = "", type = "button" } = {}) => `<button type="${type}" class="btn ${kind}" ${attrs}>${ic ? icon(ic) : ""}${say}</button>`;
export const link = (href, say, { kind = "", ic = "", attrs = "" } = {}) => `<a class="btn ${kind}" href="${href}" ${attrs}>${say}${ic ? icon(ic) : ""}</a>`;
/** One of a few, as buttons. opts: [value, words, count?]. */
export const seg = (name, label, opts, now, { links = null, cls = "" } = {}) => `<div class="seg ${cls}" role="group" aria-label="${label}">${opts.map(([v, say, n]) => (links ? `<a href="${links(v)}"${v === now ? ' aria-current="true"' : ""}>` : `<button type="button" data-seg="${name}" data-v="${v}" data-fk="${name}-${v}" aria-pressed="${v === now}">`) + `${say}${n !== undefined ? ` <span class="n">${n}</span>` : ""}` + (links ? "</a>" : "</button>")).join("")}</div>`;
/** Tabs in the band's foot. */
export const tabs = (label, list, now) => `<nav class="tabs" aria-label="${label}">${list.map(([href, say, n]) => `<a href="${href}"${say === now ? ' aria-current="page"' : ""}>${say}${n ? ` <span class="n">${n}</span>` : ""}</a>`).join("")}</nav>`;
/** Nothing there: says what is true, and what will show here. `good` only when nothing is good news. */
export const empty = (title, say = "", { ic = "check", good = false, act = "" } = {}) => `<div class="empty${good ? " good" : ""}">${icon(ic)}<div><b>${title}</b>${say ? `<p>${say}</p>` : ""}${act}</div></div>`;
/** It couldn't be read. Never says how many, or none. */
export const failed = (what, why = "The board didn’t answer.") => `<div class="empty err" role="alert">${icon("cloud")}<div><b>${what} couldn’t be read</b><p>${why} It is tried again each minute.</p>${btn("Retry", { ic: "retry", attrs: "data-retry" })}</div></div>`;
export const banner = (t, ic, title, say, act = "") => `<div class="note-b" data-t="${t}" role="status">${tile(t, ic)}<div><b>${title}</b> <span>${say}</span></div>${act}</div>`;
/** While it is read: the shape of what comes. */
export const bones = (rows = 3, h = 64) => `<div class="bones" role="status"><span class="vh">Reading</span>${`<div class="bone" style="height:${h}px"><i></i><span><i></i><i></i></span></div>`.repeat(rows)}</div>`;
export const bone = (h) => `<div class="bone solid" style="height:${h}px" role="status"><span class="vh">Reading</span></div>`;
/** A bar with ticks: parts [width %, tone, left %], ticks [at %, tone]. */
export const meter = (parts, ticks = [], cls = "") => `<span class="meter ${cls}" aria-hidden="true">${parts.map(([w, t, l = 0]) => `<i data-t="${t}" style="left:${l}%;width:${w}%"></i>`).join("")}${ticks.map(([at, t]) => `<u data-t="${t}" style="left:${at}%"></u>`).join("")}</span>`;
let toastTimer;
export function toast(say, undo = null) {
  const el = $("#toast");
  el.innerHTML = `<span>${say}</span>${undo ? btn("Undo", { kind: "on-dark", ic: "undo", attrs: "data-undo" }) : ""}`;
  el.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => (el.hidden = true), 8000);
  if (undo) $("[data-undo]", el).onclick = () => { el.hidden = true; undo(); };
}
export function dialog(html) { const d = $("#dialog"); d.innerHTML = html; if (!d.open) d.showModal(); return d; }
