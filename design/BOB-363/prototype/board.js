// Sample boards: releases, features, sessions, criteria, tasks, history and triage for each project, and Casper's gates on them (in memory: a reload starts over).
import { AGENTS, HELIX, PROJECTS } from "./data.js";
import { S } from "./state.js";

const P = (k) => PROJECTS.find((p) => p.key === k);
/** ref|title|D done, R ready, W draft, O open|criteria met/all|tasks done/all|done on */
const T = {
  helix: [["R12", "Reports people trust", "closed", "Every number in a report can be traced to its row.", "28 Nov", `HLX-24|Say where a number comes from|D|6/6|4/4|19 Nov
HLX-26|One time zone per report|D|5/5|3/3|22 Nov
HLX-28|Warn before a report is out of date|D|7/7|5/5|27 Nov`], ["R13", "One model for every report", "open", "A report, an export and the start page read the same model, so they can’t disagree.", "", `HLX-31|The model’s first tables|D|6/6|5/5|30 Nov
HLX-32|Sales read from the model|D|5/5|4/4|1 Dec
HLX-33|Returns read from the model|D|5/5|3/3|2 Dec
HLX-34|One name for each region|D|4/4|2/2|3 Dec
HLX-36|Totals that add up on every page|D|6/6|4/4|5 Dec
HLX-37|Exports read from the model|D|5/5|4/4|6 Dec
HLX-38|Drop the old totals table|D|3/3|2/2|7 Dec
HLX-40|A report opens in under a second|D|4/4|5/5|9 Dec
HLX-41|Say when the data was read|D|3/3|2/2|10 Dec
HLX-43|Budgets beside sales|D|7/7|5/5|12 Dec
HLX-44|A year on one line|D|4/4|3/3|13 Dec
HLX-46|Filters that follow you to the next report|D|5/5|4/4|15 Dec
HLX-48|The start page reads the model|D|6/6|4/4|17 Dec
HLX-50|Round the same way everywhere|D|3/3|2/2|18 Dec
HLX-52|A total under every column|D|4/4|3/3|20 Dec
HLX-55|Reports keep the order you left them in|D|5/5|4/4|23 Dec
HLX-57|Import a year of history in one go|O|3/8|5/9|
HLX-61|Compare two periods side by side|R|0/7|0/0|
HLX-62|Print a report on one page|R|0/5|0/0|
HLX-63|Send a report every Monday|R|0/6|0/0|
HLX-64|Notes on a number|W|0/4|0/0|
HLX-66|A smaller first load|W|0/3|0/0|
HLX-67|Hide a column for everyone|W|0/4|0/0|
HLX-68|Currency on every amount|W|0/0|0/0|
HLX-70|Undo an import|W|0/5|0/0|
HLX-71|Say which reports nobody opens|W|0/0|0/0|
HLX-73|Retire the old report engine|W|0/2|0/0|`], ["R14", "Share with anyone", "open", "Someone without an account can read one report, and only that one.", "", `HLX-80|A link that opens one report|W|0/6|0/0|
HLX-81|Types two projects can share|W|0/4|0/0|
HLX-82|Take a link back|W|0/0|0/0|`]],
  bobnet: [["R3", "Every board on BobNet", "closed", "No project’s board lives in files any more.", "2 Dec", `BOB-171|Helix’s board moves over|D|7/7|6/6|28 Nov
BOB-174|Releases are the board’s own|D|5/5|4/4|1 Dec`], ["R4", "Runs without you", "open", "A project goes from one feature to the next without asking, and says so when it can’t.", "", `BOB-176|A lead starts its next session itself|D|6/6|5/5|5 Dec
BOB-178|A run that stops says why|D|4/4|3/3|8 Dec
BOB-180|The queue outlives a restart|D|5/5|4/4|11 Dec
BOB-182|Say which laptop is full|D|4/4|2/2|14 Dec
BOB-183|Say why a land waits|D|4/4|3/3|17 Dec
BOB-185|An answer reaches the agent that asked|D|6/6|4/4|20 Dec
BOB-187|An action is done or not, never picked from|D|4/6|4/4|24 Dec
BOB-188|Resume work by itself after a usage limit resets|O|2/6|3/7|
BOB-190|Lands wait for a quiet laptop|R|0/5|0/0|`], ["R5", "Two projects, one type", "open", "What two projects share is written once.", "", `BOB-204|Share a type between two projects|R|0/5|0/0|
BOB-206|Say which project a change reaches|W|0/3|0/0|`]],
  toolshed: [["1.1", "Find a tool", "closed", "", "9 Dec", `TSH-7|Search by name or use|D|4/4|3/3|6 Dec
TSH-9|A shelf for each street|D|5/5|4/4|9 Dec`], ["1.2", "Lend to a neighbour", "open", "Two people on the same street can lend and borrow without a call.", "", `TSH-12|A photo for every tool|D|4/4|3/3|19 Dec
TSH-14|Sign in without a password|O|0/6|0/0|
TSH-15|Remind who has what|R|0/4|0/0|
TSH-16|Say when it is due back|W|0/3|0/0|
TSH-18|Thank the lender|W|0/0|0/0|`]],
  harbor: [["3.0", "Berths on a map", "open", "A skipper sees which berth is free before calling.", "", `HBR-22|The harbour as a map|D|6/6|5/5|2 Dec
HBR-24|Free and taken, live|D|5/5|4/4|7 Dec
HBR-26|Book from the map|D|7/7|6/6|12 Dec
HBR-29|Berths by length|D|4/4|3/3|17 Dec
HBR-30|Depth at low water|D|4/4|3/3|20 Dec
HBR-31|Tide times|D|5/5|4/4|23 Dec`], ["3.1", "Winter storage", "open", "Boats on land have a place and a date too.", "", `HBR-33|Places on land|R|0/6|0/0|
HBR-34|Book a crane|R|0/5|0/0|
HBR-35|Tell owners when to come|W|0/4|0/0|
HBR-37|A list for the yard|W|0/0|0/0|`]],
  fieldnotes: [["0.3", "Notes you find again", "closed", "", "21 Dec", `FN-19|Notes keep their place|D|4/4|3/3|21 Dec`], ["0.4", "Works offline", "open", "A note written without signal is never lost.", "", `FN-21|Keep the last month on the phone|W|0/5|0/0|
FN-22|Say what waits to be sent|W|0/3|0/0|
FN-24|Two edits of one note|W|0/0|0/0|`]],
};
/** ref, title, type, release, days old, more */
const TR = {
  helix: [["HLX-90", "The import counts leap days twice", "bug", "R13", 3, { words: "29 February shows double in last year’s report", blocks: true }], ["HLX-88", "A region’s name is cut off on a phone", "bug", null, 9, {}], ["HLX-75", "Colours for people who see red and green alike", "task", "R14", 31, {}], ["HLX-79", "Name the exports after the report", "chore", null, 24, { parent: "HLX-37" }], ["HLX-84", "Is a weekly digest worth it?", "spike", null, 16, { words: "maybe one mail a week instead of all these" }], ["HLX-86", "Sort by the change, not the amount", "task", null, 12, {}], ["HLX-91", "Say how many rows an import skipped", "task", "R13", 2, { parent: "HLX-57" }]],
  bobnet: [["BOB-211", "The last checkpoint is cut on a small phone", "bug", null, 5, { where: "production" }], ["BOB-198", "One place for a laptop’s logs", "task", null, 22, {}], ["BOB-207", "Say who read a message", "task", "R5", 11, { words: "did Piet even see it?" }], ["BOB-212", "A quieter sound for a small question", "chore", null, 4, {}]],
  toolshed: [["TSH-21", "Two people can borrow the same drill", "bug", "1.2", 6, { words: "Kim and I both got a yes for the drill" }], ["TSH-20", "Mark a tool as broken", "task", null, 13, {}]],
  harbor: [["HBR-39", "Wind on the map", "task", null, 18, {}], ["HBR-41", "A print of the day’s bookings", "task", "3.1", 7, {}]],
  fieldnotes: [["FN-27", "Search inside photos", "spike", null, 40, {}], ["FN-29", "The keyboard hides the last line", "bug", "0.4", 8, {}]],
};
const half = (s) => { const [a, b] = s.split("/").map(Number); return [a, b]; };
export const BOARD = Object.fromEntries(Object.entries(T).map(([k, rels]) => [k, {
  releases: rels.map(([ref, title, status, goal, closed]) => ({ ref, title, status, goal, closed })),
  feats: rels.flatMap(([rel, , , , , rows]) => rows.split("\n").map((l) => { const [ref, title, s, c, t, on] = l.split("|"); return { ref, title, s, rel, crit: half(c), tasks: half(t), on }; })),
  triage: TR[k].map(([ref, title, type, rel, days, more]) => ({ ref, title, type, rel, days, ...more })),
}]));
export const feat = (k, ref) => BOARD[k]?.feats.find((f) => f.ref === ref);
export const relOf = (k, ref) => BOARD[k].releases.find((r) => r.ref === ref);
export const byRef = (ref) => PROJECTS.find((p) => feat(p.key, ref));

/** What a project's row says follows its board: the first release that isn't closed, its features, and which is next. */
const OPEN = Object.fromEntries(PROJECTS.map((p) => [p.key, p.open]));
export function sync() {
  Object.assign(P("helix"), HELIX[S.helix]);
  for (const p of PROJECTS) { const b = BOARD[p.key], cur = b.releases.find((r) => r.status === "open"), open = p.key === "helix" ? HELIX[S.helix].open : OPEN[p.key], fs = b.feats.filter((f) => f.rel === cur?.ref), left = fs.filter((f) => f.s !== "D" && f.ref !== open?.[0]);
    if (p.key === "helix") feat("helix", "HLX-57").s = open ? "O" : "R";
    const later = b.releases.slice(b.releases.indexOf(cur) + 1).find((r) => r.status === "open"), all = fs.length > 0 && fs.every((f) => f.s === "D");
    Object.assign(p, { rel: cur?.ref ?? null, relName: cur?.title ?? "", total: fs.length, done: fs.filter((f) => f.s === "D").length, open: open && fs.some((f) => f.ref === open[0]) ? open : null, nextRelease: all,
      next: all ? (later ? [later.ref, `${later.title}, ${b.feats.filter((f) => f.rel === later.ref).length} features`] : null) : left[0] ? [left[0].ref, left[0].title] : null }); }
}
// ---------- His gates. Each returns what puts it back. ----------
export function gate(k, change) { const b = BOARD[k], was = JSON.stringify({ r: b.releases, f: b.feats.map((f) => [f.ref, f.rel]), t: b.triage.map((t) => [t.ref, t.rel]) }); change(b); sync();
  return () => { const o = JSON.parse(was); b.releases = o.r; b.feats = o.f.map(([ref, rel]) => Object.assign(b.feats.find((f) => f.ref === ref), { rel })); for (const [ref, rel] of o.t) b.triage.find((t) => t.ref === ref).rel = rel; sync(); }; }
export const moveFeature = (ref, to) => (b) => { const i = b.feats.findIndex((f) => f.ref === ref), [f] = b.feats.splice(i, 1); f.rel = to; b.feats.push(f); };

// ---------- A feature's sessions: one list, for its own page and for its project's Progress ----------
const MODEL = { builder: ["Sonnet 5.5", "high"], reviewer: ["Opus 5.5", "high"], designer: ["Opus 5.5", "high"], architect: ["Opus 5.5", "high"] };
const WHO = { helix: { design: "Olga", build: "Rosa", review: "Marvin" }, bobnet: { design: "Daisy", build: "Luigi", review: "Toad" }, toolshed: { design: "Tess", build: "Olga", review: "Finn" }, harbor: { design: "Finn", build: "Finn", review: "Nils" }, fieldnotes: { design: "Ada", build: "Ada", review: "Ada" } };
const ROLE = { design: "designer", build: "builder", review: "reviewer" };
const SAYS = { design: ["The screens are drawn and the criteria agreed. One question went to Casper and is answered."], build: ["The first half is built and landed, with its tests. The rest is planned for the next session.", "What the review found is fixed, and the second half is in.", "Built, landed and on staging."], review: ["Every criterion read against what was built. The majors go back as tasks of this feature.", "What came back is fixed. Nothing holds it now."] };
const before = (on, n) => { const [d, m] = on.split(" "), x = +d - n; return x > 0 ? `${x} ${m}` : m === "Dec" ? `${30 + x} Nov` : on; };
const DAYSAID = ["Mon 14 Dec", "Tue 15 Dec", "Wed 16 Dec", "Thu 17 Dec", "Fri 18 Dec", "Mon 21 Dec", "Tue 22 Dec", "Wed 23 Dec"];
export function sessionsOf(k, ref) {
  const p = P(k), f = feat(k, ref); if (!f || !["D", "O"].includes(f.s)) return [];
  const live = p.open?.[0] === ref, list = live ? p.sessions.slice(0, p.at + 1) : [["design", ""], ["build", "1"], ["review", "1"], ["build", "2"]], seed = [...ref].reduce((n, c) => n * 7 + c.charCodeAt(0), 3) % 97, seen = {};
  return list.map(([kind, label], i) => {
    const now = live && i === list.length - 1, nth = (seen[kind] = (seen[kind] ?? -1) + 1), name = `${kind[0].toUpperCase()}${kind.slice(1)}${label ? ` ${label}` : ""}`;
    const majors = kind === "review" ? (nth ? 0 : 1 + (seed % 3)) : 0, blockers = kind === "review" && !nth && seed % 4 === 0 ? 1 : 0, tk = +(1.4 + ((seed * (i + 3)) % 41) / 10).toFixed(1);
    const at = live ? DAYSAID[Math.max(0, DAYSAID.length - list.length + i + 1)] : before(f.on, list.length - 1 - i);
    const run = (name, role, tokens, outcome, live = false) => ({ name, role, model: MODEL[role]?.[0] ?? "Opus 5.5", effort: MODEL[role]?.[1] ?? "medium", tokens, outcome, live });
    if (now) { const on = AGENTS.filter((a) => a.project === k && a.feature === ref && a.role !== "lead"); return { i, kind, label, name, live: true, at: "since 08:50", runs: on.map((a) => ({ name: a.name, id: a.id, role: a.role, model: a.model, effort: a.effort, tokens: a.tokens, outcome: "going on", live: true })), tokens: on.reduce((s, a) => s + a.tokens, 0), tasks: f.tasks[1] ? taskList(k, ref).filter((t) => t.s === "O").map((t) => t.ref) : [] }; }
    const lead = run(WHO[k][kind], ROLE[kind], +(tk * 0.72).toFixed(1), "done"), second = kind === "build" ? run(k === "helix" ? "Howard" : "Luigi", "builder", +(tk * 0.28).toFixed(1), "done") : run("Toad", "architect", +(tk * 0.28).toFixed(1), "done"), runs = lead.name === second.name ? [{ ...lead, tokens: tk }] : [lead, second];
    const done = kind === "build" ? taskList(k, ref).filter((t) => t.s === "D").slice(nth * 2, nth * 2 + 2).map((t) => t.ref) : [];
    return { i, kind, label, name, at, runs, tokens: runs.reduce((s, r) => s + r.tokens, 0), need: kind === "design" ? "answer" : "none", blockers, majors, minors: kind === "review" ? 2 + (seed % 4) : 0, back: majors ? 1 : 0, tasks: done, commit: ((seed + 11) * 7919 * (i + 5)).toString(16).padStart(7, "a").slice(0, 7), says: SAYS[kind][Math.min(nth, SAYS[kind].length - 1)] };
  });
}

// ---------- Criteria, tasks, words, history ----------
const CRIT = {
  "HLX-57": ["A year of rows, up to 2 million, imports in one go.|Read from a real file of 1.8 million rows", "The import can be left and comes back where it was.|Test import.resume", "It says how many rows it read, and how many are left.|Shot 04, phone and desktop", "Every row it left out is listed, with the reason.", "A row on 31 December stays in its year, whatever the time zone.", "A second import of the same file changes nothing.", "A failed import leaves the reports as they were.", "It works at 390 px, and the page may be closed while it runs."],
  "BOB-188": ["A run stopped by the usage limit is started again when the week resets.|Test schedule.resume", "It goes on from its last checkpoint, not from the beginning.|Test resume.checkpoint", "No more than the slots’ number start at once.", "The Overview says what waits for the reset, and when that is.", "A run its lead has stopped is not started again.", "Nothing starts while the laptop is asleep; it starts when it wakes."],
  "BOB-187": ["An action has one button, Mark done, and never a list of answers.|Shot 07", "Marking it done needs no words; words can be added.|Test needs.done", "The asker gets a message.|Test needs.told", "It can be undone for two minutes.|Test needs.undo", "Old actions with options show as they were asked.", "The wording is read by Casper on his phone."],
};
const POOL = ["It does what its title says, on a phone and on a desktop.|Shots 01 to 04", "Its empty, reading and couldn’t-read states are drawn, and none says something untrue.|Shots 05 to 07", "Nothing that worked before works differently.|The tests that were there pass", "It is quick: under a second on last month’s data.|Measured on staging, 0.6 s", "It works with the keyboard alone.|Read through by hand", "The words are the ones people use for it.|Read by the product owner", "A second visit shows what the first one left."];
export function criteria(k, ref) { const f = feat(k, ref), pool = CRIT[ref] ?? POOL, [met, all] = f.crit;
  const list = pool.slice(0, all).map((c, i) => { const [text, ev] = c.split("|"); return { n: i + 1, text, met: i < met, ev: i < met ? ev ?? "Read in the last review" : null }; });
  if (ref === "HLX-57") list.push({ n: 9, text: "Undo a whole import.", gone: "moved to", to: "HLX-70 AC 1", ruling: ["Q-9", "yes, but as its own thing, I want this one sooner", "Piet"] });
  if (ref === "BOB-187") list.push({ n: 7, text: "Casper picks from a list of answers.", gone: "dropped", why: "an action is done or not", ruling: ["Q-36", "it is not a question so don’t give me options", "Peach"] });
  return list; }
const TASKS = ["Write down what it does today", "Read the data once, where it is kept", "Show it, with its empty and failed states", "Keep what was there working", "Say it in the words people use", "Test it on a phone", "Take out what it replaces"];
const TASKS57 = ["Read a file in parts, and keep the place", "A table for rows left out", "Count rows while it runs", "Start again after a stop", "Say when it is done, on the start page", "Keep the year’s edge in the right year", "Say which rows were left out, and why", "Importing the same file twice", "Put everything back when it fails"];
export function taskList(k, ref) { const f = feat(k, ref), [done, all] = f.tasks, names = ref === "HLX-57" ? TASKS57 : TASKS, going = f.s === "O" ? 2 : 0;
  return Array.from({ length: all }, (_, i) => ({ ref: `${ref}.${i + 1}`, title: names[i % names.length], s: i < done ? "D" : i < done + going ? "O" : "R", crit: i < done ? [2, 2] : i < done + going ? [i === done ? 1 : 0, 2] : [0, 2], who: ref === "HLX-57" ? { 5: "Howard", 6: "Rosa" }[i] : ref === "BOB-188" ? { 3: "Luigi", 4: "Luigi" }[i] : null })); }
const ABOUT = { "HLX-57": ["Today a year has to come in as twelve files, by hand, in the right order. One file should do, and a mistake in it shouldn’t cost the whole import.", "can I just drop the whole year in and go get coffee"], "BOB-188": ["When the week’s tokens run out, every run stops. Someone has to start them again after the reset, and until then nothing happens.", "it should just pick up again saturday morning without me"], "BOB-187": ["Some actions came with a list of answers, so a thing to do looked like a question.", "why does it ask me to pick, I just did it"] };
export const about = (k, ref) => { const [say, words] = ABOUT[ref] ?? [`${feat(k, ref).title}: what it should do is in its criteria. How it looks is in its design session’s handoff.`, null]; return { say, words, deps: { "BOB-204": [["helix", "HLX-81", "Helix R14 first"]], "HLX-61": [["helix", "HLX-57", ""]], "BOB-190": [["bobnet", "BOB-188", ""]] }[ref] ?? [] }; };
export function history(k, ref) { const f = feat(k, ref), lead = { helix: "Piet, PO", bobnet: "Peach, PO", toolshed: "Tess, PO", harbor: "Nils, PO", fieldnotes: "Ada, PO" }[k], ss = sessionsOf(k, ref), ev = [];
  ev.push(["1 Dec 09:12", lead, "", "created"], ["2 Dec 11:40", lead, "", f.crit[1] ? `${f.crit[1]} criteria written` : "description changed"]);
  if (f.s !== "W") ev.push(["11 Dec 16:05", lead, "", "status Draft → Ready", ref === "HLX-57" ? "its criteria are agreed" : ""]);
  ss.forEach((x, i) => { if (!i) ev.push([x.at, lead, x.name, "opened: a session is on it"]); for (const t of x.tasks) ev.push([x.at, x.runs[0]?.name ?? lead, x.name, x.live ? "status Ready → In Progress" : "status In Progress → Done", "", t]); if (x.kind === "review") ev.push([x.at, x.runs[0].name, x.name, `criterion ${Math.min(x.i, f.crit[0]) || 1} checked`]); });
  if (ref === "HLX-57") ev.push(["Tue 22 Dec 18:20", "Casper", "", "release R14 → R13", "Changed on the dashboard"]);
  if (f.s === "D") ev.push([`${f.on} 09:12`, lead, "", "status In Review → Done", f.crit[0] < f.crit[1] ? "the last two are read on his phone after the deploy" : ""]);
  return ev.reverse(); }

// ---------- A project's checks, lands, and problems that are settled ----------
export const CI = { helix: [["Tests", "main", "bad", "failed 25 min ago, 3 failing", "4c1e9a2", "Howard’s land", "dddbd"], ["Deploy to staging", "main", "done", "passed 2 h ago", "9be0174", "Rosa’s land", "ddddd"]], bobnet: [["Checks", "v2", "done", "passed 1 h ago", "710ccca", "Luigi’s land", "ddbdd"]], toolshed: [["Tests", "main", "done", "passed 1 d ago", "e3b7702", "Olga’s land", "ddddd"]], harbor: [["Tests", "main", "done", "passed 17 h ago", "20fd4c8", "Finn’s land", "ddddb"]], fieldnotes: [] };
export const LANDS = { helix: [["done", "Rosa", "the import keeps its place", "09:02"], ["done", "Howard", "count rows while it runs", "Wed 17:31"]], bobnet: [["failed", "Luigi", "stopped at typecheck, nothing landed", "10:52"], ["done", "Luigi", "resume from the last checkpoint", "Wed 20:14"]], toolshed: [], harbor: [["done", "Finn", "tide times under the map", "Wed 17:58"]], fieldnotes: [] };
export const SETTLED = { helix: [["Rosa’s run was lost", "started again, on Wed 14:10", "Wed 14:06"]], bobnet: [["CI was red on v2", "green since 08:40", "08:12"]], toolshed: [], harbor: [], fieldnotes: [] };
export const PEOPLE = { helix: ["Piet", "Piet", "ubu1", "helix"], bobnet: ["Mario", "Peach", "mbp-1", "bobnet"], toolshed: ["Tess", "Tess", "mbp-1", "toolshed"], harbor: ["Nils", "Nils", "ubu1", "harbor"], fieldnotes: ["Ada", "Ada", "mini-1", "fieldnotes"] };
