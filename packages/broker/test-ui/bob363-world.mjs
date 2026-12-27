// The broker that BOB-363's screens are looked at with (shots-bob363.mjs): made-up projects at the real board's lengths
// (design/BOB-363/spec.md, 2.6), in each state of 2.4. It runs in Node, and the page's WebSocket asks it. Nothing here is from
// a real board: every name, title and figure is invented.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { checkLibrary, LIBRARY_STANDARD } from "@bobnet/protocol";

export const NOW = new Date(2026, 11, 25, 11, 0).getTime();
const H = 60, D = 24 * H, M = 1e6;
const iso = (min) => new Date(NOW - min * 60_000).toISOString();
const tok = (n) => ({ input: Math.round(n), output: 0, cache_read: 0, cache_write: 0 });
const many = (n, f) => Array.from({ length: n }, (_, i) => f(i));
const WORDS = "the importer keeps its place when a file stops halfway and says which rows it could not read so nobody has to guess what is missing from the report".split(" ");
/** Invented prose of `n` characters. */
const prose = (n, at = 0) => { let s = ""; for (let i = at; s.length < n; i++) s += `${s ? " " : ""}${WORDS[i % WORDS.length]}`; return `${s[0].toUpperCase()}${s.slice(1, n - 1)}.`; };

// ---------- the projects, and the largest one's board ----------

const project = (key, name, prefix, lead, po, library = null) => ({ key, name, prefix, draft_prefix: null, lead, po, repos: [`example/${key}`], library });
const lib = { commit: "4c1e9a2b0000000000000000000000000000aabb", committed_at: iso(3 * H), checked_at: iso(6), written: true, title: "Toolshed", tagline: "Borrow the drill, don't buy it", problems: 0 };
const PROJECTS = [project("helix", "Helix", "HLX", "Piet@ubu1", "Nils@ubu1"), project("harbor", "Harbor", "HRB", "Ada@mbp-1", "Olga@mbp-1"), project("toolshed", "Toolshed", "TSH", "Wren@mbp-1", "Otto@mbp-1", lib), project("fieldnotes", "Fieldnotes", "FLD", "Finn@mini-1", null), project("orchard", "The orchard log", "ORC", "Ida@mbp-1", null)];
const LONG = "Import a year of history in one go, from every bank the first users have, with a line for each row that could not be read and why, and nothing imported twice when the same file comes again";
const ss = (feature, kind, label) => ({ feature, kind, label });
const feat = (n, status, title, over = {}) => ({ ref: `HLX-${n}`, kind: "feature", type: "increment", status, title, parent: null, release: "R13", ord: n, labels: [], progress: { checked: 3, total: 8 }, tasks: { done: 5, total: 9 }, own: { checked: 3, total: 8 }, done_at: null, open_since: null, archived_at: null, ...over });
const TITLES = ["Read a year of statements", "One account, many currencies", "A report on one page, with the figures a reader needs to check it against the bank’s own statement", "Search by amount"];
const FEATURES = [
  ...many(75, (i) => feat(100 + i, "Done", TITLES[i % 4], { release: `R${1 + (i % 12)}`, done_at: iso((80 - i) * D), own: { checked: 6, total: 6 } })),
  ...many(19, (i) => feat(20 + i, "Done", TITLES[i % 4], { tasks: { done: 9, total: 9 }, done_at: iso((20 - i) * D), own: { checked: 6, total: 6 } })),
  feat(57, "In Progress", LONG, { open_since: iso(3 * D), tasks: { done: 60, total: 72 }, own: { checked: 9, total: 20 } }),
  feat(58, "In Progress", "Say what a file held before it is read", { open_since: iso(D) }),
  feat(61, "Ready", "Compare two periods side by side", { own: { checked: 0, total: 7 } }),
  ...many(6, (i) => feat(62 + i, "Draft", TITLES[i % 4], { own: { checked: 0, total: i }, tasks: { done: 0, total: 0 } })),
  feat(80, "Draft", "Share a report by link", { release: "R14" }),
];
const by = (n) => FEATURES.find((f) => f.ref === `HLX-${n}`);
const inRelease = (n) => FEATURES.filter((f) => f.release === `R${n}`).length;
const release = (n, title, status, over = {}) => ({ ref: `R${n}`, title: `R${n} ${title}`, goal: prose(n === 13 ? 652 : 90), status, ord: n, spec_url: null, closed_at: status === "closed" ? iso((60 - n) * D) : null, closed_by: null, features: { done: 9, total: 9 }, backlog: { items: 0, bugs: 0, oldest: null }, ...over });
const RELEASES = [
  ...many(12, (i) => release(i + 1, ["Reports people trust", "One place for every account a household has"][i % 2], "closed", { features: { done: inRelease(i + 1), total: inRelease(i + 1) } })),
  release(13, "One model for every report", "open", { features: { done: 19, total: 28 }, backlog: { items: 2, bugs: 1, oldest: iso(6 * D) } }), release(14, "Sharing", "planned", { features: { done: 0, total: 1 } }),
];
/** Harbor's: a closed release with nothing in it, one all done that waits for his close, one planned, and what the board has no order for. */
const berth = (n, status, title, over = {}) => feat(n, status, title, { ref: `HRB-${n}`, ...over });
const HARBOR = {
  releases: [release(3, "A map of the harbour", "closed", { features: { done: 0, total: 0 } }), release(4, "A berth for a night", "open", { features: { done: 6, total: 6 } }), release(5, "Winter storage", "planned", { features: { done: 0, total: 3 }, backlog: { items: 1, bugs: 0, oldest: iso(D) } })],
  features: [...many(6, (i) => berth(10 + i, "Done", TITLES[i % 4], { release: "R4", done_at: iso((9 - i) * D) })), berth(20, "Ready", "Tides", { release: "R5" }), berth(21, "In Review", "Book a crane", { release: "R5" }), berth(22, "Draft", "A list for the yard", { release: "R5", ord: null }), berth(30, "Draft", "Tell owners when to come", { release: null, ord: null })],
};
const ITEMS = many(237, (i) => ({ ...feat(300 + i, "Draft", i % 5 ? TITLES[i % 4] : prose(120, i)), kind: "backlog", type: i % 11 ? (i % 3 ? "task" : "chore") : "bug", release: i % 4 ? null : "R13", created_at: iso(i * 210), casper_words: i % 6 ? null : prose(i ? 90 : 528), parent_hint: i % 9 ? null : "HLX-57", blocks_use: i === 11, bug_where: i % 11 ? null : "production" }));

// ---------- what waits on the owner ----------

const wait = (key, ref, text, over = {}) => ({ project: key, ref, kind: "question", text, feature: null, since: iso(2 * D), blocking: false, urgent: false, holds: { items: [], sessions: [], releases: [] }, waiting_sessions: [], asked_by: "Piet@ubu1", recommended: null, context: null, needed_before: null, edits: [], ...over });
const CONTEXT = `${prose(500)}\n\nWhat the importer said, with \`--verbose\`:\n\`\`\`log\nread 1 204 rows from statements/2026-with-a-long-name-that-does-not-break.csv\nskipped 3: <row 17> has no date\n\`\`\`\nSo \`skip\` or \`stop\`? ${prose(3000, 9)}`;
const WAITS = [
  wait("helix", "Q-12", `Should \`import --keep-going\` skip a row it can't read, or stop at it? A row like \`<b>17</b>\` has no date. ${prose(2980, 4)}`, {
    feature: "HLX-57", blocking: true, since: iso(7 * H), holds: { items: [], sessions: [ss("HLX-57", "build", "C")], releases: [] }, recommended: { key: "a", text: "Skip it, and list it with `--report`" }, context: CONTEXT,
    stale: { changed_at: iso(33 * H), owner: "Piet@ubu1", flagged_at: iso(40) },
    edits: [{ seq: 9, at: iso(5 * H), by: "Piet@ubu1", reason: "The flag is `--keep-going`, not `--skip`", changes: [{ field: "text", old: "Should `import --skip` skip a row?", new: "x" }] }],
  }),
  wait("helix", "A-9", "Put the bank’s new certificate where `certs/bank.pem` says", { kind: "action", feature: "HLX-58", blocking: true, since: iso(117), holds: { items: ["HLX-58"], sessions: [], releases: [] }, kept: { by: "Piet@ubu1", at: iso(3 * D), reason: "Waits on `bank.pem` until the bank sends it, which it says is Friday; nothing else can start before it" } }),
  wait("harbor", "Q-4", "One map for both harbours, or one each?", { blocking: true, urgent: true, since: iso(4), holds: { items: ["HRB-14"], sessions: [], releases: [] }, stale: { changed_at: iso(2 * D), owner: null, flagged_at: null } }),
  wait("toolshed", "A-2", "Renew the signing certificate, it ends Sunday", { kind: "action", urgent: true, since: iso(D + 60) }),
  ...many(5, (i) => wait("helix", `Q-${30 + i}`, `${prose(140, i)} Keep \`v${i}\`?`, { since: iso((i + 3) * D), needed_before: { release: "R14" } })),
  ...many(8, (i) => wait(["harbor", "toolshed", "fieldnotes"][i % 3], `Q-${50 + i}`, prose(80, i * 3), { since: iso(33 * D + i * D) })),
];
const QUESTION = { kind: "question", state: "open", options: many(6, (i) => ({ key: "abcdef"[i], text: i ? prose(i === 1 ? 479 : 90, i) : "Skip it, and list it with `--report`", recommended: !i })), answer: null };
const ANSWERED = [{ project: "helix", ref: "Q-8", kind: "question", text: "Keep the old `export` for a month?", key: "a", words: "Yes, a month.", at: iso(70) }];

// ---------- the longest feature: its sessions, criteria, tasks and history ----------

const AGENTS = ["Marvin", "Rosa", "Howard", "Toad", "Olga"];
const run = (id, agent, from, to, m, over = {}) => ({ id, agent, role: agent.toLowerCase(), laptop: "ubu1", model: "opus", effort: "high", started_at: iso(from), ended_at: to === null ? null : iso(to), resumed: false, tokens: tok(m * M), weighted: m * 2 * M, unknown: 0, calls: 90, ctx: many(12, (i) => 30_000 + i * 9000), remote_url: null, tasks: [], outcome: to === null ? null : "done", outcome_reason: null, ...over });
const SPANS = [["build", "C", 117, null], ...many(19, (i) => [["review", "build", "design"][i % 3], `${["B", "B", "2", "A", "A", "1"][i % 6]}${i > 5 ? `-${i}` : ""}`, (i + 1) * 11 * H + 80, (i + 1) * 11 * H])];
const closeOf = (i) => ({ need: ["none", "answer", "casper"][i % 3], waits_on: i % 3 === 2 ? ["Q-12"] : [], blockers: i === 1 ? ["HLX-57.4"] : [], majors: i % 3 === 1 ? ["HLX-57.5", "HLX-57.6"] : [], minors_fixed: 2, sent_back: [], summary: prose(260, i), handoff_path: "handoffs/helix.md", handoff_text: prose(i === 1 ? 62_687 : 900), commit: "fb18a12aa", closed_by: "Piet@ubu1" });
const SESSIONS = SPANS.map(([kind, label, from, to], i) => ({
  ...ss("HLX-57", kind, label), started_at: iso(from), ended_at: to === null ? null : iso(to), imported: false, tasks_moved: many(i ? 3 : 0, (n) => ({ task: `HLX-57.${n + i}`, status: i % 4 === 2 && n ? "In Review" : "Done" })), waits: [], tokens: tok(5 * M), weighted: 9 * M, unknown: 0, lost: 0, ci_runs: [],
  runs: i ? many(i === 2 ? 72 : i === 1 ? 5 : 3, (n) => run(`w_${i}_${n}`, AGENTS[n % 5], from, to, 1.4, n === 2 ? { outcome: "lost", outcome_reason: "ubu1 went away mid-run" } : i === 1 && n > 2 ? { outcome: "stopped", outcome_reason: "consult answered" } : {})) : [run("w_m", "Marvin", 117, null, 0), run("w_r", "Rosa", 60, null, 0)],
  close: to === null ? null : closeOf(i),
}));
/** A feature done in three sessions, one criterion left open; two criteria that went elsewhere, one on his words. */
const DONE_SESSIONS = [["design", "1", 90], ["build", "A", 60], ["review", "1", 30]].map(([kind, label, h], i) => ({ ...SESSIONS[4 + i], ...ss("HLX-38", kind, label), started_at: iso((h + 2) * H), ended_at: iso(h * H), tasks_moved: [], close: { ...closeOf(3), summary: prose(120, i) } }));
const crit = (n) => ({ section: n > 16 ? "dod" : "ac", n, text: prose(n === 2 ? 989 : 120, n), evidence: n < 10 ? prose(n === 2 ? 980 : 60, n) : null, state: n < 10 ? "checked" : "open", checked_by: null, checked_at: null, casper_gate: n === 12, dropped: null, moved_from: null, rulings: [] });
const TASKS = many(72, (i) => ({ ...feat(0, i < 60 ? "Done" : "Ready", TITLES[i % 4]), ref: `HLX-57.${i + 1}`, kind: "task", type: "task", parent: "HLX-57", tasks: null }));
const HISTORY = many(30, (i) => ({ seq: 100 + i, at: iso((30 - i) * 300), op: "update", actor: { kind: "agent", who: "Piet@ubu1", role: "lead", worker: null, session: i % 4 === 1 ? ss("HLX-57", "review", "B") : null }, record: { table: "items", ref: i % 2 ? "HLX-57" : "HLX-57.4" }, reason: i % 3 ? null : prose(90, i), undo_of: null, changes: [{ field: "status", old: "Ready", new: "In Progress" }] }));
const DROPPED = [
  { ...crit(21), state: "open", evidence: null, dropped: { at: iso(D), by: "Nils@ubu1", reason: "The same as AC 4", moved_to: null } },
  { ...crit(22), state: "open", evidence: null, dropped: { at: iso(D), by: "Nils@ubu1", reason: "Later", moved_to: "HLX-61 ac #2" }, rulings: [{ act: "move", ref: "Q-7", words: prose(260), where: null, when: null, by: "Nils@ubu1", at: iso(D) }] },
];
function itemOf(ref) {
  const f = [...FEATURES, ...TASKS].find((x) => x.ref === ref) ?? by(57), all = f.ref === "HLX-57", done = f.ref === "HLX-38", ran = all ? SESSIONS : done ? DONE_SESSIONS : [];
  const criteria = all ? [...many(20, (i) => crit(i + 1)), ...DROPPED] : done ? many(6, (i) => crit(i + 6)) : many(f.own?.total ?? 2, (i) => ({ ...crit(i + 4), state: f.kind === "task" && !i ? "checked" : "open", evidence: null }));
  const line = (all ? [...ran].reverse() : ran).map(({ kind, label, started_at, ended_at }) => ({ kind, label, state: ended_at ? "done" : "current", started_at, ended_at }));
  return { item: { ...f, aliases: [], notes: all ? prose(600) : null, plan: all ? prose(900) : null, deps: all ? ["HLX-61"] : [], casper_words: all ? prose(528) : null, description: all ? prose(7137) : f.kind === "task" ? prose(200) : null, criteria,
    ...(f.kind === "feature" ? { track: { feature: f.ref, title: f.title, sessions: all ? [...line, { kind: "review", label: "C", state: "planned", started_at: null, ended_at: null }] : line, plan: all || done ? { final: done, by: "Piet@ubu1", at: iso(300) } : null } } : {}),
    sessions: ran.map(({ feature, kind, label, started_at, ended_at }) => ({ feature, kind, label, started_at, ended_at })) }, history: all ? HISTORY : [] };
}

// ---------- a project's row and its page ----------

const track = (f, line, plan) => ({
  feature: f.ref, title: f.title, plan: plan && { final: plan === "final", by: "Piet", at: iso(300) },
  sessions: line.split(", ").map((x) => { const [, kind, label, m] = /^(\w+) ([^*]*?)([*-]?)$/.exec(x); return { kind, label, state: m === "*" ? "current" : m === "-" ? "planned" : "done", started_at: iso(200), ended_at: m ? null : iso(100) }; }),
});
const TRACKS = [track(by(57), "design 1, build A, review A, build B, review B, build C*, review C-", "more"), track(by(58), "build A*", "final")];
/** Neither with a plan recorded, one of them the longest sentence there is (BOB-423): what `no-plan` has. */
const UNPLANNED = [track(by(57), "design 1, build A, review A, build B, review B, build C*", null), track(by(58), "design 1, build A*, build B*, review A*", null)];
/** 40 characters and no space. */
const BRANCH = "helix/import-that-keeps-its-place-2026-1";
const ciOf = (name, all, branch = "main") => ({ name, usual_ms: 9 * 60_000, runs: all.map((status, i) => ({ name, branch, status, sha: "4c1e9a2f00", url: "https://github.com/example/helix/actions/runs/1", started_at: iso(30 + i * 200), ended_at: status === "running" ? null : iso(25 + i * 200), agent: "Howard@ubu1" })) });
const CI = [ciOf("Tests", ["failed", "passed", "passed", "failed", "passed", "passed"]), ciOf("Deploy to staging", ["running", "passed", "passed"], BRANCH), ...many(6, (i) => ciOf(`check-${i}-of-${BRANCH}`, ["passed"]))];
const LANDS = many(9, (i) => ({ agent: AGENTS[i % 5], laptop: "ubu1", session: i % 3 ? ss("HLX-57", "build", "C") : null, status: i % 4 === 1 ? "failed" : "passed", ended_at: iso(20 + i * 130) }));
const NEXT = "Compare two periods side by side, with what changed between them in words a reader can check against the statement";
function rowOf(p, bare) {
  const base = { project: p, release: null, release_number: 1, done_unclosed: [], open: [], tracks: [], next_ready: null, waits_on_you: null, backlog: { items: 9, bugs: 0, oldest: iso(D) }, no_release: null, ci: [], usual: [], spent: [] };
  if (bare) return { ...base, backlog: { items: 0, bugs: 0, oldest: null } };
  if (p.key === "helix") return { ...base, usual: [{ role: "rosa", kind: "build", tokens: 388 * M, sessions: 9 }, { role: "ines", kind: "build", tokens: 4920 * M, sessions: 3 }, { role: "marvin", kind: "build", tokens: 1.9 * M, sessions: 12 }], release: RELEASES[12], release_number: 13, open: [by(57), by(58)], tracks: TRACKS, next_ready: { ...by(61), title: NEXT }, backlog: { items: 237, bugs: 22, oldest: iso(35 * D) }, no_release: { items: 177, bugs: 16, oldest: iso(35 * D) }, ci: CI };
  if (p.key === "harbor") return { ...base, release: { ...release(4, "A berth for a night", "open"), features: { done: 6, total: 6 } }, next_ready: { ref: "HRB-20", title: "Tides", release: "R5" } };
  // An earlier release waits for its approval while the next goes on.
  return p.key === "toolshed" ? { ...base, release: { ...release(2, "Lend to a neighbour", "open"), features: { done: 0, total: 3 } }, release_number: 2, done_unclosed: [{ ref: "R1", title: "R1 What is in the shed" }], next_ready: { ref: "TSH-15", title: "Remind who has what", release: "R2" } } : base;
}
const shortClose = (c) => c && { need: c.need, summary: c.summary, blockers: c.blockers.length, majors: c.majors.length, sent_back: 0 };
/** The rest of the fifty sessions its Progress has in fourteen days, on features done before: one lost whole, one of design. */
const EARLIER = many(30, (i) => { const from = (230 + i * 3) * H; return { session: ss(`HLX-${38 - (i % 5)}`, ["build", "review", "design"][i % 3], `${"ABC"[i % 3]}`), feature_title: TITLES[i % 4], started_at: iso(from + 80), ended_at: iso(from), tokens: tok(2 * M), weighted: 4 * M, unknown: 0, lost: 0,
  runs: many(i % 4 + 1, (n) => run(`w_p${i}_${n}`, AGENTS[(i + n) % 5], from + 80, from, 1.1, i === 3 ? { outcome: "lost", outcome_reason: "ubu1 went away mid-run" } : {})), close: shortClose(closeOf(i)) }; });
function pageOf(p, bare) {
  const r = rowOf(p, bare), mine = p.key === "helix" && !bare;
  return {
    project: p, release: r.release && { ...r.release, number: r.release_number }, done_unclosed: r.done_unclosed, waits: [], tracks: r.tracks, lands: mine ? LANDS : [], ci: r.ci, usage: {}, more: {},
    sessions: mine ? [...SESSIONS.map((x) => ({ session: ss(x.feature, x.kind, x.label), feature_title: LONG, started_at: x.started_at, ended_at: x.ended_at, tokens: x.tokens, weighted: x.weighted, unknown: 0, lost: 0, runs: x.runs, close: shortClose(x.close) })), ...EARLIER] : [],
    other_runs: mine ? many(6, (i) => run(`o_${i}`, AGENTS[i % 5], 200 + i * 300, 100 + i * 300, 0.4, i === 1 ? { outcome: "stopped", outcome_reason: "consult answered" } : {})) : [],
    backlog: { ready: mine ? [{ ref: "HLX-61", title: "x", release: "R13", criteria: 7 }] : [], sessions_estimate: null, no_criteria: mine ? [{ ref: "HLX-62", title: "x" }] : [], triage: { count: mine ? 237 : 0, oldest: null }, release: mine ? { ref: "R13", todo: 7, ready: 1 } : null, thin: false },
  };
}
const red = (name, min, over = {}) => ({ source: "github-actions", name, branch: "main", sha: "4be01c77aa", url: null, worker: null, session: null, ended_at: iso(min), ...over });
const endedRun = (i) => ({ id: `w_e${i}`, agent: AGENTS[i % 5], role: "engineer", session: ss("HLX-57", "review", `prototype-${i}`), outcome: ["lost", "failed", "stopped"][i % 3], reason: null, ended_at: iso(30 + i * 40), laptop: "ubu1" });
const settled = (i) => (i % 3 === 2 ? { kind: "holding", entry: { ref: "Q-7", feature: "HLX-57", answered_at: iso(2 * D) }, settled_at: iso(D) } : { kind: "runs", entry: endedRun(i), settled_at: iso(20 + i * 200) });
/** The last day of a project, with `runs` problems of runs that ended badly, and a red check and a failed land when `red`. */
function lastDay(p, bare, { runs, checks }) {
  const mine = p.key === "helix" && !bare;
  return { project: p.key, name: p.name, note: null, waits: [], recurring: null, more: {},
    done: { counts: {}, features: mine ? [{ ref: "HLX-38", type: "increment", title: LONG, at: iso(5 * H) }, { ref: "HLX-37", type: "increment", title: "Search by amount", at: iso(9 * H) }] : [], sessions: [], releases: [] },
    stuck: { runs: mine ? many(runs, endedRun) : [], ci: mine && checks ? [red(BRANCH, 25), red("land@ubu1", 12, { source: "slot", worker: "w_h" })] : [], idle_sessions: [], idle_features: [], answered_holding: [], settled: mine ? many(9, settled) : [] } };
}

// ---------- usage, efficiency, the library ----------

const day = (back) => { const d = new Date(NOW); d.setDate(d.getDate() - back); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const SPENT = [9.1, 5.6, 0.2, 9.8, 7.4, 99, 9.7, 9.6, 4.2, 0, 4.4, 5.1, 4.6, 2.1];
function point(m) {
  const share = (k) => ({ session: ss("HLX-57", SPANS[k][0], SPANS[k][1]), feature_title: LONG, raw: (m * M) / (3 + k), weighted: (m * 2 * M) / (3 + k) });
  return { raw: tok(m * M), weighted: m * 2 * M, unknown: 0, calls: m ? 300 : 0, by_model: m ? [{ model: "claude-opus-5-5", raw: m * M, weighted: m * 2 * M }] : [], by_role: m ? [{ role: "builder", calls: 200, raw: m * M, weighted: m * 2 * M }] : [], top: m ? [...many(3, share), { session: null, feature_title: null, raw: m * 1e5, weighted: m * 2e5 }] : [] };
}
// The second project spends as the real board's largest does: its scale goes to "800.0M", the widest there is.
const usage = (op, bare) => ({ weights: { read_at: "2026-12-01", rows: [{ model: "claude-opus-5-5", alias: "opus", input: 2, output: 2, cache_read: 2, cache_write: 2 }] }, tz: op.tz, days: many(op.days, (i) => day(op.days - 1 - i)),
  projects: PROJECTS.filter((p) => !op.project || p.key === op.project).map((p, n) => ({ project: p.key, name: p.name, lost: n || bare ? 0 : 2, points: many(op.days, (i) => point(bare ? 0 : SPENT[(i + n * 5) % 14] * (n === 1 ? 7 : 1))) })) });
const usageDay = (op) => ({ project: op.project, day: op.day, days: [], lost: 0, runs: many(6, (i) => ({ id: `u_${i}`, agent: AGENTS[i % 5], role: i % 2 ? "builder" : "architect", session: ss("HLX-57", "build", "C"), model: "claude-opus-5-5", started_at: iso(900 - i * 60), ended_at: iso(800 - i * 60), resumed: false, first: 1, ctx: { calls: 60, pts: many(60, (k) => 30_000 + k * 1500) } })),
  baseline: { total: { days: 14, calls: 300, p50: { calls: 300, pts: many(300, (i) => 60_000 + i * 300) } }, roles: [] } });
/** As much as the real board's largest: "9.43B". */
const BIG = 34.55 * M;
const count = (runs, used, fixes, found = [0, 0, 0, 0]) => ({ runs, built: (used - fixes) * BIG, fixes: fixes * BIG, blockers: found[0], majors: found[1], sent_back: found[2], fix_sessions: found[3] });
const OPUS = "claude-opus-5-5", SONNET = "claude-sonnet-5-5";
const NO_EFFICIENCY = { since: iso(30 * D), reviews: 0, total: count(0, 0, 0), by_role: [], by_model: [], by_effort: [], by_setup: [], unattributed: { blockers: 0, majors: 0, sent_back: 0, fixes: 0 } };
const EFFICIENCY = {
  since: iso(30 * D), reviews: 41, total: count(140, 273, 44.1, [18, 74, 30, 48]), unattributed: { blockers: 1, majors: 6, sent_back: 2, fixes: 3.2 * M },
  by_role: [{ project: "harbor", role: "architect", ...count(14, 24, 1.3, [0, 3, 1, 2]) }, { project: "toolshed", role: "designer", ...count(23, 38, 0) }, { project: "helix", role: "designer", ...count(31, 12, 0) }, { project: "helix", role: "ines", ...count(4, 2, 0) }, { project: "fieldnotes", role: "qa", ...count(2, 0, 0) }, { project: "harbor", role: "builder", ...count(3, 1.1, 1.1, [0, 1, 0, 1]) }, { project: "helix", role: "builder", ...count(103, 211, 38.7, [17, 62, 25, 40]) }],
  by_model: [{ model: OPUS, ...count(69, 151, 14.7, [3, 22, 8, 14]) }, { model: SONNET, ...count(71, 122, 29.4, [15, 52, 22, 34]) }],
  by_effort: [{ effort: "high", ...count(90, 192, 20.8, [6, 33, 12, 21]) }, { effort: "medium", ...count(50, 81, 23.3, [12, 41, 18, 27]) }],
  by_setup: [...[["designer", OPUS], ["designer", SONNET]].map(([role, model]) => ({ project: "toolshed", role, model, effort: "high", ...count(12, 19, 0) })), ...["low", "medium", "xhigh"].map((effort) => ({ project: "helix", role: "qa", model: SONNET, effort, ...count(2, 1, 0) })), { project: "helix", role: "builder", model: OPUS, effort: "high", ...count(38, 96, 11.2, [3, 14, 5, 9]) }, { project: "helix", role: "builder", model: SONNET, effort: "medium", ...count(9, 7, 1.9, [1, 4, 2, 3]) }],
};
// The library standard's own sample (architecture/spikes/bob212/sample), a made-up product.
const SAMPLE = join(dirname(fileURLToPath(import.meta.url)), "../../../architecture/spikes/bob212/sample");
const walk = (d) => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : [join(d, n)]));
const FILES = walk(join(SAMPLE, "library")).map((f) => ({ path: relative(SAMPLE, f), text: readFileSync(f, "utf8") }));
const checked = checkLibrary(FILES.map((f) => ({ ...f, bytes: Buffer.byteLength(f.text) })));
const LIBRARY = { project: "toolshed", ref: "origin/main", ...lib, laptop: "mbp-1", github: "https://github.com/example/toolshed", index: { standard: 1, files: checked.files.map((f, i) => ({ ...f, blob: String(i).padStart(40, "0"), changed: { sha: "1c83f2b", date: iso(9 * D) } })) }, problems: checked.problems };
function libraryPage(op) {
  const paths = LIBRARY.index.files.filter((f) => f.section === op.section && (!op.path || f.path === op.path)).map((f) => f.path);
  return { commit: lib.commit, files: FILES.filter((f) => paths.includes(f.path)) };
}

// ---------- the laptops and who runs on them ----------

const worker = (id, name, over = {}) => ({ id, name, project: "helix", role: name.toLowerCase(), state: "running", task: prose(140), model: "opus", effort: "high", checkpoint: "The importer keeps its place", checkpoint_at: iso(12), started_at: iso(117), ended_at: null, last_event_at: iso(1), tokens: tok(3.4 * M), session: "HLX-57 build C", task_ref: null, task_refs: ["HLX-57.61"],
  calls: 6, context: 121_000, ctx: [30_000, 60_000, 80_000, 95_000, 110_000, 121_000], ctx_at: [60, 900, 1800, 3000, 4500, 6000], grew_10m: 4000, stalled: false, idle: false, remote_url: "https://example.com/rc", remote_from: null, remote_by: null, ...over });
/** A command with backticks of its own: it is shown as it runs. */
const COMMAND = "for f in statements/*.csv; do\n  import --keep-going \"$f\" --at `date +%F`\ndone";
const PENDING = [
  { id: "r_1", worker_id: "w_r", name: "Rosa", kind: "approval", tool: "Bash", tier: "human", created_at: iso(6), preview: COMMAND, ask: { text: COMMAND, cut: false, questions: [] } },
  { id: "r_2", worker_id: "w_m", name: "Marvin", kind: "question", tool: "AskUserQuestion", tier: "lead", created_at: iso(42), preview: "Which `encoding`?", ask: { text: "Which `encoding`?", cut: false, questions: [{ header: "Encoding", question: "Which `encoding` when the file says none?", multi: false, options: [{ label: "`utf-8`", description: "What `file` guesses most often" }, { label: "Ask", description: prose(120) }] }] } },
];
/** Over 12 lines, with a patch in it: what `patch` adds, asked by Ines. */
const PATCH = `git apply --index <<'EOF'\ndiff --git a/config/import.yml b/config/import.yml\n@@ -4,9 +4,11 @@ import:\n   keep_going: true\n-  timeout_minutes: 10\n+  timeout_minutes: 25\n+  report: statements/what-could-not-be-read-in-the-year-that-was-imported-${"0".repeat(40)}.csv\n   encoding: utf-8\n${many(9, (i) => ` line_${i}: \`kept\``).join("\n")}\nEOF\ngit commit -m "Give the import 25 minutes"`;
const PATCHING = { id: "r_3", worker_id: "w_i", name: "Ines", kind: "approval", tool: "Bash", tier: "human", created_at: iso(3), preview: `${PATCH.slice(0, 399)}…`, ask: { text: PATCH, cut: false, questions: [] } };
/** Sixty short lines, which go on past any screen: what `long` adds, asked by Ines. */
const LISTED = many(60, (i) => `mv statements/2026/page-${i + 1}.csv archive/`).join("\n");
const LISTING = { ...PATCHING, preview: `${LISTED.slice(0, 399)}…`, ask: { text: LISTED, cut: false, questions: [] } };
/** The same asked of its lead (BOB-426): `led`; `led-older`, from a supervisor that sends no `ask`. */
const LED = { ...LISTING, tier: "lead" };
/** What a state adds to the requests. */
const ASKED = { patch: PATCHING, long: LISTING, led: LED, "led-older": { ...LED, ask: null } };
const host = (over = {}) => ({ started_at: iso(3 * D), concurrency: 6, active: 3, queued: 1, load_per_core: 0.84, cpus: 8, platform: "linux", slots: { size: 1, busy: 1, queued: 2, holders: [{ label: "land helix for Rosa", since: iso(3) }] }, ...over });
const report = (workers, over = {}) => ({ supervisor: host(), weekly: null, pending: [], usage: [], decided: [], workers, ...over });
const LAPTOPS = [
  { laptop: "ubu1", at: iso(0), snapshot: report([worker("w_m", "Marvin", { state: "waiting-answer" }), worker("w_r", "Rosa", { state: "waiting-approval", context: 214_000, ctx: [30_000, 60_000, 100_000, 150_000, 190_000, 214_000], grew_10m: 52_000 }), worker("w_i", "Ines", { context: 164_000, ctx: [22_000, 60_000, 80_000, 100_000, 130_000, 164_000] }), worker("w_h", "Howard", { session: "HLX-58 build A", stalled: true, last_event_at: iso(42) }), worker("w_q", "Toad", { state: "queued", started_at: null })], {
    weekly: { used: 0.84, read_at: iso(4), resets_at: new Date(2026, 11, 26, 9).toISOString() }, pending: PENDING, board_outbox: { count: 14, oldest_at: iso(42), code: "unavailable" },
    decided: [{ id: "r_0", project: "helix", name: "Howard", kind: "question", tool: "AskUserQuestion", decision: "deny", decided_at: iso(50), preview: "Drop `v1`?", note: "Not yet" }],
    cleanup: { at: iso(90), trigger: "floor", freed_bytes: 3.4e9, skipped: null, projects: [{ project: "helix", freed_bytes: 3.4e9, steps: [{ step: "store", ok: false, error: "it was busy", freed_bytes: null }] }], steps: [] },
  }) },
  { laptop: "mbp-1", at: iso(1), snapshot: report([worker("w_a", "Ada", { project: "harbor", session: null, idle: true })], { supervisor: host({ started_at: iso(90), slots: { size: 2, busy: 0, queued: 0, holders: [] } }), cleanup: { at: iso(5), trigger: "schedule", skipped: "busy", projects: [], steps: [] } }) },
  { laptop: "mini-1", at: iso(38), snapshot: report([worker("w_f", "Finn", { project: "fieldnotes", session: null })]) },
];
const PEERS = [["Piet", "ubu1", true], ["Marvin", "ubu1", true], ["Rosa", "ubu1", true], ["Ada", "mbp-1", true], ["Wren", "mbp-1", true], ["Nils", "ubu1", false], ["Olga", "mbp-1", false]].map(([name, laptop, online], i) => ({
  address: `${name}@${laptop}`, name, laptop, team: i % 2 ? "harbor" : "helix", purpose: null, expertise: [], status: i ? null : "reads the importer’s report", online, last_seen: iso(online ? 0 : 190 + (i % 2 ? 0 : 33 * D)), connected_at: online ? iso(117 * (i + 1)) : null, client: null, stats: { sent_24h: 2, received_24h: 5, inbox: i % 3 } }));
const TRAFFIC = many(9, (i) => ({ id: `m_${i}`, type: "message", from: "Piet@ubu1", to: ["Marvin@ubu1"], urgent: !i, at: iso(i * 40) }));

/** What two of them have used in `calm`, the widest a figure gets; not on a busy day, as Usage would draw nothing beside it. */
const LARGEST = { Rosa: 999.9, Ines: 9430 };

/** What failed in the last day, beside Howard who stalled and mini-1 that is quiet. */
const PROBLEMS = { "": { runs: 18, checks: true }, none: { runs: 0, checks: false } };

/**
 * The week in a state (BOB-422): ubu1's reading, `used` and read 9 h ago with `gone` of the week gone now; the laptops in
 * `without` run a supervisor that sends none. "week-first", old in its first 12 hours; "week-unread" has none at all.
 */
const week = (used, gone, min = 9 * H) => ({ used, read_at: iso(min), resets_at: iso(-(1 - gone) * 7 * D) });
const WEEKS = {
  "week-old": { reading: week(0.15, 0.3), without: [] }, "week-old-one": { reading: week(0.15, 0.3), without: ["mbp-1"] }, "week-old-hot": { reading: week(0.65, 0.4), without: [] },
  "week-old-hot-two": { reading: week(0.65, 0.4), without: ["mbp-1", "mini-1"] }, "week-old-zero": { reading: week(0.002, 0.08), without: [] }, "week-first": { reading: week(0.2, 0.06), without: [] },
  "week-used": { reading: week(1, 0.8), without: ["mbp-1"] }, "week-none": { reading: null, without: [] }, "week-unread": { reading: null, without: ["mbp-1", "mini-1"] },
};

/**
 * A broker in `state`: "" as on a busy day; "nothing" on a new account;
 * "hot", the week as it runs out before its reset; "none", a day with no problem at all and nothing asked of him;
 * "patch", as on a busy day with a permission for a long command too; "long", for one of sixty lines; "led" and "led-older",
 * that one asked of the agent's lead; "partial", a feature whose sessions are still read; "no-plan", with no feature's next sessions recorded; "week-…", the week's line as WEEKS has it, with no laptop quiet;
 * "calm", as on a busy day with no laptop quiet, so no banner stands under the band;
 * "reading", which never answers but for the projects; "failed", which refuses every other read, as any does after
 * `fail()`. `ask(frame)` is the frame that answers one of the page's, or null.
 */
export function world(state = "") {
  let failing = state === "failed";
  const bare = state === "nothing", problems = PROBLEMS[state] ?? PROBLEMS[""];
  const list = (op) => (!bare && op.project === "harbor" && op.of !== "backlog" ? { items: op.of === "features" ? HARBOR.features : [], releases: HARBOR.releases, total: 0, cursor: null } : bare || op.project !== "helix" ? { items: [], releases: [], total: 0, cursor: null } : op.of === "releases" ? { releases: RELEASES, total: RELEASES.length, cursor: null } : { items: op.of === "backlog" ? ITEMS : op.of === "tasks" ? TASKS : FEATURES, total: 0, cursor: null });
  const tracksIn = (p) => (state === "no-plan" && p.key === "helix" ? { tracks: UNPLANNED } : {});
  function answer(op) {
    const p = PROJECTS.find((x) => x.key === op.project), these = p ? [p] : PROJECTS;
    switch (op.op) {
      case "projects": return { projects: PROJECTS };
      case "overview": return { projects: these.map((x) => ({ ...rowOf(x, bare), ...tracksIn(x) })) };
      case "waits": return bare || state === "none" ? { waits: [], answered: [] } : { waits: WAITS, answered: ANSWERED };
      case "status": return { at: iso(0), since: op.since, projects: these.map((x) => lastDay(x, bare, problems)) };
      case "project": return { ...pageOf(p, bare), ...tracksIn(p) };
      // A feature's own tasks: the longest has 72, one done has nine, the rest none.
      case "list": return op.of === "tasks" && !bare ? { items: op.feature === "HLX-57" ? TASKS : op.feature === "HLX-38" ? TASKS.slice(56, 65).map((x) => ({ ...x, status: "Done", ref: x.ref.replace("57", "38") })) : [], total: 0, cursor: null } : list(op);
      case "usage": return usage(op, bare);
      case "usage_day": return usageDay(op);
      case "efficiency": return bare ? NO_EFFICIENCY : EFFICIENCY;
      case "library": return { library: p?.key === "toolshed" && !bare ? LIBRARY : null, standard: LIBRARY_STANDARD, now: iso(0) };
      case "library_page": return libraryPage(op);
      case "grants": return { grants: bare ? [] : [{ project: "*", agent: "Wren", laptop: "mbp-1", role: "assistant", read: true, items: "none", fields: [], sessions: false, questions: false, admin: true }] };
      case "get":
        if (op.session) return { session: [...SESSIONS, ...DONE_SESSIONS].find((x) => x.feature === op.session.feature && x.kind === op.session.kind && x.label === op.session.label) };
        return /^[QA]-/.test(op.ref) ? { question: { ...QUESTION, ref: op.ref, text: WAITS.find((w) => w.ref === op.ref)?.text ?? "Keep `v1`?" } } : itemOf(op.ref);
      // Refused: his words stay in the field.
      case "capture": return null;
      default: return { ref: null, seq: 1 };
    }
  }
  /** A laptop's report in `hot`, the week 73% gone, in `none`, where nobody is stalled or waits on him, and in `calm`. */
  const weekIn = (l) => (!WEEKS[state] ? {} : { at: iso(0), snapshot: { ...l.snapshot, weekly: WEEKS[state].without.includes(l.laptop) ? undefined : l.laptop === "ubu1" ? WEEKS[state].reading : null } });
  const asIn = (x) => { const l = { ...x, ...weekIn(x) }; return ({ ...l, snapshot: { ...l.snapshot, pending: ASKED[state] && l.laptop === "ubu1" ? [...PENDING, ASKED[state]] : state === "none" ? [] : l.snapshot.pending, weekly: l.snapshot.weekly && state === "hot" ? { ...l.snapshot.weekly, resets_at: iso(-0.27 * 7 * D) } : l.snapshot.weekly, workers: l.snapshot.workers.map((w) => ({ ...w, stalled: w.stalled && state !== "none", ...(state === "none" && w.state.startsWith("waiting") ? { state: "running" } : {}), tokens: state === "calm" && LARGEST[w.name] ? tok(LARGEST[w.name] * M) : w.tokens })) } }); };
  const dashboard = { now: iso(0), peers: bare ? [] : PEERS, laptops: bare ? [] : LAPTOPS.filter((l) => !["calm", "none"].includes(state) || l.laptop !== "mini-1").map(asIn), boards: [], updates: [], traffic: bare ? [] : TRAFFIC };
  return {
    fail: () => { failing = true; },
    ask(f) {
      if (f.t === "dashboard") return state === "reading" ? null : { t: "ok", rid: f.rid, result: dashboard };
      if (f.t !== "board_op" || (state === "partial" && f.op.session) || (state === "reading" && f.op.op !== "projects")) return null;
      const result = failing && f.op.op !== "projects" ? null : answer(f.op);
      return result ? { t: "ok", rid: f.rid, result } : { t: "error", rid: f.rid, code: "unavailable", message: "The board can't be reached." };
    },
  };
}
/** How long what is shown is, against 2.6. */
export const LENGTHS = { title: LONG.length, ask: WAITS[0].text.length, context: CONTEXT.length, asks: WAITS.length + 1, features: FEATURES.length, items: ITEMS.length, sessions: SESSIONS.length, runs: SESSIONS[2].runs.length, branch: BRANCH.length };
