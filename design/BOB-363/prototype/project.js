// A project's page: Progress, Roadmap (with Casper's gates), Features, Triage. What today's screens of those names do, in one place.
import { AGENTS, USAGE, WEIGHTS } from "./data.js";
import { $, M, badge, band, bone, bones, btn, card, chip, dialog, empty, failed, icon, mark, page, plural, section, seg, state, tabs, tile, toast } from "./ui.js";
import { KIND, P, TIER, agentRow, agentsOn, asks, ctxKey, holdsLine, progress, problemsOn } from "./overview.js";
import { BOARD, CI, LANDS, PEOPLE, SETTLED, feat, gate, moveFeature, relOf, sessionsOf } from "./board.js";
import { S } from "./state.js";

export const TABS = [["progress", "Progress"], ["roadmap", "Roadmap"], ["features", "Features"], ["triage", "Triage"]];
export const elsewhere = (say, what, cls = "lk") => `<button type="button" class="${cls} xt" data-out="${what}">${say}${icon("out")}</button>`;
export const po = (k) => PEOPLE[k][1];
const crit = (n) => plural(n, "criterion", "criteria"), wrap = (b) => `<div class="pg">${b}</div>`;

// ---------- A feature in a list: one state, one word, wherever it is listed ----------
export const waitsOn = (k, ref) => asks().find((q) => q.project === k && q.feature === ref && q.tier === "hold" && q.holds.startsWith(ref));
/** Anything a feature's agents wait on, whether or not it holds the whole feature. */
export const askOn = (k, ref) => asks().find((q) => q.project === k && q.tier === "hold" && q.feature === ref);
export function fstate(k, f) {
  if (f.s === "D") return ["done", "done"];
  if (waitsOn(k, f.ref) && f.s === "O") return ["waiting", "waits on you"];
  if (f.s === "O") return ["working", "going on now"];
  if (f.ref === "BOB-204" && S.problems === "on") return ["held", "held"];
  return ["planned", f.s === "R" ? "ready" : "draft"];
}
/** Where it stands, in words: what is left of its criteria and tasks, or when it was done. */
export function stands(f) {
  const [met, all] = f.crit, [td, ta] = f.tasks;
  if (f.s === "D") return `done ${f.on}`;
  if (f.s === "W") return `draft, ${all ? `${crit(all)} written` : "no criteria yet"}`;
  if (f.s === "R") return `ready, ${crit(all - met)} to meet`;
  return `${all - met} of ${crit(all)}${ta ? ` and ${ta - td} of ${plural(ta, "task")}` : ""} left`;
}
const onIt = (k, ref) => agentsOn().filter((a) => a.project === k && a.feature === ref).map((a) => a.name);
const names = (l) => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} and ${l.at(-1)}`);
const fLine = (k, f, { rel = false, n = null, pick = "" } = {}) => { const [st, word] = fstate(k, f), on = onIt(k, f.ref), special = ["working", "waiting", "held"].includes(st), r = f.rel && relOf(k, f.rel);
  const say = `${special ? `<span class="st" data-t="${st === "working" ? "work" : st === "held" ? "bad" : "you"}">${word}</span>` : ""}<span>${f.ref === "BOB-204" && special ? "nothing has started since Q-10 was answered" : stands(f)}</span>${on.length ? `<span>${names(on)} on it</span>` : ""}${rel ? `<span>${r ? r.ref : "not in a release"}</span>` : ""}`;
  const in_ = `${mark(st, "s")}<span><span class="r-t"><span class="ref">${f.ref}</span> ${f.title}</span><span class="r-m">${say}</span></span>`;
  return `<li class="fl${f.s === "D" ? " is-d" : ""}" data-ref="${f.ref}">${n === null ? "" : `<span class="ord" aria-label="Order ${n}">${n}</span>`}<a class="row" href="#feature/${k}/${f.ref}">${in_}${pick ? "" : icon("right", "go")}</a>${pick}</li>`; };

// ---------- The frame ----------
const libBtn = (k) => `<a class="btn on-dark" href="#library/${k}">${icon("book")}Library</a>`;
export function project(k, tab = "progress", sub = "") {
  const p = P(k), t = TABS.find(([v]) => v === tab); if (!p || !t) return null; S.last = k;
  const edit = sub === "edit", known = S.view === "full", n = known ? BOARD[k].triage.length : 0, [lead, own, lap] = PEOPLE[k];
  const top = band({ title: p.name, sub: `Lead ${lead}, on <a href="#laptops">${lap}</a>${own === lead ? "" : `. Product owner ${own}`}`, up: ["#overview", "Overview"], aside: libBtn(k), foot: tabs(`${p.name}’s pages`, TABS.map(([v, say]) => [`#project/${k}/${v}`, say, v === "triage" ? n : 0]), t[1]) });
  if (S.view === "error") return page(top, `${failed(`${p.name}’s board`)}${tab === "progress" ? `<p class="quiet-l">Nothing about its release, sessions or backlog is shown until it is read. What it uses is read on its own: <a class="lk" href="#usage/${k}">Usage</a>.</p>` : ""}`);
  if (S.view === "loading") return page(top, tab === "progress" ? `<div class="pg">${bone(330)}<div class="pg-s">${bones(2)}${bones(2)}</div></div>` : `${bone(48)}${bones(6)}`);
  return page(top, { progress: prog, roadmap, features, triage }[tab](k, p, edit), `t-${tab}`);
}

// ---------- Progress ----------
const DAY14 = 14;
function useCard(k) {
  const u = USAGE.find((x) => x.key === k), w = Object.fromEntries(WEIGHTS.map(([m, v]) => [m, v])), val = (d) => (S.weigh === "even" ? d.models.reduce((s, [m, v]) => s + v * w[m], 0) : d.total), days = u.days.slice(-DAY14), max = Math.max(...days.map(val), 0.1), sum = days.reduce((s, d) => s + val(d), 0);
  return `<section class="card pad uc-p"><div class="uc-h"><h2>Usage</h2><span class="muted">14 days</span></div><p class="big"><b>${M(sum)}</b> ${S.weigh === "even" ? "Sonnet-equivalent tokens" : "tokens"}</p>
    <a class="spark" href="#usage/${k}" aria-label="${plural(DAY14, "day")} of tokens, the most ${M(max)} in a day. Open ${P(k).name} on Usage">${days.map((d) => `<i class="${d.soFar ? "now" : ""}" style="height:${Math.max(2, (val(d) / max) * 100).toFixed(1)}%"></i>`).join("")}</a><p class="spark-l"><span>${days[0].say}</span><span>today, so far ${M(val(days.at(-1)))}</span></p>
    ${seg("weigh", "Count tokens as", [["raw", "Raw"], ["even", "Sonnet-equivalent"]], S.weigh, { cls: "fill" })}<a class="more" href="#usage/${k}">Each day, session and agent${icon("arrow")}</a></section>`;
}
/** Sessions as the project's page lists them: newest first, over the last 14 days. */
function lately(k, all) {
  const list = BOARD[k].feats.filter((f) => f.s === "O" || (f.s === "D" && /1\d Dec|2\d Dec/.test(f.on) && !["10 Dec"].includes(f.on))).reverse().flatMap((f) => sessionsOf(k, f.ref).reverse().map((s) => [f, s])), shown = all ? list : list.slice(0, 6);
  if (!list.length) return empty("Nobody ran in the last 14 days", "Sessions show here as they open and close.", { ic: "clock" });
  const found = (s) => [s.blockers && plural(s.blockers, "blocker"), s.majors && plural(s.majors, "major"), s.back && `${s.back} sent back`].filter(Boolean).join(", ") || (s.kind === "review" ? "nothing found" : "");
  return card(`<ul class="rows">${shown.map(([f, s]) => `<li><a class="row" href="#feature/${k}/${f.ref}/${s.i + 1}">${mark(s.live ? "working" : "done", "s")}<span><span class="r-t">${s.name} <span class="on-f"><span class="ref">${f.ref}</span> ${f.title}</span></span><span class="r-m">${s.live ? state("working", "going on now") : `<span>closed</span>`}<span>${names([...new Set(s.runs.map((r) => r.name))])}</span>${found(s) ? `<span${s.blockers || s.majors ? ' class="found"' : ""}>${found(s)}</span>` : ""}${s.need === "answer" ? "<span>needed an answer</span>" : ""}<span>${M(s.tokens)}${s.live ? " so far" : ""}</span></span></span><span class="age">${s.at.replace("since ", "")}</span></a></li>`).join("")}
    ${list.length > shown.length ? `<li><button type="button" class="row slim" data-more="late/${k}"><span class="r-foot">Show all <b>${list.length}</b> sessions</span><span></span>${icon("down", "go")}</button></li>` : ""}</ul>`);
}
const line = (m, t, s, at, act = "") => `<li><div class="row">${m}<span><span class="r-t">${t}</span><span class="r-m">${s}</span></span>${act || `<span class="age">${at}</span>`}</div></li>`;
function prog(k, p) {
  const b = BOARD[k], fs = b.feats.filter((f) => f.rel === p.rel), left = fs.filter((f) => f.s !== "D"), done = fs.length - left.length, all = S.more.has(`rel/${k}`), mine = S.view === "empty" ? [] : asks().filter((q) => q.project === k), on = agentsOn().filter((a) => a.project === k);
  if (S.view === "empty") return `<section class="card pj"><p class="pj-0">No release yet. ${po(k)} makes the first one.</p></section>${empty("Nobody has run here yet", "Sessions, lands and checks show here once an agent works on this project.", { ic: "agents" })}`;
  const noReady = left.length && !left.some((f) => f.s !== "W") ? `<div class="note-b flat" data-t="you">${tile("you", "flag")}<div><b>Nothing in ${p.rel} is Ready</b><span>Its next feature needs criteria before a session can start. That is ${po(k)}’s.</span></div></div>` : "";
  const ci = CI[k].filter(() => S.problems === "on" || k !== "helix").concat(S.problems === "on" || k !== "helix" ? [] : [["Tests", "main", "done", "passed 25 min ago", "4c1e9a2", "Howard’s land", "dddbd"]]), lands = LANDS[k].filter((l) => l[0] !== "failed" || S.problems === "on"), settled = SETTLED[k];
  const feats = !fs.length ? empty(`No features in ${p.rel ?? "a release"} yet`, "", { ic: "flag" }) : card(`<ul class="rows">${done && !all ? `<li><button type="button" class="row slim" data-more="rel/${k}">${mark("done", "s")}<span class="r-foot2"><b>${done}</b> done</span>${icon("down", "go")}</button></li>` : ""}${(all ? fs : left).map((f) => fLine(k, f)).join("")}</ul>`);
  return `<div class="pg"><div class="pg-m">${section(p.rel ? `${p.rel} ${p.relName}` : "No open release", `<div class="card pj big-pj">${progress(p)}</div>`, { link: [`#project/${k}/roadmap`, "Roadmap"] })}${noReady}</div>
    <div class="pg-w">${section("Needs you", mine.length ? card(`<ul class="rows">${mine.map((q) => `<li><a class="row" href="#needs/${q.ref}">${tile(TIER[q.tier], KIND[q.kind][1])}<span><span class="r-t">${q.text}</span><span class="r-m">${holdsLine(q)}<span>${KIND[q.kind][0]} from ${q.from}</span></span></span><span class="age">${q.age}</span></a></li>`).join("")}</ul>`) : empty(`Nothing in ${p.name} needs you`, "", { good: true }), { n: mine.length || "" })}
    ${section("Agents running", on.length ? card(`<ul class="rows">${on.map((a) => agentRow(a)).join("")}</ul>${ctxKey}`) : empty("Nobody is running", `${PEOPLE[k][0]} was last on${k === "fieldnotes" ? " 1 d ago" : k === "harbor" ? " 5 h ago" : " today"}.`, { ic: "off" }), { n: on.length || "" })}</div>
    <div class="pg-f">${section(`Features in ${p.rel ?? "no release"}`, feats, { n: fs.length || "", link: [`#project/${k}/features`, "All features"] })}${section("Sessions, last 14 days", lately(k, S.more.has(`late/${k}`)))}</div>
    <div class="pg-e">${section("Checks", ci.length ? card(`<ul class="rows">${ci.map(([n, br, t, say, sha, who, was]) => line(mark(t === "bad" ? "failed" : "done"), `${n} <span class="ag-on">on ${br}</span>`, `<span class="st" data-t="${t}">${say}</span><span>${sha}, ${who}</span><span class="dots" role="img" aria-label="The ${was.length} runs before: ${[...was].map((c) => (c === "b" ? "failed" : "passed")).join(", ")}">${[...was].map((c) => `<i data-t="${c === "b" ? "bad" : "done"}"></i>`).join("")}</span>`, "", elsewhere("Run", "the run on GitHub", "btn quiet"))).join("")}</ul>`) : empty("No check has run yet", "A project’s checks show here once GitHub reports one.", { ic: "ci" }))}
    ${lands.length ? section("Lands, last 24 hours", card(`<ul class="rows">${lands.map(([s, who, what, at]) => line(mark(s), `${who}’s land`, s === "failed" ? `${state("failed")}<span>${what}</span>` : `<span>${what}</span>`, at)).join("")}</ul>`)) : section("Lands, last 24 hours", empty("No land in the last 24 hours", "", { ic: "land" }))}
    ${settled.length ? section("Settled by itself", card(`<ul class="rows">${settled.map(([t, s, at]) => line(mark("done"), t, `<span>${s}</span>`, at)).join("")}</ul>`)) : ""}${useCard(k)}</div></div>`;
}

// ---------- Roadmap ----------
const gateBar = (k, tab, edit, say) => (edit ? `<div class="gates"><div>${icon("pencil")}<p><b>Your gates</b> ${say}</p></div><a class="btn primary" href="#project/${k}/${tab}" data-fk="gates">Done</a></div>` : "");
const relPick = (k, now, attr, label) => { const rs = BOARD[k].releases.filter((r) => r.status === "open" || r.ref === now); return `<label class="pick"><span class="vh">${label}</span><select ${attr}>${rs.map((r) => `<option value="${r.ref}"${r.ref === now ? " selected" : ""}${r.status === "closed" ? " disabled" : ""}>${r.ref} ${r.title}</option>`).join("")}<option value=""${now ? "" : " selected"}>No release</option></select></label>`; };
const spans = (ns) => { const o = []; for (const n of ns) { const l = o.at(-1); if (l && l[1] === n - 1) l[1] = n; else o.push([n, n]); } return o.map(([a, b]) => (a === b ? a : `${a} to ${b}`)).join(", "); };
function roadmap(k, p, edit) {
  const b = BOARD[k], none = b.feats.filter((f) => !f.rel), looseN = b.triage.filter((t) => !t.rel).length;
  if (S.view === "empty" || !b.releases.length) return empty(`${p.name} has no releases yet`, `${po(k)} makes the first one. It shows here with its features, in order.`, { ic: "flag" });
  const block = (r, i) => { const fs = b.feats.filter((f) => f.rel === (r?.ref ?? null)), done = fs.filter((f) => f.s === "D"), closed = r?.status === "closed", all = fs.length && done.length === fs.length, cur = r?.ref === p.rel, open = S.more.has(`road/${k}/${r?.ref}`), folded = (closed || done.length > 3) && !open, items = b.triage.filter((t) => t.rel === (r?.ref ?? null)), bugs = items.filter((t) => t.type === "bug").length;
    const st = !r ? "" : closed ? badge("done", `closed ${r.closed}`) : all ? badge("waiting", "waits for your close") : cur ? chip("work", "play", "current") : chip("idle", "", "planned");
    const rows = fs.map((f, j) => (folded && f.s === "D" ? "" : fLine(k, f, { n: r ? j + 1 : null, pick: edit && !closed ? relPick(k, f.rel, `data-move="${f.ref}" data-fk="move-${f.ref}"`, `Release of ${f.ref}`) : "" }))).join("");
    const act = !r ? "" : edit ? `<div class="rl-g"><div class="steps">${btn("", { ic: "up", attrs: `data-order="${r.ref}" data-d="-1" data-fk="up-${r.ref}" aria-label="Move ${r.ref} earlier"${i ? "" : " disabled"}` })}${btn("", { ic: "down", attrs: `data-order="${r.ref}" data-d="1" data-fk="dn-${r.ref}" aria-label="Move ${r.ref} later"${i < b.releases.length - 1 ? "" : " disabled"}` })}</div>${closed ? btn("Reopen", { attrs: `data-reopen="${r.ref}"` }) : btn("Close release", { kind: all ? "primary" : "danger", attrs: `data-close="${r.ref}"` })}</div>` : all && !closed ? btn(`Close ${r.ref}`, { kind: "primary", attrs: `data-close="${r.ref}"` }) : "";
    return `<section class="card rm" id="rel-${r?.ref ?? "none"}" data-s="${closed ? "closed" : cur ? "cur" : ""}"><header class="rm-h"><div class="rm-t"><h2>${r ? `<span class="rm-r">${r.ref}</span> ${r.title}` : "Not in a release"}</h2>${st}</div>${act}
      ${r?.goal ? `<p class="rm-g">${r.goal}</p>` : ""}<div class="rm-n">${r ? `<span><b>${done.length}</b> of <b>${fs.length}</b> done</span><span class="rm-b" aria-hidden="true">${fs.map((f) => `<i data-t="${f.s === "D" ? "done" : f.s === "O" ? "work" : ""}"></i>`).join("")}</span>` : `<span>${plural(fs.length, "feature")}</span>`}${items.length ? `<a class="lk" href="#project/${k}/triage/${r?.ref ?? "none"}">${plural(items.length, "item")} in triage${bugs ? `, ${plural(bugs, "bug")}` : ""}</a>` : ""}</div></header>
      ${fs.length ? `<ul class="rows">${folded && done.length ? `<li><button type="button" class="row slim" data-more="road/${k}/${r?.ref}">${mark("done", "s")}<span class="r-foot2"><b>${done.length}</b> done${done.length < fs.length ? `, numbers ${spans(fs.flatMap((f, j) => (f.s === "D" ? [j + 1] : [])))}` : ""}</span>${icon("down", "go")}</button></li>` : ""}${rows}</ul>` : `<p class="rm-0">${r ? "No features in this release yet." : "No features out of a release."}</p>`}</section>`; };
  return `${gateBar(k, "roadmap", edit, `Move a feature to another release, change the order of releases, close or reopen one. It saves as you go, as yours. Each can be undone but a reopen: close it again.`) || `<div class="rm-top"><p>${plural(b.releases.length, "release")}, ${plural(b.feats.length, "feature")}</p><a class="btn" href="#project/${k}/roadmap/edit" data-fk="gates">${icon("pencil")}Edit your gates</a></div>`}
    ${b.releases.map(block).join("")}${none.length || looseN ? block(null) : ""}<p class="quiet-l">The order inside a release is ${po(k)}’s. The order of releases is yours and ${po(k)}’s.</p>`;
}
export function gateEvents(redraw) {
  const save = (k, change, say, undo = true) => { if (S.conn === "down") { toast("Can’t reach BobNet. Nothing was changed."); return redraw(); } const back = gate(k, change); redraw(); toast(say, undo ? () => { back(); redraw(); toast("Undone."); } : null); };
  const at = () => S.last;
  document.addEventListener("change", (e) => { const d = e.target.dataset, k = at(); if (d.move) { const to = e.target.value || null; save(k, moveFeature(d.move, to), `${d.move} is now ${to ? `last in ${to}` : "in no release"}. Recorded as yours.`); } else if (d.item) { const to = e.target.value || null; save(k, (b) => (b.triage.find((t) => t.ref === d.item).rel = to), `${d.item} is now ${to ? `in ${to}` : "in no release"}. Recorded as yours.`); } });
  document.addEventListener("click", (e) => { const b = e.target.closest("button"), d = b?.dataset, k = at(); if (!b) return;
    if (d.order) { const rs = BOARD[k].releases, i = rs.findIndex((r) => r.ref === d.order), j = i + +d.d; save(k, (x) => { [x.releases[i], x.releases[j]] = [x.releases[j], x.releases[i]]; }, `${d.order} is now number ${j + 1} of ${rs.length}.`); }
    else if (d.reopen) save(k, (x) => (x.releases.find((r) => r.ref === d.reopen).status = "open"), `${d.reopen} is open again. Close it again to take that back.`, false);
    else if (d.close) closing(k, d.close, save); else if (d.more) { S.more.add(d.more); redraw(); } else if (d.less) { S.more.delete(d.less); redraw(); }
    else if (d.ff) { S.ff = d.ff; redraw(); } else if ("clear" in d) { S.ff = "all"; S.ft = ""; redraw(); $("#find")?.focus(); } else if (d.out) toast(`In BobNet this opens ${d.out}.`); });
  document.addEventListener("input", (e) => { if (e.target.id !== "find") return; S.ft = e.target.value; const [seg_, list] = found(S.last); $("#f-seg").innerHTML = seg_; $("#f-list").innerHTML = list; });
}
function closing(k, ref, save) {
  const b = BOARD[k], r = relOf(k, ref), left = b.feats.filter((f) => f.rel === ref && f.s !== "D"), others = b.releases.filter((x) => x.ref !== ref && x.status === "open"), next = b.releases.slice(b.releases.indexOf(r) + 1).find((x) => x.status === "open")?.ref ?? "";
  const d = dialog(`<form class="dlg" method="dialog"><h2 id="dlg-h">Close ${ref} ${r.title}?</h2>${left.length ? `<p>${plural(left.length, "feature")} in it ${left.length === 1 ? "isn’t" : "aren’t"} done. Each goes where you pick.</p><ul class="dest">${left.map((f) => `<li><span><span class="ref">${f.ref}</span> ${f.title}</span><label class="pick"><span class="vh">Where ${f.ref} goes</span><select data-dest="${f.ref}">${others.map((x) => `<option value="${x.ref}"${x.ref === next ? " selected" : ""}>To ${x.ref} ${x.title}</option>`).join("")}<option value=""${next ? "" : " selected"}>Out of any release</option></select></label></li>`).join("")}</ul>` : `<p>Every feature in it is done. It stays on the roadmap, folded, and takes no more features.</p>`}
    <div class="dlg-f">${btn("Cancel", { attrs: "data-no" })}${btn(`Close ${ref}`, { kind: "primary", type: "submit" })}</div></form>`);
  $("[data-no]", d).onclick = () => d.close();
  $("form", d).onsubmit = (e) => { e.preventDefault(); const to = left.map((f) => [f.ref, $(`[data-dest="${f.ref}"]`, d).value || null]); d.close(); save(k, (x) => { for (const [f, t] of to) moveFeature(f, t)(x); Object.assign(x.releases.find((y) => y.ref === ref), { status: "closed", closed: "today" }); }, `${ref} is closed${to.length ? `, and ${plural(to.length, "feature")} moved` : ""}.`); };
}

// ---------- Features ----------
const FILTERS = [["all", "All", () => true], ["open", "Going on", (f) => f.s === "O"], ["ready", "Ready", (f) => f.s === "R"], ["draft", "Draft", (f) => f.s === "W"], ["done", "Done", (f) => f.s === "D"]], RANK = { O: 1, R: 2, W: 3, D: 4 };
function found(k) {
  const words = S.ft.trim().toLowerCase(), b = BOARD[k], at = (f) => b.releases.findIndex((r) => r.ref === f.rel), hit = b.feats.map((f, i) => [f, i]).filter(([f]) => words.split(/\s+/).every((w) => `${f.ref} ${f.title}`.toLowerCase().includes(w))).sort(([a, i], [c, j]) => RANK[a.s] - RANK[c.s] || (a.s === "D" ? j - i : (at(a) + 99) % 99 - (at(c) + 99) % 99 || i - j)).map(([f]) => f), [, label, ok] = FILTERS.find(([v]) => v === S.ff), list = hit.filter(ok);
  return [`<div class="seg" role="group" aria-label="Which features">${FILTERS.map(([v, say, m]) => `<button type="button" data-ff="${v}" data-fk="ff-${v}" aria-pressed="${v === S.ff}">${say} <span class="n">${hit.filter(m).length}</span></button>`).join("")}</div>`,
    list.length ? card(`<ul class="rows">${list.map((f) => fLine(k, f, { rel: true })).join("")}</ul>`) : empty(words ? `No ${S.ff === "all" ? "" : `${label.toLowerCase()} `}feature matches “${S.ft.trim().replace(/[<&]/g, "")}”` : `No feature is ${label.toLowerCase()}`, "", { ic: "search", act: `<p>${btn("Show all", { attrs: "data-clear" })}</p>` })];
}
function features(k, p) {
  if (S.view === "empty") return empty(`${p.name} has no features yet`, `${po(k)} writes them. Each shows here with its state and its release.`, { ic: "flag" });
  const [s, list] = found(k);
  return `<div class="find"><label class="find-f">${icon("search")}<span class="vh">Find a feature: id or words</span><input type="text" inputmode="search" id="find" data-fk="find" placeholder="Find a feature: id or words" value="${S.ft.replace(/"/g, "&quot;")}" autocomplete="off"></label><div id="f-seg">${s}</div></div><div id="f-list">${list}</div><p class="quiet-l">Going on first, then ready, drafts, and done with the newest first. Archived ones are left out. The <a class="lk" href="#project/${k}/roadmap">Roadmap</a> has them by release.</p>`;
}

// ---------- Triage ----------
const age = (d) => (d < 7 ? `${d} d` : `${Math.round(d / 7)} w`), TYPE = { bug: ["bad", "bug", "bug"], task: ["idle", "action", "task"], chore: ["idle", "rules", "chore"], spike: ["idle", "question", "spike"] };
function triage(k, p, edit) {
  const b = BOARD[k], all = b.triage, sub = decodeURIComponent(location.hash.split("/")[3] ?? ""), want = edit ? S.tf : sub || "all", f = ["all", "bugs", "none"].includes(want) || b.releases.some((r) => r.ref === want) ? want : "all"; S.tf = f;
  if (S.view === "empty" || !all.length) return empty(`Nothing to triage in ${p.name}`, "Capture something with the button at the top. It lands here.", { good: true });
  const has = { all: () => true, bugs: (t) => t.type === "bug", none: (t) => !t.rel }, ok = (v) => has[v] ?? ((t) => t.rel === v), rels = b.releases.filter((r) => r.status === "open" || all.some((t) => t.rel === r.ref)), list = all.filter(ok(f)).sort((x, y) => (y.type === "bug") - (x.type === "bug") || y.days - x.days), days = all.map((t) => t.days).sort((x, y) => x - y), bugs = all.filter(has.bugs).length, ready = b.feats.filter((x) => x.s === "R").length, bare = b.feats.filter((x) => x.s === "W" && !x.crit[1]).length;
  const fig = (n, say, t = "") => `<li${t ? ` data-t="${t}"` : ""}><b>${n}</b><span>${say}</span></li>`;
  return `${gateBar(k, "triage", edit, `Put an item in a release, or take it out. Everything else about an item is ${po(k)}’s.`)}
    <section class="card health"><h2 class="vh">Backlog health</h2><ul class="h-f">${fig(all.length, "to triage")}${fig(bugs, bugs === 1 ? "open bug" : "open bugs", bugs ? "bad" : "")}${fig(age(days.at(-1)), "the oldest")}${fig(age(days[Math.floor(days.length / 2)]), "half are older")}${fig(days.filter((d) => d < 7).length, "came this week")}</ul>
      <p class="h-r">${ready ? mark("done", "s") : mark("waiting", "s")}<span>${ready ? `<b>${plural(ready, "feature")} ready</b> to start` : "<b>Nothing is ready</b> to start"}${bare ? `, ${bare} without criteria` : ""}</span><a class="lk" href="#project/${k}/features">Features</a></p></section>
    <div class="tr-bar"><div class="seg-w">${seg("tri", "Which items", [["all", "All", all.length], ["bugs", "Bugs", bugs], ...rels.map((r) => [r.ref, r.ref, all.filter(ok(r.ref)).length]), ["none", "No release", all.filter(has.none).length]], f, { links: (v) => `#project/${k}/triage/${v}` })}</div>${edit ? "" : `<a class="btn" href="#project/${k}/triage/edit" data-fk="gates">${icon("pencil")}Edit your gates</a>`}</div>
    ${list.length ? card(`<ul class="rows">${list.map((t) => { const [tn, ic, w] = TYPE[t.type]; return `<li class="tr"><div class="row">${tile(tn, ic)}<span><span class="r-t"><span class="ref">${t.ref}</span> ${t.title}</span>${t.words ? `<q class="said">${t.words}</q>` : ""}<span class="r-m">${t.type === "bug" ? `<span class="st" data-t="bad">bug${t.blocks ? ", blocks use" : ""}${t.where ? `, in ${t.where}` : ""}</span>` : `<span>${w}</span>`}${edit ? "" : `<span>${t.rel ?? "no release"}</span>`}${t.parent ? `<span>may belong to <a class="lk" href="#feature/${k}/${t.parent}">${t.parent}</a></span>` : ""}${t.now ? state("working", "just captured") : ""}</span></span><span class="age">${t.now ? "now" : age(t.days)}</span></div>${edit ? relPick(k, t.rel, `data-item="${t.ref}" data-fk="item-${t.ref}"`, `Release of ${t.ref}`) : ""}</li>`; }).join("")}</ul>`) : empty("No items here", "", { ic: "search" })}
    <p class="quiet-l">Bugs first, then the oldest. Triage is ${po(k)}’s: put it in a feature, make it one, or drop it with a reason. Each keeps its id.</p>`;
}
