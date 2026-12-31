// The icons and the states (BOB-402; design/BOB-363/spec.md, 2.1 States and 2.2): one icon set, and one table that gives
// each state its tone, icon and word on every screen. The drawings are data, and become elements one by one, never markup.

/** Each icon's shapes on a grid of 24, a line 1.8 wide with round ends. */
const ICONS = {
  overview: [["path", { d: "M4 13a8 8 0 0 1 16 0" }], ["path", { d: "M12 13l3.6-4" }], ["circle", { cx: "12", cy: "13", r: "1.6" }], ["path", { d: "M6 18h12" }]],
  agents: [["circle", { cx: "12", cy: "6", r: "2.6" }], ["circle", { cx: "5.6", cy: "17", r: "2.6" }], ["circle", { cx: "18.4", cy: "17", r: "2.6" }], ["path", { d: "M10.7 8.3l-3.8 6.4M13.3 8.3l3.8 6.4M8.2 17h7.6" }]],
  hand: [["path", { d: "M8 12.2V6.4a1.4 1.4 0 0 1 2.8 0V11M10.8 10.8V4.9a1.4 1.4 0 0 1 2.8 0V11M13.6 11V6.2a1.4 1.4 0 0 1 2.8 0v6.3" }], ["path", { d: "M16.4 10.3a1.4 1.4 0 0 1 2.8 0v4.1c0 3.8-2.5 6.4-6 6.4-3 0-4.4-1.3-5.7-3.7L5 13a1.5 1.5 0 0 1 2.5-1.5l.7.9" }]],
  usage: [["path", { d: "M5 20v-6M10 20V9M15 20v-8M20 20V4" }]],
  plus: [["path", { d: "M12 5v14M5 12h14" }]],
  minus: [["path", { d: "M6 12h12" }]],
  x: [["path", { d: "M6.5 6.5l11 11M17.5 6.5l-11 11" }]],
  check: [["path", { d: "M5.5 12.6l4.3 4.3 8.7-9.3" }]],
  play: [["path", { d: "M9 6.8v10.4l8.4-5.2z", fill: "currentColor" }]],
  right: [["path", { d: "M9.5 6l6 6-6 6" }]],
  left: [["path", { d: "M14.5 6l-6 6 6 6" }]],
  down: [["path", { d: "M6 9.5l6 6 6-6" }]],
  up: [["path", { d: "M6 14.5l6-6 6 6" }]],
  arrow: [["path", { d: "M5 12h14M13 6l6 6-6 6" }]],
  out: [["path", { d: "M8 16L17 7M9.5 7H17v7.5" }]],
  clock: [["circle", { cx: "12", cy: "12", r: "8" }], ["path", { d: "M12 7.5V12l3 2" }]],
  alert: [["path", { d: "M12 7v6.5" }], ["path", { d: "M12 17.2v.1" }]],
  warn: [["path", { d: "M12 4.2l8.7 15.3H3.3z" }], ["path", { d: "M12 10v4.2M12 16.9v.1" }]],
  shield: [["path", { d: "M12 3.8l7 2.5v5.3c0 4.2-2.9 7.2-7 8.6-4.1-1.4-7-4.4-7-8.6V6.3z" }], ["path", { d: "M9.2 12l2 2 3.7-4" }]],
  question: [["path", { d: "M8.8 9.2a3.3 3.3 0 1 1 4.9 2.9c-1.2.7-1.7 1.3-1.7 2.5" }], ["path", { d: "M12 18v.1" }]],
  action: [["rect", { x: "4.5", y: "4.5", width: "15", height: "15", rx: "4" }], ["path", { d: "M8.6 12.2l2.4 2.4 4.5-4.9" }]],
  bug: [["rect", { x: "8", y: "8.5", width: "8", height: "11", rx: "4" }], ["path", { d: "M9.5 8.5a2.5 2.5 0 0 1 5 0M4.5 13H8M16 13h3.5M5.5 19l2.7-2M18.5 19l-2.7-2M5.5 8l2.7 2M18.5 8l-2.7 2" }]],
  review: [["circle", { cx: "11", cy: "11", r: "6" }], ["path", { d: "M15.5 15.5L20 20" }]],
  hold: [["path", { d: "M9.5 14.5l5-5M10.5 7l1.3-1.3a4 4 0 0 1 5.7 5.7L16 13M8 11l-1.5 1.6a4 4 0 0 0 5.7 5.7L13.5 17" }]],
  bolt: [["path", { d: "M13 3.5L5.5 13.5H12l-1 7 7.5-10H12z" }]],
  stack: [["path", { d: "M12 4l8 4-8 4-8-4zM4 12l8 4 8-4M4 16l8 4 8-4" }]],
  rise: [["path", { d: "M4 17l5.5-5.5 3.5 3.5L20 8M14.5 8H20v5.5" }]],
  laptop: [["rect", { x: "5", y: "5", width: "14", height: "10", rx: "2" }], ["path", { d: "M3 19h18" }]],
  quiet: [["path", { d: "M8.5 5H17a2 2 0 0 1 2 2v7M15 15H7a2 2 0 0 1-2-2V7M3 19h18M4 4l16 16" }]],
  lock: [["rect", { x: "6", y: "11", width: "12", height: "8.5", rx: "2.5" }], ["path", { d: "M8.5 11V8.5a3.5 3.5 0 0 1 7 0V11" }]],
  land: [["path", { d: "M12 4v11M7 10.5l5 5 5-5M5 20h14" }]],
  ci: [["path", { d: "M12 4a8 8 0 1 0 8 8" }], ["path", { d: "M12 8v4l2.5 2.5M16 4h4v4" }]],
  flag: [["path", { d: "M6 21V4" }], ["path", { d: "M6 4.5h12l-3.5 4 3.5 4H6z" }]],
  book: [["path", { d: "M12 6.5C10.3 5.3 8 4.8 4.5 5v13c3.5-.2 5.8.3 7.5 1.5 1.7-1.2 4-1.7 7.5-1.5V5C16 4.8 13.7 5.3 12 6.5zM12 6.5v13" }]],
  rules: [["path", { d: "M4 8h9M19 8h1M4 16h1M11 16h9" }], ["circle", { cx: "16", cy: "8", r: "2.5" }], ["circle", { cx: "8", cy: "16", r: "2.5" }]],
  undo: [["path", { d: "M8.5 5L4.5 9l4 4" }], ["path", { d: "M4.5 9H14a5 5 0 0 1 0 10h-4" }]],
  retry: [["path", { d: "M19 12a7 7 0 1 1-2.2-5.1" }], ["path", { d: "M19.5 4v4.5H15" }]],
  cloud: [["path", { d: "M4 4l16 16M9.5 6.8A6 6 0 0 1 17.5 11a4 4 0 0 1 2.8 5.8M6.8 10A4.3 4.3 0 0 0 7.5 18.5H15" }]],
  table: [["rect", { x: "4", y: "5", width: "16", height: "14", rx: "3" }], ["path", { d: "M4 10h16M10 10v9" }]],
  person: [["circle", { cx: "12", cy: "8", r: "3.5" }], ["path", { d: "M5.5 19.5c.6-3.6 3-5.5 6.5-5.5s5.900 1.900 6.500 5.500" }]],
  words: [["path", { d: "M4 17l4-10 4 10M5.500 13.500h5M15 8h5l-5 9h5" }]],
  off: [["path", { d: "M12 4.5v6.5" }], ["path", { d: "M7.5 7.5a6.5 6.5 0 1 0 9 0" }]],
  pencil: [["path", { d: "M5 19l1-4L16 5l3 3L9 18z" }]],
  search: [["circle", { cx: "11", cy: "11", r: "6" }], ["path", { d: "M15.5 15.5L20 20" }]],
  info: [["circle", { cx: "12", cy: "12", r: "8" }], ["path", { d: "M12 11v5M12 8v.1" }]],
  pause: [["path", { d: "M9 7v10M15 7v10" }]],
};
/** The mark: a B drawn as a line with two nodes on it, the lower one live. */
const MARK = [["path", { d: "M7 4.5v23" }], ["circle", { cx: "14.6", cy: "10", r: "5" }], ["circle", { class: "live", cx: "16", cy: "21.6", r: "6" }]];

/**
 * A state: its tone (`work`, `done`, `you`, `bad`, `idle`, or `plan`, an empty ring), its icon and its word. A screen adds to
 * the word ("stalled, no turn for 42 min"), and never picks a tone of its own.
 */
export const STATE = {
  working: ["work", "play", "working"], going: ["work", "play", "going on now"], running: ["work", "play", "running"],
  waiting: ["you", "hand", "waits on you"], unclosed: ["you", "hand", "waits for your close"],
  done: ["done", "check", "done"], closed: ["done", "check", "closed"], checked: ["done", "check", "checked"], passed: ["done", "check", "passed"], landed: ["done", "check", "landed"],
  settled: ["done", "check", "settled"], answered: ["done", "check", "answered"], allowed: ["done", "check", "allowed"],
  stalled: ["bad", "alert", "stalled"], failed: ["bad", "x", "failed"], lost: ["bad", "x", "lost"], held: ["bad", "lock", "held"], quiet: ["bad", "quiet", "quiet"],
  slot: ["idle", "clock", "waits for the run slot"], queued: ["idle", "clock", "queued"], other: ["idle", "clock", "waits on another agent"],
  idle: ["idle", "pause", "idle"], nobody: ["idle", "pause", "in progress, nobody on it now"], review: ["idle", "pause", "in review"],
  unknown: ["idle", "question", "not known"], online: ["idle", "check", "online"], off: ["idle", "off", "not running"],
  stopped: ["idle", "minus", "stopped"], cancelled: ["idle", "minus", "cancelled"], denied: ["idle", "minus", "denied"], dropped: ["idle", "minus", "dropped"], moved: ["idle", "minus", "moved"],
  planned: ["plan", null, "planned"], ready: ["plan", null, "ready"], draft: ["plan", null, "draft"], open: ["plan", null, "open"],
};

/** On the dashboard's own `h` and `s`. Beside a word an icon says nothing of its own, so it is hidden from a screen reader. */
export function iconsOn(h, s) {
  const draw = (shapes, attrs) => s("svg", { "aria-hidden": "true", ...attrs }, ...shapes.map(([tag, x]) => s(tag, x)));
  const icon = (name, cls = "") => draw(ICONS[name], { class: `i${cls ? ` ${cls}` : ""}`, viewBox: "0 0 24 24" });
  const logo = () => draw(MARK, { class: "logo", viewBox: "0 0 32 32" });
  /** A state's disc with its icon: `size` s 20, m 28, l 36. The word stands beside it. */
  const mark = (state, size = "m") => { const [tone, name] = STATE[state]; return h("span", { class: `mk mk-${size}`, dataset: { t: tone }, "aria-hidden": "true" }, name && icon(name)); };
  return { icon, logo, mark };
}
export const ICON_NAMES = Object.keys(ICONS);
