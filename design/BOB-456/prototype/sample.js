// Invented data: the Overview around it, and the states of poe. Friday 22 January 2027, 14:05, on whatever clock the phone has.
export const NOW = new Date(2027, 0, 22, 14, 5, 0).getTime();
const MIN = 60_000, H = 60 * MIN, D = 24 * H, iso = (ms) => new Date(NOW - ms).toISOString();

const mbp = { laptop: "mbp-1", online: true, last_seen: iso(0), can: true, why: null, projects: ["Helix", "BobNet", "Vitals", "Guppy"] };
const mbpOff = { ...mbp, online: false, last_seen: iso(3 * H + 3 * MIN), why: "After a restart it is back only once somebody signs in on it." };
const ubu = { laptop: "ubu2", online: true, last_seen: iso(0), can: true, why: null, projects: [] };
const link = "#claude";
const live = (o = {}) => ({ laptop: "mbp-1", is: "up", since: iso(3 * D + 5 * H + 53 * MIN), since_contact: null, why: null, state_at: iso(12 * MIN), remote_url: link, ...o });
const flip = (o = {}) => ({ id: "f-1", from: "mbp-1", to: "ubu2", stage: "done", asked_at: iso(4 * MIN), stage_at: iso(MIN), ends_by: iso(-MIN), waits_until: null, old: "saved", old_note: null, state_at: iso(3 * MIN), line: null, code: null, reason: null, poe_left: null, ...o });
const poe = (l, f = null, machines = [mbp, ubu]) => ({ now: iso(0), term: 7, live: l, flip: f, machines });
const awayLive = live({ is: "unreachable", since: iso(3 * H + 3 * MIN), since_contact: iso(3 * H + 3 * MIN), state_at: iso(3 * H + 17 * MIN) });

export const LINE = (to) => (to === "ubu2" ? "I’m live on ubu2. Two things wait on you, both on Helix. The review on ubu1 runs on, I have it." : "I’m back on mbp-1. Everything from ubu2 is here. Two things wait on you, both on Helix.");
export const LINE_OFF = "I’m live on ubu2, mbp-1 is off. Helix stopped in its build at 10:44. The review on ubu1 runs on, I have it.";

/** [id, what the switcher calls it, poe, what of the page around it differs] */
export const STATES = [
  ["up", "poe is up", poe(live())],
  ["running", "The flip runs", poe(live(), flip({ stage: "saving", asked_at: iso(50_000), stage_at: iso(40_000), ends_by: iso(-250_000), old: null, state_at: null }))],
  ["done", "Done", poe(live({ laptop: "ubu2", since: iso(MIN) }), flip({ line: LINE("ubu2") }))],
  ["off-done", "mbp-1 off: flipped", poe(live({ laptop: "ubu2", since: iso(MIN) }), flip({ asked_at: iso(3 * MIN), old: "not_stopped", state_at: iso(3 * H + 17 * MIN), line: LINE_OFF }), [mbpOff, ubu]), { off: true }],
  ["failed", "Failed, no poe is up", poe(live({ laptop: "ubu2", is: "down", since: iso(MIN), remote_url: null }), flip({ stage: "failed", old: "saved", code: "start_failed", reason: "poe ended while starting: not signed in to Claude on ubu2.", poe_left: false }))],
  ["crashed", "Crashed: start again", poe(live({ is: "down", since: iso(9 * MIN), why: "poe crashed: its process ended by itself.", remote_url: null }))],
  ["off", "mbp-1 off, not flipped", poe(awayLive, null, [mbpOff, ubu]), { off: true }],
  ["off-running", "mbp-1 off: the flip runs", poe(awayLive, flip({ stage: "starting", asked_at: iso(40_000), stage_at: iso(25_000), ends_by: iso(-260_000), old: "not_stopped", state_at: iso(3 * H + 17 * MIN) }), [mbpOff, ubu]), { off: true }],
  ["stayed", "Failed, poe goes on", poe(live(), flip({ stage: "failed", old: null, state_at: null, code: "no_answer", reason: "ubu2 didn’t answer in 20 seconds.", poe_left: true }))],
  ["cannot", "ubu2 can’t take poe", poe(live(), null, [mbp, { ...ubu, can: false, why: "poe isn’t set up here." }])],
  ["limit", "Up, waits for a limit", poe(live({ why: "poe waits for the usage limit, until 15:00." }))],
  ["back", "Coming back by itself", poe(live({ is: "returning", since: iso(MIN), remote_url: null }))],
  ["blink", "mbp-1 out of reach, 1 min", poe(live({ is: "unreachable", since: iso(MIN), since_contact: iso(MIN + 10_000), remote_url: null }), null, [{ ...mbp, online: false, last_seen: iso(MIN + 10_000) }, ubu])],
  ["first", "First use: started by hand", poe(null)],
  ["late", "The page is cut off", poe(live()), { late: "at 13:58" }],
  ["older", "An older BobNet: nothing", null],
];

// ---------- the Overview around it ----------

const ss = (kind, label, state) => ({ kind, label, state });
const f = (ref, release) => ({ ref, title: "", release });
export const ROWS = [
  { project: { key: "helix", name: "Helix" }, release: { ref: "R14", title: "R14 Compare two years", features: { done: 9, total: 14 } }, open: [f("HLX-88", "R14")], done_unclosed: [], next_ready: { ref: "HLX-91", title: "Export what you compare", release: "R14" },
    tracks: [{ feature: "HLX-88", title: "Two periods side by side", plan: { final: true }, sessions: [ss("design", "1", "done"), ss("build", "A", "done"), ss("build", "B", "current"), ss("review", "1", "planned")] }] },
  { project: { key: "vitals", name: "Vitals" }, release: { ref: "1.3", title: "1.3 Sleep", features: { done: 2, total: 6 } }, open: [f("VIT-31", "1.3")], done_unclosed: [], next_ready: { ref: "VIT-33", title: "A week of nights in one picture", release: "1.3" },
    tracks: [{ feature: "VIT-31", title: "Naps count too", plan: { final: false }, sessions: [ss("design", "1", "done"), ss("build", "A", "current")] }] },
];
export const NEEDS = [
  ["question", "hold", "Compare by calendar year, or by the last 12 months?", "3 h", "Holds HLX-88 build B", "Question · Helix"],
  ["action", "hold", "Look at R14’s first three screens", "5 h", "Holds HLX-91", "Action · Helix"],
];
export const AGENTS = [
  ["Rosa", "Helix · build B", "running", "working", 96, 31, "mbp-1"], ["Finn", "Vitals · build A", "running", "working", 64, 22, "mbp-1"], ["Ada", "Toolshed · review 1", "running", "working", 118, 40, "ubu1"],
];
