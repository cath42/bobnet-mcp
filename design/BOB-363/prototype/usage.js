// Usage: everything today's screen shows (viewUsage), in tokens. The week's reading stands on top, since the Overview's week line leads here.
import { AGENTS, DAYS, USAGE, WEIGHTS } from "./data.js";
import { $, M, badge, band, bone, btn, cap, card, chip, empty, failed, icon, mark, meter, page, plural, seg } from "./ui.js";
import { P, week } from "./overview.js";
import { readable } from "./agents.js";
import { S } from "./state.js";

const W = { "Sonnet 5.5": 1, "Opus 5.5": 1.67 }, unit = () => (S.weigh === "raw" ? "tokens" : "Sonnet-equivalent tokens");
const factor = (d) => (S.weigh === "raw" || !d.total ? 1 : d.models.reduce((n, [m, v]) => n + v * W[m], 0) / d.total);
const fig = (d) => d.total * factor(d), rnd = (n, i = 0) => { const x = Math.sin(n * 91.7 + i * 47.3) * 43758.5; return x - Math.floor(x); };
const median = (xs) => { const s = xs.filter((x) => x > 0).sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : 0; };
const dayId = (key, day, s) => `#usage/${key}${day ? `/${day}` : ""}${s ? `/${s}` : ""}`;
const open = { mode: "total", role: null, agent: null };
const stepName = (p) => (p.label ? `${p.kind} ${p.label}` : p.kind);

/** A project's days as bars: each day's sessions, the biggest at its foot. One control: a tap picks a day, arrows step. */
function bars(u, days, picked, lit) {
  const vals = days.map(fig), med = median(vals), top = Math.max(...vals), step = [1, 2, 5, 10, 20, 50].find((s) => top / s <= 4) ?? 100, max = Math.ceil(top / step) * step || 1;
  return `<div class="ch" data-days="${u.key}" role="slider" tabindex="0" data-fk="days-${u.key}" aria-label="${P(u.key).name}, tokens a day. Arrow keys pick a day." aria-valuemin="1" aria-valuemax="${days.length}" aria-valuenow="${(picked ?? days.length - 1) + 1}" aria-valuetext="${picked !== null ? `${days[picked].say}: ${M(vals[picked])}` : "no day picked"}">
    <div class="ch-g" aria-hidden="true">${[max, max / 2].map((v) => `<span style="bottom:${(v / max) * 100}%">${M(v).replace(".0", "")}</span>`).join("")}${med ? `<u style="bottom:${(med / max) * 100}%"></u>` : ""}
      <div class="ch-b">${days.map((d, i) => `<i class="${i === picked ? "on" : ""}${vals[i] > 2 * med && vals[i] > 4 ? " hot" : ""}${d.soFar ? " now" : ""}">${d.parts.map((p, j) => `<b data-r="${p.id ? Math.min(j, 2) : "x"}"${lit && p.id === lit ? ' class="lit"' : ""} style="height:${((p.v * factor(d)) / max) * 100}%"></b>`).join("")}</i>`).join("")}</div></div>
    <div class="ch-x" aria-hidden="true">${days.map((d, i) => `<span>${d.week || i === days.length - 1 ? (i === days.length - 1 ? "today" : i > days.length - 5 ? "" : d.d) : ""}</span>`).join("")}</div></div>`;
}
/** A line over calls: this day, the usual dashed, the band, a dotted line where a new run starts. Drawn at its width by drawCalls. */
const calls = (spec) => `<div class="cg" data-spec='${JSON.stringify(spec)}'></div>`;
export function drawCalls(el) {
  const s = JSON.parse(el.dataset.spec), w = el.clientWidth, h = 190, L = 44, R = 8, T = 8, B = 24, n = s.pts.length, max = Math.max(...s.pts, ...(s.base ?? []), ...(s.hi ?? [])) * 1.08, x = (i, len = n) => L + (i / (len - 1)) * (w - L - R), y = (v) => T + (1 - v / max) * (h - T - B), path = (xs) => xs.map((v, i) => `${i && !s.cuts?.includes(i) ? "L" : "M"}${x(i, xs.length).toFixed(1)} ${y(v).toFixed(1)}`).join(""), k = (v) => (v >= 1000 ? `${(v / 1000).toFixed(1)}M` : `${Math.round(v)}k`);
  el.innerHTML = `<svg width="${w}" height="${h}" role="img" tabindex="0" aria-label="${s.say}. Arrow keys read it.">${[0, max / 2.16, max / 1.08].map((v) => `<line class="g" x1="${L}" x2="${w - R}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 7}" y="${y(v) + 4}" text-anchor="end">${v ? k(v) : 0}</text>`).join("")}
    ${s.hi ? `<path class="bd" d="${path(s.hi)}${s.lo.map((v, i) => `L${x(s.lo.length - 1 - i, s.lo.length).toFixed(1)} ${y(s.lo.at(-1 - i)).toFixed(1)}`).join("")}Z"/>` : ""}${s.base ? `<path class="bs" d="${path(s.base)}"/>` : ""}${(s.cuts ?? []).map((i) => `<line class="ct" x1="${x(i) - 3}" x2="${x(i) - 3}" y1="${T}" y2="${y(0)}"/>`).join("")}
    <path class="ln" style="${s.color ? `stroke:${s.color}` : ""}" d="${path(s.pts)}"/><text x="${L}" y="${h - 4}">call 1</text><text x="${w - R}" y="${h - 4}" text-anchor="end">${s.calls}</text><g class="hv" hidden><line y1="${T}" y2="${y(0)}"/><circle r="5"/></g></svg><div class="tip" hidden></div>`;
  readable(el, s.pts.map((v, i) => [x(i), y(v)]), (i) => `<b>${k(s.pts[i])}</b><span>call ${Math.max(1, Math.round(((i + 1) / n) * s.calls))}${s.base ? `, usual ${k(s.base[Math.min(s.base.length - 1, Math.round((i / n) * s.base.length))])}` : ""}</span>`);
}
const climb = (seed, runs, top) => { const pts = [], cuts = []; for (let r = 0; r < runs; r++) { const n = 14 + Math.floor(rnd(seed, r) * 10), to = top * (0.55 + rnd(seed, r + 9) * 0.6); if (r) cuts.push(pts.length); for (let i = 0; i < n; i++) pts.push(Math.round(24 + (to - 24) * (i / n) ** 0.85 + rnd(seed, i + r * 31) * 5)); } return { pts, cuts }; };
const callBars = (days, pick, share = 1) => { const vs = days.map((d) => d.calls * share), max = Math.max(...vs), med = median(vs); return `<div class="cb" aria-hidden="true"><u style="bottom:${(med / max) * 100}%"></u>${vs.map((v, i) => `<i class="${i === pick ? "on" : ""}" style="height:${(v / max) * 100}%"></i>`).join("")}</div>`; };

function dayDetail(u, days, i) {
  const d = days[i], total = open.mode === "total", share = u.team.map((_, j) => 1 / (j + 1.4)), sum = share.reduce((a, b) => a + b, 0), roles = u.team.map((n, j) => ({ n, calls: Math.round((d.calls * share[j]) / sum) })), one = roles.find((r) => r.n === open.role) ?? roles[0], seed = d.d + u.key.length, n = total ? d.calls : one.calls;
  let spec; if (total) { let a = 0, b = 0; spec = { pts: Array.from({ length: 48 }, (_, j) => (a += n * 1.9 * (0.6 + rnd(seed, j) * 0.8))), base: Array.from({ length: 48 }, () => (b += n * 1.75)) }; } else { const c = climb(seed + one.n.length, 3, 170), base = Array.from({ length: 24 }, (_, j) => 24 + 118 * ((j + 1) / 24) ** 0.8); spec = { ...c, base, hi: base.map((v) => v * 1.25), lo: base.map((v) => v * 0.76) }; }
  const med = Math.round(median(days.map((x) => x.calls)) * (total ? 1 : share[u.team.indexOf(one.n)] / sum));
  return `<div class="ud"><div class="ud-h"><h4>${d.say} in detail</h4>${seg("mode", "Total or by agent", [["total", "Total"], ["agent", "By agent"]], open.mode)}</div>${total ? "" : `<div class="ud-r">${seg("role", "Agent", roles.map((r) => [r.n, r.n, r.calls]), one.n)}</div>`}
    <div class="ud-g"><figure><figcaption>${total ? "Context, summed call by call" : "Context per call"}</figcaption>${calls({ ...spec, calls: n, say: `${d.say}, context, ${n} calls` })}</figure><figure><figcaption>Calls per day</figcaption>${callBars(days, i)}</figure></div>
    <p class="key"><span><i class="k-l"></i>${d.say} · ${plural(n, "call")}</span><span><i class="k-d"></i>median day · ${plural(med, "call")}</span>${total ? "" : `<span><i class="k-b"></i>${one.n}’s runs, middle half</span><span><i class="k-c"></i>a new run starts</span>`}</p>
    <p class="note">Dashed: the median over these ${days.length} days. A line above it carried more context per call than usual.${S.weigh === "raw" ? "" : " Context is raw tokens: weighing applies to the bars."}</p></div>`;
}
function sessionPanel(u, d, p) {
  const on = p.live ? AGENTS.filter((a) => a.project === u.key && a.role !== "lead").sort((a, b) => b.tokens - a.tokens) : null, whole = p.v * factor(d) * (p.live ? 1 : 1.7), parts = on ? on.map((a) => a.name) : u.team.slice(0, 4), cut = parts.map((_, i) => 1 / (i + 1.3)), sum = cut.reduce((a, b) => a + b, 0), seed = p.ref.length + p.v * 10, rows = parts.map((n, i) => ({ n, v: on ? on[i].tokens * factor(d) : (whole * cut[i]) / sum, runs: on ? 1 : 1 + Math.floor(rnd(seed, i) * 3), color: `var(--c${i + 1})` })), one = rows.find((r) => r.n === open.agent) ?? rows[0], c = on ? { pts: on.find((a) => a.name === one.n).ctx.map(([, k]) => k) } : climb(seed + one.n.length, one.runs, 175), all = rows.reduce((a, r) => a + r.runs, 0);
  return `<div class="ud sp"><div class="ud-h"><h4><a class="ref" href="#feature/${u.key}/${p.ref}">${p.ref}</a> ${cap(stepName(p))} ${p.live ? badge("working") : ""}</h4><a class="btn quiet sq" href="${dayId(u.key, d.id)}" aria-label="Close ${p.ref} ${stepName(p)}">${icon("x")}</a></div>
    <p>${p.title}</p><p class="muted">${plural(rows.length, "agent")} · ${plural(all, "run")}${u.lost && !p.live ? ` · ${plural(u.lost, "run")} lost` : ""}</p><p class="sp-t"><b>${M(whole)}</b> ${unit()}${p.live ? " so far" : ""}, whole session <span class="muted">· ${d.say}: ${M(p.v * factor(d))} of it</span></p>
    <div class="ud-g"><figure><figcaption>Spend per agent. Tap one for its context</figcaption><ul class="sa">${rows.map((r) => `<li><button type="button" data-agent-pick="${r.n}" data-fk="pick-${r.n}" aria-pressed="${r === one}"><span>${r.n}</span><span class="sa-b" style="--c:${r.color};width:${(r.v / rows[0].v) * 100}%">${Array.from({ length: r.runs }, (_, j) => `<i style="flex:${0.5 + rnd(seed, j + r.v)}"></i>`).join("")}</span><b>${M(r.v)}</b></button></li>`).join("")}</ul></figure>
    <figure><figcaption>${one.n}’s context per call</figcaption>${calls({ ...c, color: one.color, calls: Math.round(one.v * 62), say: `${one.n}’s context per call` })}</figure></div><p class="note">Tokens are the whole session’s, every run’s, as ${p.ref}’s page has them. A dotted line is where a new run starts.</p></div>`;
}
function uCard(u, days, pick) {
  const vals = days.map(fig), total = vals.reduce((a, b) => a + b, 0), med = median(vals), i = pick?.day ? days.findIndex((d) => d.id === pick.day) : -1, d = days[i], p = d?.parts.find((x) => x.id === pick.session), spikes = days.filter((x, j) => vals[j] > 2 * med && vals[j] > 4);
  const go = (n, say, ic) => (days[i + n] ? `<a class="btn" href="${dayId(u.key, days[i + n].id)}" data-fk="step${n}" aria-label="The day ${say}">${icon(ic)}</a>` : `<span class="btn" aria-disabled="true">${icon(ic)}</span>`);
  return `<section class="card pad uc${d ? " open" : ""}" id="u-${u.key}"><div class="uc-h"><h3><a href="#project/${u.key}/progress">${P(u.key).name}${icon("right", "go")}</a></h3><p><b>${M(total)}</b> <span class="muted">${unit()}, ${days.length} days</span></p></div>
    <p class="uc-m"><span>Today so far <b>${vals.at(-1) ? M(vals.at(-1)) : "0"}</b></span><span>Median day <b>${M(med)}</b></span></p>${bars(u, days, d ? i : null, p?.id)}
    ${spikes.length ? `<p class="uc-s">${chip("you", "rise", plural(spikes.length, "spike"))}<span>over twice the median day:</span>${spikes.map((s) => `<a class="lk" href="${dayId(u.key, s.id)}">${s.say} ${M(fig(s))}</a>`).join("")}</p>` : ""}${u.lost ? `<p class="note">${plural(u.lost, "run")} lost, tokens unknown: not counted.</p>` : ""}
    ${d ? `<div class="uday"><div class="uday-h"><span class="steps">${go(-1, "before", "left")}${go(1, "after", "right")}</span><p><b>${d.say}${d.soFar ? ", so far" : ""}: ${M(fig(d))}</b> <span class="muted">${d.models.map(([m, v]) => `${m.split(" ")[0]} ${M(v * (S.weigh === "raw" ? 1 : W[m]))}`).join(" · ") || "no runs"}</span></p><a class="btn quiet sq" href="${dayId(u.key)}" aria-label="Close ${d.say}">${icon("x")}</a></div>
      ${d.parts.length ? `<ul class="us">${d.parts.map((x, j) => (x.id ? `<li><a href="${dayId(u.key, d.id, x === p ? "" : encodeURIComponent(x.id))}" data-fk="s-${x.id}"${x === p ? ' aria-current="true"' : ""}><i data-r="${Math.min(j, 2)}"></i><span><b><span class="ref">${x.ref}</span> ${stepName(x)}</b>${x.live ? badge("working") : ""}<span class="muted">${x.title}</span></span><b>${M(x.v * factor(d))}</b>${icon("right", "go")}</a></li>` : `<li><div><i data-r="x"></i><span><b>The rest</b><span class="muted">smaller sessions, and work outside any</span></span><b>${M(x.v * factor(d))}</b><span class="go"></span></div></li>`)).join("")}</ul>${p ? sessionPanel(u, d, p) : dayDetail(u, days, i)}` : `<p class="muted uday-0">No calls on ${d.say}.</p>`}</div>` : ""}</section>`;
}
export function usage(key, day, session) {
  const days = (u) => u.days.slice(-Number(S.span)), pick = { day, session };
  const top = `<div class="band"><div class="wrap"><div class="band-h"><div class="band-t"><h1>Usage</h1></div></div>${week(null)}</div></div>`;
  const ctl = `<div class="uctl card pad lift"><div><span class="lab" >Weigh by model</span>${seg("weigh", "Weigh by model", [["raw", "Raw tokens"], ["even", "Sonnet-equivalent"]], S.weigh)}</div><div><span class="lab">Days</span>${seg("span", "Span", [["14", "14 days"], ["30", "30 days"]], S.span)}</div>
    <p class="note">${S.weigh === "raw" ? "Raw tokens: input, output, cache reads and writes as reported, every model counted the same." : "Sonnet-equivalent: each model’s tokens count at its list-price ratio to Sonnet 5.5 (Opus 5.5 ×1.67, Haiku 5.5 ×0.33, Fable 5.2 ×3.33). Effort isn’t weighted. Tokens only, nothing is priced."}</p>
    <details class="fa"><summary>What’s factored${icon("down")}</summary><div class="fa-t"><table class="tbl"><thead><tr><th>Model</th><th class="num">Input</th><th class="num">Output</th><th class="num">Cache write</th><th class="num">Cache read</th></tr></thead><tbody>${WEIGHTS.map(([m, ...v]) => `<tr><td>${m}</td>${v.map((x) => `<td class="num">×${x}</td>`).join("")}</tr>`).join("")}</tbody></table></div><p class="note">Ratios of each model’s list price to Sonnet 5.5’s. Effort is ×1 at every level. A model not in the table counts ×1 and is named under its graph.</p></details></div>`;
  if (S.view === "loading") return page(top, `${bone(150)}<div class="ug">${bone(290)}${bone(290)}</div>`);
  if (S.view === "error") return page(top, failed("Usage"));
  if (S.view === "empty") return page(top, empty("No usage yet", "A project’s days show here once its first run has ended.", { ic: "usage" }));
  return page(top, `${ctl}<div class="ug">${USAGE.map((u) => uCard(u, days(u), u.key === key ? pick : null)).join("")}</div><p class="note">Each bar is its day’s sessions, the biggest at its foot; the dashed line is the median day. Tap a day to see which session it is; open one for its agents. A run’s tokens are spread over the days it ran; today’s include the workers running now, so far.</p>`);
}
export function usageEvents(draw) {
  const pickDay = (el, i) => { const n = Number(S.span), days = DAYS.slice(-n); location.replace(dayId(el.dataset.days, days[Math.max(0, Math.min(n - 1, i))].id)); };
  document.addEventListener("click", (e) => {
    const c = e.target.closest("[data-days]"); if (c) { const r = $(".ch-b", c).getBoundingClientRect(); return pickDay(c, Math.floor(((e.clientX - r.left) / r.width) * Number(S.span))); }
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.seg === "mode" || b.dataset.seg === "role") { open[b.dataset.seg] = b.dataset.v; draw(); } else if (b.dataset.agentPick) { open.agent = b.dataset.agentPick; draw(); }
  });
  document.addEventListener("keydown", (e) => { const c = e.target.closest?.("[data-days]"), d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (c && d) { e.preventDefault(); pickDay(c, Number(c.getAttribute("aria-valuenow")) - 1 + ($(".ch-b .on", c) ? d : 0)); } });
}
