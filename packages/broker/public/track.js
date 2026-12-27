// How far a project is, drawn (BOB-373; design/BOB-359/spec.md, "A project's row"): the current release as a block per
// feature under its figures, and each open feature's sessions as a line of stops. The Overview's row and the project's
// Progress show the same drawing, and a feature's page its own line. A session is on the line only because it was declared or is in the recorded plan
// (ADR 0022 §1): nothing here guesses one.

import { projectHref, tabHref } from "./addresses.js";

const MARKS = { done: "M7 12.5l3.4 3.4L17 9", now: "M9.5 7.2v9.6l7.6-4.8z", grow: "M12 7.5v9M7.5 12h9" };
const STATE = { done: "done", current: "now", planned: "plan" };
const SAID = { done: "done", now: "going on now", plan: "planned" };

/** A release's title without its own ref at its start, nor the dash or colon after that: its ref is said beside it. */
export function titleOf({ ref, title }) {
  const rest = title.startsWith(ref) ? title.slice(ref.length) : "";
  return title === ref ? "" : /^[\s:–—-]/.test(rest) ? rest.replace(/^\s*[:–—-]?\s*/, "") : title;
}
/** 100% only when every feature is done. */
export const share = ({ done, total }) => (!total ? 0 : done >= total ? 100 : Math.min(99, Math.round((done / total) * 100)));
const nth = (n) => `${n}${n % 100 > 10 && n % 100 < 14 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;
/** How many open features have a panel on the Overview. */
const PANELS = 3;
const NO_PLAN = "The lead hasn't recorded the next sessions.";
const allDone = (r) => r.features.total > 0 && r.features.done >= r.features.total;
/** Of a project's waits that hold work, the one a release all done waits for: what holds the next release is this one's approval. Null without one: he closes it on the Roadmap. */
export const approvalOf = (release, asks) => (release && allDone(release) ? asks.find((w) => w.holds?.releases?.length) ?? null : null);
const listed = (names) => (names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0]);
/** A session by its kind and label ("build A", "review 1"), never repeating the kind; "Fixes" is a build label and stays "Fixes" (spec, BOB-3 gap 5). Every screen names a session by it. */
export const stepName = (ss) => (ss.label === "Fixes" || ss.label.toLowerCase().startsWith(`${ss.kind} `) ? ss.label : `${ss.kind} ${ss.label}`);
/** A track's sessions; a planned one only with the plan it is in. */
const sessionsOf = (t) => t.sessions.filter((s) => s.state !== "planned" || t.plan);

/** What the line says, in one sentence: its bold start, then the rest. */
export function sayTrack(t) {
  const all = sessionsOf(t), names = (state) => all.filter((s) => s.state === state).map(stepName);
  const now = names("current"), left = names("planned");
  const end = t.plan ? (t.plan.final ? "The plan is final." : "More may be added.") : NO_PLAN;
  const rest = (n, last) => (n ? `, then ${n} more planned. ${end}` : t.plan.final ? `, ${last}. ${end}` : `, last planned. ${end}`);
  if (now.length) return [`Now ${listed(now)}`, t.plan ? rest(left.length, now.length > 1 ? "the last ones" : "the last one") : `. ${NO_PLAN}`];
  if (left.length) return [`Next ${left[0]}`, rest(left.length - 1, "the last one")];
  if (!all.length) return ["", `No session yet. ${end}`];
  if (!t.plan) return ["", `Nothing running. ${NO_PLAN}`];
  return ["", t.plan.final ? "Nothing running. The plan is final, and all of it is done." : `Nothing running, nothing more planned. ${end}`];
}

/** On the dashboard's own helpers. */
export function trackDrawing({ h, s, ui, state, featureHref, needsHref }) {
  const mark = (d) => (d ? s("svg", { viewBox: "0 0 24 24" }, s("path", { d })) : null);
  const cap = (text) => text[0].toUpperCase() + text.slice(1);

  /** The figures over the picture: a block of the same width per feature, so what is filled is the percentage; `open` of them are open. */
  function figures({ done, total }, open) {
    const flag = s("svg", { class: `rt-flag${done >= total ? " on" : ""}`, viewBox: "0 0 16 30", width: 16, height: 30 }, s("path", { class: "pole", d: "M2.5 2.5V28" }), s("path", { class: "cloth", d: "M2.5 3.5H14l-3.3 4.2L14 12H2.5z" }));
    return h("div", { class: "rl" },
      h("p", { class: "rl-n" }, h("span", null, h("b", null, done), " of ", h("b", null, total), " ", h("span", { class: "u" }, "features done")), h("b", { class: "rl-p" }, `${share({ done, total })}%`)),
      h("div", { class: `rt${total > 40 ? " many" : ""}`, "aria-hidden": "true" }, Array.from({ length: total }, (_, i) => h("i", { class: i < done ? "done" : i < done + open ? "open" : null })), flag));
  }

  /** The sessions as stops, in order. After the last planned one the line goes on, dotted, to a plus (more may be added) or ends at a bar (final); with no plan it stops at the last declared one. */
  function line(t, to = null) {
    const stops = sessionsOf(t).map((x) => ({ at: x.state === "planned" ? null : to?.(x) ?? null, st: STATE[x.state], kind: x.kind, label: x.label.toLowerCase().startsWith(`${x.kind} `) ? x.label.slice(x.kind.length + 1) : x.label }));
    if (!stops.length) return null;
    if (t.plan) stops.push({ st: t.plan.final ? "final" : "grow" });
    return h("ol", { class: "ss", style: `--n:${stops.length}` }, stops.map((x, i) =>
      h("li", { dataset: { st: x.st, l: i ? x.st : "", r: stops[i + 1]?.st ?? "" }, title: x.kind ? `${cap(x.kind)} ${x.label}, ${SAID[x.st]}` : null },
        stop(x, h("span", { class: "ss-m", "aria-hidden": "true" }, mark(MARKS[x.st])),
        x.kind ? [h("span", { class: "ss-n" }, cap(x.kind), " ", h("span", null, x.label)), h("span", { class: "vh" }, `, ${SAID[x.st]}`)]
          : [h("span", { class: "ss-n", "aria-hidden": "true" }, x.st === "grow" ? ["maybe ", h("span", null, "more")] : "final"), h("span", { class: "vh" }, x.st === "grow" ? "More may be added" : "The plan is final")]))));
  }
  /** What a stop holds; a link where it leads to its session. */
  const stop = (x, ...kids) => (x.at ? h("a", { class: "ss-a", ...x.at }, kids) : kids);
  /** Its sentence: the bold start, then the rest. */
  const say = (bold, rest) => h("p", { class: "of-s" }, bold ? h("b", { class: bold.startsWith("Now ") ? "now" : null }, bold) : null, rest.replace(NO_PLAN, ""), rest.endsWith(NO_PLAN) ? h("span", { class: "np" }, NO_PLAN) : null);
  /** On the feature's own page: the same line and sentence in its card. `to`: a session's link, or null; a `done` feature's line ends at its last session, and says nothing more. */
  function sessions(t, { to = null, done = false } = {}) {
    return h("div", { class: "of own" }, line(done ? { ...t, plan: null } : t, to), done ? null : say(...sayTrack(t)));
  }

  /**
   * A feature's sessions, whole panel a link to it. `place`: "17th" in its release, or the release it is in when that isn't
   * the one drawn; null when that isn't known. `at`: where its block is, 0 to 1, for the panel's point.
   */
  function panel(key, t, { place, at, held, brief }) {
    const [bold, rest] = t.sessions ? sayTrack(t) : ["", "Its sessions aren't known: this BobNet doesn't send them yet."];
    return h("div", { class: `of${held ? " held" : ""}${at === null ? "" : " at"}`, style: at === null ? null : `--at:${at.toFixed(4)}`, dataset: { feature: t.feature } },
      h("a", { class: "of-t", href: featureHref(key, t.feature), title: brief ? t.title : null }, place ? h("span", { class: "of-n" }, place) : null, h("span", { class: "of-x" }, h("b", null, t.feature), " ", t.title), ui.icon("right", "go")),
      t.sessions ? line(t) : null, say(bold, rest));
  }

  /**
   * The release and what is open in it. `tracks`: the read's, or undefined from an older broker, when `open` stands in for
   * them without their sessions (null: what is open isn't known either). `releaseOf(ref)`: an open feature's release, null for none, undefined when it isn't known.
   * `asks`: the project's waits that hold work, oldest first. `brief`, on the Overview (BOB-392): the first PANELS of what is
   * open, the rest one line to Progress, and a title cut at two lines (style.css) whole in its `title`.
   */
  function progress(key, { release, tracks, open, releaseOf, asks, brief = false }) {
    const all = tracks ?? (open ?? []).map((f) => ({ feature: f.ref, title: f.title, sessions: null }));
    const here = release ? all.filter((t) => releaseOf(t.feature) === release.ref) : [], away = all.filter((t) => !here.includes(t));
    // Asks that name a feature, or a session of one, hold it.
    const held = (ref) => asks.some((w) => w.feature === ref || w.holds?.items?.includes(ref) || w.holds?.sessions?.some((x) => x.feature === ref));
    const f = release?.features, done = release && allDone(release);
    const panels = [
      ...here.map((t, i) => panel(key, t, { place: nth(f.done + 1 + i), at: i ? null : (f.done + 0.5) / f.total, held: held(t.feature), brief })),
      ...away.map((t) => { const r = releaseOf(t.feature); return panel(key, t, { place: r === undefined ? null : r ?? "no release", at: null, held: held(t.feature), brief }); }),
    ], rest = brief ? [...here, ...away].slice(PANELS) : [];
    return [
      release ? (f.total ? figures(f, here.length) : h("p", { class: "pj-0" }, "No features in it yet")) : null,
      done ? doneBox(key, null, approvalOf(release, asks)) : null,
      ...(rest.length ? panels.slice(0, PANELS) : panels),
      rest.length ? h("a", { class: "of-more", href: projectHref(key) }, h("b", null, `${rest.length} more open`), " ", h("span", null, rest.map((t, i) => [i ? ", " : null, h("span", { class: "nb" }, t.feature)]))) : null,
      !tracks && !open ? h("p", { class: "pj-0" }, "What is open isn't known") : release ? (!all.length && !done && f.total ? h("p", { class: "pj-0" }, "No feature open") : null) : h("p", { class: "pj-0" }, "No open release"),
    ];
  }
  /** A release with every feature done and not closed: his to approve. */
  const doneBox = (key, ref, ask) => h("a", { class: "pj-w", href: ask ? needsHref(ask.project ?? key, ask.ref) : tabHref(key, "roadmap") }, ui.mark("unclosed"), h("span", null, h("b", null, `${ref ? `${ref} all` : "All"} done.`), ` Waits for your approval${ask ? `, ${ask.ref}` : ""}`), ui.icon("right", "go"));

  /**
   * What is next for the release shown (BOB-391). `next_ready` is the first Ready feature of the whole project, by release
   * order, those in no release last: so one of another release is a later one's, and it is next only when nothing is left to
   * start in this one. A feature in no release never is.
   */
  function nextUp(o) {
    const key = o.project.key, r = o.release, next = o.next_ready, line = (href, attrs, ...kids) => h("a", { class: "pj-n", href, ...attrs }, h("span", { class: "pj-k" }, "Next"), ...kids);
    const feature = (of) => line(featureHref(key, next.ref), { title: next.title }, h("span", { class: "pj-x" }, of ? [h("span", { class: "pj-of" }, of), " "] : null, h("b", null, next.ref), " ", next.title));
    const none = (...text) => line(tabHref(key, "roadmap"), {}, h("span", { class: "pj-x muted" }, ...text));
    if (r && next?.release === r.ref) return feature(null);
    const open = (o.tracks?.map((t) => t.feature) ?? o.open?.map((f) => f.ref) ?? []).filter((ref) => releaseIn(o, ref) === r?.ref).length;
    if (r && r.features.total - r.features.done > open) return none("Nothing Ready in ", h("span", { class: "nb" }, r.ref));
    return r && next?.release ? feature(next.release) : none("Nothing Ready yet");
  }

  /**
   * A project's row on the Overview: its name and release, what needs him in it, how far it is, what's next. `needs`: the list
   * of that, or null; `waits`: where "Waits on you" goes while the asks aren't read, or null.
   */
  function row(o, { asks, needs, waits }) {
    const p = o.project, r = o.release, road = tabHref(p.key, "roadmap");
    // The name's link covers the row (style.css); a tap between its other links opens the project too.
    return h("div", { class: "card pj", dataset: { project: p.key }, onclick: (e) => { if (!e.target.closest("a, button")) location.hash = projectHref(p.key); } },
      h("div", { class: "pj-h" }, h("h3", null, h("a", { href: projectHref(p.key) }, p.name, ui.icon("right", "go"))),
        r ? h("a", { class: "pj-r", href: road, title: titleOf(r) }, h("b", null, r.ref), " ", h("span", null, titleOf(r))) : null,
        waits ? h("a", { class: "pj-ask", href: waits, onclick: () => (state.waitsProject = p.key) }, ui.badge("waiting", "Waits on you")) : null),
      needs,
      (o.done_unclosed ?? []).map((x) => doneBox(p.key, x.ref, null)),
      progress(p.key, { release: r, tracks: o.tracks, open: o.open, releaseOf: (ref) => releaseIn(o, ref), asks, brief: true }),
      nextUp(o));
  }

  return { row, progress, doneBox, sessions };
}

/** An open feature's release on an Overview row. One that isn't in `open` is there because its last session closed in the current release (ADR 0022 §1). */
export function releaseIn(o, ref) {
  const f = o.open.find((x) => x.ref === ref);
  return f ? f.release : o.release?.ref;
}
