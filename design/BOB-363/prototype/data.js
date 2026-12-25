// Sample data only. The clock is fixed: Thursday 24 December 2026, 11:04. Contexts in thousands of tokens, tokens in millions.
export const NOW = "Thu 24 Dec, 11:04";

/** Weekly usage: the reset is Sat 26 Dec 09:00, so 122 of the week's 168 hours are gone (73%). */
export const WEEK = {
  hot: { used: 84, gone: 73, tone: "warn", say: "Running hot", more: "runs out about Fri 10:00, 23 h before the reset", age: "4 min" },
  fine: { used: 62, gone: 73, tone: "ok", say: "On pace", more: "lands near 85% at the reset, Sat 09:00", age: "4 min" },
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
  { s: "failed", ic: "land", what: "Land failed", where: "BobNet", text: "Luigi’s land stopped at typecheck", age: "12 min", href: "#agent/luigi" },
  { s: "stalled", ic: "agents", what: "Agent stalled", where: "Helix", text: "Rosa hasn’t taken a turn", age: "42 min", href: "#agent/rosa" },
  { s: "failed", ic: "ci", what: "CI red", where: "Helix", text: "Tests on main, 3 failing", age: "25 min", href: "#project/helix/progress" },
  { s: "held", ic: "lock", what: "Feature held", where: "BobNet", text: "Nothing has started on BOB-204 since Q-10 was answered", age: "2 d", href: "#feature/bobnet/BOB-204" },
  { s: "quiet", ic: "quiet", what: "Laptop quiet", where: "Fieldnotes", text: "mini-1 stopped reporting", age: "38 min", href: "#laptops" },
];

/** `ctx`: [minutes ago, context in k], oldest first; the first is its starting context. `usual`: the middle of `n` runs of that role and kind. */
export const AGENTS = [
  { id: "mario", name: "Mario", project: "bobnet", role: "lead", kind: "lead", step: "leading R4", feature: "BOB-188", state: "working", laptop: "mbp-1", model: "Opus 5.5", effort: "medium",
    ctx: [[402, 31], [360, 52], [318, 70], [270, 96], [228, 118], [180, 139], [138, 158], [90, 181], [42, 199], [0, 212]], tokens: 9.4, usual: 7.8, n: 19,
    task: "Take R4 to its last feature, land in order", cp: "BOB-188 · build B1 landed · B2 with Luigi · review next", cpAge: "9 min" },
  { id: "luigi", name: "Luigi", project: "bobnet", role: "builder", kind: "build", step: "build B2", feature: "BOB-188", state: "working", laptop: "mbp-1", model: "Opus 5.5", effort: "high", fast: "+46k in 10 min",
    ctx: [[96, 24], [84, 38], [71, 52], [58, 61], [45, 79], [33, 94], [21, 107], [10, 118], [6, 139], [3, 153], [0, 164]], tokens: 3.1, usual: 2.4, n: 38,
    task: "The supervisor takes up its queue when the week resets", cp: "B2 · story 3 of 4 · tests green, reading the old scheduler", cpAge: "14 min" },
  { id: "marvin", name: "Marvin", project: "helix", role: "reviewer", kind: "build", step: null, feature: "HLX-57", state: "working", laptop: "ubu1", model: "Opus 5.5", effort: "high",
    ctx: [[134, 28], [112, 47], [90, 66], [68, 80], [46, 97], [22, 112], [0, 121]], tokens: 4.9, usual: 1.9, n: 31,
    task: "Read the import against its 8 criteria as it is built", cp: "5 of 8 criteria read · 1 major so far", cpAge: "21 min" },
  { id: "howard", name: "Howard", project: "helix", role: "builder", kind: "build", step: null, feature: "HLX-57", state: "waiting", ask: "P-31", laptop: "ubu1", model: "Sonnet 5.5", effort: "medium",
    ctx: [[51, 22], [42, 41], [33, 56], [24, 71], [15, 80], [6, 88], [0, 88]], tokens: 1.2, usual: 1.6, n: 44,
    task: "Fix the import’s time zone at the year’s edge", cp: "Fix written, the CI job needs a larger timeout", cpAge: "7 min" },
  { id: "rosa", name: "Rosa", project: "helix", role: "builder", kind: "build", step: null, feature: "HLX-57", state: "queued", laptop: "ubu1", model: "Sonnet 5.5", effort: "high",
    ctx: [[78, 23], [64, 44], [50, 58], [42, 73], [0, 73]], tokens: 1.4, usual: 1.6, n: 44,
    task: "Say which rows an import left out, and why", cp: "Committed, waiting for the run slot to land", cpAge: "42 min" },
  { id: "tess", name: "Tess", project: "toolshed", role: "designer", kind: "design", step: "design", feature: "TSH-14", state: "working", laptop: "mbp-1", model: "Opus 5.5", effort: "high",
    ctx: [[37, 26], [28, 33], [19, 39], [9, 43], [0, 46]], tokens: 0.7, usual: 1.8, n: 17,
    task: "Draw signing in without a password", cp: "Two directions sketched; goes on with the one both share", cpAge: "11 min" },
];

/** The last 30 days, by the set-up of the agent whose work was reviewed. tokens and fixTokens in millions. */
export const RUNS = [
  { role: "Builder", model: "Opus 5.5", effort: "high", runs: 38, blockers: 3, majors: 14, back: 5, fixes: 9, fixTokens: 11.2, tokens: 96 },
  { role: "Builder", model: "Sonnet 5.5", effort: "medium", runs: 44, blockers: 11, majors: 37, back: 16, fixes: 24, fixTokens: 21.4, tokens: 74 },
  { role: "Builder", model: "Sonnet 5.5", effort: "high", runs: 21, blockers: 3, majors: 11, back: 4, fixes: 7, fixTokens: 6.1, tokens: 41 },
  { role: "Designer", model: "Opus 5.5", effort: "high", runs: 17, blockers: 0, majors: 5, back: 2, fixes: 3, fixTokens: 2.2, tokens: 31 },
  { role: "Designer", model: "Sonnet 5.5", effort: "medium", runs: 6, blockers: 1, majors: 4, back: 2, fixes: 3, fixTokens: 1.9, tokens: 7 },
  { role: "Architect", model: "Opus 5.5", effort: "high", runs: 14, blockers: 0, majors: 3, back: 1, fixes: 2, fixTokens: 1.3, tokens: 24 },
];

/** Every agent BobNet knows that isn't running: when it was last on, and its last session. poe is a person's own conversation, online but not run by a supervisor. */
export const OTHERS = [
  { name: "poe", project: null, role: "Casper’s conversation", laptop: "mbp-1", s: "online", say: "online", last: "not run by a supervisor" },
  { name: "Peach", project: "bobnet", role: "product owner", laptop: "mbp-1", s: "off", say: "last on 38 min ago", last: "BOB-190 design" },
  { name: "Daisy", project: "bobnet", role: "designer", laptop: "mbp-1", s: "off", say: "last on 2 h ago", last: "BOB-188 design" },
  { name: "Toad", project: "bobnet", role: "architect", laptop: "mbp-1", s: "off", say: "last on 1 d ago", last: "BOB-187 review 1" },
  { name: "Piet", project: "helix", role: "lead", laptop: "ubu1", s: "off", say: "last on 25 min ago", last: "HLX-57 build B" },
  { name: "Nils", project: "harbor", role: "lead", laptop: "ubu1", s: "off", say: "last on 5 h ago", last: "HBR-31 review 2" },
  { name: "Ada", project: "fieldnotes", role: "lead", laptop: "mini-1", s: "off", say: "last on 1 d ago", last: "FN-19 build 1" },
];

/** What Status had and the Overview keeps: features and releases done in the last 24 hours, newest first. */
export const DONE = [
  { ref: "BOB-187", project: "bobnet", text: "An action is done or not, never picked from", at: "09:12", age: "2 h" },
  { ref: "HLX-55", project: "helix", text: "Reports keep the order you left them in", at: "Wed 21:40", age: "13 h" },
  { ref: "3.0", project: "harbor", text: "Berths on a map, its last feature: tide times", at: "Wed 18:05", age: "17 h", feature: "HBR-31" },
];

/** What a row on Needs you says besides its question: today's fields, unchanged. */
export const MORE = {
  "P-31": { on: "ubu1", tool: "Edit", preview: ".github/workflows/ci.yml\n-    timeout-minutes: 10\n+    timeout-minutes: 25", feature: "HLX-57" },
  "Q-12": { from: "Tess", before: ["#project/toolshed/roadmap", "release 1.2"], edited: [["Thu 09:40", "Tess", "options", "Passkeys work on every phone we test on, so it is a real choice."]], context: "The beta has 40 people, all invited by hand. An email link is two screens and works everywhere. Passkeys are one tap after the first time, but someone who changes phone needs a second way in, and we would draw and build that too.", options: [["a", "An email link; passkeys after the beta", true], ["b", "Passkeys from day one, with an email link as the way back in"], ["c", "Passkeys only"]] },
  "A-7": { from: "Nils", before: ["#project/harbor/roadmap", "release 3.1"], context: "All six features are done and on staging. Look at the map on your phone first: that is what changed most." },
  "A-9": { from: "Ada", stale: "Unchanged for 1 d, Ada is asked within the hour" },
  "Q-14": { from: "Piet", options: [["y", "Yes, with a note in the first row", true], ["n", "No, export what is shown"]] },
  "Q-13": { from: "Peach" },
  "A-5": { from: "Tess", kept: "Kept by Tess 2 d ago: “the page works without one”" },
  "Q-3": { from: "Nils", stale: "Unchanged for 26 d, Nils asked to check it 3 h ago", options: [["y", "Yes, a darker blue"], ["n", "No, keep it"]] },
};
export const ANSWERED = [
  { ref: "Q-11", kind: "question", project: "bobnet", at: "09:31", text: "May a land wait up to an hour for a quiet laptop?", pick: "Yes, an hour, then it runs anyway", words: "and say so on the feature", to: "Mario, BobNet’s lead" },
  { ref: "P-30", kind: "permission", project: "helix", at: "08:52", text: "Rosa wanted Bash: npm ci --prefer-offline", pick: "You allowed it", words: "", to: "" },
];

/** What each model's tokens count for against Sonnet's, by list price. Sample figures. */
export const WEIGHTS = [["Sonnet 5.5", 1, 1, 1, 1], ["Opus 5.5", 1.67, 1.67, 1.67, 1.67], ["Haiku 5.5", 0.33, 0.33, 0.33, 0.33], ["Fable 5.2", 3.33, 3.33, 3.33, 3.33]];

/** 30 days of usage for each project, made from a fixed seed so every visit shows the same. Tokens in millions. */
const rng = (seed) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const DAY_N = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], MON_N = { 10: "Nov", 11: "Dec" };
export const DAYS = Array.from({ length: 30 }, (_, i) => { const d = new Date(Date.UTC(2026, 11, 24 - 29 + i)); return { id: d.toISOString().slice(0, 10), d: d.getUTCDate(), wd: DAY_N[d.getUTCDay()], say: `${DAY_N[d.getUTCDay()]} ${d.getUTCDate()} ${MON_N[d.getUTCMonth()]}`, week: d.getUTCDay() === 1 }; });
const TEAM = { helix: ["Rosa", "Howard", "Marvin", "Piet"], bobnet: ["Luigi", "Mario", "Toad", "Daisy", "Peach"], toolshed: ["Tess", "Olga"], harbor: ["Nils", "Finn"], fieldnotes: ["Ada"] };
const FEATS = { helix: [["HLX-57", "Import a year of history in one go"], ["HLX-55", "Reports keep the order you left them in"], ["HLX-52", "A total under every column"]], bobnet: [["BOB-188", "Resume work by itself after a usage limit resets"], ["BOB-187", "An action is done or not, never picked from"], ["BOB-183", "Say why a land waits"]], toolshed: [["TSH-14", "Sign in without a password"], ["TSH-12", "A photo for every tool"]], harbor: [["HBR-31", "Tide times"], ["HBR-29", "Berths by length"]], fieldnotes: [["FN-19", "Notes keep their place"]] };
const KINDS = [["build", "B2"], ["build", "B1"], ["review", "1"], ["design", ""], ["build", "A"]];
export const USAGE = Object.entries({ helix: [9, 7, 7.9], bobnet: [8, 23, 12.6], toolshed: [1.9, 41, 0.9], harbor: [2.4, 59, 0], fieldnotes: [0.5, 83, 0] }).map(([key, [base, seed, today]]) => {
  const r = rng(seed * 7919);
  const days = DAYS.map((d, i) => {
    const last = i === 29, off = d.wd === "Sun" || (key === "fieldnotes" && i % 3) || (last && !today);
    let total = off ? 0 : base * (0.55 + r() * 0.95) * (key === "helix" && i === 25 ? 2.9 : key === "bobnet" && i === 21 ? 2.6 : 1);
    if (last) total = today;
    const fs = FEATS[key], f = fs[Math.min(fs.length - 1, Math.floor(((29 - i) / 30) * fs.length))], n = total ? 2 + Math.floor(r() * 3) : 0, cuts = Array.from({ length: n + 1 }, (_, j) => (0.35 + r()) / (1 + j)).sort((a, b) => b - a), sum = cuts.reduce((a, b) => a + b, 0) || 1;
    const live = last && { helix: ["build", "C"], bobnet: ["build", "B2"], toolshed: ["design", ""] }[key];
    const parts = cuts.slice(0, n).map((c, j) => { const [k, l] = j === 0 && live ? live : KINDS[(j + i + seed) % KINDS.length], id = `${f[0]}/${k}/${l || "design"}`; return { id, ref: f[0], title: f[1], kind: k, label: l, v: (total * c) / sum, live: j === 0 && !!live }; }).filter((p, j, a) => a.findIndex((q) => q.id === p.id) === j);
    // A session going on now has used what its agents' own pages say, and nothing else today is in a session.
    if (live) { parts.length = 1; parts[0].v = AGENTS.filter((a) => a.project === key && a.role !== "lead").reduce((s, a) => s + a.tokens, 0); }
    const rest = total - parts.reduce((a, p) => a + p.v, 0); if (rest > 0.01) parts.push({ id: null, v: rest });
    const opus = total * (0.45 + r() * 0.3);
    return { ...d, total, parts, models: total ? [["Opus 5.5", opus], ["Sonnet 5.5", total - opus]] : [], calls: Math.round(total * 62), soFar: last };
  });
  return { key, days, team: TEAM[key], lost: key === "helix" ? 1 : 0, unknown: 0 };
});
