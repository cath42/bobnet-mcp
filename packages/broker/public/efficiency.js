// Efficiency (BOB-376; design/BOB-359/spec.md, "Efficiency" and "Efficiency (24)"): how much of the tokens went to fixing
// what a review sent back, split by how the agent whose work was reviewed was set up. One read (ADR 0022 §5), its splits ready
// made: a fix session can fix two set-ups' work, so nothing here adds rows up. Tokens only, and "about" with every cost of fixes.

const DAYS = 30, READ = { op: "efficiency", days: DAYS };
/** Under this many runs a row is marked too few, and its counts have no rate. */
export const FEW = 10;
const cap = (text) => text.charAt(0).toUpperCase() + text.slice(1);

/** The part of its tokens that went to fixes, 0 to 1; null where there are none to take it of. */
export const shareOf = (c) => (c.built + c.fixes > 0 ? c.fixes / (c.built + c.fixes) : null);
/** In whole percent, but never 0% of something, nor 100% of less than all. */
export function percent(share) {
  if (share === null) return "–";
  const p = share * 100;
  if (p > 0 && p < 0.95) return p < 0.05 ? "<0.1%" : `${p.toFixed(1)}%`;
  return p >= 99.5 && p < 100 ? ">99%" : `${Math.round(p)}%`;
}

/** Something came back: tokens on fixes, a finding, a task sent back or a fix session. */
const cameBack = (r) => [r.fixes, r.blockers, r.majors, r.sent_back, r.fix_sessions].some((n) => n > 0);
/**
 * Which set-ups get a row and which stand together in a line that opens (spec, "Long lists: what gets a row"): `rows`, what
 * came back, with enough runs first, each by share; `quiet`, nothing came back over enough runs; `few`, nothing, and too few
 * runs to say. A line stands for two or more: a single one is a row, after the others.
 */
export function listed(all) {
  const byShare = (a, b) => (shareOf(b) ?? -1) - (shareOf(a) ?? -1), byRuns = (a, b) => b.runs - a.runs, enough = (r) => r.runs >= FEW;
  const back = all.filter(cameBack).sort(byShare), none = all.filter((r) => !cameBack(r)).sort(byRuns);
  const quiet = none.filter(enough), few = none.filter((r) => !enough(r)), alone = [quiet, few].filter((l) => l.length === 1).flat();
  return { rows: [...back.filter(enough), ...back.filter((r) => !enough(r)), ...alone], quiet: quiet.length > 1 ? quiet : [], few: few.length > 1 ? few : [] };
}

/** On the dashboard's own helpers and state. */
export function efficiencyPage(app) {
  const { h, ui, state, workers, svc, keptRead, keptReply, unread, cutBanner, render, setPath, hashPath, viewName, projectName, modelLabel, fmtTokens, plural, clock } = app;
  /** A role as the Agents screen writes it, where an agent of that name is known; else with a capital. */
  const role = (r) => [...workers(), ...state.peers].find((a) => a.name.toLowerCase() === r.role.toLowerCase())?.name ?? cap(r.role), model = (r) => (r.model ? modelLabel(r.model) : "default model"), effort = (r) => r.effort ?? "default effort";
  /** Per split: its button, its column's head, the read's rows, what a row is called, and what several are. */
  const SPLITS = {
    role: ["Role", "Role", "by_role", role, "roles"], model: ["Model", "Model", "by_model", (r) => cap(model(r)), "models"], effort: ["Effort", "Effort", "by_effort", (r) => cap(effort(r)), "efforts"],
    all: ["All three", "Role, model, effort", "by_setup", (r) => `${role(r)}, ${model(r)}, ${effort(r)}`, "set-ups"],
  };
  /** The lines he opened, "quiet" and "few": kept over a new read, closed by another split or by leaving the page. */
  const opened = new Set();
  window.addEventListener("hashchange", () => opened.clear());
  const splitNow = () => (Object.hasOwn(SPLITS, hashPath()[1] ?? "") ? hashPath()[1] : "role");
  const read = (again = false) => keptRead(READ, null, () => viewName() === "efficiency", again);

  function top(total) {
    const share = shareOf(total), all = fmtTokens(total.built + total.fixes);
    return h("section", { class: "ef-top" },
      h("div", { class: "ef-big" }, h("b", null, total.fixes ? [h("small", null, "about"), " "] : null, percent(share)), " ",
        h("span", null, `of tokens went to fixing what a review sent back: ${total.fixes ? `about ${fmtTokens(total.fixes)}` : "none"} of ${all}, over ${plural(total.runs, "run")}`)),
      h("div", { class: "ef-bar", "aria-hidden": "true" }, total.fixes ? h("i", { style: `width:${(share * 100).toFixed(1)}%` }) : null));
  }

  /** `scale`: the share a full bar stands for, the same in every split, so the tick stays where it is. */
  function row(r, name, { avg, scale, projects }) {
    const share = shareOf(r), few = r.runs < FEW, at = (x) => `${Math.min(100, (x / scale) * 100).toFixed(1)}%`;
    const count = (label, n) => h("td", { class: "ef-c", dataset: { label } }, h("b", null, few ? "–" : ((n / r.runs) * 10).toFixed(1)), " ", h("span", null, `${n} in all`));
    return h("tr", { dataset: { few: String(few), above: String(share !== null && share > avg) } },
      h("th", { scope: "row" }, h("span", { class: "ef-r" }, h("b", null, name), projects && r.project ? [" ", h("span", null, projectName(r.project))] : null), " ", h("span", { class: "ef-runs" }, `${plural(r.runs, "run")}${few ? ", too few" : ""}`)),
      h("td", { class: "ef-b" }, h("span", { class: "ef-n" }, h("b", null, percent(share)), " ",
        // All it did was fix what other reviews had sent back: that counts at whose work it was.
        h("span", null, share === null ? "all its tokens went to fixing earlier work, and count there" : `${r.fixes ? `about ${fmtTokens(r.fixes)}` : "none"} of ${fmtTokens(r.built + r.fixes)} went to fixes`)),
        h("span", { class: "ef-m", "aria-hidden": "true" }, share ? h("i", { style: `width:${at(share)}` }) : null, avg ? h("u", { style: `left:${at(avg)}` }) : null)),
      count("Blockers", r.blockers), count("Majors", r.majors), count("Sent back", r.sent_back), count("Fix sessions", r.fix_sessions));
  }

  /** The findings that are in no row, the same in every split, under the total they are left out of; nothing with none. `total`: the page's, null where it has no rows. */
  function unnamed(u, total) {
    const kinds = [[u.blockers, "blocker"], [u.majors, "major"], [u.sent_back, "task sent back", "tasks sent back"]].filter(([n]) => n).map((k) => plural(...k));
    const n = u.blockers + u.majors + u.sent_back, one = n === 1;
    if (!n) return null;
    return h("p", { class: "ef-un" }, h("b", null, `${n} ${one ? "finding" : "findings"} with no builder named:`), ` ${kinds.length > 1 ? `${kinds.slice(0, -1).join(", ")} and ${kinds.at(-1)}` : kinds[0]}. `,
      u.fixes ? `Fixing ${one ? "it" : "them"} took about ${fmtTokens(u.fixes)}. ` : null, total ? `${one ? "It is" : "They are"} in no row, nor in the ${percent(shareOf(total))}.` : null);
  }

  /** A line that stands for several and opens to a short line each: every figure of theirs but runs and tokens is 0. */
  function line(id, list, name, projects, say, under) {
    const open = opened.has(id);
    return h("div", { class: "ef-l", dataset: { line: id } },
      h("button", { type: "button", "aria-expanded": String(open), "data-fk": `ef/${id}`, onclick: () => { open ? opened.delete(id) : opened.add(id); render(); } },
        h("span", null, h("b", null, say), " ", h("span", { class: "ef-lu" }, under)), h("span", { class: "ef-lc" }, ui.icon("down"))),
      open ? h("ul", null, list.map((r) => h("li", null, h("span", { class: "ef-r" }, name(r), projects && r.project ? [" ", h("span", null, projectName(r.project))] : null), " ",
        h("span", { class: "ef-lf" }, `${plural(r.runs, "run")}, ${r.built + r.fixes > 0 ? fmtTokens(r.built + r.fixes) : "all on earlier work"}`)))) : null);
  }
  /** Their names; one there twice, as a role of two projects, with its project. */
  function namesOf(list, name) {
    const all = list.map(name);
    return list.map((r, i) => (all.indexOf(all[i]) !== all.lastIndexOf(all[i]) && r.project ? `${all[i]}, ${projectName(r.project)}` : all[i])).join(" · ");
  }

  function split(e) {
    const by = splitNow(), [, head, field, name, many] = SPLITS[by], avg = shareOf(e.total) ?? 0;
    const most = Math.max(...Object.values(SPLITS).flatMap(([, , f]) => e[f].map((r) => shareOf(r) ?? 0)));
    const { rows, quiet, few } = listed(e[field]), projects = new Set(e.by_role.map((r) => r.project)).size > 1;
    return [
      h("div", { class: "ef-s" }, h("span", null, "Split by"), h("div", { class: "seg", role: "group", "aria-label": "Split by" }, Object.entries(SPLITS).map(([k, [label]]) =>
        h("button", { type: "button", "aria-pressed": String(k === by), "data-fk": `split/${k}`, onclick: () => { if (k !== by) opened.clear(); setPath(k === "role" ? "efficiency" : `efficiency/${k}`); render(); } }, label)))),
      h("p", { class: "ef-say" }, h("b", null, "These go together; it isn’t shown that one causes the other."), " Harder features may be given to one set-up more than another."),
      h("div", { class: "box" }, rows.length ? h("table", { class: "ef" }, h("thead", null, h("tr", null, [head, "Tokens spent on fixes, of all it used", "Blockers", "Majors", "Tasks sent back", "Fix sessions"].map((t) => h("th", { scope: "col" }, t)))),
        h("tbody", null, rows.map((r) => row(r, name(r), { avg, scale: Math.min(1, most * 1.1) || 1, projects })))) : null,
        quiet.length ? line("quiet", quiet, name, projects, `Nothing came back from ${quiet.length} ${many}`, namesOf(quiet, name)) : null,
        few.length ? line("few", few, name, projects, `${few.length} ${rows.length || quiet.length ? "more " : ""}${many} with too few runs to say`, "Under 10 runs each, and nothing came back.") : null),
    ];
  }

  function notes(e) {
    return h("div", { class: "ef-notes" }, e.total.fixes || e.unattributed.fixes ? h("p", null, "“About”, because a run’s tokens are split evenly over the tasks it took on.") : null,
      h("p", null, `Blockers, majors, tasks sent back and fix sessions are per 10 runs, with the count under each; under 10 runs, only the count.${e.total.fixes ? " The tick is the average of all runs; amber is above it." : ""}`));
  }

  /** No run to tell of: no review, or none whose work is known by its runs. Findings in no row are told all the same. */
  function none(e) {
    const un = unnamed(e.unattributed, null);
    return [ui.empty(!e.reviews ? `No review has closed in the last ${DAYS} days, so there is nothing to compare yet.` : `${plural(e.reviews, "review")} closed in the last ${DAYS} days, but no run is known for the work ${e.reviews === 1 ? "it" : "they"} read.`),
      un ? h("div", { class: "box" }, un) : null];
  }

  function body() {
    // A first read waits for the socket; a list that failed doesn't hold it back.
    if (!svc.projects && !svc.error) return unread();
    const r = read(), e = r.reply;
    // An older broker refuses the frame of a read it doesn't know.
    if (r.error && !e && r.code === "bad_frame") return ui.empty("What went to fixes isn’t known: this BobNet doesn’t send it yet.");
    return [
      cutBanner(),
      r.error ? ui.failed("Efficiency couldn’t be read", e ? `${r.error} What shows is from ${clock(new Date(r.read).toISOString())}.` : r.error, { retry: () => { read(true); render(); } }) : null,
      e ? (e.total.runs ? [h("div", { class: "ef-first" }, top(e.total), unnamed(e.unattributed, e.total)), split(e), notes(e)] : none(e)) : r.error ? null : ui.reading("Reading what went to fixes…", "page", 0, [118, 130, 130, 130, 130]),
    ];
  }

  const view = () => ui.screen({ at: "page", up: ["#agents", "Agents"], title: "Efficiency", sub: h("p", null, `How much work came back, by how the agent was set up. Last ${DAYS} days, every project.`) }, { attrs: { class: "ef-pg" }, body: [body()] });
  /** The share, for the Agents screen: only what was read, and nothing asked for; null without it. */
  function shareRead() {
    const total = keptReply(READ)?.total;
    return total?.runs ? percent(shareOf(total)) : null;
  }
  return { view, shareRead };
}
