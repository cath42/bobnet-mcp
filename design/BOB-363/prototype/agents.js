// Agents: the list, one agent's page, Efficiency (BOB-359's content, BOB-363's look).
import { ASKS, OTHERS, PROJECTS, RUNS } from "./data.js";
import { $, band, bone, bones, cap, card, empty, failed, icon, link, mark, meter, M, page, plural, section, seg, state } from "./ui.js";
import { A, AMBER, FULL, OVER, P, RED, agentRow, agentsOn, ctxKey, flags, over, pct, stateOf, stepOf, tone } from "./overview.js";
import { S } from "./state.js";

const EFF = () => { const s = (k) => RUNS.reduce((n, r) => n + r[k], 0); return Math.round((s("fixTokens") / s("tokens")) * 100); };
export function agents() {
  const mine = (k) => S.project === "all" || k === S.project, on = agentsOn().filter((a) => mine(a.project)), rest = OTHERS.filter((o) => mine(o.project)), known = S.view === "full" || S.view === "empty";
  const keys = PROJECTS.filter((p) => [...agentsOn(), ...OTHERS].some((a) => a.project === p.key));
  const eff = known && S.view !== "empty" ? `<a class="eff" href="#efficiency"><b>${EFF()}%</b><span><span class="eff-t">Efficiency</span>of tokens went to fixes, 30 days</span>${icon("right", "go")}</a>` : `<a class="eff" href="#efficiency"><span><span class="eff-t">Efficiency</span>How much work came back</span>${icon("right", "go")}</a>`;
  const queued = on.filter((a) => a.state === "queued").length;
  const top = band({ title: "Agents", sub: S.view === "loading" ? "Reading…" : S.view === "error" ? "Not known right now." : `${on.length ? `${plural(on.length, "agent")} running` : "None running"}${queued ? `, ${queued} waiting for the run slot` : ""}. Tap one for its context, tokens and task.`, aside: eff });
  const lap = `<a class="lap-l" href="#laptops">${icon("laptop")}<span><b>Laptops and rules</b><span>Where agents run, and what each may write</span></span>${icon("right", "go")}</a>`;
  if (S.view === "loading") return page(top, `<div>${bones(6)}</div>`);
  if (S.view === "error") return page(top, `${failed("The agents", "No laptop’s report has come.")}${lap}`);
  if (S.view === "empty") return page(top, `${empty("No agent yet", "An agent shows here once a laptop with a supervisor reports.", { ic: "agents" })}${lap}`);
  return page(top, `<div class="filters">${seg("project", "Project", [["all", "All"], ...keys.map((p) => [p.key, p.name])], S.project)}</div>
    ${section("Running", on.length ? card(`<div class="ag-hd" aria-hidden="true"><span>Agent</span><span>Tokens this session</span><span>Context</span></div><ul class="rows wide-ag">${on.map((a) => agentRow(a, true)).join("")}</ul>${ctxKey}`) : empty(`No agent is running on ${P(S.project)?.name ?? "any project"}`, "One shows here as soon as it starts.", { ic: "off" }), { n: on.length || "" })}
    ${rest.length ? section("Not running", card(`<ul class="rows two">${rest.map((o) => `<li><div class="row">${mark(o.s)}<span><span class="r-t">${o.name} <span class="ag-on">${o.project ? `${P(o.project).name} · ` : ""}${o.role}</span></span><span class="r-m"><span>${o.say}</span><span>${o.last}</span></span></span><span class="age">${o.laptop}</span></div></li>`).join("")}</ul>`), { n: rest.length }) : ""}${lap}`);
}

// ---------- An agent ----------
const ago = (min) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60} min`);
export function agent(id) {
  const a = A(id); if (!a) return null;
  const up = ["#agents", "Agents"], st = stateOf(a), sub = `<a href="#project/${a.project}/progress">${P(a.project).name}</a> · ${a.role} · on <a href="#laptops">${a.laptop}</a>`;
  if (S.view === "loading") return page(band({ title: a.name, sub: "Reading…", up }), `<div class="dt">${bone(380)}<div class="dt-s">${bone(170)}${bone(260)}</div></div>`);
  if (S.view === "error") return page(band({ title: a.name, up }), failed(`${a.name}’s session`, `${a.laptop} hasn’t reported it.`));
  if (S.view === "empty") return page(band({ title: a.name, sub, up, aside: `<span class="ob-st">${mark("off")}${state("off")}</span>` }), empty(`${a.name} isn’t running`, `Its context and tokens show here during a session. Its last one ended 2 h ago: ${stepOf(a)} on ${a.feature}.`, { ic: "off", act: `<p><a class="lk" href="#feature/${a.project}/${a.feature}">Open ${a.feature}</a></p>` }));
  const now = a.ctx.at(-1)[1], start = a.ctx[0][1], q = a.ask && !S.answered.has(a.ask) && ASKS.find((x) => x.ref === a.ask), r = over(a), scale = Math.max(a.tokens, a.usual * 2) * 1.12, hot = r >= OVER, t = tone(now);
  return page(band({ title: a.name, sub, up, aside: `<span class="ob-st">${mark(st[0])}${state(...st)}</span>`, more: flags(a) ? `<div class="ob-f">${flags(a)}</div>` : "" }), `<div class="dt">
    ${q ? `<a class="dt-ask" href="#needs/${q.ref}">${mark("waiting", "l")}<span><b>Waits on you</b> for ${q.age}<span class="dt-q">${q.text}</span></span><span class="btn primary">Answer</span></a>` : ""}
    <section class="card pad dt-c"><h3>Context</h3><div class="dt-f"><span class="fig"><b>${start}k</b>at the start</span>${icon("arrow")}<span class="fig" data-t="${t}"><b>${now}k</b>now</span><span class="dt-g">+${now - start}k in ${ago(a.ctx[0][0])}${a.fast ? `, <em>${a.fast.replace("+", "").replace(" in ", " of it in the last ")}</em>` : ""}</span></div><div class="lc" data-agent="${a.id}"></div></section>
    <div class="dt-s"><section class="card pad"><h3>Tokens this session</h3><div class="dt-f"><span class="fig" data-t="${hot ? "you" : "brand"}"><b>${M(a.tokens)}</b>${hot ? `${r.toFixed(1)} times the usual` : r > 1.15 ? "a little over the usual" : r < 0.85 ? "under the usual so far" : "about the usual"}</span></div>
      <div class="tk">${meter([[pct(a.tokens, scale), hot ? "you" : "brand"]], [[pct(a.usual, scale), ""], [pct(a.usual * 2, scale), "you"]], "tall")}<span style="left:${pct(a.usual, scale)}%">usual ${M(a.usual)}</span><span style="left:${pct(a.usual * 2, scale)}%">twice</span></div>
      <p class="note">Usual: the middle of the last ${a.n} ${a.kind} sessions by a ${a.role}.</p></section>
    <section class="card pad"><h3>What it’s doing</h3><dl class="facts">
      <div><dt>Task</dt><dd><a class="ref" href="#feature/${a.project}/${a.feature}">${a.feature}</a> ${stepOf(a)}: ${a.task}</dd></div>
      <div><dt>Last checkpoint</dt><dd>${a.cp} <span class="muted">${a.cpAge} ago</span></dd></div>
      <div><dt>Model, effort</dt><dd>${a.model}, ${a.effort}</dd></div>
      <div><dt>Waiting request</dt><dd>${q ? `<a class="ref" href="#needs/${q.ref}">${q.ref}</a>, ${q.age}` : "None"}</dd></div></dl>
      ${link(`#remote/${a.id}`, "Open in Remote Control", { ic: "out", kind: "wide" })}</section></div></div>`);
}
/** Context over the session, drawn at the width it has, so its words keep their size. */
export function drawContext(el) {
  const a = A(el.dataset.agent); el.innerHTML = ""; const W = Math.max(200, el.clientWidth), H = Math.max(210, el.clientHeight), L = 42, R = 12, T = 10, B = 28, span = a.ctx[0][0], now = a.ctx.at(-1)[1];
  const x = (min) => L + (1 - min / span) * (W - L - R), y = (k) => T + (1 - k / FULL) * (H - T - B), pts = a.ctx.map(([mi, k]) => [x(mi), y(k)]), line = pts.map(([px, py], i) => `${i ? "L" : "M"}${px.toFixed(1)} ${py.toFixed(1)}`).join("");
  const clock = (min) => { const c = 11 * 60 + 4 - min; return `${Math.floor(c / 60)}:${String(Math.round(c % 60)).padStart(2, "0")}`; }, [ex, ey] = pts.at(-1), [sx, sy] = pts[0];
  el.innerHTML = `<svg width="${W}" height="${H}" role="img" tabindex="0" aria-label="Context from ${a.ctx[0][1]}k at ${clock(span)} to ${now}k now. Arrow keys read each point."><defs><linearGradient id="lg" x1="0" x2="0" y1="0" y2="1"><stop offset="0" class="g0"/><stop offset="1" class="g1"/></linearGradient></defs>
    <rect class="z-r" x="${L}" y="${T}" width="${W - L - R}" height="${y(RED) - T}"/><rect class="z-a" x="${L}" y="${y(RED)}" width="${W - L - R}" height="${y(AMBER) - y(RED)}"/>
    ${[0, 50, 100, AMBER, RED].map((k) => `<line class="${k === AMBER ? "g-a" : k === RED ? "g-r" : "g"}" x1="${L}" x2="${W - R}" y1="${y(k)}" y2="${y(k)}"/><text x="${L - 8}" y="${y(k) + 4}" text-anchor="end"${k === AMBER ? ' class="ta"' : k === RED ? ' class="tr"' : ""}>${k ? `${k}k` : 0}</text>`).join("")}
    ${[span, span / 2, 0].map((mi, i) => `<text x="${x(mi)}" y="${H - 7}" text-anchor="${["start", "middle", "end"][i]}">${i === 2 ? "now" : clock(Math.round(mi))}</text>`).join("")}
    <path class="ar" d="${line}L${ex} ${y(0)}L${sx} ${y(0)}Z"/><path class="ln" d="${line}"/><circle class="s" cx="${sx}" cy="${sy}" r="4.5"/><circle class="e" data-t="${tone(now)}" cx="${ex}" cy="${ey}" r="6"/>
    <g class="hv" hidden><line y1="${T}" y2="${y(0)}"/><circle r="5"/></g></svg><div class="tip" hidden></div>`;
  readable(el, pts, (i) => `<b>${a.ctx[i][1]}k</b><span>${a.ctx[i][0] ? clock(a.ctx[i][0]) : "now"}</span>`);
}
/** Points read by pointer, touch or arrow keys: a line, a dot and a tip. */
export function readable(el, pts, say) {
  const g = $(".hv", el), tip = $(".tip", el), svg = $("svg", el); let i = pts.length - 1;
  const show = (n) => { i = Math.max(0, Math.min(pts.length - 1, n)); const [px, py] = pts[i], l = $("line", g), c = $("circle", g); g.removeAttribute("hidden"); l.setAttribute("x1", px); l.setAttribute("x2", px); c.setAttribute("cx", px); c.setAttribute("cy", py);
    tip.hidden = false; tip.innerHTML = say(i); tip.style.left = `${Math.max(0, Math.min(el.clientWidth - tip.offsetWidth, px - tip.offsetWidth / 2))}px`; tip.style.top = `${py > 70 ? py - tip.offsetHeight - 12 : py + 14}px`; };
  const hide = () => { g.setAttribute("hidden", ""); tip.hidden = true; };
  el.onpointermove = (e) => { const px = e.clientX - el.getBoundingClientRect().left; show(pts.reduce((b, p, n) => (Math.abs(p[0] - px) < Math.abs(pts[b][0] - px) ? n : b), 0)); }; el.onpointerleave = hide;
  svg.onfocus = () => svg.matches(":focus-visible") && show(i); svg.onblur = hide; svg.onkeydown = (e) => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); show(i + d); } };
}

// ---------- Efficiency ----------
const SPLITS = { role: ["Role", (r) => r.role], model: ["Model", (r) => r.model], effort: ["Effort", (r) => cap(r.effort)], all: ["All three", (r) => `${r.role}, ${r.model}, ${r.effort}`] }, FEW = 10;
export function efficiency(by = "role") {
  if (!SPLITS[by]) by = "role";
  const up = ["#agents", "Agents"], sub = "How much work came back, by how the agent was set up. Last 30 days, every project.";
  if (S.view === "loading") return page(band({ title: "Efficiency", sub, up }), `${bone(120)}${bones(3, 130)}`);
  if (S.view === "error") return page(band({ title: "Efficiency", sub, up }), failed("The reviews"));
  if (S.view === "empty") return page(band({ title: "Efficiency", sub, up }), empty("No reviewed work in the last 30 days", "Figures show once a review session has closed.", { ic: "review" }));
  const sum = (rows) => rows.reduce((t, r) => { for (const k of ["runs", "blockers", "majors", "back", "fixes", "fixTokens", "tokens"]) t[k] = (t[k] ?? 0) + r[k]; return t; }, {}), all = sum(RUNS), sh = (g) => (g.fixTokens / g.tokens) * 100, max = 32, avg = sh(all);
  const groups = Object.entries(Object.groupBy(RUNS, SPLITS[by][1])).map(([name, rows]) => ({ name, ...sum(rows) })).sort((a, b) => sh(b) - sh(a));
  const cell = (label, n, g) => `<td class="ef-c" data-label="${label}"><b>${((n / g.runs) * 10).toFixed(1)}</b><span>${n} in all</span></td>`;
  return page(band({ title: "Efficiency", sub, up }), `<section class="card pad lift ef-top"><b>${Math.round(avg)}%</b><p>of tokens went to fixing what a review sent back: ${M(all.fixTokens)} of ${all.tokens}M, over ${all.runs} runs</p>${meter([[+avg.toFixed(1), "you"]], [], "tall")}</section>
    <div><div class="ef-s"><span id="split">Split by</span>${seg("split", "Split by", Object.entries(SPLITS).map(([k, [t]]) => [k, t]), by, { links: (k) => `#efficiency/${k}`, cls: "fill" })}</div>
    <div class="card"><table class="ef"><thead><tr><th>${by === "all" ? "Role, model, effort" : SPLITS[by][0]}</th><th>Tokens spent on fixes, of all it used</th><th>Blockers</th><th>Majors</th><th>Tasks sent back</th><th>Fix sessions</th></tr></thead><tbody>
    ${groups.map((g) => `<tr class="${g.runs < FEW ? "few" : ""}"><th scope="row"><b>${g.name}</b><span>${g.runs} runs${g.runs < FEW ? ", too few" : ""}</span></th><td class="ef-b"><span class="ef-n"><b>${Math.round(sh(g))}%</b> ${M(g.fixTokens)} of ${g.tokens}M went to fixes</span>${meter([[+((sh(g) / max) * 100).toFixed(1), sh(g) > avg ? "you" : "soft"]], [[+((avg / max) * 100).toFixed(1), ""]])}</td>
      ${cell("Blockers", g.blockers, g)}${cell("Majors", g.majors, g)}${cell("Sent back", g.back, g)}${cell("Fix sessions", g.fixes, g)}</tr>`).join("")}</tbody></table></div></div>
    <div class="ef-notes"><p>Blockers, majors, tasks sent back and fix sessions are per 10 runs, with the count under each. The tick is the average of all runs; amber is above it.</p><p><b>These go together; it isn’t shown that one causes the other.</b> Harder features may be given to one set-up more than another.</p></div>`);
}
