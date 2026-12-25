// Sample data only. The clock is fixed: Thursday 24 December 2026, 11:04. Contexts in thousands of tokens, tokens in millions.
export const NOW = "Thu 24 Dec, 11:04";

/** Weekly usage: the reset is Sat 26 Dec 09:00, so 122 of the week's 168 hours are gone (73%). */
export const WEEK = {
  hot: { used: 84, gone: 73, tone: "warn", say: "Running hot", more: "runs out about Fri 10:00, 23 h before the reset", age: "4 min" },
  fine: { used: 62, gone: 73, tone: "ok", say: "On pace", more: "lands near 85% at the reset, Sat 09:00", age: "4 min" },
  // As if the week had begun today at 04:00: 7 of its 168 hours. Past the mark on purpose: nothing is judged yet.
  early: { used: 6, gone: 4, tone: "", say: "Too early to say", more: "a forecast comes after the week’s first 12 hours", age: "4 min" },
  used: { used: 100, gone: 73, tone: "bad", say: "Used up", more: "until Sat 09:00", age: "4 min" },
  none: { tone: "", say: "No reading yet", more: "it comes with the next run on a laptop" },
};

/** An open feature's sessions, in order: [kind, label]. `at` is the one going on; before it done, after it planned.
 *  `plan`: "grow" (recorded, more may be added), "final" (recorded, no more), null (none recorded, so nothing after `at`). */
const D = ["design", ""], B = (l) => ["build", l], R = (l) => ["review", l];
const SIX = [D, B("A"), R("A"), B("B"), R("B"), B("C")];
const HISTORY = ["HLX-57", "Import a year of history in one go"], COMPARE = ["HLX-61", "Compare two periods side by side"];
/** Helix's row in each state of the brief. `now` is Casper's own case (Q-35): his figures and sessions; the names are invented. */
export const HELIX = {
  now: { open: HISTORY, next: COMPARE, sessions: SIX, at: 5, plan: "grow" },
  ahead: { open: HISTORY, next: COMPARE, sessions: SIX, at: 3, plan: "grow" },
  final: { open: HISTORY, next: COMPARE, sessions: SIX, at: 5, plan: "final" },
  none: { open: HISTORY, next: COMPARE, sessions: SIX, at: 5, plan: null },
  long: { open: HISTORY, next: COMPARE, sessions: [D, B("A"), R("A"), B("B"), R("B"), B("B2"), R("B2"), B("C"), R("C"), B("D"), R("D")], at: 7, plan: "grow" },
  idle: { open: null, next: HISTORY },
};
/** `done` of `total` features; the open one with its sessions; `next`. */
export const PROJECTS = [
  { key: "helix", name: "Helix", rel: "R13", relName: "One model for every report", total: 27, done: 16, ...HELIX.now, who: ["marvin", "howard", "rosa"] },
  { key: "bobnet", name: "BobNet", rel: "R4", relName: "Runs without you", total: 9, done: 7, sessions: [D, B("B1"), B("B2"), R("1")], at: 2, plan: "final",
    open: ["BOB-188", "Resume work by itself after a usage limit resets"], next: ["BOB-190", "Lands wait for a quiet laptop"], who: ["luigi", "mario"] },
  { key: "toolshed", name: "Toolshed", rel: "1.2", relName: "Lend to a neighbour", total: 5, done: 1, sessions: [D], at: 0, plan: null, ask: "Q-12",
    open: ["TSH-14", "Sign in without a password"], next: ["TSH-15", "Remind who has what"], who: ["tess"] },
  { key: "harbor", name: "Harbor", rel: "3.0", relName: "Berths on a map", total: 6, done: 6, ask: "A-7",
    open: null, next: ["3.1", "Winter storage, 4 features"], nextRelease: true, who: [] },
  { key: "fieldnotes", name: "Fieldnotes", rel: "0.4", relName: "Works offline", total: 3, done: 0,
    open: null, next: ["FN-21", "Keep the last month on the phone"], who: [] },
];

/** `tier`: hold (it holds work), urgent (its asker marked it), rest (counted only). Q-3 is the old idle ask. */
export const ASKS = [
  { ref: "P-31", kind: "permission", tier: "hold", project: "helix", from: "Howard", age: "6 min", text: "Howard wants to edit .github/workflows/ci.yml", holds: "Howard, on HLX-57", feature: "HLX-57", act: ["Allow", "Deny"] },
  { ref: "Q-12", kind: "question", tier: "hold", project: "toolshed", from: "Tess", age: "3 h", text: "Sign-in for the beta: an email link, or passkeys from day one?", holds: "TSH-14’s design", feature: "TSH-14", act: ["Email link", "Passkeys"] },
  { ref: "A-7", kind: "action", tier: "hold", project: "harbor", from: "Nils", age: "5 h", text: "Look at Harbor 3.0 and approve it", holds: "release 3.1", act: ["Approve", "Not yet"] },
  { ref: "A-9", kind: "action", tier: "urgent", project: "fieldnotes", from: "Ada", age: "1 d", text: "Renew the signing certificate, it ends Sunday", holds: "nothing yet", act: ["Mark done"] },
  { ref: "Q-14", kind: "question", tier: "rest", project: "helix", from: "Piet", age: "2 d", text: "Should an export keep hidden columns?", holds: "nothing", act: ["Yes", "No"] },
  { ref: "Q-13", kind: "question", tier: "rest", project: "bobnet", from: "Peach", age: "4 d", text: "Is a weekly summary by email of any use?", holds: "nothing", act: ["Yes", "No"] },
  { ref: "A-5", kind: "action", tier: "rest", project: "toolshed", from: "Tess", age: "9 d", text: "Pick a photo for the start page", holds: "nothing", act: ["Mark done"] },
  { ref: "Q-3", kind: "question", tier: "rest", project: "harbor", from: "Nils", age: "26 d", text: "Would you like a darker blue on the harbour map?", holds: "nothing", act: ["Yes", "No"], old: true },
];

export const PROBLEMS = [
  { what: "Land failed", where: "BobNet", text: "Luigi’s land stopped at typecheck", age: "12 min", href: "#agent/luigi" },
  { what: "Agent stalled", where: "Helix", text: "Rosa hasn’t taken a turn", age: "42 min", href: "#agent/rosa" },
  { what: "CI red", where: "Helix", text: "Tests on main, 3 failing", age: "25 min", href: "#project/helix" },
  { what: "Feature held", where: "BobNet", text: "Nothing has started on BOB-204 since Q-10 was answered", age: "2 d", href: "#feature/BOB-204" },
  { what: "Laptop quiet", where: "Fieldnotes", text: "mini-1 stopped reporting", age: "38 min", href: "#laptops" },
];

/** The three ways a feature is held, side by side (the switch "Held"). */
export const HELD = [
  PROBLEMS[3],
  { what: "Feature held", where: "Helix", text: "Nobody is on HLX-52’s build B", age: "5 h", href: "#feature/HLX-52" },
  { what: "Feature held", where: "Toolshed", text: "TSH-9 is in progress, but nobody is on it", age: "1 d", href: "#feature/TSH-9" },
];
export const HELD_FEATURES = {
  "BOB-204": ["Share a type between two projects", "Nothing has started since Q-10 was answered, 2 d ago."],
  "HLX-52": ["Round a total the way its rows are", "Its build B is open. Nobody has been on it for 5 h."],
  "TSH-9": ["A photo for each thing", "In progress. Nobody has been on it for 1 d."],
};

/** `ctx`: [minutes ago, context in k], oldest first; the first is its starting context. `usual`: the middle of `n` runs of that role and kind. */
export const AGENTS = [
  { id: "mario", name: "Mario", project: "bobnet", role: "lead", kind: "lead", step: "leading R4", feature: "BOB-188", state: "working", laptop: "mbp-1", model: "Opus 5.5", effort: "medium",
    ctx: [[402, 31], [360, 52], [318, 70], [270, 96], [228, 118], [180, 139], [138, 158], [90, 181], [42, 199], [0, 212]], tokens: 9.4, usual: 7.8, n: 19,
    task: "Take R4 to its last feature, land in order", cp: "BOB-188 · build B1 landed · B2 with Luigi · review next", cpAge: "9 min" },
  { id: "luigi", name: "Luigi", project: "bobnet", role: "builder", kind: "build", step: "build B2", feature: "BOB-188", state: "working", laptop: "mbp-1", model: "Opus 5.5", effort: "high", fast: "+46k in 10 min",
    ctx: [[96, 24], [84, 38], [71, 52], [58, 61], [45, 79], [33, 94], [21, 107], [10, 118], [6, 139], [3, 153], [0, 164]], tokens: 3.1, usual: 2.4, n: 38,
    task: "The supervisor takes up its queue when the week resets", cp: "B2 · story 3 of 4 · tests green, reading the old scheduler", cpAge: "14 min" },
  { id: "marvin", name: "Marvin", project: "helix", role: "reviewer", kind: "review", step: "review 1", feature: "HLX-57", state: "working", laptop: "ubu1", model: "Opus 5.5", effort: "high",
    ctx: [[134, 28], [112, 47], [90, 66], [68, 80], [46, 97], [22, 112], [0, 121]], tokens: 4.9, usual: 1.9, n: 31,
    task: "Review the import against its 8 criteria", cp: "Review 1 · 5 of 8 criteria read · 1 major so far", cpAge: "21 min" },
  { id: "howard", name: "Howard", project: "helix", role: "builder", kind: "build", step: "fixes", feature: "HLX-57", state: "waiting", ask: "P-31", laptop: "ubu1", model: "Sonnet 5.5", effort: "medium",
    ctx: [[51, 22], [42, 41], [33, 56], [24, 71], [15, 80], [6, 88], [0, 88]], tokens: 1.2, usual: 1.6, n: 44,
    task: "Fix the import’s time zone at the year’s edge", cp: "Fix written, the CI job needs a larger timeout", cpAge: "7 min" },
  { id: "rosa", name: "Rosa", project: "helix", role: "builder", kind: "build", step: "fixes", feature: "HLX-57", state: "run", laptop: "ubu1", model: "Sonnet 5.5", effort: "high",
    ctx: [[78, 23], [64, 44], [50, 58], [42, 73], [0, 73]], tokens: 1.4, usual: 1.6, n: 44,
    task: "Say which rows an import left out, and why", cp: "Committed, waiting for the run slot to land", cpAge: "42 min" },
  { id: "tess", name: "Tess", project: "toolshed", role: "designer", kind: "design", step: "design", feature: "TSH-14", state: "working", laptop: "mbp-1", model: "Opus 5.5", effort: "high",
    ctx: [[37, 26], [28, 33], [19, 39], [9, 43], [0, 46]], tokens: 0.7, usual: 1.8, n: 17,
    task: "Draw signing in without a password", cp: "Two directions sketched; goes on with the one both share", cpAge: "11 min" },
];

/** What isn't known about an agent. `young`: under 10 minutes, so no growth. `n`: the sessions its usual rests on, under 5 so no flag; 0 is no usual.
 *  Nils is a lead between turns, and in no session. */
export const UNKNOWNS = [
  { id: "nils", name: "Nils", project: "harbor", role: "lead", kind: null, step: "lead", state: "idle", laptop: "mbp-1", model: "Opus 5.5", effort: "medium",
    ctx: [[212, 30], [160, 48], [101, 66], [38, 79], [21, 84], [0, 84]], tokens: 2.6, usual: null, n: 0,
    task: "Take Harbor 3.0 to its approval", cp: "All 6 features done, approval asked as A-7", cpAge: "21 min" },
  { id: "ada", name: "Ada", project: "fieldnotes", role: "designer", kind: "design", step: "design", feature: "FN-21", state: "working", laptop: "mbp-1", model: "Opus 5.5", effort: "high", young: true,
    ctx: [[7, 24], [5, 41], [3, 58], [1, 66], [0, 71]], tokens: 0.3, usual: null, n: 0,
    task: "Draw what is kept on the phone, and what isn’t", cp: "Read the criteria", cpAge: "3 min" },
  { id: "piet", name: "Piet", project: "helix", role: "reviewer", kind: "design", step: "design", feature: "HLX-61", state: "working", laptop: "ubu1", model: "Opus 5.5", effort: "high",
    ctx: [[64, 27], [49, 45], [33, 62], [18, 80], [0, 93]], tokens: 2.4, usual: 1.0, n: 3,
    task: "Read the design against its criteria", cp: "4 of 7 criteria read", cpAge: "8 min" },
];

/** Findings no builder could be named for: in no row, and not in the share. */
export const UNNAMED = { blockers: 1, majors: 6, back: 2, fixTokens: 3.2 };

/** The last 30 days, by the set-up of the agent whose work was reviewed. tokens and fixTokens in millions. */
export const RUNS = [
  { role: "Builder", model: "Opus 5.5", effort: "high", runs: 38, blockers: 3, majors: 14, back: 5, fixes: 9, fixTokens: 11.2, tokens: 96 },
  { role: "Builder", model: "Sonnet 5.5", effort: "medium", runs: 44, blockers: 11, majors: 37, back: 16, fixes: 24, fixTokens: 21.4, tokens: 74 },
  { role: "Builder", model: "Sonnet 5.5", effort: "high", runs: 21, blockers: 3, majors: 11, back: 4, fixes: 7, fixTokens: 6.1, tokens: 41 },
  { role: "Designer", model: "Opus 5.5", effort: "high", runs: 17, blockers: 0, majors: 5, back: 2, fixes: 3, fixTokens: 2.2, tokens: 31 },
  { role: "Designer", model: "Sonnet 5.5", effort: "medium", runs: 6, blockers: 1, majors: 4, back: 2, fixes: 3, fixTokens: 1.9, tokens: 7 },
  { role: "Architect", model: "Opus 5.5", effort: "high", runs: 14, blockers: 0, majors: 3, back: 1, fixes: 2, fixTokens: 1.3, tokens: 24 },
];
