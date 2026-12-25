// Agents (BOB-375; design/BOB-359/spec.md, "Agents" and "An agent"; design/BOB-363/spec.md, "Agents"): a line per running
// agent with its state, step, context and flags, the Agents screen, and an agent's own page. What a supervisor doesn't send
// (an older one's growth, stalled, idle, times) is left out or said not to be known, never guessed (ADR 0022 §3, §5).
// Nothing here stops an agent by itself: a flag is only a flag.

/** Context: over the first a flag in amber, over the second in red. */
export const AMBER = 150_000, RED = 200_000;
/** Growing fast: this much or more in the last 10 minutes. */
export const FAST = 40_000;
/** Heavy: this many times the usual tokens or more, against a usual resting on at least ENOUGH sessions. */
export const TWICE = 2, ENOUGH = 5;
/** The scale of a context's bar, and of its line until a context is larger. */
const FULL = 240_000;
/** How long what was read of the projects' past runs stands before the Agents screen reads it again. */
const LAST_MS = 2 * 60_000;
const PAST_DAYS = 14;

export const toneOf = (context) => (context > RED ? "bad" : context > AMBER ? "warn" : "ok");
/** Cut, not rounded: 1.96 times never says 2.0. */
const times = (r) => (Math.floor(r * 10 + 1e-9) / 10).toFixed(1);

/** Where its context started: the first call's, once it is known to be there (ADR 0022 §3); null when it isn't. */
export const startOf = (w) => (w.ctx?.length && (w.ctx_even || w.calls === w.ctx.length) ? w.ctx[0] : null);
/** Its context now; null before its first call. */
export const contextOf = (w) => (w.calls || w.ctx?.length ? w.context ?? w.ctx?.at(-1) ?? null : null);

/** On the dashboard's own helpers and state. */
export function agentPages(app) {
  const {
    h, s, button, state, ov, boardOp, scheduleRender, render, act, brokerNow, staleReport, cutOff, heardAt, heardWhen, cutBanner, running, workers, workerTokens, pendingAll, knownProjects, projectName, projectHref,
    whoOnly, waitsOnName, sessionOf, declaredStep, sessionLink, refsOf, spawnedLine, queuedLine, askOf, permId, permText, quietLaptops, usageTz, liveLine, callAt, modelLabel,
    fmtTokens, plural, clock, stClock, stAge, stAgo,
  } = app;
  const muted = (...text) => h("p", { class: "ov-say muted" }, ...text);
  /** What it waits on an answer to, his own first. */
  const asksFor = (w) => pendingAll().filter((x) => x.worker_id === w.id).sort((a, b) => (b.tier === "human") - (a.tier === "human"));
  const isQuiet = (w) => { const l = state.laptops.get(w.laptop); return !!l && staleReport(l); };
  /** When what its laptop said of it is true at: now, its laptop's last report, or while the page is cut off when that last heard. */
  const saidAt = (w) => (isQuiet(w) ? Date.parse(state.laptops.get(w.laptop).at) : heardAt());

  // ---------- its address: its name and laptop, so a link holds over its runs ----------

  const hrefOf = (name, laptop) => `#agent/${encodeURIComponent(name)}@${encodeURIComponent(laptop)}`;
  const agentHref = (w) => hrefOf(w.name, w.laptop);
  const same = (a, b) => a.name.toLowerCase() === b.name.toLowerCase() && (!a.laptop || !b.laptop || a.laptop.toLowerCase() === b.laptop.toLowerCase());
  function named() {
    let id = location.hash.slice(1).split("?")[0].split("/")[1] ?? "";
    try { id = decodeURIComponent(id); } catch {}
    const at = id.lastIndexOf("@");
    return at < 0 ? { name: id, laptop: null } : { name: id.slice(0, at), laptop: id.slice(at + 1) };
  }

  // ---------- what is said of it, the same everywhere ----------

  const isLead = (w) => { const lead = knownProjects().find((p) => p.key === w.project)?.lead; return !!lead && same(w, { name: lead.split("@")[0], laptop: lead.split("@")[1] }); };
  /**
   * Its state, the first that is true: waits on him, on its lead, stalled, waits on a run (`run`: its session's, where that is
   * read), idle, working. Stalled and idle are its supervisor's own findings; without them it is working, never a guess from
   * how long it has been quiet. While its laptop doesn't report, or the page is cut off, none of it is known.
   */
  function stateOf(w, run = null) {
    if (cutOff()) return { tone: "idle", text: "not known", title: "BobNet can’t be reached" };
    // `more`: on its line, which has no banner to say it.
    if (isQuiet(w)) return { tone: "idle", text: "not known", more: `, no report for ${stAge(state.laptops.get(w.laptop).at)}`, title: `${w.laptop} stopped reporting` };
    const asks = asksFor(w);
    if (asks[0]?.tier === "human") return { tone: "warn", text: "waits on you" };
    if (asks.length) return { tone: "idle", text: `waits on ${waitsOnName(w)}` };
    if (w.state !== "running") return { tone: "idle", text: w.state === "waiting-answer" ? "waits on an answer" : "waits on a permission" };
    if (w.stalled === true) return { tone: "bad", text: w.last_event_at ? `stalled, no turn for ${stAge(w.last_event_at)}` : "stalled" };
    if (run) return run.status === "failed" ? { tone: "bad", text: "CI failed" } : { tone: "run", text: run.source !== "slot" ? "waits on CI" : run.status === "queued" ? "waits for the run slot" : "waits on a run" };
    // A lead waits for a message; any other is between turns only while its own background work runs (ADR 0022 §3).
    if (w.idle === true) return { tone: "idle", text: !knownProjects().length ? "idle" : isLead(w) ? "idle, waits for a message" : "waits for its background work" };
    return { tone: "ok", text: "working" };
  }
  /** The step its session's name says, as its project's row marks it; outside a session, that it leads or has none. */
  const stepOf = (w) => declaredStep(w) ?? (isLead(w) ? "lead" : "no session");

  /**
   * Its tokens against the usual (ADR 0022 §5): the role's in the session so far, its ended runs' from the board and the
   * running ones' from their laptops. `known` false: the board's part isn't read or not sent, and `tokens` are this run's.
   */
  function tokensOf(w) {
    const own = workerTokens(w), kind = w.session?.split(" ")[1];
    if (!kind) return { session: false, tokens: own };
    const row = ov.rows?.find((o) => o.project.key === w.project);
    if (!row?.usual || !row.spent) return { session: true, known: false, tokens: own, why: ov.rows ? "its usual isn’t known" : ov.error ? "its usual couldn’t be read" : "reading its usual…" };
    const spent = row.spent.find((x) => x.role === w.role && `${x.session.feature} ${x.session.kind} ${x.session.label}` === w.session);
    const now = running().filter((y) => y.project === w.project && y.session === w.session && y.role === w.role).reduce((n, y) => n + workerTokens(y), 0);
    const u = row.usual.find((x) => x.role === w.role && x.kind === kind && x.tokens > 0), tokens = now + (spent?.tokens ?? 0), r = u ? tokens / u.tokens : 0;
    return { session: true, known: true, kind, tokens, lost: spent?.lost ?? 0, usual: u?.tokens ?? null, n: u?.sessions ?? 0, r, heavy: !!u && u.sessions >= ENOUGH && r >= TWICE };
  }
  const isFast = (w) => typeof w.grew_10m === "number" && w.grew_10m >= FAST && !isQuiet(w) && !cutOff();

  /** What stands out, only when it is known: context, growth, tokens. */
  function flagsOf(w) {
    const now = contextOf(w), t = tokensOf(w), out = [];
    if (now > AMBER) out.push([toneOf(now), "◆", `context over ${now > RED ? "200k" : "150k"}`, "context"]);
    if (isFast(w)) out.push(["warn", "↗", `growing fast, +${fmtTokens(w.grew_10m)} in 10 min`, "growth"]);
    if (t.heavy) out.push(["warn", "×", `${times(t.r)} times the usual tokens`, "tokens"]);
    return out.length ? h("span", { class: "ag-f" }, out.map(([tone, mark, text, flag]) => h("span", { class: "fl", dataset: { tone, flag } }, h("i", { "aria-hidden": "true" }, mark), text))) : null;
  }

  // ---------- a line per agent ----------

  const pct = (n, of = FULL) => `${Math.min(100, (n / of) * 100).toFixed(1)}%`;
  /** Its context: the lighter part is where it started, left out where that isn't known; the ticks are 150k and 200k. */
  function meter(w) {
    const now = contextOf(w), start = startOf(w);
    return h("span", { class: "cm", dataset: { tone: toneOf(now) } }, h("span", { class: "cm-n" }, h("b", null, now === null ? "–" : fmtTokens(now)), h("span", { class: "vh" }, now === null ? " no call yet" : ` of context${start === null ? "" : `, ${fmtTokens(start)} at the start`}`)),
      h("span", { class: "cm-b", "aria-hidden": "true" }, now === null ? null : h("i", { class: "now", style: `width:${pct(now)}` }), start === null ? null : h("i", { class: "start", style: `width:${pct(Math.min(start, now))}` }),
        h("u", { style: `left:${pct(AMBER)}` }), h("u", { class: "r", style: `left:${pct(RED)}` })));
  }
  /** On a wide Agents screen: its tokens, and the usual they are held against. */
  function tokensCell(w) {
    const t = tokensOf(w);
    return h("span", { class: "ag-t" }, h("b", null, fmtTokens(t.tokens)), " ", h("span", null, !t.session ? "this run" : !t.known ? `this run, ${t.why}` : !t.n ? "no usual yet" : `usual ${fmtTokens(t.usual)}${t.n < ENOUGH ? `, ${plural(t.n, "session")}` : ""}`));
  }
  /** One agent, the whole line a link to its page. */
  function line(w, wide, project) {
    const st = stateOf(w), flags = flagsOf(w);
    return h("li", { dataset: { worker: w.id, state: st.tone } }, h("a", { class: "ag", href: agentHref(w), "data-fk": `agent/${w.id}` },
      h("i", { class: "sd", dataset: { tone: st.tone }, "aria-hidden": "true" }),
      h("span", { class: "ag-n" }, whoOnly(w), " ", h("span", { class: "ag-on" }, `${project ? `${projectName(w.project)} · ` : ""}${stepOf(w)}`)), " ",
      h("span", { class: "ag-s", dataset: { tone: st.tone }, title: st.title ?? null }, st.text, st.more), " ", flags, " ", wide ? [tokensCell(w), " "] : null, meter(w), h("span", { class: "ag-c", "aria-hidden": "true" }, "›")));
  }
  const key = () => h("p", { class: "key-l" }, h("span", { class: "kx", "aria-hidden": "true" }, h("i"), h("i")), "Context: where it started, and now. The ticks are 150k and 200k.");
  /** `project` false: on its project's own page. */
  const lines = (ws, { wide = false, project = true } = {}) => [
    wide ? h("div", { class: "ag-hd", "aria-hidden": "true" }, h("span", null, "Agent"), h("span", null, "Tokens this session"), h("span", null, "Context")) : null,
    h("ul", { class: `ov-rows${wide ? " ag-full" : ""}` }, ws.map((w) => line(w, wide, project))), key()];

  /** Who runs, in the projects' order; one whose laptop hasn't reported for a day is no longer said to. */
  function onNow() {
    const order = knownProjects().map((p) => p.key), at = (w) => { const i = order.indexOf(w.project); return i < 0 ? order.length : i; }, gone = (l) => brokerNow() - Date.parse(l.at) > 24 * 3_600_000;
    return running().filter((w) => !gone(state.laptops.get(w.laptop))).sort((a, b) => at(a) - at(b) || (a.started_at ?? "").localeCompare(b.started_at ?? ""));
  }
  /** How many run, or nothing while that isn't known: one on a quiet laptop may have ended. */
  const count = (ws) => (state.refreshed === null || cutOff() || ws.some(isQuiet) || !ws.length ? "" : ws.length);
  /** From when a list is, while the page is cut off. */
  const since = () => (cutOff() ? muted(`This is from ${heardWhen()}.`) : null);
  /** The running ones in their box. Before the laptops are read, and while one is quiet, "none" isn't said of them. */
  function box(ws, wide, where = "") {
    if (state.refreshed === null) return h("div", { class: "box" }, muted(document.getElementById("conn").dataset.state !== "down" ? "Reading who runs…" : "Who runs isn’t known: BobNet can’t be reached."));
    const from = since();
    return h("div", { class: "box", id: "running" }, ws.length ? lines(ws, { wide }) : from ? null : muted(quietLaptops().length ? `No agent is running${where} on the laptops that report.` : `No agent is running${where}. One shows here as soon as it starts.`), from);
  }
  const efficiencyLink = () => h("a", { class: "h-link", href: "#efficiency", "data-fk": "efficiency" }, "Efficiency →");
  /** The Overview's part. */
  function part() {
    const ws = onNow();
    return h("section", { class: "ov-agents" }, h("div", { class: "h-row" }, h("h2", null, "Agents running ", h("span", { class: "count" }, count(ws))), efficiencyLink()), box(ws, false), queuedLine());
  }

  // ---------- when the others were last on ----------

  const past = { runs: null, failed: [], at: 0, loading: false };
  /** The projects' runs of the last days: a laptop's report has those that ended in the last 24 hours only. */
  async function loadPast() {
    if (past.loading || !knownProjects().length) return;
    Object.assign(past, { loading: true, at: Date.now() });
    const keys = knownProjects().map((p) => p.key);
    const got = await Promise.allSettled(keys.map((project) => boardOp({ op: "project", project, days: PAST_DAYS, tz: usageTz() })));
    const runs = got.flatMap((r, i) => (r.status !== "fulfilled" ? [] : [
      ...r.value.sessions.flatMap((x) => x.runs.map((run) => ({ ...run, project: keys[i], session: `${x.session.feature} ${x.session.kind} ${x.session.label}` }))),
      ...r.value.other_runs.map((run) => ({ ...run, project: keys[i], session: null }))]));
    const failed = keys.filter((_, i) => got[i].status !== "fulfilled");
    // What was read of a project that now fails stays.
    past.runs = [...runs, ...(past.runs ?? []).filter((r) => failed.includes(r.project))];
    Object.assign(past, { failed, loading: false });
    scheduleRender();
  }
  const readPast = () => { if (!past.loading && Date.now() - past.at > LAST_MS) void loadPast(); };
  /** An agent's last ended run, from the laptops' reports and the projects' records; null when none is known. */
  function lastOf(a) {
    const all = [...workers().filter((w) => w.ended_at).map((w) => ({ name: w.name, laptop: w.laptop, project: w.project, role: w.role, session: w.session, at: w.ended_at })),
      ...(past.runs ?? []).filter((r) => r.ended_at).map((r) => ({ name: r.agent, laptop: r.laptop, project: r.project, role: r.role, session: r.session, at: r.ended_at }))];
    return all.filter((r) => same(r, a)).reduce((m, r) => (!m || Date.parse(r.at) > Date.parse(m.at) ? r : m), null);
  }
  const stepName = (r) => (sessionOf(r) ? `${sessionOf(r).feature} ${declaredStep(r)}` : null);
  /** A supervisor keeps its roles on BobNet while nobody runs them, so their being online says nothing. */
  const isRole = (p) => !!p.client?.package.endsWith("/supervisor") || !!p.status?.startsWith("role · ");

  /** Every other agent BobNet knows: those online now, then by when they were last on. The supervisors themselves are on Laptops. */
  function others(on) {
    const seen = state.peers.filter((p) => p.name !== "supervisor").map((p) => ({ name: p.name, laptop: p.laptop, team: p.team, role: isRole(p), online: p.online, last_seen: p.last_seen }));
    for (const w of [...workers().filter((x) => x.ended_at), ...running()]) if (!seen.some((x) => same(x, w))) seen.push({ name: w.name, laptop: w.laptop, team: null, role: true, online: false, last_seen: null });
    const queued = workers().filter((w) => w.state === "queued");
    return seen.filter((a) => !on.some((w) => same(w, a)) && !queued.some((w) => same(w, a))).map((a) => {
      const run = lastOf(a), self = !a.role && a.online, at = run?.at ?? (a.role ? null : a.last_seen);
      const project = run?.project ?? knownProjects().find((p) => a.team && [p.key, p.name.toLowerCase()].includes(a.team.toLowerCase()))?.key ?? null;
      return { ...a, run, project, at, self, say: self ? "online" : at ? `last on ${stAgo(at)}` : past.runs === null ? "reading when it was last on…" : past.failed.length ? "when it was last on isn’t known" : `not on in the last ${PAST_DAYS} days` };
    }).sort((a, b) => b.self - a.self || Date.parse(b.at ?? 0) - Date.parse(a.at ?? 0) || a.name.localeCompare(b.name));
  }

  // ---------- the Agents screen ----------

  function viewAgents() {
    readPast();
    const every = onNow(), rest = others(every);
    const keys = knownProjects().filter((p) => [...every, ...rest].some((a) => a.project === p.key)), pick = keys.some((p) => p.key === state.agentsProject) ? state.agentsProject : "all";
    const mine = (a) => pick === "all" || a.project === pick, on = every.filter(mine), off = rest.filter(mine);
    const seg = (v, label) => h("button", { type: "button", "aria-pressed": String(pick === v), "data-fk": `agents/${v}`, onclick: () => { state.agentsProject = v; render(); } }, label);
    return [
      h("div", { class: "p-top" }, h("h2", { class: "p-h" }, "Agents"), efficiencyLink()),
      keys.length > 1 ? h("div", { class: "seg projects", role: "group", "aria-label": "Project" }, seg("all", "All"), keys.map((p) => seg(p.key, p.name))) : null,
      h("section", { class: "ag-on-now" }, h("h2", null, "Running ", h("span", { class: "count" }, count(on))), box(on, true, pick === "all" ? "" : ` on ${projectName(pick)}`), queuedLine(pick === "all" ? null : pick)),
      state.refreshed === null ? null : h("section", { class: "ag-off" }, h("h2", null, "Everyone else ", h("span", { class: "count" }, off.length || "")), h("div", { class: "box" }, off.length
        ? h("ul", { class: "ag-others", id: "others" }, off.map((a) => h("li", { dataset: { on: String(a.self) } }, h("i", { class: "sd", dataset: { tone: a.self ? "ok" : "idle" }, "aria-hidden": "true" }),
          h("span", null, h("b", null, a.name), " ", h("span", { class: "ag-on" }, [a.project ? projectName(a.project) : a.team, a.run?.role.toLowerCase() === a.name.toLowerCase() ? null : a.run?.role].filter(Boolean).join(" · "))), h("span", { class: "ag-l" }, a.laptop),
          h("span", { class: "ag-w" }, h("span", null, a.say), " ", h("span", null, a.self ? "not run by a supervisor" : a.run ? stepName(a.run) ?? "outside a session" : "")))))
        : cutOff() ? null : muted("Every agent BobNet knows is running."), since())),
      h("a", { class: "lap-l", href: "#laptops" }, h("span", null, h("b", null, "Laptops and rules"), " ", h("span", null, "Where agents run, and what each may write")), h("span", { "aria-hidden": "true" }, "›")),
    ];
  }

  // ---------- an agent's page ----------

  const back = () => h("a", { class: "back", href: "#agents" }, "‹ Agents");
  const lapLink = (laptop) => h("a", { href: "#laptops" }, laptop);
  const by = (w) => (w.role.toLowerCase() === w.name.toLowerCase() ? w.name : `${/^[aeiou]/i.test(w.role) ? "an" : "a"} ${w.role}`);

  function viewAgent() {
    const who = named(), w = running().filter((x) => same(x, who)).sort((a, b) => (b.started_at ?? "").localeCompare(a.started_at ?? ""))[0];
    if (!w) return [notRunning(who)];
    const st = stateOf(w), cut = cutOff(), quiet = !cut && isQuiet(w);
    return [h("div", { class: "pg", dataset: { worker: w.id } }, back(),
      h("div", { class: "pg-h" }, h("h2", { class: "p-h" }, w.name), h("span", { class: "o-st", dataset: { tone: st.tone } }, h("i", { class: "sd", dataset: { tone: st.tone }, "aria-hidden": "true" }), st.text),
        h("p", null, knownProjects().some((p) => p.key === w.project) ? h("a", { href: projectHref(w.project) }, projectName(w.project)) : w.project, w.role.toLowerCase() === w.name.toLowerCase() ? "" : ` · ${w.role}`, " · on ", lapLink(w.laptop)), flagsOf(w)),
      cutBanner(), quiet ? h("div", { class: "banner" }, h("b", null, `${w.laptop} stopped reporting`), h("span", null, `This is its last report, from ${stAgo(state.laptops.get(w.laptop).at)}.`), lapLink("Laptops →")) : null,
      h("div", { class: "dt" }, cut ? null : asksOf(w), context(w), spent(w), doing(w, cut || quiet)))];
  }
  function notRunning(who) {
    const name = [...workers(), ...state.peers].find((x) => same(x, who))?.name ?? who.name, run = lastOf({ ...who, name });
    if (state.refreshed !== null && !run) readPast();
    const link = run && sessionLink(run, stepName(run));
    return h("div", { class: "pg" }, back(), h("div", { class: "pg-h" }, h("h2", { class: "p-h" }, name || "No agent named"), who.laptop ? h("p", null, "on ", lapLink(who.laptop)) : null), cutBanner(),
      h("div", { class: "empty-card" }, state.refreshed === null ? "Reading who runs…" : [h("b", null, cutOff() ? `Whether ${name} runs isn’t known right now.` : `${name} isn’t running.`), " Its context and tokens show here during a session.",
        run ? [` It was last on ${stAgo(run.at)}, `, link ? ["on ", link] : stepName(run) ? `on ${stepName(run)}` : "outside a session", "."] : null]));
  }

  /** What waits on an answer, first: his own leads to Needs you, its lead's is whole here with Allow and Deny. */
  function asksOf(w) {
    return asksFor(w).map((p) => (p.tier === "human"
      ? h("a", { class: "dt-ask", href: `#needs/${p.id}`, onclick: () => state.whole.add(permId(p)) }, h("span", null, h("b", null, "Waits on you"), ` for ${stAge(p.created_at)}`), " ", h("span", { class: "dt-q" }, permText(p)), " ", h("span", { class: "go" }, "Answer →"))
      : h("section", { class: "dt-lead a-detail" }, askOf(w, p), h("div", { class: "actions groups" }, h("span", { class: "grp" },
        // A question can be answered or denied, never allowed: the router refuses it.
        p.kind === "question" ? null : button("Allow", "primary", (b) => act(p.laptop, { kind: "answer", request: p.id, decision: "allow" }, b)),
        button("Deny", "danger", (b) => act(p.laptop, { kind: "answer", request: p.id, decision: "deny" }, b)))))));
  }

  /** The points of its context line: over the clock where its laptop sends the times, else call by call; null before its first call. */
  function points(w) {
    const ctx = w.ctx ?? [];
    if (!ctx.length) return null;
    const past = cutOff() || isQuiet(w), start = Date.parse(w.started_at);
    if (w.ctx_at?.length === ctx.length && Number.isFinite(start)) {
      const pts = ctx.map((k, i) => ({ x: start + w.ctx_at[i] * 1000, k })), end = Math.max(saidAt(w), pts.at(-1).x);
      const say = (x) => (x >= end && !past ? "now" : stClock(new Date(x).toISOString()));
      return { timed: true, say, pts: pts.at(-1).x < end ? [...pts, { x: end, k: pts.at(-1).k }] : pts };
    }
    const line = liveLine(w, 0), pts = line.pts.map((k, i) => ({ x: callAt(line, i), k }));
    return { timed: false, say: (x) => `call ${x}`, pts };
  }
  function context(w) {
    const now = contextOf(w), start = startOf(w), p = points(w);
    const fig = (n, say, tone = "") => h("span", { dataset: { tone } }, h("b", null, n), say);
    if (now === null) return h("section", { class: "dt-c" }, h("h3", null, "Context"), h("p", { class: "dt-n" }, "No call yet."));
    const k = (n) => Math.round(n / 1000), grew = start === null ? 0 : k(now) - k(start), end = saidAt(w), cut = cutOff();
    const took = stAge(new Date(brokerNow() - end + (p?.timed ? p.pts[0].x : Date.parse(w.started_at))).toISOString());
    return h("section", { class: "dt-c" }, h("h3", null, "Context"),
      h("div", { class: "dt-f" }, start === null ? h("span", null, "where it started isn’t known") : fig(fmtTokens(start), "at the start"), " ", h("span", { "aria-hidden": "true" }, "→"), " ", fig(fmtTokens(now), cut ? `at ${stClock(new Date(end).toISOString())}` : isQuiet(w) ? "at its last report" : "now", toneOf(now)), " ",
        h("span", { class: "dt-g" }, start === null ? null : `${grew < 0 ? "−" : "+"}${Math.abs(grew)}k in ${took === "just now" ? "under a minute" : took}`,
          cut || isQuiet(w) || w.grew_10m === undefined ? null : w.grew_10m === null ? ", too early to say if it grows fast" : isFast(w) ? [start === null ? "" : ", ", h("em", null, `${fmtTokens(w.grew_10m)} of it in the last 10 min`)] : null)),
      h("div", { class: "lc", dataset: { worker: w.id } }),
      p && !p.timed ? h("p", { class: "dt-n" }, `Call by call: ${w.laptop}’s supervisor doesn’t send the times yet.`) : null);
  }

  function spent(w) {
    const t = tokensOf(w), few = t.n > 0 && t.n < ENOUGH, scale = Math.max(t.tokens, (t.usual ?? 0) * TWICE) * 1.12, at = (t.usual ?? 0) / scale;
    const say = !t.session ? "no usual outside a session" : !t.known ? t.why : !t.n ? "no usual to compare with yet" : few ? "too few sessions to compare with"
      : t.r >= 1.5 ? `${times(t.r)} times the usual` : t.r > 1.15 ? "a little over the usual" : t.r < 0.85 ? "under the usual so far" : "about the usual";
    const note = !t.known ? null : !t.n ? `No ${t.kind} session by ${by(w)} has closed in ${projectName(w.project)} in the last 30 days.`
      : few ? `Usual: ${t.n === 1 ? `the only ${t.kind} session` : `the middle of only ${t.n} ${t.kind} sessions`} by ${by(w)}. It takes ${ENOUGH} to compare.` : `Usual: the middle of the last ${t.n} ${t.kind} sessions by ${by(w)}.`;
    // Far over the usual the two marks stand close: the second keeps its tick and not its word, on the narrowest bar (300 px) too.
    return h("section", { class: "dt-t", dataset: { heavy: String(!!t.heavy) } }, h("h3", null, t.known ? "Tokens this session" : "Tokens this run"),
      h("div", { class: "dt-f" }, h("span", { dataset: { tone: t.heavy ? "warn" : "" } }, h("b", null, fmtTokens(t.tokens)), say)),
      t.n ? h("div", { class: "tk", "aria-hidden": "true" }, h("i", { style: `width:${pct(t.tokens, scale)}` }), h("u", { class: at < 0.12 ? "edge" : null, style: `left:${pct(t.usual, scale)}` }, h("span", null, `usual ${fmtTokens(t.usual)}`)),
        few ? null : h("u", { class: "two", style: `left:${pct(t.usual * TWICE, scale)}` }, at < 0.18 ? null : h("span", null, "twice"))) : null,
      note ? h("p", { class: "dt-n" }, note) : null,
      t.lost ? h("p", { class: "dt-n" }, `${plural(t.lost, "lost run")} in it: ${t.lost === 1 ? "its" : "their"} tokens aren’t known, nor counted here.`) : null,
      t.known && ov.error ? h("p", { class: "dt-n" }, `From ${clock(new Date(ov.at).toISOString())}: the board couldn’t be read again.`) : null);
  }

  /** `past`: its laptop is quiet or the page cut off, so nothing pressed here would arrive. */
  function doing(w, past) {
    const ss = sessionOf(w), refs = refsOf(w).filter((r) => r !== ss?.feature), asks = asksFor(w), step = ss ? `${ss.feature} ${declaredStep(w)}` : null;
    const fact = (name, ...is) => h("div", null, h("dt", null, name), h("dd", null, ...is));
    return h("section", { class: "dt-i" }, h("h3", null, "What it’s doing"), h("dl", null,
      fact("Task", step ? [sessionLink(w, step) ?? h("b", null, step), refs.length ? `, ${refs.join(", ")}` : "", ": "] : refs.length ? `${refs.join(", ")}: ` : null, w.task),
      fact("Last checkpoint", w.checkpoint ? [w.checkpoint, " ", h("span", { class: "muted" }, w.checkpoint_at ? stAgo(w.checkpoint_at) : "when isn’t known")] : "None yet"),
      fact("Model, effort", `${w.model ? modelLabel(w.model) : "default model"}, ${w.effort ?? "default effort"}`),
      fact("Started", w.started_at ? stClock(w.started_at) : "not known", w.calls ? `, ${plural(w.calls, "call")} so far` : null),
      fact("Waiting request", past ? "Not known" : asks.length ? asks.map((p, i) => [i ? "; " : null, p.tier === "human" ? h("a", { href: `#needs/${p.id}` }, "On you") : `On ${waitsOnName(w)}`, `, ${stAge(p.created_at)}`]) : "None")),
    spawnedLine(w),
    w.remote_url ? h("a", { class: "btn rc", href: w.remote_url, target: "_blank", rel: "noopener" }, "Open in Remote Control ↗") : h("p", { class: "dt-n" }, "It has no Remote Control link."),
    // Only by his own hand, and never beside Deny (spec, BOB-4 as built).
    past ? null : h("div", { class: "actions" },
      button("Stop", "danger", (b) => act(w.laptop, { kind: "stop", worker: w.id }, b, `Stop ${w.name} (${w.id})? It is interrupted, then ended.`)),
      button("Reset", "", (b) => act(w.laptop, { kind: "reset", worker: w.id }, b, `Reset ${w.name} (${w.id})? It is stopped and a fresh worker starts the same task with no prior context.`))));
  }

  // ---------- its context, drawn at the width it has ----------

  /** The point being read, kept over a redraw: a report comes every few seconds. `last`: the newest, wherever that moves. */
  let reading = null;
  /** After each draw: the page's line, which needs its place's size. */
  function drawn() {
    const el = document.querySelector(".lc"), w = el && running().find((x) => x.id === el.dataset.worker), p = w && points(w);
    if (!p) return void (reading = null);
    const W = Math.max(200, el.clientWidth), H = Math.max(190, el.clientHeight), L = 42, R = 14, T = 12, B = 24, most = Math.max(...p.pts.map((x) => x.k)), top = Math.max(FULL, most * 1.1);
    const first = p.pts[0].x, last = p.pts.at(-1).x, x = (v) => L + (last > first ? (v - first) / (last - first) : 1) * (W - L - R), y = (k) => T + (1 - k / top) * (H - T - B);
    const at = p.pts.map((q) => [x(q.x), y(q.k)]), path = at.map(([px, py], i) => `${i ? "L" : "M"}${px.toFixed(1)} ${py.toFixed(1)}`).join(""), [sx, sy] = at[0], [ex, ey] = at.at(-1);
    // Past 200k every 200k more has a line; a label too near the one above it is left out.
    const ticks = [0, ...(top > 1.5 * FULL ? [] : [50_000, 100_000]), AMBER, RED, ...Array.from({ length: Math.floor(top / RED) - 1 }, (_, i) => (i + 2) * RED)], far = (k) => !k || k === RED || ticks.every((o) => o <= k || y(k) - y(o) >= 13);
    const mid = p.timed ? (first + last) / 2 : Math.round((first + last) / 2), ends = last > first ? [[first, "start"], ...(mid > first && mid < last ? [[mid, "middle"]] : []), [last, "end"]] : [[last, "end"]];
    const k = (n) => fmtTokens(n), hv = s("g", { class: "hv", hidden: "" }, s("line", { y1: T, y2: y(0) }), s("circle", { r: 4 })), tip = h("div", { class: "tip", hidden: true, role: "status" });
    const svg = s("svg", { width: W, height: H, viewBox: `0 0 ${W} ${H}`, role: "img", tabindex: 0, "data-fk": "context", "aria-label": `Context from ${k(p.pts[0].k)} at ${p.say(first)} to ${k(p.pts.at(-1).k)}${p.timed && p.say(last) === "now" ? " now" : ` at ${p.say(last)}`}. Arrow keys read each point.` }, ...[
      s("rect", { class: "z-r", x: L, y: T, width: W - L - R, height: y(RED) - T }), s("rect", { class: "z-a", x: L, y: y(RED), width: W - L - R, height: y(AMBER) - y(RED) }),
      ...ticks.flatMap((v) => [s("line", { class: v === AMBER ? "g-a" : v === RED ? "g-r" : "g", x1: L, x2: W - R, y1: y(v), y2: y(v) }), far(v) ? s("text", { class: "ax", x: L - 7, y: y(v) + 4, "text-anchor": "end" }, v ? k(v) : "0") : null]),
      ...ends.map(([v, anchor]) => s("text", { class: "ax", x: x(v), y: H - 5, "text-anchor": anchor }, p.say(v))),
      s("path", { class: "ar", d: `${path}L${ex.toFixed(1)} ${y(0)}L${sx.toFixed(1)} ${y(0)}Z` }), s("path", { class: "ln", d: path }),
      startOf(w) === null ? null : s("circle", { class: "s", cx: sx, cy: sy, r: 4 }), s("circle", { class: "e", "data-tone": toneOf(p.pts.at(-1).k), cx: ex, cy: ey, r: 5 }), hv].filter(Boolean));
    el.replaceChildren(svg, tip);
    const show = (n) => {
      const i = Math.max(0, Math.min(at.length - 1, n)), [px, py] = at[i];
      reading = { worker: w.id, i, last: i === at.length - 1 };
      hv.removeAttribute("hidden");
      hv.firstChild.setAttribute("x1", px);
      hv.firstChild.setAttribute("x2", px);
      hv.lastChild.setAttribute("cx", px);
      hv.lastChild.setAttribute("cy", py);
      tip.replaceChildren(h("b", null, k(p.pts[i].k)), " ", h("span", { class: "muted" }, p.say(p.pts[i].x)));
      tip.hidden = false;
      tip.style.left = `${Math.max(0, Math.min(W - tip.offsetWidth, px - tip.offsetWidth / 2))}px`;
      tip.style.top = `${py > 70 ? py - tip.offsetHeight - 12 : py + 14}px`;
    };
    const hide = () => { reading = null; hv.setAttribute("hidden", ""); tip.hidden = true; };
    const near = (e) => { const px = e.clientX - el.getBoundingClientRect().left; show(at.reduce((b, q, n) => (Math.abs(q[0] - px) < Math.abs(at[b][0] - px) ? n : b), 0)); };
    el.onpointerdown = el.onpointermove = near;
    // A finger lifted leaves its point to be read; a mouse gone takes it.
    el.onpointerleave = (e) => { if (e.pointerType !== "touch") hide(); };
    // A redraw takes it away with the focus, and gives both back.
    svg.addEventListener("blur", () => setTimeout(() => { if (svg.isConnected && document.activeElement !== svg) hide(); }));
    svg.addEventListener("keydown", (e) => {
      const now = reading?.i ?? at.length - 1, to = { ArrowLeft: now - 1, ArrowRight: now + 1, Home: 0, End: at.length - 1 }[e.key];
      if (e.key === "Escape") hide();
      if (to === undefined) return;
      e.preventDefault();
      show(reading ? to : e.key === "Home" ? 0 : at.length - 1);
    });
    if (reading?.worker === w.id) show(reading.last ? at.length - 1 : reading.i);
    else reading = null;
  }

  return { stateOf, agentHref, lines, part, viewAgents, viewAgent, drawn };
}
