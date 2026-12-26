// The Overview (BOB-374; design/BOB-359/spec.md, "Overview"; design/BOB-363/spec.md, "What the Overview takes from
// Status"): the week, what needs him, problems, who runs, the projects, and what was done in the last 24 hours. The
// projects' rows are track.js's; who runs is agents.js's. One read of its own, `status` over a fixed day; what
// depends on now or on live workers comes from the laptops' reports (ADR 0022 §2, §4, §6).

import { projectHref, tabHref } from "./addresses.js";
import { lengthOf } from "./ages.js";
import { titleOf } from "./track.js";

const HOUR = 3_600_000, DAY = 24 * HOUR, WEEK = 7 * DAY;
/** No forecast before this much of the week: a percent of usage would move it by 14 points or more (ADR 0022 §2). */
const EARLY = 12 * HOUR;
/** A reading older than this is no longer what is used now (BOB-422). */
const OLD = 30 * 60_000;
/** How many problems, and how many done, show before Show all. */
const FIRST = 6;

/**
 * The week as the account's latest reading has it: of the laptops' readings whose reset is still ahead, the one read
 * last; null with none. `state`: used, early, hot, pace or old. A forecast goes by when it was read. An old reading
 * (`old`) has none: within a week the share only grows, so what it says is "at least", and it is hot when even that is
 * more than how much of the week is gone now.
 */
export function weekOf(readings, now) {
  const r = readings.filter((x) => x && Date.parse(x.resets_at) > now).sort((a, b) => Date.parse(b.read_at) - Date.parse(a.read_at))[0];
  if (!r) return null;
  const reset = Date.parse(r.resets_at), start = reset - WEEK, elapsed = Date.parse(r.read_at) - start;
  const w = { used: r.used, gone: Math.min(1, Math.max(0, (now - start) / WEEK)), reset, read_at: r.read_at, old: now - Date.parse(r.read_at) > OLD };
  if (r.used >= 1) return { ...w, state: "used" };
  if (w.old) return { ...w, state: r.used > w.gone && now - start >= EARLY ? "hot" : "old" };
  if (elapsed < EARLY) return { ...w, state: "early" };
  const lands = (r.used * WEEK) / elapsed;
  // "About": to ten minutes, and never before now.
  return lands > 1 ? { ...w, state: "hot", out: Math.max(now, Math.round((start + elapsed / r.used) / 600_000) * 600_000) } : { ...w, state: "pace", lands };
}

/** On the dashboard's own helpers and state. */
export function overviewPage(app) {
  const {
    h, ui, button, state, svc, ov, boardOp, boardDown, boardError, loadProjects, loadOverview, scheduleRender, render, brokerNow, cutOff, staleReport, pageLate, fromWords, lateWords, freshLine, projectName, knownProjects, plural, clock, WD,
    running, agentsPart, agentHref, projectRow, quietLaptops, livePending, laptopsOf, needsItems, tierOf, needsHref, permText, permId, waitId, waitKindName, sessionOf, declaredStep, heldBy, inSession, andList,
    ago, age, ticks, sessName, stepId, stuckRun, stuckCi, featureHref, humanPerms, saveWhole, goPlace, scrollTo, couldntWaits, viewName,
  } = app;
  const live = () => document.getElementById("conn").dataset.state === "live";

  // ---------- the last day, read for every project at once ----------

  const day = { reply: null, error: null, at: 0, last: 0, loading: false, again: false, timer: null };
  async function load() {
    if (day.loading) return void (day.again = true);
    Object.assign(day, { loading: true, last: Date.now() });
    try {
      const reply = await boardOp({ op: "status", since: new Date(brokerNow() - DAY).toISOString() });
      if (!Array.isArray(reply?.projects)) throw new Error("The board's answer has no status in it.");
      Object.assign(day, { reply, error: null, at: Date.now() });
    } catch (err) {
      // What was read before stays, said to be from then; with nothing read yet it stays unread, never "none".
      day.error = err.message;
    }
    day.loading = false;
    scheduleRender();
    if (day.again) {
      day.again = false;
      await load();
    }
  }
  /** On a change of the board: at most once in 5 s, and only while the Overview shows. */
  function changed() {
    if (viewName() !== "overview") return;
    clearTimeout(day.timer);
    const wait = day.last + 5000 - Date.now();
    if (wait <= 0) load();
    else day.timer = setTimeout(load, wait);
  }
  /** Why there is nothing read, or null while it is only on its way. */
  const whyUnread = () => day.error ?? (svc.projects ? null : boardError());
  /** What was read can no longer be taken for now: the page is cut off, the last read failed, or none came for three minutes. */
  const old = () => day.reply && (cutOff() || day.error || Date.now() - day.at > 3 * 60_000);
  const inDay = (iso) => brokerNow() - Date.parse(iso) < DAY;
  /** A line in a part's box that is only said, and one that says nothing is there. */
  const muted = (...text) => h("p", { class: "ov-say muted" }, ...text), none = (title) => ui.empty(title, null, { at: "box" });
  const asOf = (part) => ui.dated(`${day.error ? `${part} couldn’t be read again. ` : ""}${fromWords(day.at)}`, "box");
  /** The first of a list, and Show all while there are more; then Show fewer in its place. */
  function firstOf(id, list) {
    if (list.length <= FIRST) return [list, null];
    const all = state.open.has(id), more = button(all ? "Show fewer" : `Show all ${list.length}`, "more-t ov-all", (b) => {
      const top = b.getBoundingClientRect().top;
      all ? state.open.delete(id) : state.open.add(id);
      render();
      // The list above it is short again: the button stays under his finger, and the page doesn't jump to what is far below.
      if (all) window.scrollBy(0, document.querySelector(`[data-fk="all/${id}"]`).getBoundingClientRect().top - top);
    });
    more.setAttribute("data-fk", `all/${id}`);
    return [all ? list : list.slice(0, FIRST), more];
  }
  /** Text whose refs ("HLX-57") never break over two lines. */
  const whole = (text) => (typeof text === "string" ? text.split(/([A-Z][A-Z0-9]*-\d+)/).map((x, i) => (i % 2 ? h("span", { class: "nb" }, x) : x)) : text);

  // ---------- the week ----------

  /** "Fri 10:00", to the nearest minute: a reset can come as 08:59:59. */
  const at = (ms) => { const d = new Date(Math.round(ms / 60_000) * 60_000); return `${WD[d.getDay()]} ${clock(d.toISOString())}`; };
  const WORDS = {
    used: (w) => ["bad", "Used up", `until ${at(w.reset)}`],
    early: () => ["", "Too early to say", "a forecast comes after the week’s first 12 hours"],
    hot: (w) => ["warn", "Running hot", w.old ? [`at least ${percent(w.used)} used, read `, ago(w.read_at), ": runs out before the reset"] : `runs out about ${at(w.out)}, ${lengthOf(w.reset - w.out, true)} before the reset`],
    pace: (w) => ["ok", "On pace", `lands near ${Math.round(w.lands * 100)}% at the reset, ${at(w.reset)}`],
    old: (w) => (percent(w.used) === "0%" ? ["", "Not known now", ["under 1% used when last read, ", ago(w.read_at)]] : ["", `At least ${percent(w.used)} used`, ["read ", ago(w.read_at), ", it may be higher now"]]),
  };
  const percent = (x) => `${Math.round(x * 100)}%`;
  const weekNow = () => weekOf([...state.laptops.values()].map((l) => l.snapshot.weekly), brokerNow());
  /** What the week's line says of a reading, for one that turns by the clock alone. */
  const turn = (w) => (w ? `${w.state} ${w.old}` : "none");
  let drawn = null;
  /** The laptops that report and have agents running but send no reading at all, from before rc.72: why there is none, or only an old one. */
  function whoDoesnt() {
    if (cutOff()) return null;
    const who = [...state.laptops.values()].filter((l) => !staleReport(l) && l.snapshot.weekly === undefined && running().some((w) => w.laptop === l.laptop)).map((l) => l.laptop);
    return who.length ? `${andList(who)} ${who.length > 1 ? "don’t send their readings" : "doesn’t send its reading"} yet: older release` : null;
  }
  /** While it is read: the bar, empty, and the room of the line under the verdict and of the one under the bar, so nothing below moves when they come. */
  const WAIT = () => [h("span", { class: "wk-more", "aria-hidden": "true" }), h("span", { class: "wk-d", "aria-hidden": "true" }, h("span", { class: "wk-bar" }), h("span", { class: "wk-l" }))];
  /** The week: the verdict, then used against gone. `href`: where it leads, on the Overview's band; on Usage it is a card that only stands. */
  function week(href = null) {
    const w = weekNow();
    drawn = turn(w);
    const line = (attrs, ...kids) => h(href ? "a" : "div", { ...attrs, href }, ...kids);
    const say = (verdict, more) => h("span", { class: "wk-say" }, h("span", { class: "wk-t" }, "This week"), " ", h("b", null, verdict), more ? [" ", h("span", { class: "wk-more" }, more)] : null);
    // The laptops say it: before they have, whether there is one isn't known.
    if (!w) return line({ class: "wk none" }, state.refreshed === null ? [say("Reading…"), href && WAIT()] : cutOff() ? say("Not known", "BobNet can’t be reached") : say("No reading yet", whoDoesnt() ?? "it comes with the next run on a laptop"));
    // An old one says its age and its figure in its sentence, and its bar's end fades: how far it goes now isn't known. Used up stays used up.
    const [tone, verdict, more] = WORDS[w.state](w), old = w.old && w.state !== "used", who = old ? whoDoesnt() : null, nothing = old && percent(w.used) === "0%", pc = (x) => `${(Math.min(1, x) * 100).toFixed(1)}%`;
    // Past the mark is coloured only where there is a verdict.
    const past = tone && w.used > w.gone;
    return line({ class: "wk", dataset: { tone, state: w.state, ...(old && w.state !== "old" ? { old: "" } : {}) } }, say(verdict, who ? [more, `. ${who}`] : more), " ",
      h("span", { class: "wk-d" },
        h("span", { class: "wk-bar", "aria-hidden": "true" }, h("i", { style: `width:${pc(past ? w.gone : nothing ? 0 : w.used)}` }), past ? h("i", { class: "past", style: `left:${pc(w.gone)};width:${pc(Math.min(1, w.used) - w.gone)}` }) : null,
          old ? h("i", { class: `fade${nothing ? " first" : ""}`, style: `left:${pc(nothing ? 0 : w.used)};width:min(24px, 100% - ${pc(nothing ? 0 : w.used)})` }) : null, h("u", { style: `left:${pc(w.gone)}` })),
        h("span", { class: "wk-l" }, old ? null : [h("span", null, h("b", null, percent(w.used)), " used"), " "], h("span", { class: "wk-g" }, h("i", { "aria-hidden": "true" }), h("b", null, percent(w.gone)), " of the week gone"))),
      old ? null : [" ", h("span", { class: "wk-age" }, "read ", ago(w.read_at))]);
  }
  /** The clock alone has turned what the week's line says since it was drawn: its reading is old now, say, on an open page. */
  const weekTurned = () => drawn !== null && !!document.querySelector("#view .wk") && turn(weekNow()) !== drawn;

  // ---------- needs you ----------

  /**
   * What an ask holds, each thing one way (BOB-393 m2): a session with its feature, after whoever is in it, then items, then
   * releases; two, then "+N more".
   */
  function heldSay(w) {
    const { sessions, items } = heldBy(w);
    const parts = [...sessions.map((ss) => { const who = inSession(w.project, ss); return `${who.length ? `${andList(who.map((y) => y.name))}, on ` : ""}${sessName(ss)}`; }), ...items, ...(w.holds.releases ?? []).map((ref) => `release ${ref}`)];
    if (!parts.length) parts.push(w.feature ?? projectName(w.project));
    const shown = parts.slice(0, 2);
    return `Holds ${shown.join(shown.some((x) => x.includes(", on ")) ? "; " : ", ")}${parts.length > 2 ? ` +${parts.length - 2} more` : ""}`;
  }
  /** What an ask holds up, in a few words; an orphaned permission's worker is stopped, and starts again with his answer. */
  function holds({ p, w, blocking }) {
    if (p?.orphan) return "Stopped by a restart";
    if (p) { const y = running().find((x) => x.id === p.worker_id), ss = y && sessionOf(y); return `Holds ${p.name}${ss ? `, on ${ss.feature} ${declaredStep(y)}` : ""}`; }
    return !blocking ? null : w.kind === "bug" ? "Blocks use" : heldSay(w);
  }
  /** One ask, whole row a link to it on Needs you, where it opens whole and is answered. */
  function askRow(x) {
    const { p, w } = x, id = p ? permId(p) : waitId(w), held = holds(x);
    return h("li", { dataset: { ref: p ? p.id : w.ref, id, tier: tierOf(x) } }, h("a", { class: "nd", href: p ? `#needs/${p.id}` : needsHref(w.project, w.ref), "data-fk": `ask/${id}`, onclick: () => { state.whole.add(id); saveWhole(); } },
      ui.about(p ? "permission" : w.kind, tierOf(x)), h("span", { class: "nd-t" }, p ? permText(p) : ticks(w.text)), h("span", { class: "nd-age" }, age(x.since)),
      h("span", { class: "nd-m" }, held ? h("span", { class: "nd-h" }, ui.icon("hold"), h("span", null, whole(held))) : null, x.urgent ? h("span", { class: "nd-u" }, ui.icon("flag"), "Urgent") : null, held ? null : h("span", null, "holds nothing yet"),
        h("span", null, [p ? "Permission" : waitKindName(w), x.project ? projectName(x.project) : p?.laptop].join(" · ")))));
  }
  function needs() {
    const items = needsItems(), top = items.filter((x) => tierOf(x) !== "rest"), rest = items.length - top.length;
    // Behind or not read, what there is shows; how many, or that there is none, isn't said.
    const sure = ov.waits && !pageLate();
    const foot = (...text) => h("a", { class: "ov-foot", href: "#needs" }, h("span", null, ...text), ui.icon("right"));
    return ui.section("Needs you", { cls: "ov-needs" }, h("div", { class: "box" },
      top.length ? h("ul", { class: "ov-rows", id: "needs" }, top.map(askRow)) : null,
      !ov.waits ? (boardError() ? ui.failed(couldntWaits, null, { at: "box" }) : ui.reading(undefined, "box", 3))
        : !sure ? [freshLine(), foot("Everything that needs you")]
        : !items.length ? ui.empty("Nothing needs you.", "Anything new shows here within a minute.", { at: "box", good: true, ic: "check" })
        : [top.length ? null : none("Nothing holds work up."), rest ? foot(h("b", null, rest), top.length ? " more can wait" : " can wait") : null]));
  }

  // ---------- problems ----------

  /** What stands still now, then what failed, then what is only held: past six the rest is folded. */
  const ORDER = ["land", "stalled", "quiet", "run", "ci", "held"], ICON = { land: "land", stalled: "agents", quiet: "quiet", run: "x", ci: "ci", held: "lock" };
  /** A project's page, at the card that has the problem. */
  const progress = (key, cls) => ({ href: projectHref(key), go: goPlace(cls) });
  const onSession = (key, ss) => ({ href: featureHref(key, ss.feature), go: () => scrollTo(stepId(ss)) });

  /** The features held, one row each, by the first of the three ways BobNet knows it; the age is since then, however long ago. */
  function held(row) {
    const key = row.project, seen = new Set();
    const once = (ref) => !seen.has(ref) && !!seen.add(ref);
    const it = (text, since, to) => ({ kind: "held", what: "Feature held", key, text, at: since, ...to });
    const ref = (r) => h("span", { class: "nb" }, r);
    return [
      ...row.stuck.answered_holding.filter((x) => !x.feature || once(x.feature)).map((x) => (x.feature
        ? it(["Nothing has started on ", ref(x.feature), " since ", ref(x.ref), " was answered"], x.answered_at, { href: featureHref(key, x.feature) })
        // It waits on him no more, so its address names its project: Needs you says what it was.
        : it([ref(x.ref), " was answered, but what it holds isn’t done"], x.answered_at, { href: `#needs/${x.ref}?project=${key}` }))),
      ...row.stuck.idle_sessions.filter((x) => once(x.session.feature)).map((x) => it(["Nobody is on ", ref(x.session.feature), `’s ${sessName(x.session).slice(x.session.feature.length + 1)}`], x.since, onSession(key, x.session))),
      ...row.stuck.idle_features.filter((x) => once(x.ref)).map((x) => it([ref(x.ref), " is in progress, but nobody is on it"], x.since, { href: featureHref(key, x.ref) })),
    ];
  }
  function problems() {
    const quiet = quietLaptops(), off = new Set(quiet.map((l) => l.laptop)), mine = new Set(humanPerms().map((p) => p.worker_id));
    const all = [
      // Its supervisor's own finding (ADR 0022 §3), never a guess here from how long it has been quiet.
      ...running().filter((w) => w.stalled === true && !off.has(w.laptop) && !mine.has(w.id)).map((w) => { const ss = sessionOf(w); return { kind: "stalled", what: "Agent stalled", key: w.project,
        text: `${w.name} hasn’t taken a turn${ss ? `, on ${ss.feature} ${declaredStep(w)}` : ""}`, at: w.last_event_at ?? w.started_at, href: agentHref(w) }; }),
      ...quiet.map((l) => { const n = livePending(l).filter((p) => p.tier === "human").length, on = knownProjects().filter((p) => laptopsOf(p.key).includes(l.laptop)).map((p) => p.name);
        return { kind: "quiet", what: "Laptop quiet", where: on.length > 2 ? plural(on.length, "project") : on.join(", "), at: l.at, href: "#laptops",
          text: `${l.laptop} stopped reporting${n ? `; ${plural(n, "request")} for you wait${n === 1 ? "s" : ""} until it does` : ""}` }; }),
      ...(day.reply?.projects ?? []).flatMap((row) => [
        // A check that failed twice on one branch is one problem, its last failure's.
        ...row.stuck.ci.filter((c, i, all) => inDay(c.ended_at) && all.findIndex((d) => d.source === c.source && d.name === c.name && d.branch === c.branch) === i).map((c) => { const x = stuckCi(c), land = x.label === "Land failed"; return { kind: land ? "land" : "ci", what: x.label, key: row.project, text: x.text, at: x.at, ...progress(row.project, land ? "plands" : "pci") }; }),
        ...row.stuck.runs.filter((r) => inDay(r.ended_at)).map((r) => { const x = stuckRun(r); return { kind: "run", what: x.label, key: row.project, text: x.text, title: x.meta, at: x.at, ...(r.session ? onSession(row.project, r.session) : progress(row.project, "plate")) }; }),
        ...held(row),
      ]),
    ].sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || Date.parse(b.at) - Date.parse(a.at));
    const more = (day.reply?.projects ?? []).reduce((n, r) => n + ["runs", "ci", "idle_sessions", "idle_features", "answered_holding"].reduce((m, k) => m + (r.more?.[`stuck.${k}`] ?? 0), 0), 0);
    // None is said by there being no heading: so while that isn't known, the heading stands and says so.
    const say = !day.reply ? (whyUnread() ? ui.failed("What is stuck couldn’t be read.", null, { at: "box" }) : ui.reading("Reading what is stuck…", "box", 3)) : old() ? asOf("What is stuck") : null;
    if (!all.length && !say) return null;
    const [shown, rest] = firstOf("problems", all);
    return ui.section("Problems", { cls: "ov-prob", dataset: { any: String(all.length > 0) } },
      all.length ? h("ul", { class: "pb", id: "problems" }, shown.map((x) => h("li", { dataset: { kind: x.kind } }, h("a", { href: x.href, title: x.title ?? null, onclick: x.go ?? null },
        ui.tile("bad", ICON[x.kind]), h("b", null, x.what), h("span", { class: "pb-a" }, age(x.at)), h("span", { class: "pb-t" }, whole(x.text)), h("span", { class: "pb-w" }, x.where ?? projectName(x.key)))))) : null,
      rest, more ? muted(`and ${more} more, older.`) : null, say);
  }

  // ---------- done in the last 24 hours ----------

  function done() {
    const rows = day.reply?.projects ?? [];
    const all = rows.flatMap((row) => [
      ...row.done.features.filter((f) => f.type === "increment" && inDay(f.at)).map((f) => ({ key: row.project, ref: f.ref, title: f.title, at: f.at, what: "", href: featureHref(row.project, f.ref) })),
      ...row.done.releases.filter((r) => inDay(r.closed_at)).map((r) => ({ key: row.project, ref: r.ref, title: titleOf(r), at: r.closed_at, what: " release", href: tabHref(row.project, "roadmap") })),
    ]).sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
    const more = rows.reduce((n, r) => n + (r.more?.["done.features"] ?? 0) + (r.more?.["done.releases"] ?? 0), 0), [shown, rest] = firstOf("done", all);
    return ui.section("Done in the last 24 hours", { cls: "ov-done" }, h("div", { class: "box" },
      all.length ? h("ul", { class: "ov-rows", id: "done" }, shown.map((x) => h("li", { dataset: { ref: x.ref } }, h("a", { class: "nd dn", href: x.href }, ui.mark("done"), h("span", { class: "nd-t" }, h("b", null, x.ref), " ", x.title), h("span", { class: "nd-age" }, age(x.at)),
        h("span", { class: "nd-m" }, `${projectName(x.key)}${x.what} · ${at(Math.floor(Date.parse(x.at) / 60_000) * 60_000)}`))))) : null,
      rest, more ? muted(`and ${more} more, older, on each project’s Roadmap.`) : null,
      !day.reply ? (whyUnread() ? ui.failed("What was done couldn’t be read.", null, { at: "box" }) : ui.reading(undefined, "box", 2)) : old() ? asOf("What was done") : all.length ? null : none("Nothing done in the last 24 hours.")));
  }

  // ---------- the page ----------

  /** On a phone one column in this order; from 960 px as style.css places them (.ov). */
  function view() {
    if (svc.projects && !ov.rows && !ov.loading && !ov.error) loadOverview();
    // Read again on the draw each minute's refresh brings.
    if (live() && (svc.projects || ov.rows) && !day.loading && Date.now() - day.last > 55_000) load();
    const down = boardError();
    const again = () => { if (!svc.projects) void loadProjects(); else void loadOverview(); void load(); render(); };
    return ui.screen({ title: "Overview", face: week("#usage") }, { // One banner for whatever couldn't be read, and its Retry reads all of it: the parts only say that they weren't.
      banners: down ? boardDown(down, again) : day.error && !day.reply ? ui.failed("Part of the board couldn’t be read", day.error, { retry: again }) : null, body: [
      h("div", { class: "ov" },
        needs(), problems(),
        agentsPart(),
        ui.section("Projects", { cls: "ov-proj" },
          h("div", { class: "plist", id: "plist" }, ov.rows?.length ? ov.rows.map(projectRow)
            : down ? ui.failed("The board's projects couldn't be read.", null, { at: "page" }) : ov.rows ? ui.empty("No project's board yet.") : ui.reading(undefined, "page", 0, [240, 240])),
          ov.rows?.length && pageLate() ? ui.dated(lateWords(), "box") : null),
        done()),
    ] });
  }

  return { view, week, weekTurned, changed };
}
