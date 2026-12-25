// BOB-359's prototype: Overview, an agent's detail (its page, or its row open in place), Efficiency. Sample data; every other screen is a stand-in.
import { AGENTS, ASKS, HELD, HELD_FEATURES, HELIX, NOW, PROBLEMS, PROJECTS, RUNS, UNKNOWNS, UNNAMED, WEEK } from "./data.js";

const $ = (s, r = document) => r.querySelector(s);
const P = (k) => PROJECTS.find((p) => p.key === k);
const A = (id) => [...AGENTS, ...UNKNOWNS].find((a) => a.id === id);
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const AMBER = 150, RED = 200, FULL = 240, OVER = 2, ENOUGH = 5;

// ---------- The prototype's own switches (kept per device) ----------
const sw = { agent: "page", problems: "on", week: "hot", helix: "now", agents: "known" };
try { Object.assign(sw, JSON.parse(localStorage.getItem("bob359") ?? "{}")); } catch { /* private mode: the defaults */ }
const SWITCHES = [["helix", "Helix", [["now", "Build C"], ["ahead", "Build B"], ["final", "Final plan"], ["none", "No plan"], ["long", "Long"], ["idle", "None open"]]], ["agent", "An agent opens", [["page", "As a page"], ["row", "In place"]]], ["problems", "Problems", [["on", "Some"], ["held", "Held"], ["off", "None"]]], ["agents", "Agents", [["known", "Known"], ["unknown", "Not known"]]], ["week", "The week", [["hot", "Hot"], ["fine", "On pace"], ["early", "First 12 h"], ["used", "Used up"], ["none", "No reading"]]]];
if (!HELIX[sw.helix]) sw.helix = "now";
const setHelix = () => Object.assign(P("helix"), HELIX[sw.helix]);
let more = false;
function drawSwitches() {
  $("#proto").innerHTML = `<div class="pt-tag"><b>Prototype</b> sample data</div>
    ${SWITCHES.map(([k, label, opts], i) => `<div class="pt-set${k === "agent" ? "" : " pt-more"}" data-set="${k}" role="group" aria-label="${label}"><span>${label}</span>${opts.map(([v, t]) => `<button type="button" data-k="${k}" data-v="${v}" aria-pressed="${sw[k] === v}">${t}</button>`).join("")}</div>`).join("")}
    <p class="pt-note pt-more">In the sample: Q-3 has waited 26 days and holds nothing, so the Overview only counts it.</p>
    <button type="button" class="pt-open" aria-expanded="${more}">${more ? "Less" : "More"}</button>`;
  $("#proto").classList.toggle("open", more);
}
$("#proto").addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b) return;
  if (b.classList.contains("pt-open")) { more = !more; drawSwitches(); return $(".pt-open").focus(); }
  const { k, v } = b.dataset;
  sw[k] = v;
  try { localStorage.setItem("bob359", JSON.stringify(sw)); } catch { /* not kept */ }
  setHelix(); drawSwitches(); $(`#proto [data-k="${k}"][data-v="${v}"]`).focus();
  // The same agent, the other way.
  const [view, id] = route();
  if (k === "agent" && v === "row" && view === "agent") return location.replace(`#overview/${id}`);
  if (k === "agent" && v === "page" && view === "overview" && id) return location.replace(`#agent/${id}`);
  draw();
});

// ---------- Small drawings ----------
const flagSvg = (on) => `<svg class="rt-flag${on ? " on" : ""}" viewBox="0 0 14 28" width="14" height="28" aria-hidden="true"><path class="pole" d="M2 3v23"/><path class="cloth" d="M2 4h10l-3 4 3 4H2z"/></svg>`;
const nth = (n) => `${n}${n % 100 > 10 && n % 100 < 14 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;
/** 100% only when every feature is done. */
const share = (p) => (p.done === p.total ? 100 : Math.min(99, Math.round((p.done / p.total) * 100)));
/** The release: its figures over its picture, a block of the same width for every feature, so what's filled is the percentage. */
function track(p) {
  const s = [];
  for (let i = 0; i < p.total; i++) s.push(`<i class="${i < p.done ? "done" : i === p.done && p.open ? "open" : ""}"></i>`);
  return `<div class="rl"><p class="rl-n"><span><b>${p.done}</b> of <b>${p.total}</b> <span class="u">features done</span></span><b class="rl-p">${share(p)}%</b></p>
    <div class="rt${p.total > 40 ? " many" : ""}" aria-hidden="true">${s.join("")}${flagSvg(p.done === p.total)}</div></div>`;
}
const MARK = {
  done: `<svg viewBox="0 0 24 24"><path d="M7 12.5l3.4 3.4L17 9"/></svg>`,
  now: `<svg viewBox="0 0 24 24"><path d="M9.5 7.2v9.6l7.6-4.8z"/></svg>`, plan: "",
  grow: `<svg viewBox="0 0 24 24"><path d="M12 7.5v9M7.5 12h9"/></svg>`, final: "",
};
const named = ([k, l]) => `${cap(k)}${l ? ` ${l}` : ""}`;
/** The open feature's sessions as a line with a stop for each. After the last planned one the line goes on, dotted, to a plus
 *  (more may be added) or stops at a bar (final). With no plan recorded it ends at the session going on. */
function sessions(p) {
  const at = (i) => (i < p.at ? "done" : i === p.at ? "now" : "plan"), list = p.plan ? p.sessions : p.sessions.slice(0, p.at + 1);
  const stops = list.map(([k, l], i) => ({ st: at(i), k, l })); if (p.plan) stops.push({ st: p.plan });
  const say = { done: "done", now: "going on now", plan: "planned" };
  return `<ol class="ss">${stops.map((s, i) => { const nx = stops[i + 1]?.st ?? "", l = i ? s.st : "";
    return `<li data-st="${s.st}"${s.k ? ` data-k="${s.k}"` : ""} data-l="${l}" data-r="${nx}"><span class="ss-m" aria-hidden="true">${MARK[s.st]}</span>${s.k ? `<span class="ss-n">${cap(s.k)}${s.l ? ` <span>${s.l}</span>` : ""}</span><span class="vh">, ${say[s.st]}</span>`
      : `<span class="ss-n" aria-hidden="true">${s.st === "grow" ? "maybe <span>more</span>" : "final"}</span><span class="vh">${s.st === "grow" ? "More may be added" : "The plan is final"}</span>`}</li>`; }).join("")}</ol>`;
}
function sayPlan(p) {
  const now = `<b>Now ${named(p.sessions[p.at]).replace(/^./, (c) => c.toLowerCase())}</b>`, left = p.sessions.length - 1 - p.at;
  if (!p.plan) return `${now}. <span class="np">No plan recorded.</span>`;
  return `${now}, ${left ? `then ${left} more planned` : p.plan === "final" ? "the last one" : "last planned"}. ${p.plan === "final" ? "The plan is final." : "More may be added."}`;
}
const tone = (k) => (k >= RED ? "bad" : k >= AMBER ? "warn" : "ok");
const pct = (k, of = FULL) => `${Math.min(100, (k / of) * 100).toFixed(1)}%`;
/** Context now: the lighter part is where it started; the ticks are 150k and 200k. */
function ctxMeter(a) {
  const now = a.ctx.at(-1)[1], start = a.ctx[0][1];
  return `<span class="cm" data-tone="${tone(now)}"><span class="cm-n"><b>${now}k</b></span><span class="cm-b" aria-hidden="true"><i class="now" style="width:${pct(now)}"></i><i class="start" style="width:${pct(start)}"></i><u style="left:${pct(AMBER)}"></u><u class="r" style="left:${pct(RED)}"></u></span></span>`;
}
const over = (a) => (a.usual ? a.tokens / a.usual : 0);
/** Flagged only against a usual that rests on enough sessions. */
const heavy = (a) => a.n >= ENOUGH && over(a) >= OVER;
function flags(a) {
  const k = a.ctx.at(-1)[1], f = [];
  if (k >= AMBER) f.push([tone(k), "◆", `context over ${k >= RED ? RED : AMBER}k`]);
  if (a.fast) f.push(["warn", "↗", `growing fast, ${a.fast}`]);
  if (heavy(a)) f.push(["warn", "×", `${over(a).toFixed(1)} times the usual tokens`]);
  return f.map(([t, i, s]) => `<span class="fl" data-tone="${t}"><i aria-hidden="true">${i}</i>${s}</span>`).join("");
}
const stalled = (a) => a.id === "rosa" && sw.problems === "on";
const STATE = { working: ["ok", "working"], waiting: ["warn", "waits on you"], run: ["run", "waits for the run slot"], idle: ["idle", "idle, waits for a message"] };
const stateOf = (a) => (stalled(a) ? ["bad", "stalled, no turn for 42 min"] : STATE[a.state]);

// ---------- Overview ----------
function week() {
  const w = WEEK[sw.week], judged = !!w.tone, base = judged ? Math.min(w.used, w.gone) : w.used;
  if (w.used === undefined) return `<a class="wk none" href="#usage"><span class="wk-say"><span class="wk-t">This week</span><b>${w.say}</b><span class="wk-more">${w.more}</span></span></a>`;
  return `<a class="wk" href="#usage" data-tone="${w.tone}">
    <span class="wk-say"><span class="wk-t">This week</span><b>${w.say}</b><span class="wk-more">${w.more}</span></span>
    <span class="wk-d"><span class="wk-bar" aria-hidden="true"><i style="width:${base}%"></i>${judged && w.used > w.gone ? `<i class="ahead" style="left:${w.gone}%;width:${w.used - w.gone}%"></i>` : ""}<u style="left:${w.gone}%"></u></span>
      <span class="wk-l"><span><b>${w.used}%</b> used</span><span class="wk-g"><i aria-hidden="true"></i><b>${w.gone}%</b> of the week gone</span></span></span>
    <span class="wk-age">read ${w.age} ago</span></a>`;
}
const KIND = { permission: "Permission", question: "Question", action: "Action" };
const askRow = (q) => `<li><a class="nd" href="#ask/${q.ref}" data-tier="${q.tier}"><span class="nd-t">${q.text}</span><span class="nd-age">${q.age}</span>
  <span class="nd-m">${q.tier === "hold" ? `<span class="nd-h">Holds ${q.holds}</span>` : q.tier === "urgent" ? `<span class="nd-u">Urgent</span><span>holds ${q.holds}</span>` : ""}<span>${KIND[q.kind]} · ${P(q.project).name}</span></span></a></li>`;
function needs() {
  const top = [...ASKS.filter((q) => q.tier === "hold"), ...ASKS.filter((q) => q.tier === "urgent")], rest = ASKS.length - top.length;
  return `<section class="o-needs"><h2>Needs you</h2><div class="box"><ul class="o-rows">${top.map(askRow).join("")}</ul>
    <a class="foot" href="#needs"><span><b>${rest}</b> more can wait</span><span aria-hidden="true">→</span></a></div></section>`;
}
const problems = () => (sw.problems === "off" ? "" : `<section class="o-prob"><h2>Problems</h2><ul class="pb">${(sw.problems === "held" ? HELD : PROBLEMS).map((p) => `<li><a href="${p.what.startsWith("Agent") || p.what.startsWith("Land") ? agentHref(p.href.split("/")[1]) : p.href}"><b>${p.what}</b><span class="pb-a">${p.age}</span><span class="pb-t">${p.text}</span><span class="pb-w">${p.where}</span></a></li>`).join("")}</ul></section>`);
const agentHref = (id) => (sw.agent === "page" ? `#agent/${id}` : `#overview/${id}`);
const running = () => (sw.agents === "unknown" ? UNKNOWNS : AGENTS);
function agents(openId) {
  return `<section class="o-agents"><h2>Agents running <span class="count">${running().length}</span><a class="h-link" href="#efficiency">Efficiency →</a></h2><div class="box"><ul class="o-rows">${running().map((a) => {
    const [t, say] = stateOf(a), open = sw.agent === "row" && openId === a.id, f = flags(a);
    return `<li class="${open ? "is-open" : ""}" id="row-${a.id}"><a class="ag" data-fk="ag-${a.id}" href="${open ? "#overview" : agentHref(a.id)}"${sw.agent === "row" ? ` role="button" aria-expanded="${open}"` : ""}>
      <i class="sd" data-tone="${t}" aria-hidden="true"></i><span class="ag-n"><b>${a.name}</b> <span>${P(a.project).name} · ${a.step}</span></span>${ctxMeter(a)}
      <span class="ag-s" data-tone="${t}">${say}</span>${f ? `<span class="ag-f">${f}</span>` : ""}<span class="ag-c${sw.agent === "row" ? (open ? " up" : " down") : ""}" aria-hidden="true">›</span></a>
      ${open ? `<div class="ag-in">${detail(a)}</div>` : ""}</li>`;
  }).join("")}</ul><p class="key-l"><span class="kx" aria-hidden="true"><i></i><i></i></span>context: where it started, and now. The ticks are 150k and 200k.</p></div></section>`;
}
function project(p) {
  return `<article class="pj" id="pj-${p.key}"><div class="pj-h"><h3><a href="#project/${p.key}">${p.name}</a></h3><a class="pj-r" href="#roadmap/${p.key}"><b>${p.rel}</b> <span>${p.relName}</span></a>
      ${p.open && p.ask ? `<a class="pj-ask" href="#ask/${p.ask}">Waits on you</a>` : ""}</div>
    ${track(p)}
    ${p.open ? `<div class="of${p.ask ? " held" : ""}" style="--at:${((p.done + 0.5) / p.total).toFixed(4)}"><a class="of-t" href="#feature/${p.open[0]}"><span class="of-n">${nth(p.done + 1)}</span><span class="of-x"><b>${p.open[0]}</b> ${p.open[1]}</span></a>
      ${sessions(p)}<p class="of-s">${sayPlan(p)}</p></div>`
      : p.nextRelease ? `<a href="#ask/${p.ask}" class="pj-w"><b>All done.</b> Waits for your approval, ${p.ask}</a>` : `<p class="pj-0">No feature open</p>`}
    <a href="${p.nextRelease ? `#roadmap/${p.key}` : `#feature/${p.next[0]}`}" class="pj-n"><span class="pj-k">Next</span><span class="pj-x"><b>${p.next[0]}</b> ${p.next[1]}</span></a>
    </article>`;
}
const overview = (id) => `<div class="o"><h1 class="vh">Overview</h1>${week()}${needs()}${problems()}${agents(id)}<section class="o-proj"><h2>Projects <span class="pt-names">sample names</span></h2><div class="pjs">${PROJECTS.map(project).join("")}</div></section></div>`;

// ---------- An agent, the same content on its page and in its row ----------
const m = (x) => `${x.toFixed(1)}M`;
const ago = (min) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60} min`);
/** Tokens against the usual. With no usual there is nothing to draw against; under 5 sessions it is shown with its count, and nothing is judged. */
function spent(a) {
  const r = over(a), hot = heavy(a), few = a.n > 0 && a.n < ENOUGH, scale = Math.max(a.tokens, (a.usual ?? 0) * 2) * 1.12;
  const say = !a.kind ? "no usual outside a session" : !a.n ? "no usual to compare with yet" : few ? "too few sessions to compare with" : hot ? `${r.toFixed(1)} times the usual` : r > 1.15 ? "a little over the usual" : r < 0.85 ? "under the usual so far" : "about the usual";
  const note = !a.kind ? "" : !a.n ? `No ${a.kind} session by a ${a.role} has closed in ${P(a.project).name} in the last 30 days.` : few ? `Usual: ${a.n === 1 ? `the only ${a.kind} session` : `the middle of only ${a.n} ${a.kind} sessions`} by a ${a.role}. It takes ${ENOUGH} to compare.` : `Usual: the middle of the last ${a.n} ${a.kind} sessions by a ${a.role}.`;
  return `<section class="dt-t"><h3>${a.kind ? "Tokens this session" : "Tokens this run"}</h3><div class="dt-f"><span data-tone="${hot ? "warn" : ""}"><b>${m(a.tokens)}</b> ${say}</span></div>
      ${a.n ? `<div class="tk" aria-hidden="true"><i data-hot="${hot}" style="width:${pct(a.tokens, scale)}"></i><u style="left:${pct(a.usual, scale)}"><span>usual ${m(a.usual)}</span></u>${few ? "" : `<u class="two" style="left:${pct(a.usual * 2, scale)}"><span>twice</span></u>`}</div>` : ""}
      ${note ? `<p class="dt-n">${note}</p>` : ""}</section>`;
}
function detail(a) {
  const now = a.ctx.at(-1)[1], start = a.ctx[0][1], q = a.ask && ASKS.find((x) => x.ref === a.ask);
  return `<div class="dt">
    ${q ? `<a class="dt-ask" href="#ask/${q.ref}"><span><b>Waits on you</b> for ${q.age}</span><span>${q.text}</span><span class="go">Answer →</span></a>` : ""}
    <section class="dt-c"><h3>Context</h3><div class="dt-f"><span><b>${start}k</b>at the start</span><span class="arr" aria-hidden="true">→</span><span data-tone="${tone(now)}"><b>${now}k</b>now</span><span class="dt-g">+${now - start}k in ${ago(a.ctx[0][0])}${a.fast ? `, <em>${a.fast.replace("+", "").replace(" in ", " of it in the last ")}</em>` : a.young ? ", too early to say if it grows fast" : ""}</span></div>
      <div class="lc" data-agent="${a.id}"></div></section>
    ${spent(a)}
    <section class="dt-i"><h3>What it’s doing</h3><dl>
      <div><dt>Task</dt><dd>${a.feature ? `<a href="#feature/${a.feature}">${a.feature}</a> ${a.step}: ` : ""}${a.task}</dd></div>
      <div><dt>Last checkpoint</dt><dd>${a.cp} <span class="muted">${a.cpAge} ago</span></dd></div>
      <div><dt>Model, effort</dt><dd>${a.model}, ${a.effort}</dd></div>
      <div><dt>Waiting request</dt><dd>${q ? `<a href="#ask/${q.ref}">${q.ref}</a>, ${q.age}` : "None"}</dd></div></dl>
      <a class="rc" href="#remote/${a.id}">Open in Remote Control ↗</a></section></div>`;
}
function agentPage(id) {
  const a = A(id); if (!a) return missing();
  const [t, say] = stateOf(a);
  return `<div class="pg"><a class="back" href="#overview">‹ Overview</a><div class="pg-h"><h2 class="big">${a.name}</h2><span class="o-st" data-tone="${t}"><i class="sd" data-tone="${t}" aria-hidden="true"></i>${say}</span>
    <p><a href="#project/${a.project}">${P(a.project).name}</a> · ${a.role} · on ${a.laptop}</p>${flags(a) ? `<div class="ag-f">${flags(a)}</div>` : ""}</div>${detail(a)}</div>`;
}
/** Context over the session. Drawn at the width it has, so its words keep their size. */
function lineChart(el) {
  const a = A(el.dataset.agent); el.innerHTML = ""; const W = Math.max(200, el.clientWidth), H = Math.max(190, el.clientHeight), L = 38, R = 14, T = 12, B = 24;
  const span = a.ctx[0][0], x = (min) => L + (1 - min / span) * (W - L - R), y = (k) => T + (1 - k / FULL) * (H - T - B);
  const pts = a.ctx.map(([mi, k]) => [x(mi), y(k)]), line = pts.map(([px, py], i) => `${i ? "L" : "M"}${px.toFixed(1)} ${py.toFixed(1)}`).join("");
  const clock = (min) => { const c = 11 * 60 + 4 - min; return `${Math.floor(c / 60)}:${String(Math.round(c % 60)).padStart(2, "0")}`; };
  const t = tone(a.ctx.at(-1)[1]), [ex, ey] = pts.at(-1), [sx, sy] = pts[0];
  el.innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" tabindex="0" aria-label="Context from ${a.ctx[0][1]}k at ${clock(span)} to ${a.ctx.at(-1)[1]}k at ${clock(0)}. Arrow keys read each point.">
    <rect class="z-r" x="${L}" y="${T}" width="${W - L - R}" height="${y(RED) - T}"/><rect class="z-a" x="${L}" y="${y(RED)}" width="${W - L - R}" height="${y(AMBER) - y(RED)}"/>
    ${[0, 50, 100, AMBER, RED].map((k) => `<line class="${k === AMBER ? "g-a" : k === RED ? "g-r" : "g"}" x1="${L}" x2="${W - R}" y1="${y(k)}" y2="${y(k)}"/><text class="ax" x="${L - 7}" y="${y(k) + 4}" text-anchor="end">${k ? `${k}k` : 0}</text>`).join("")}
    ${[span, span / 2, 0].map((mi, i) => `<text class="ax" x="${x(mi)}" y="${H - 5}" text-anchor="${["start", "middle", "end"][i]}">${i === 2 ? "now" : clock(Math.round(mi))}</text>`).join("")}
    <path class="ar" d="${line}L${ex} ${y(0)}L${sx} ${y(0)}Z"/><path class="ln" d="${line}"/>
    <circle class="s" cx="${sx}" cy="${sy}" r="4"/><circle class="e" data-tone="${t}" cx="${ex}" cy="${ey}" r="5"/>
    <g class="hv" hidden><line y1="${T}" y2="${y(0)}"/><circle r="4"/></g></svg><div class="tip" hidden></div>`;
  const g = $(".hv", el), tip = $(".tip", el); let i = pts.length - 1;
  const show = (n) => { i = Math.max(0, Math.min(pts.length - 1, n)); const [px, py] = pts[i];
    g.removeAttribute("hidden"); const l = $("line", g); l.setAttribute("x1", px); l.setAttribute("x2", px); $("circle", g).setAttribute("cx", px); $("circle", g).setAttribute("cy", py);
    tip.hidden = false; tip.innerHTML = `<b>${a.ctx[i][1]}k</b><span class="muted">${a.ctx[i][0] ? clock(a.ctx[i][0]) : "now"}</span>`; tip.style.left = `${Math.max(0, Math.min(W - 84, px - 42))}px`; tip.style.top = `${py > 78 ? py - 62 : py + 14}px`; };
  const hide = () => { g.setAttribute("hidden", ""); tip.hidden = true; };
  el.onpointermove = (e) => { const px = e.clientX - el.getBoundingClientRect().left; show(pts.reduce((b, p, n) => (Math.abs(p[0] - px) < Math.abs(pts[b][0] - px) ? n : b), 0)); };
  el.onpointerleave = hide;
  const svg = $("svg", el); svg.onfocus = () => svg.matches(":focus-visible") && show(i); svg.onblur = hide;
  svg.onkeydown = (e) => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); show(i + d); } };
}

// ---------- Efficiency ----------
const SPLITS = { role: ["Role", (r) => r.role], model: ["Model", (r) => r.model], effort: ["Effort", (r) => cap(r.effort)], all: ["All three", (r) => `${r.role}, ${r.model}, ${r.effort}`] };
const FEW = 10;
/** Findings in no row: each kind that has any, and what fixing them took. Nothing at all when there are none. */
function unnamed(avg) {
  const u = UNNAMED, n = u.blockers + u.majors + u.back, c = (x, s, p) => (x ? [`${x} ${x === 1 ? s : p}`] : []);
  const l = [...c(u.blockers, "blocker", "blockers"), ...c(u.majors, "major", "majors"), ...c(u.back, "task sent back", "tasks sent back")];
  return n ? `<p class="ef-un"><b>${n} more ${n === 1 ? "finding" : "findings"} with no builder named:</b> ${l.length > 1 ? `${l.slice(0, -1).join(", ")} and ${l.at(-1)}` : l[0]}. ${u.fixTokens ? `Fixing ${n === 1 ? "it" : "them"} took about ${m(u.fixTokens)}. ` : ""}${n === 1 ? "It is" : "They are"} in no row, nor in the ${Math.round(avg)}%.</p>` : "";
}
function efficiency(by = "role") {
  if (!SPLITS[by]) by = "role";
  const sum = (rows) => rows.reduce((t, r) => { for (const k of ["runs", "blockers", "majors", "back", "fixes", "fixTokens", "tokens"]) t[k] = (t[k] ?? 0) + r[k]; return t; }, {});
  const groups = Object.entries(Object.groupBy(RUNS, SPLITS[by][1])).map(([name, rows]) => ({ name, ...sum(rows) })).sort((a, b) => b.fixTokens / b.tokens - a.fixTokens / a.tokens);
  const all = sum(RUNS), share = (g) => (g.fixTokens / g.tokens) * 100, max = 32, avg = share(all), rate = (n, g) => ((n / g.runs) * 10).toFixed(1);
  const cell = (label, n, g) => `<td class="ef-c" data-label="${label}"><b>${rate(n, g)}</b><span>${n} in all</span></td>`;
  return `<div class="pg"><a class="back" href="#overview">‹ Overview</a><div class="pg-h"><h2 class="big">Efficiency</h2><p>How much work came back, by how the agent was set up. Last 30 days, every project.</p></div>
    <section class="ef-top"><div class="ef-big"><b><small>about</small> ${Math.round(avg)}%</b><span>of tokens went to fixing what a review sent back: about ${m(all.fixTokens)} of ${all.tokens}M, over ${all.runs} runs</span></div><div class="ef-bar" aria-hidden="true"><i style="width:${avg}%"></i></div></section>
    <div class="ef-s"><span>Split by</span><div class="seg" role="group" aria-label="Split by">${Object.entries(SPLITS).map(([k, [t]]) => `<a class="sg-a" href="#efficiency/${k}"${k === by ? ' aria-current="true"' : ""}>${t}</a>`).join("")}</div></div>
    <div class="box ef-w"><table class="ef"><thead><tr><th>${SPLITS[by][0] === "All three" ? "Role, model, effort" : SPLITS[by][0]}</th><th>Tokens spent on fixes, of all it used</th><th>Blockers</th><th>Majors</th><th>Tasks sent back</th><th>Fix sessions</th></tr></thead><tbody>
    ${groups.map((g) => `<tr class="${g.runs < FEW ? "few" : ""}${share(g) > avg ? " above" : ""}"><th scope="row"><b>${g.name}</b><span>${g.runs} runs${g.runs < FEW ? ", too few" : ""}</span></th>
      <td class="ef-b"><span class="ef-n"><b>${Math.round(share(g))}%</b> <span>about ${m(g.fixTokens)} of ${g.tokens}M went to fixes</span></span><span class="ef-m" aria-hidden="true"><i style="width:${(share(g) / max) * 100}%"></i><u style="left:${(avg / max) * 100}%"></u></span></td>
      ${cell("Blockers", g.blockers, g)}${cell("Majors", g.majors, g)}${cell("Sent back", g.back, g)}${cell("Fix sessions", g.fixes, g)}</tr>`).join("")}</tbody></table>
    ${unnamed(avg)}</div>
    <div class="ef-notes"><p>“About”, because a run’s tokens are split evenly over the tasks it took on.</p><p>Blockers, majors, tasks sent back and fix sessions are per 10 runs, with the count under each. The tick is the average of all runs; amber is above it.</p>
      <p><b>These go together; it isn’t shown that one causes the other.</b> Harder features may be given to one set-up more than another.</p></div></div>`;
}

// ---------- Stand-ins: screens BobNet already has, only so that every tap lands somewhere ----------
const stand = (title, sub, body, back = ["#overview", "Overview"]) => `<div class="pg"><a class="back" href="${back[0]}">‹ ${back[1]}</a><div class="pg-h"><h2 class="big">${title}</h2>${sub ? `<p>${sub}</p>` : ""}</div>${body}<p class="stand">Stand-in. BobNet already has this screen, and this prototype doesn’t change it.</p></div>`;
const missing = () => stand("Nothing here", "This address isn’t in the sample.", "");
const rowLinks = (rows) => `<div class="box"><ul class="o-rows">${rows.map(([href, t, s]) => `<li><a class="sl" href="${href}"><b>${t}</b><span>${s}</span></a></li>`).join("")}</ul></div>`;
function projectPage(k) { const p = P(k); if (!p) return missing();
  return stand(p.name, `${p.rel} ${p.relName}`, `<div class="pj solo">${track(p)}</div>${rowLinks([[`#roadmap/${k}`, "Roadmap", "Its releases in order"], ...(p.open ? [[`#feature/${p.open[0]}`, p.open[0], p.open[1]]] : []), ...p.who.map((id) => [`#agent/${id}`, A(id).name, A(id).step]), ...ASKS.filter((q) => q.project === k).map((q) => [`#ask/${q.ref}`, q.ref, q.text])])}`); }
const roadmap = (k) => { const ps = k ? PROJECTS.filter((p) => p.key === k) : PROJECTS; return ps.length ? stand("Roadmap", k ? ps[0].name : "Every project", ps.map((p) => `<div class="pj solo"><h3><a href="#project/${p.key}">${p.name}</a> <span class="muted">${p.rel} ${p.relName}</span></h3>${track(p)}</div>`).join("")) : missing(); };
function feature(ref) {
  const p = PROJECTS.find((x) => x.open?.[0] === ref || x.next[0] === ref); 
  if (!p) return HELD_FEATURES[ref] ? stand(HELD_FEATURES[ref][0], `${ref}. ${HELD_FEATURES[ref][1]}`, "") : missing();
  const open = p.open?.[0] === ref;
  return stand((open ? p.open : p.next)[1], `${ref}, in <a href="#project/${p.key}">${p.name}</a> ${p.rel}. ${open ? `Now ${named(p.sessions[p.at]).toLowerCase()}.` : "Next up."}`, open ? rowLinks([...p.who.map((id) => [`#agent/${id}`, A(id).name, A(id).step]), ...(p.ask ? [[`#ask/${p.ask}`, p.ask, "Waits on you"]] : [])]) : "");
}
function ask(ref) { const q = ASKS.find((x) => x.ref === ref); if (!q) return missing();
  return stand(q.text, `${KIND[q.kind]} ${q.ref} from ${q.from}, <a href="#project/${q.project}">${P(q.project).name}</a>, ${q.age} ago. Holds ${q.holds}.`, `<div class="actions">${q.act.map((t, i) => `<button type="button" data-act class="${i ? "" : "primary"}">${t}</button>`).join("")}</div><p class="acted" role="status"></p>`); }
const needsPage = () => stand("Needs you", "", [["hold", "Holds work"], ["urgent", "Urgent"], ["rest", "Can wait"]].map(([t, h]) => `<section><h2>${h}</h2><div class="box"><ul class="o-rows">${ASKS.filter((q) => q.tier === t).map(askRow).join("")}</ul></div></section>`).join(""));
const VIEWS = {
  overview, agent: agentPage, efficiency, project: projectPage, roadmap, feature, ask, needs: needsPage,
  projects: () => stand("Projects", "", rowLinks(PROJECTS.map((p) => [`#project/${p.key}`, p.name, `${p.rel} ${p.relName}`]))),
  usage: () => stand("Usage", "", rowLinks([["#efficiency", "Efficiency", "How much work came back, by set-up"]])),
  features: () => stand("Features", "", rowLinks(PROJECTS.filter((p) => p.open).map((p) => [`#feature/${p.open[0]}`, p.open[0], p.open[1]]))),
  laptops: () => stand("Laptops", "", rowLinks([["#overview", "mbp-1", "reporting"], ["#overview", "ubu1", "reporting"], ["#overview", "mini-1", sw.problems === "on" ? "no report for 38 min" : "reporting"]])),
  status: () => stand("Status", "What happened since you last looked.", ""), triage: () => stand("Triage", "", ""),
  remote: (id) => (A(id) ? stand(`Remote Control: ${A(id).name}`, "In BobNet this opens the agent’s session in Claude.", "", [`#agent/${id}`, A(id).name]) : missing()),
};

// ---------- Routing: every screen and the open row are addresses, so Back works ----------
const route = () => { const [v, id] = decodeURIComponent(location.hash.slice(1)).split("/"); return [VIEWS[v] ? v : "overview", id]; };
const scrolls = new Map(); let shown = null;
history.scrollRestoration = "manual";
addEventListener("scroll", () => shown && scrolls.set(shown, scrollY), { passive: true });
function draw(moved = false) {
  const [v, id] = route(), fk = document.activeElement?.dataset?.fk, key = v === "efficiency" ? v : `${v}/${v === "overview" ? "" : id ?? ""}`, same = key === shown;
  if (v === "overview" && id && sw.agent === "page") return location.replace(`#agent/${id}`);
  $("#view").innerHTML = VIEWS[v](id);
  for (const el of document.querySelectorAll(".lc")) lineChart(el);
  for (const a of document.querySelectorAll("#tabs a")) a.getAttribute("href") === `#${["agent", "efficiency"].includes(v) ? "overview" : v}` ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current");
  $("#needs-n").textContent = ASKS.length;
  if (moved && !same) { const back = scrolls.get(key); shown = key; scrollTo(0, clicked ? 0 : back ?? 0); if (clicked) $("#view").focus({ preventScroll: true }); }
  shown = key; clicked = false;
  if (fk) $(`[data-fk="${fk}"]`)?.focus({ preventScroll: true });
  if (v === "overview" && id) $(`#row-${id}`)?.scrollIntoView({ block: "nearest" });
}
// A tap starts a screen at its top; Back returns to where it was.
let clicked = false;
document.addEventListener("click", (e) => { if (e.target.closest("a[href^='#']")) { clicked = true; scrolls.set(shown, scrollY); } if (e.target.matches("[data-act]")) $(".acted").textContent = `“${e.target.textContent}” would be sent. Nothing is, in a prototype.`; });
document.addEventListener("keydown", (e) => { if (e.key === " " && e.target.matches("a[role=button]")) { e.preventDefault(); e.target.click(); } });
addEventListener("hashchange", () => draw(true));
let w = innerWidth; addEventListener("resize", () => { if (innerWidth !== w) { w = innerWidth; for (const el of document.querySelectorAll(".lc")) lineChart(el); } });
setHelix(); drawSwitches(); draw(true);
// The bare link opens on Helix's row; it only moves the page where the row isn't on the first screen (a phone).
if (!location.hash) { const top = $("header").offsetHeight, row = $("#pj-helix").getBoundingClientRect(); if (row.bottom > innerHeight - $("#proto").offsetHeight - 10) scrollTo(0, row.top + scrollY - top - 44); }
document.documentElement.dataset.now = NOW;
