// A project's page (BOB-372; design/BOB-363/spec.md, "A project"): its head and four tabs. Progress is drawn here;
// Roadmap, Features and Triage are the dashboard's own views, given by app.js, in this frame. The library's frame is
// here too, since it has the same head. One class per part, named by what it is, so a restyle is CSS first (BOB-363).

import { TABS, libHref, projectHref, tabHref } from "./addresses.js";
import { releaseIn } from "./track.js";

/** How far back the page looks: its sessions, what settled, its usage. */
export const PAGE_DAYS = 14;
/** How many asks, sessions, checks, lands and settled problems show before Show all. */
const FIRST = { asks: 4, sessions: 8, checks: 6, lands: 6, settled: 6 };

/** On the dashboard's own helpers and state; `tabs` draws Roadmap, Features and Triage, each from the project's record. */
export function projectPages(app) {
  const {
    h, ui, button, state, svc, ov, library, drawing, holdingAsks, tabs, workers, running, keptRead, usageRead, usageTz, render, loadOverview, loadRoadmap, roadmapOf,
    unread, noProjects, boardError, staleBanners, cutOff, cutBanner, fromWords, readWhen, knownProjects, shortName, poOf, plural, releaseName, whereStands, onFeature,
    whoNames, ranName, featureHref, featLink, runningOf, needsItems, needItem, ciRow, cutLine, whole, settledOf, sessionKey, stepName, span, lasting,
    stClock, details, localDay, dayStart, brokerNow, wordDay, fmtTokens, tokensWord, usageSoFar, usageFigures, weighSwitch,
    runOutcome, runFigure, runTokens, workerTokens, withLive, toSession, upTo2, nobodyOn,
  } = app;

  // ---------- the address ----------

  /** `#project/<key>/<tab>[/edit]`, and the library's `#library/<key>/…` (tab null); null on any other page. */
  function route() {
    const [v, key, tab, mode] = location.hash.slice(1).split("?")[0].split("/");
    if (v === "library") return { key: key || null, tab: null, edit: false };
    if (v !== "project") return null;
    return { key: key || null, tab: TABS.some(([t]) => t === tab) ? tab : "progress", edit: mode === "edit" };
  }
  const shows = (key) => route()?.key === key;
  const showsTab = (key, ...names) => shows(key) && names.includes(route().tab);

  // ---------- its reads ----------

  const pageRead = (key, again = false) => keptRead({ op: "project", project: key, days: PAGE_DAYS, tz: usageTz() }, key, () => showsTab(key, "progress", "triage"), again);
  /** The status read over the page's days, for what settled by itself. Its start is a day's, so the read is one and the same all day. */
  const settledRead = (key, again = false) => keptRead({ op: "status", project: key, since: new Date(dayStart(localDay(brokerNow() - (PAGE_DAYS - 1) * 86_400_000))).toISOString() }, key, () => showsTab(key, "progress"), again);

  // ---------- the frame: the way back, the name, who leads it, the Library; the tabs ----------

  /** "Lead Mario, on mbp-1. Product owner Peach": only what the project's record says. */
  function leads(p) {
    const [lead, laptop] = p?.lead?.split("@") ?? [], po = p?.po ? shortName(p.po) : null;
    if (!lead && !po) return null;
    return h("span", { class: "p-who muted" }, lead ? ["Lead ", lead, laptop ? [", on ", h("a", { href: "#laptops" }, laptop)] : null] : null, po && po !== lead ? `${lead ? ". " : ""}Product owner ${po}` : null);
  }
  /** The four tabs; Triage has its count once it is known. */
  function tabBar(key, name, now) {
    const n = ov.error ? null : ov.rows?.find((o) => o.project.key === key)?.backlog.items;
    return h("div", { class: "p-tabs" }, h("nav", { "aria-label": `${name}'s pages` }, TABS.map(([t, say]) =>
      h("a", { href: tabHref(key, t), "aria-current": t === now ? "page" : null, "data-fk": `tab/${t}` }, say, t === "triage" && n ? [" ", h("span", { class: "count" }, n)] : null))));
  }
  /** A project this page doesn't know of: what the board says about it, or that it is being read. */
  function unknown(key) {
    if (!svc.projects) return unread();
    const r = pageRead(key);
    return r.error ? ui.failed(`${key} couldn't be read`, r.error, { retry: () => { pageRead(key, true); render(); } }) : ui.reading();
  }

  function view() {
    if (!svc.projects && !svc.error) return ui.screen({ up: ["#overview", "Overview"], title: "Reading…" }, { body: [unread()] });
    const { key, tab, edit } = route();
    if (!key) return ui.screen({ up: ["#overview", "Overview"], title: "Projects" }, { body: [noProjects()] });
    if (svc.projects && !ov.rows && !ov.loading && !ov.error) loadOverview();
    const known = knownProjects().find((p) => p.key === key), page = known ? null : pageRead(key).reply;
    const p = page?.project ?? known, name = p?.name ?? key;
    const head = { at: "bar", up: ["#overview", "Overview"], title: name, sub: leads(p), aside: p ? h("a", { class: "btn p-lib", href: libHref(key) }, ui.icon("book"), "Library") : null };
    if (!p) return ui.screen(head, { body: [unknown(key)] });
    // Casper's gates read the list of projects; without it nothing on these three is drawn.
    const body = tab === "progress" ? progress(key, p) : svc.projects ? tabs[tab](p, edit, tab === "triage" ? { line: ready(key), known: !!pageRead(key).reply, again: () => pageRead(key, true) } : null) : [unread()];
    return ui.screen({ ...head, tabs: tabBar(key, name, tab) }, { over: staleBanners(), banners: cutBanner(), body });
  }

  /** The library in the same head, one step under its project; another project keeps the section (BOB-212 spec §4). */
  function viewLibrary() {
    if (!svc.projects && !svc.error) return ui.screen({ up: ["#overview", "Overview"], title: "Reading…" }, { body: [unread()] });
    const at = library.route();
    if (!at?.key) return ui.screen({ up: ["#overview", "Overview"], title: "Projects" }, { body: [noProjects()] });
    const { key, section } = at, p = knownProjects().find((x) => x.key === key), name = p?.name ?? key, title = `${name}'s library`;
    document.title = `${name} library${section ? ` · ${section}` : ""} · BobNet`;
    const others = svc.projects?.length > 1 ? h("div", { class: "bar-row lib-of" }, h("span", { class: "seg projects", role: "group", "aria-label": "Whose library" }, svc.projects.map((q) =>
      h("button", { type: "button", "aria-pressed": String(q.key === key), onclick: () => (location.hash = libHref(q.key, section)) }, q.name)))) : null;
    const head = { at: "bar", up: [projectHref(key), name], title, sub: p ? library.asOf(key) ?? (library.waits(key) ? h("span", { class: "fresh" }, "Reading the library…") : null) : null };
    return p ? ui.screen(head, { over: [others, staleBanners()], banners: cutBanner(), body: library.view(p) }) : ui.screen(head, { over: others, body: [unknown(key)] });
  }

  // ---------- Progress ----------

  /** A card of the page: its name, how many (left out while that isn't known), where it leads, what it holds. */
  const card = (cls, title, n, link, ...kids) => ui.section(title, { cls, n, link, card: true }, ...kids);
  /** What stands last in an element: where a card leads for the rest, under it; an icon after its words. */
  const onward = (el, foot) => { if (foot) el.append(foot); return el; };
  /** In a card: that nothing is there, that it is read, that it couldn't be, and that what shows is from before. */
  const none = (title, ic) => ui.empty(title, null, { at: "card", ic }), wait = (words) => ui.reading(words, "card", 3), broken = (title) => ui.failed(title, null, { at: "card" });
  const behind = (words, at) => ui.dated(`${words} couldn't be read again. ${fromWords(at)}`);
  /** The first of a list, and Show all while there are more. */
  function firstOf(id, list, n, what) {
    if (state.open.has(id) || list.length <= n) return [list, null];
    return [list.slice(0, n), onward(button(`Show all ${list.length}${what ? ` ${what}` : ""}`, "more-t all", () => { state.open.add(id); render(); }), ui.icon("down"))];
  }

  function progress(key, p) {
    const r = pageRead(key), page = r.reply, s = settledRead(key);
    const retry = () => { pageRead(key, true); settledRead(key, true); if (svc.roadmaps.get(key)?.error) loadRoadmap(key); render(); };
    const reading = (part) => (r.error ? broken(`${part} couldn't be read.`) : wait());
    // `usage` is the page's fourteen days, read on their own: they weigh a running run too.
    const u = usageRead(key, PAGE_DAYS), weights = u.reply?.weights;
    return [
      // Cut off, the page says so once, above.
      r.error && !(page && cutOff()) ? ui.failed(page ? "The board couldn't be read again" : "The board couldn't be read",
        page ? `${r.error} Its release, sessions and lands are from ${readWhen(r.read)}.` : `${r.error} Its release, sessions and lands aren't shown.`, { retry }) : null,
      // In one column in this order; from 960 px the release and the lists beside the rest (style.css, .prog).
      h("div", { class: "prog" },
        h("div", { class: "prog-release" }, releaseCard(key, page, reading), nothingReady(p, page)),
        h("div", { class: "prog-now" }, needsCard(key), agentsCard(key, page)),
        h("div", { class: "prog-lists" }, featuresCard(key, page, reading), card("plate", "Sessions", `last ${PAGE_DAYS} days`, null, page ? lately(key, page, weights) : reading("Its sessions"))),
        h("div", { class: "prog-rest" }, checksCard(key), landsCard(key, page, reading), settledCard(key, s), usageCard(key, u))),
    ];
  }

  /** The current release, named by its heading, and how far it is, as on the Overview's row: its figures, a block per feature, and what is open with its sessions (track.js). */
  function releaseCard(key, page, reading) {
    const rel = page?.release, row = ov.rows?.find((o) => o.project.key === key), features = page ? roadmapOf(key)?.features : null;
    const releaseOf = (ref) => { const f = features?.find((x) => x.ref === ref); return f ? f.release : row ? releaseIn(row, ref) : undefined; };
    return card("prel", rel ? h("span", { class: "rel-line" }, h("b", null, releaseName(rel))) : "Current release", null, [tabHref(key, "roadmap"), "Roadmap"],
      !page ? reading("Its release") : [
        // An earlier one all done, as on the Overview's row.
        (page.done_unclosed ?? []).map((x) => drawing.doneBox(key, x.ref, null)),
        drawing.progress(key, { release: rel, tracks: page.tracks, open: row?.open ?? null, releaseOf, asks: holdingAsks(key) })]);
  }
  /** Its next feature can't start: the PO's to act on, so it is said here and not only on Triage. */
  function nothingReady(p, page) {
    const rel = page?.backlog.release;
    return rel && rel.ready === 0 && rel.todo > 0 ? ui.banner("unready", `Nothing in ${rel.ref} is Ready`, [`No session can start on its next feature until ${poOf(p)} makes it Ready.`]) : null;
  }

  function needsCard(key) {
    const waits = needsItems().filter((x) => x.project === key).sort((a, b) => Number(b.blocking) - Number(a.blocking)), fresh = ov.waits && !ov.error;
    const [shown, more] = firstOf(`asks/${key}`, waits, FIRST.asks, "");
    return onward(card("pwaits", "Needs you", (fresh && waits.length) || null, null,
      waits.length ? [h("ul", { class: "lines" }, shown.map((x) => needItem(x, { compact: true, project: false }))), more] : fresh ? ui.empty("Nothing here needs you.", null, { at: "card", good: true, ic: "check" }) : null,
      fresh ? null : !boardError() ? wait() : ov.waits ? behind("What needs you", ov.at) : broken("What needs you couldn't be read.")),
      waits.length ? h("a", { class: "more-t", href: "#needs", onclick: () => (state.waitsProject = key) }, "Answer them on Needs you", ui.icon("arrow")) : null);
  }
  /** Who runs is the laptops' to say: before they have, nobody is said to run. */
  function agentsCard(key, page) {
    const on = running().filter((w) => w.project === key).length;
    return card("prun", "Agents running", on || null, null, state.refreshed === null && !on ? wait("Reading who runs…") : runningOf(key, page));
  }

  // ---------- its release's features ----------

  /** The state its disc shows: an ask of his that holds it comes before its open session. */
  function featureState(key, f) {
    if (f.status === "Done") return "done";
    if (holdingAsks(key).some((w) => w.feature === f.ref || w.holds.items.includes(f.ref))) return "waiting";
    return f.open_since ? "going" : { "In Progress": "nobody", "In Review": "review", Ready: "ready" }[f.status] ?? "draft";
  }
  /**
   * A feature, one link: its id, title, where it stands and who is on it; a row of Progress, the Roadmap and Features. `ord`: its
   * number, before it; `asks`: the refs of what waits on him in it; `release`: the one it is in, named; `pick`: his gate on it, a list in the arrow's place.
   */
  function featureRow(key, f, { ord = null, asks = [], release, pick = null } = {}) {
    const on = onFeature(key, f.ref), st = featureState(key, f), href = featureHref(key, f.ref), refs = asks.length ? `waits on you: ${upTo2(asks)}` : null;
    return h("li", { class: f.status === "Done" ? "done" : f.open_since ? "is-open" : null, dataset: { ref: f.ref } }, ord, ui.mark(st, "s"),
      h("span", { class: "ft-l" }, h("a", { class: "id", href }, f.ref), h("a", { class: "ft", href }, f.title)),
      // Ready, draft and done are said by where it stands.
      ["waiting", "going", "nobody", "review"].includes(st) ? ui.word(st, st === "waiting" && refs ? refs : undefined) : null,
      h("span", { class: "fs" }, h("span", { class: "stands" }, whereStands(f)), on.length ? h("span", { class: "on-f" }, " · ", whoNames(on), " on it") : null,
        release === undefined ? null : h("span", { class: "in-r" }, ` · ${release ? releaseName(release) : "Not in a release"}`),
        refs && st !== "waiting" ? h("span", { class: "warn-t" }, ` · ${refs}`) : null),
      pick ?? ui.icon("right", "go"));
  }
  function featuresCard(key, page, reading) {
    const rel = page?.release, road = rel ? roadmapOf(key) : null, all = [tabHref(key, "features"), "All features"];
    if (!rel) return card("pfeats", "Features", null, all, page ? none("No open release.", "flag") : reading("Its features"));
    const fs = road && !road.error ? road.features.filter((f) => f.release === rel.ref) : null, title = `Features in ${rel.ref}`;
    if (!fs) return card("pfeats", title, null, all, road?.error ? broken("Its features couldn't be read.") : wait("Reading its features…"));
    const id = `pdone/${key}/${rel.ref}`, done = fs.filter((f) => f.status === "Done").length, every = !done || state.open.has(id), ul = `features-${key}`;
    const fold = done ? h("button", { type: "button", class: "more-t all pdone", "aria-expanded": String(every), "aria-controls": ul, "data-fk": id, onclick: () => { if (!state.open.delete(id)) state.open.add(id); render(); } },
      ui.mark("done", "s"), h("span", null, h("b", null, done), " done"), ui.icon("down")) : null;
    return card("pfeats", title, fs.length || null, all, fs.length
      ? [fold, h("ul", { class: "flist", id: ul }, fs.filter((f) => every || f.status !== "Done").map((f) => featureRow(key, f)))]
      : none("No features in this release yet."));
  }

  // ---------- its sessions of the last days, and what each found ----------

  /** One run: who, on what, how it ended and its tokens. A lost one's are unknown, never 0. */
  function runLi(key, r, w, weights) {
    return h("li", { dataset: { run: r.id, outcome: r.ended_at ? r.outcome ?? "ended" : "running" } },
      ranName(r, key), h("span", { class: "muted r-on" }, `${r.role} · ${r.model ?? "default model"}${r.effort ? ` · ${r.effort}` : ""}`),
      h("span", { class: "r-out" }, runOutcome(r)),
      h("span", { class: "r-tok" }, runTokens(r, w, weights)));
  }
  /** Who ran, each once: "Marvin, Rosa and 4 more". Who only answered a consult isn't said, unless nobody else ran. */
  function whoRan(runs) {
    const work = runs.filter((r) => !(r.outcome === "stopped" && r.outcome_reason === "consult answered"));
    const names = [...new Set((work.length ? work : runs).map((r) => r.agent))], more = names.length - 2;
    return names.length > 3 ? `${names[0]}, ${names[1]} and ${more} more` : names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0] ?? null;
  }
  /** A session's tokens; null with no run, as none is known then. What isn't known is never 0; a running run the switch can't weigh yet is said raw. */
  function sessionTokens(x, runs, weights) {
    if (!runs.length) return null;
    const byId = new Map(workers().map((w) => [w.id, w])), figures = runs.map((r) => runFigure(r, byId.get(r.id), weights));
    const raw = runs.reduce((n, r, i) => n + (figures[i] === null && !r.ended_at && byId.has(r.id) ? workerTokens(byId.get(r.id)) : 0), 0), known = figures.some((v) => v !== null);
    if (!known && !raw) return "tokens unknown";
    const sum = known || !raw ? fmtTokens(figures.reduce((n, v) => n + (v ?? 0), 0)) : null;
    return `${[sum, raw ? `${fmtTokens(raw)} raw` : null].filter(Boolean).join(" and ")}${x.ended_at ? "" : " so far"}`;
  }
  /** One session, folded: a link to it on its feature's page, where its runs, its summary and its consults are. */
  function latelyLi(key, x, weights) {
    const ss = x.session, runs = withLive(key, ss, x.runs), open = !x.ended_at, c = x.close, who = whoRan(runs), tokens = sessionTokens(x, runs, weights);
    const found = c ? [c.blockers ? plural(c.blockers, "blocker") : null, c.majors ? plural(c.majors, "major") : null, c.sent_back ? `${c.sent_back} sent back` : null].filter(Boolean).join(" · ") : "";
    // Each piece stands by itself (style.css); the space is for what reads the row out.
    const said = [ui.word(open ? "going" : "closed"), open ? h("span", { class: "lt-at" }, "open for ", lasting(x.started_at)) : null, open && nobodyOn(key, ss) ? h("span", { class: "lt-at" }, "nobody on it now") : null, who ? h("span", { class: "lt-who" }, who) : null,
      found ? h("span", { class: "outcome" }, found) : null, tokens ? h("span", { class: "lt-tok" }, tokens) : null].filter(Boolean);
    return h("li", { class: open ? "is-open" : null, dataset: { session: sessionKey(ss) } },
      h("a", { class: "lt", href: featureHref(key, ss.feature), onclick: () => toSession(ss) }, ui.mark(open ? "going" : "closed", "s"),
        h("span", { class: "lt-h", title: `${ss.feature} ${x.feature_title}` }, h("b", null, stepName(ss)), " ", h("span", { class: "id" }, ss.feature), " ", h("span", { class: "ft-t" }, x.feature_title)),
        open ? null : h("span", { class: "lt-at", title: span(x.started_at, x.ended_at) }, wordDay(localDay(Date.parse(x.ended_at)))),
        h("span", { class: "lt-m" }, said.map((y) => [y, " "]))));
  }
  /** The page's sessions, newest activity first, then the runs outside any. */
  function lately(key, page, weights) {
    const all = page.sessions, [shown, more] = firstOf(`lately/${key}`, all, FIRST.sessions, "sessions");
    const others = page.other_runs, byId = new Map(workers().map((w) => [w.id, w]));
    if (!all.length && !others.length) return none(`Nobody ran in the last ${PAGE_DAYS} days.`, "agents");
    const sum = others.reduce((n, r) => n + (runFigure(r, byId.get(r.id), weights) ?? 0), 0);
    return [
      all.length ? h("ul", { class: "lately" }, shown.map((x) => latelyLi(key, x, weights))) : null,
      more,
      !more && page.more?.sessions ? cutLine(page.more.sessions, false, h("a", { href: tabHref(key, "roadmap") }, "on the Roadmap")) : null,
      others.length ? details(`others/${key}`, { class: "others" }, ui.summary(`${plural(others.length + (page.more?.other_runs ?? 0), "run")} outside any session`, h("span", { class: "muted" }, ` · ${fmtTokens(sum)}`)),
        h("ul", { class: "runs" }, others.map((r) => runLi(key, r, byId.get(r.id), weights)))) : null,
    ];
  }

  // ---------- checks, lands, what settled, usage ----------

  function checksCard(key) {
    const row = ov.rows?.find((o) => o.project.key === key), ci = row?.ci?.filter((wf) => wf.runs.length);
    // The one that ran last comes first, one going on now before it: some projects have a check per commit, and only the first few show.
    const ran = (wf) => (wf.runs[0].ended_at ? Date.parse(wf.runs[0].ended_at) : Infinity), newer = (a, b) => (ran(a) === ran(b) ? 0 : ran(b) - ran(a));
    const [shown, more] = firstOf(`checks/${key}`, [...(ci ?? [])].sort(newer), FIRST.checks, "checks");
    return card("pci", "Checks", null, null,
      ci?.length ? [h("ul", { class: "ci-list" }, shown.map((wf) => ciRow(wf))), more] : ci && !ov.error ? none("No check has run yet.", "ci") : null,
      ov.error ? (ci ? behind("Its checks", ov.at) : broken("Its checks couldn't be read."))
        : ci ? null : (ov.rows ? none("Its checks aren't known: this BobNet doesn't send them.", "ci") : wait()));
  }

  /** A feature's id and its session's step, or that it was in none. */
  const during = (key, ss) => (ss ? [featLink(key, ss.feature), stepName(ss)] : "outside any session");
  function landsCard(key, page, reading) {
    const name = (n) => card("plands", "Lands", "last 24 hours", null, ...n);
    if (!page) return name([reading("Its lands")]);
    if (!page.lands) return name([none("Its lands aren't known: this BobNet doesn't send them yet.", "land")]);
    if (!page.lands.length) return name([none("No land in the last 24 hours.", "land")]);
    const [shown, more] = firstOf(`lands/${key}`, page.lands, FIRST.lands, "lands");
    return name([h("ul", { class: "ended" }, shown.map((l) =>
      h("li", { dataset: { status: l.status } }, ui.mark(l.status === "passed" ? "landed" : l.status), h("span", { class: "e-t" }, l.agent ? [ranName(l, key), "'s land"] : "A land"), h("time", null, stClock(l.ended_at)),
        h("span", { class: "e-m muted" }, ui.word(l.status === "passed" ? "landed" : l.status), " · ", during(key, l.session))))), more,
    !more && page.more?.lands ? cutLine(page.more.lands, false, null) : null]);
  }

  /** Problems that ended without him: a run lost or failed and run again, a land or check that passed after, an answer taken up. */
  function settledCard(key, s) {
    const name = (...kids) => card("psettled", "Settled by itself", `last ${PAGE_DAYS} days`, null, ...kids);
    const row = s.reply?.projects.find((x) => x.project === key), list = row?.stuck.settled;
    if (!list) return name(s.error ? broken("What settled couldn't be read.") : s.reply ? none("What settled isn't known.") : wait());
    const again = s.error ? behind("It", s.read) : null;
    if (!list.length) return name(again ?? none(`No problem settled in the last ${PAGE_DAYS} days.`));
    const [shown, more] = firstOf(`settled/${key}`, list, FIRST.settled, "settled");
    return name(again, h("ul", { class: "ended" }, shown.map((x) => { const e = settledOf(x);
      return h("li", null, ui.mark("settled"), h("span", { class: "e-t" }, e.text), h("time", null, stClock(x.settled_at)), h("span", { class: "e-m muted" }, "settled", e.ref ? [" · ", featLink(key, e.ref)] : null)); })), more,
    !more && row.more?.["stuck.settled"] ? cutLine(row.more["stuck.settled"], false, null) : null);
  }

  /** Fourteen days as one picture that leads to Usage, where a day is picked (design/BOB-363/spec.md, Daisy's choice 6). */
  function usageCard(key, u) {
    const series = u.reply && usageSoFar(u.reply, key), days = u.reply?.days, to = `#usage/${key}`;
    const retry = button("Retry", "u-retry", () => { usageRead(key, PAGE_DAYS, true); render(); });
    const down = u.error ? [series ? ui.dated(`Usage couldn't be read again. ${fromWords(u.read)}`, "text") : ui.failed("Usage couldn't be read.", u.error, { at: "text" }), retry] : null;
    const name = (...kids) => card("puse", "Usage", `last ${PAGE_DAYS} days`, null, down, ...kids, weighSwitch(), h("a", { class: "more-t", href: to }, "Each day, session and agent", ui.icon("arrow")));
    if (!series) return name(down ? null : u.reply ? none("Its usage isn't known.", "usage") : wait("Reading usage…"));
    const { vals, total } = usageFigures(series, days), max = Math.max(...vals, 1);
    return name(h("p", { class: "u-sum" }, h("b", null, fmtTokens(total)), ` ${tokensWord()}`),
      h("a", { class: "spark", href: to, "aria-label": `${PAGE_DAYS} days of tokens, the most ${fmtTokens(Math.max(...vals))} in a day. Open ${series.name} on Usage` },
        vals.map((v, i) => h("i", { class: i === vals.length - 1 ? "now" : null, style: `height:${v ? Math.max(3, (v / max) * 100).toFixed(1) : 0}%` }))),
      h("p", { class: "spark-l muted" }, h("span", null, wordDay(days[0])), h("span", null, `today, so far ${fmtTokens(vals.at(-1))}`)));
  }

  // ---------- Triage's health ----------

  /** What is ready to start and what lacks criteria, for the top of Triage; until read, or when it can't be, that is what it says. */
  function ready(key) {
    const r = pageRead(key), page = r.reply;
    if (!page) return r.error ? ui.failed("What is ready couldn't be read.", null, { at: "health", retry: button("Retry", "more-t", () => { pageRead(key, true); render(); }) }) : ui.reading("Reading what is ready…", "health", 1);
    const n = whole(page, "backlog.ready", page.backlog.ready), bare = whole(page, "backlog.no_criteria", page.backlog.no_criteria);
    return h("p", { class: "h-ready", dataset: { none: String(!n) } },
      // Its disc stands before the words (style.css).
      h("span", null, n ? [h("b", null, `${plural(n, "feature")} ready`), " to start"] : h("b", { class: "warn-t" }, "Nothing is ready to start"), bare ? `, ${bare} without criteria` : "",
        r.error ? h("span", { class: "muted" }, ` (as of ${readWhen(r.read)}; it couldn't be read again)`) : null),
      h("a", { href: tabHref(key, "features") }, "Features"), n ? ui.mark("done", "s") : ui.caution());
  }

  return { view, viewLibrary, route, shows, featureRow, featureState };
}
