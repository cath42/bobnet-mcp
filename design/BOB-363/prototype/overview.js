// The Overview (BOB-359's content, BOB-363's look) and the pieces other screens share with it: an agent's row, an ask's row, a project's progress.
import { AGENTS, ASKS, DONE, PROBLEMS, PROJECTS, WEEK } from "./data.js";
import { M, badge, band, bone, bones, cap, card, chip, empty, failed, icon, mark, meter, page, section, state, tile } from "./ui.js";
import { S } from "./state.js";

export const P = (k) => PROJECTS.find((p) => p.key === k);
export const A = (id) => AGENTS.find((a) => a.id === id);
export const AMBER = 150, RED = 200, FULL = 240, OVER = 2;
export const tone = (k) => (k >= RED ? "bad" : k >= AMBER ? "you" : "brand");
export const pct = (k, of = FULL) => +Math.min(100, (k / of) * 100).toFixed(1);

// ---------- What waits, and who runs, as the prototype's switches have it ----------
export const asks = () => (S.view === "empty" ? [] : ASKS.filter((q) => !S.answered.has(q.ref) && !(S.helix === "idle" && q.ref === "P-31")));
export const agentsOn = () => (S.view === "empty" ? [] : AGENTS.filter((a) => !(S.helix === "idle" && a.project === "helix")));
export const problemsOn = () => (S.view === "empty" || S.problems === "off" ? [] : PROBLEMS.filter((p) => !(S.helix === "idle" && p.text.startsWith("Rosa"))));

// ---------- The week: the verdict first, on the band ----------
export function week(href = "#usage") {
  if (S.view === "loading") return `<div class="wk"><p class="wk-say"><span class="wk-t">This week</span><b class="wk-v dim">Reading…</b></p><span class="wk-bar"></span></div>`;
  if (S.view === "error") return `<div class="wk"><p class="wk-say"><span class="wk-t">This week</span><b class="wk-v dim">Not known</b><span class="wk-more">The usage reading couldn’t be read</span></p></div>`;
  if (S.view === "empty") return `<div class="wk"><p class="wk-say"><span class="wk-t">This week</span><b class="wk-v dim">No reading yet</b><span class="wk-more">It comes with the first run on a laptop</span></p></div>`;
  const w = WEEK[S.week], hot = w.tone === "warn", in_ = `<span class="wk-say"><span class="wk-t">This week <span class="wk-age">read ${w.age} ago</span></span><b class="wk-v" data-hot="${hot}">${w.say}</b><span class="wk-more">${w.more}</span></span>
    <span class="wk-d"><span class="wk-bar" aria-hidden="true"><i style="width:${Math.min(w.used, w.gone)}%"></i>${w.used > w.gone ? `<i class="ahead" style="left:${w.gone}%;width:${w.used - w.gone}%"></i>` : ""}<u style="left:${w.gone}%"></u></span>
      <span class="wk-l"><span><b>${w.used}%</b> used</span><span class="wk-g"><i aria-hidden="true"></i><b>${w.gone}%</b> of the week gone</span></span></span>`;
  return href ? `<a class="wk" href="${href}">${in_}</a>` : `<div class="wk">${in_}</div>`;
}

// ---------- Needs you ----------
export const KIND = { permission: ["Permission", "shield"], question: ["Question", "question"], action: ["Action", "action"], bug: ["Bug", "bug"], review: ["Review", "review"] };
export const TIER = { hold: "bad", urgent: "you", rest: "idle" };
export const holdsLine = (q) => (q.tier === "hold" ? `<span class="hd" data-t="bad">${icon("hold")}Holds ${q.holds}</span>` : q.tier === "urgent" ? `<span class="hd" data-t="you">${icon("flag")}Urgent</span><span>holds ${q.holds}</span>` : "");
const askRow = (q) => `<li><a class="row" href="#needs/${q.ref}">${tile(TIER[q.tier], KIND[q.kind][1])}<span><span class="r-t">${q.text}</span><span class="r-m">${holdsLine(q)}<span>${KIND[q.kind][0]} · ${P(q.project).name}</span></span></span><span class="age">${q.age}</span></a></li>`;
function needs() {
  const all = asks(), top = [...all.filter((q) => q.tier === "hold"), ...all.filter((q) => q.tier === "urgent")], rest = all.length - top.length;
  const body = S.view === "loading" ? bones(3) : S.view === "error" ? failed("What waits on you") : !all.length ? empty("Nothing needs you", "Anything new shows here within a minute.", { good: true })
    : card(`<ul class="rows">${top.map(askRow).join("")}${rest ? `<li><a class="row slim" href="#needs"><span class="r-foot"><b>${rest}</b> more can wait</span><span></span>${icon("right", "go")}</a></li>` : ""}</ul>`, "lift");
  return section("Needs you", body, { cls: "o-needs" });
}

// ---------- Problems: only when there are any ----------
function problems() {
  const list = problemsOn(); if (S.view === "loading" || S.view === "error" || !list.length) return "";
  return section("Problems", card(`<ul class="pb">${list.map((p) => `<li><a class="row" href="${p.href}">${tile("bad", p.ic)}<span><span class="r-m pb-h"><b class="st" data-t="bad">${p.what}</b><span>${p.where}</span></span><span class="r-t">${p.text}</span></span><span class="age">${p.age}</span></a></li>`).join("")}</ul>`), { n: list.length, cls: "o-prob", t: "bad" });
}

// ---------- Agents ----------
export const over = (a) => a.tokens / a.usual;
export const named = ([k, l]) => `${cap(k)}${l ? ` ${l}` : ""}`;
/** An agent's step: the session its project's row marks as going on now, so both always say the same. */
export const stepOf = (a) => a.step ?? named(P(a.project).sessions[P(a.project).at]).replace(/^./, (c) => c.toLowerCase());
export function stateOf(a) { return a.id === "rosa" && S.problems === "on" ? ["stalled", "stalled, no turn for 42 min"] : [a.state]; }
export function flags(a) {
  const k = a.ctx.at(-1)[1], f = [];
  if (k >= AMBER) f.push(chip(tone(k), "stack", `context over ${k >= RED ? RED : AMBER}k`));
  if (a.fast) f.push(chip("you", "rise", `growing fast, ${a.fast}`));
  if (over(a) >= OVER) f.push(chip("you", "bolt", `${over(a).toFixed(1)} times the usual tokens`));
  return f.join("");
}
/** Context now. The lighter part is where it started; the ticks are 150k and 200k. */
export function ctxMeter(a) {
  const now = a.ctx.at(-1)[1], t = tone(now);
  return `<span class="cm" data-t="${t}"><b>${now}k</b>${meter([[pct(now), t], [pct(a.ctx[0][1]), `${t}-start`]], [[pct(AMBER), "you"], [pct(RED), "bad"]])}</span>`;
}
/** `wide`: the Agents screen, which has room for the tokens against the usual. */
export const agentRow = (a, wide = false) => { const st = stateOf(a), f = flags(a);
  return `<li><a class="row ag" href="#agent/${a.id}">${mark(st[0])}<span class="ag-n"><b class="r-t">${a.name}</b> <span class="ag-on">${P(a.project).name} · ${stepOf(a)}</span></span><span class="ag-s">${state(...st)}</span>${wide === true ? `<span class="ag-t"><b>${M(a.tokens)}</b> <span>usual ${M(a.usual)}</span></span>` : ""}${ctxMeter(a)}${icon("right", "go")}${f ? `<span class="ag-f">${f}</span>` : ""}</a></li>`; };
export const ctxKey = `<p class="key-l"><span class="kx" aria-hidden="true"><i></i><i></i></span>Context: where it started, and now. The ticks are 150k and 200k.</p>`;
function agents() {
  const list = agentsOn();
  const body = S.view === "loading" ? bones(4) : S.view === "error" ? failed("The agents", "No laptop’s report has come.") : !list.length ? empty("No agent is running", "One shows here as soon as it starts.", { ic: "off" }) : card(`<ul class="rows">${list.map((a) => agentRow(a)).join("")}</ul>${ctxKey}`);
  return section("Agents running", body, { n: list.length && S.view !== "loading" && S.view !== "error" ? list.length : "", cls: "o-agents", link: ["#efficiency", "Efficiency"] });
}

// ---------- A project's progress: the release as blocks, the open feature's sessions as a line ----------
const nth = (n) => `${n}${n % 100 > 10 && n % 100 < 14 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;
/** 100% only when every feature is done. */
export const share = (p) => (p.done === p.total ? 100 : Math.min(99, Math.round((p.done / p.total) * 100)));
const flagSvg = (on) => `<svg class="rt-flag${on ? " on" : ""}" viewBox="0 0 16 30" aria-hidden="true"><path class="pole" d="M2.5 2.5V28"/><path class="cloth" d="M2.5 3.5H14l-3.3 4.2L14 12H2.5z"/></svg>`;
export function track(p) {
  return `<div class="rl"><p class="rl-n"><span><b>${p.done}</b> <i>of</i> <b>${p.total}</b> <span class="u">features done</span></span><b class="rl-p">${share(p)}%</b></p>
    <div class="rt${p.total > 40 ? " many" : ""}" aria-hidden="true">${Array.from({ length: p.total }, (_, i) => `<i class="${i < p.done ? "done" : i === p.done && p.open ? "open" : ""}"></i>`).join("")}${flagSvg(p.done === p.total)}</div></div>`;
}
export function sessions(p) {
  const at = (i) => (i < p.at ? "done" : i === p.at ? "now" : "plan"), list = p.plan ? p.sessions : p.sessions.slice(0, p.at + 1);
  const stops = list.map(([k, l], i) => ({ st: at(i), k, l })); if (p.plan) stops.push({ st: p.plan });
  const say = { done: "done", now: "going on now", plan: "planned" }, m = { done: icon("check"), now: icon("play"), plan: "", grow: icon("plus"), final: "" }, t = { done: "done", now: "work" };
  return `<ol class="ss">${stops.map((s, i) => `<li data-st="${s.st}" data-l="${i ? s.st : ""}" data-r="${stops[i + 1]?.st ?? ""}"><span class="ss-m"${t[s.st] ? ` data-t="${t[s.st]}"` : ""} aria-hidden="true">${m[s.st]}</span>${s.k ? `<span class="ss-n">${cap(s.k)}${s.l ? ` <span>${s.l}</span>` : ""}</span><span class="vh">, ${say[s.st]}</span>`
    : `<span class="ss-n" aria-hidden="true">${s.st === "grow" ? "maybe <span>more</span>" : "final"}</span><span class="vh">${s.st === "grow" ? "More may be added" : "The plan is final"}</span>`}</li>`).join("")}</ol>`;
}
export function sayPlan(p) {
  const now = `<b>Now ${named(p.sessions[p.at]).replace(/^./, (c) => c.toLowerCase())}</b>`, left = p.sessions.length - 1 - p.at;
  if (!p.plan) return `${now}. <span class="muted">No plan recorded.</span>`;
  return `${now}, ${left ? `then ${left} more planned` : p.plan === "final" ? "the last one" : "last planned"}. ${p.plan === "final" ? "The plan is final." : "More may be added."}`;
}
/** The figures, the picture, the open feature with its sessions, the sentence, and what's next. The project page's Progress tab draws the same. */
export const progress = (p) => { if (!p.rel) return `<p class="pj-0">No open release</p>`; const ask = p.ask && !S.answered.has(p.ask); return `${track(p)}
    ${p.open ? `<div class="of${ask ? " held" : ""}" style="--at:${((p.done + 0.5) / p.total).toFixed(4)}"><a class="of-t" href="#feature/${p.key}/${p.open[0]}"><span class="of-n">${nth(p.done + 1)}</span><span class="of-x"><span class="ref">${p.open[0]}</span> ${p.open[1]}</span>${icon("right", "go")}</a>${sessions(p)}<p class="of-s">${sayPlan(p)}</p></div>`
      : p.nextRelease ? `<a href="${ask ? `#needs/${p.ask}` : `#project/${p.key}/roadmap`}" class="pj-w">${mark("waiting")}<span><b>All done.</b> ${!p.ask ? "Waits for your close" : ask ? `Waits for your approval, ${p.ask}` : "You approved it"}</span>${icon("right", "go")}</a>` : `<p class="pj-0">No feature open</p>`}
    ${p.next ? `<a href="${p.nextRelease ? `#project/${p.key}/roadmap` : `#feature/${p.key}/${p.next[0]}`}" class="pj-n"><span class="muted">Next</span><span><span class="ref">${p.next[0]}</span> ${p.next[1]}</span></a>` : ""}`; };
const project = (p) => `<article class="card pj" id="pj-${p.key}"><div class="pj-h"><h3><a href="#project/${p.key}/progress">${p.name}${icon("right", "go")}</a></h3><a class="pj-r" href="#project/${p.key}/roadmap"><b>${p.rel ?? "Roadmap"}</b> <span>${p.relName}</span></a>
      ${p.open && p.ask && !S.answered.has(p.ask) ? `<a class="pj-ask" href="#needs/${p.ask}">${badge("waiting", "Waits on you")}</a>` : ""}</div>${progress(p)}</article>`;
const projects = () => section("Projects", S.view === "loading" ? `<div class="pjs">${bone(300)}${bone(300)}</div>` : S.view === "error" ? failed("The projects") : S.view === "empty" ? empty("No project’s board yet", "A project shows here once its board is on BobNet.", { ic: "stack" }) : `<div class="pjs">${PROJECTS.map(project).join("")}</div>`, { cls: "o-proj", id: "projects" });

// ---------- Done in the last 24 hours: what the Overview takes over from Status ----------
const done = () => (S.view === "loading" ? section("Done in the last 24 hours", bones(2), { cls: "o-done" }) : S.view === "error" ? "" : section("Done in the last 24 hours", S.view === "empty" ? empty("Nothing done in the last 24 hours", "Features and releases show here as they are done.", { ic: "clock" })
  : card(`<ul class="rows">${DONE.map((d) => `<li><a class="row" href="${d.feature ? `#project/${d.project}/roadmap` : `#feature/${d.project}/${d.ref}`}">${mark("done")}<span><span class="r-t dn"><span class="ref">${d.ref}</span> ${d.text}</span><span class="r-m">${P(d.project).name}${d.feature ? " release" : ""} · ${d.at}</span></span><span class="age">${d.age}</span></a></li>`).join("")}</ul>`), { cls: "o-done" }));

export const overview = () => page(`<div class="band o-band"><div class="wrap"><h1 class="vh">Overview</h1>${week()}</div></div>`, `${needs()}${problems()}${agents()}${projects()}${done()}`, "o");
