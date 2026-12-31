// Where poe is, and the flip (BOB-456; design/BOB-456/spec.md). One place on the Overview: a line at the foot of its band
// while a poe is up, a card under the band while none is, while a flip runs, and for a while after one has ended.
// `poe` is the broker's field as it comes; every time is counted from its clock (`now`), never the phone's.

import { lengthOf } from "./ages.js";

const MIN = 60_000, HOUR = 60 * MIN;
/** How long the card of a flip that ended stays; and with something he must know of the old poe. */
const AFTER = HOUR, AFTER_WARN = 24 * HOUR;
/** A machine out of reach for less is not yet said loudly: its poe still has its hands. */
const BLINK = 2 * MIN;
/** A poe that its supervisor brings back by itself has this long before that is loud. */
const BACK = 5 * MIN;
const RUNS = ["checking", "saving", "waiting", "starting"];

/** `h` and `ui` (pieces.js); `clock(iso)` "14:02"; `WD` the days' short names; `ask(to)` opens the question; `sending()`: a tap is on its way. */
export function poeOn({ h, ui, clock, WD, ask, sending = () => false }) {
  const and = (xs) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}` : xs[0]);
  /** "14:02" today, "Tue 14:02" in the last days, "3 Jan 14:02" before. */
  function when(iso, now) {
    const d = new Date(iso), n = new Date(now), days = (new Date(n.getFullYear(), n.getMonth(), n.getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / (24 * HOUR);
    return days < 0.5 ? clock(iso) : days < 6.5 ? `${WD[d.getDay()]} ${clock(iso)}` : `${d.getDate()} ${d.toLocaleString("en", { month: "short" })} ${clock(iso)}`;
  }
  const since = (iso, now) => now - Date.parse(iso);
  /** How long is left at most: rounded up, so it is never less than it says. */
  const left = (until, now) => { const ms = Date.parse(until) - now; return ms <= 0 ? "any moment now" : ms <= MIN ? "less than 1\u00a0min more" : `at most ${Math.ceil(ms / MIN)}\u00a0min more`; };
  const it = (poe, laptop) => poe.machines.find((m) => m.laptop === laptop);
  const able = (m) => m.online && m.can;

  // ---------- which of them shows ----------

  /** none | hand | up | back | blink | running | done | stayed | loud */
  function shows(poe, now) {
    if (!poe) return "none";
    const { live, flip } = poe;
    if (flip && RUNS.includes(flip.stage)) return "running";
    const fresh = flip && since(flip.stage_at, now) < (["not_stopped", "not_saved"].includes(flip.old) && flip.stage === "done" ? AFTER_WARN : AFTER);
    if (!live) return fresh && flip.stage === "failed" ? "stayed" : "hand";
    if (live.is === "up") return !fresh ? "up" : flip.stage === "done" ? "done" : "stayed";
    // The flip that just failed left none up: loud at once, also while its machine is only just out of reach.
    if (flip?.stage === "failed" && flip.poe_left === false && fresh) return "loud";
    if (live.is === "starting") return "back";
    if (live.is === "returning") return since(live.since, now) < BACK ? "back" : "loud";
    if (live.is === "unreachable" && live.since_contact && since(live.since_contact, now) < BLINK) return "blink";
    return "loud";
  }

  // ---------- the ways on ----------

  const failedTo = (poe) => (poe.flip?.stage === "failed" ? poe.flip.to : null);
  /** What the button to a machine is called: here, and in the question. */
  const wayWord = (poe, to) => (failedTo(poe) === to ? `Try ${to} again` : !poe.live ? `Start on ${to}` : poe.live.laptop === to ? `Start again on ${to}` : `Flip to ${to}`);
  const go = (poe, to, cls = "") => { const b = h("button", { type: "button", class: cls, "data-fk": `poe/${to}`, onclick: () => ask(to) }, sending() ? "Sending…" : wayWord(poe, to)); b.disabled = sending(); return b; };
  /** A machine that can't take poe: why, and nothing to tap. */
  const cannot = (m, now) => h("p", { class: "poe-no" }, ui.icon("off"), h("span", null, h("b", null, `${m.laptop} can’t take poe now: `), m.online ? m.why : [m.last_seen ? `not connected, last seen ${when(m.last_seen, now)}.` : "not connected.", m.why ? ` ${m.why}` : ""]));
  /** Each machine: those that can first, the one that is meant most as the main button. */
  function ways(poe, now, { first, only = () => true, extra = null }) {
    const ms = poe.machines.filter(only), can = ms.filter(able).sort((a, b) => (b.laptop === first) - (a.laptop === first));
    return h("div", { class: "poe-w" }, extra, can.map((m, i) => go(poe, m.laptop, i || extra ? "" : "primary")), ms.filter((m) => !able(m)).map((m) => cannot(m, now)));
  }
  const inClaude = (url, cls = null, words = "Open in Claude") => h("a", { class: cls, "data-fk": "poe/claude", href: url, target: "_blank", rel: "noopener" }, words, cls ? null : "\u00a0", ui.icon("out"));

  // ---------- quiet: the line in the band ----------

  /** `late`: the page is cut off; "at 13:58", when it last heard. Then this line stands for the cards too. */
  function line(poe, now, late = null) {
    const what = shows(poe, now), { live, machines } = poe ?? {};
    if (what === "none" || (!late && !["hand", "up", "back", "blink"].includes(what))) return null;
    const row = (state, title, more, acts) => h("div", { class: "poe-l", id: "poe" }, ui.mark(state), h("div", { class: "poe-t" }, h("b", null, title), " ", more), acts);
    // Cut off: what was last heard, dated, and nothing to tap.
    if (late) return row("unknown", !live ? "poe was started by hand" : what === "loud" ? "No poe was up" : what === "running" ? `poe was being started on ${poe.flip.to}` : `poe was up on ${live.laptop}`, `${late}, not known now`, null);
    if (what === "hand") return row("unknown", "poe was started by hand", "BobNet can’t see where it runs. Start it from here to flip it later.",
      [h("div", { class: "btns two" }, machines.filter(able).map((m) => go(poe, m.laptop))), machines.filter((m) => !able(m)).map((m) => cannot(m, now))]);
    const other = machines.find((m) => m.laptop !== live.laptop), here = it(poe, live.laptop);
    // Nothing else to flip to: then the one tap is starting it again where it is.
    const act = [other && able(other) ? h("div", { class: "btns" }, go(poe, other.laptop)) : what === "up" && here && able(here) ? h("div", { class: "btns" }, go(poe, here.laptop)) : null, other && !able(other) ? cannot(other, now) : null];
    if (what === "blink") return row("other", `${live.laptop} doesn’t answer`, `for ${lengthOf(since(live.since_contact, now))}; poe is on it`, act);
    if (what === "back") return row("other", `poe is coming back on ${live.laptop}`, `by itself, since ${when(live.since, now)}`, act);
    return row(live.why ? "slot" : "running", `poe is up on ${live.laptop}`, [h("span", { class: "nb" }, `since ${when(live.since, now)}`), " ", live.remote_url ? h("span", { class: "nb" }, inClaude(live.remote_url)) : null, live.why ? h("p", { class: "poe-y" }, live.why) : null], act);
  }

  // ---------- the card ----------

  const card = (cls, state, title, sub, ...body) => h("section", { class: `poe-c${cls ? ` ${cls}` : ""}`, id: "poe", role: cls === "loud" ? "alert" : null }, h("div", { class: "poe-h" }, ui.mark(state), ui.heading(title), sub ? h("p", null, sub) : null), h("div", { class: "poe-b" }, body));
  const p = (...kids) => h("p", null, ...kids);
  const warn = (title, ...lines) => h("div", { class: "poe-a" }, ui.caution(), h("b", null, title), lines.filter(Boolean).map((x) => p(x)));
  /** How the old poe ended, where he must know it. `at`: when the new one started from that state. */
  function oldSay({ old, from, old_note, state_at }, at, now) {
    if (old === "not_stopped") return warn(`The poe on ${from} couldn’t be stopped.`, state_at ? `The new one starts from the state of ${when(state_at, now)}, ${lengthOf(at - Date.parse(state_at))} old. What came after that isn’t in it.` : "How old the state is that the new one starts from isn’t known.", `The old one can do nothing any more, and ends when ${from} is back.`);
    if (old === "not_saved") return warn(`Not all of the old poe’s work was saved.`, old_note, state_at && `The new one starts from the state of ${when(state_at, now)}.`);
    return null;
  }

  function running(poe, now) {
    const { flip, live } = poe, { from, to, stage, old } = flip, again = from === to, at = RUNS.indexOf(stage);
    const none = old === "was_down" || !from || (live?.is === "down" && stage === "checking"), away = stage === "waiting" || old === "not_stopped" || (stage === "checking" && live?.is === "unreachable");
    const step = (st, title, more = null) => h("li", { dataset: { st }, "aria-current": st === "now" ? "step" : null }, st === "warn" ? ui.mark("stopped") : ui.mark({ done: "done", now: "running", plan: "planned" }[st]), h("b", null, title, st === "done" ? h("span", { class: "vh" }, ", done") : null), more && st === "now" ? h("p", null, more) : null);
    const st = (i) => (at > i ? "done" : at === i ? "now" : "plan"), mid = stage === "starting" ? (old === "not_stopped" ? "warn" : "done") : stage === "checking" ? "plan" : "now";
    return card("", "running", again || none ? `Starting poe on ${to}` : `Flipping poe to ${to}`, left(flip.ends_by, now),
      h("ol", { class: "poe-s" },
        step(st(0), `Check ${to}`, live?.is === "up" ? `Can it take poe? The poe on ${from} works on meanwhile.` : "Can it take poe?"),
        none ? null : away ? step(mid, stage === "starting" ? `The poe on ${from} couldn’t be stopped` : `Wait until the poe on ${from} can do nothing`, flip.waits_until ? `${from} doesn’t answer. Until ${clock(flip.waits_until)} at the latest.` : `${from} doesn’t answer.`)
          : step(mid, stage === "starting" ? `The poe on ${from} ${old === "not_saved" ? "stopped" : "saved and stopped"}` : `The poe on ${from} saves and stops`, "At most 2 min 30 s."),
        step(st(3), `Start poe on ${to}`, "It reads its state, and says when it is up.")),
      stage === "starting" ? oldSay(flip, now, now) : null,
      h("p", { class: "poe-k" }, h("b", null, "You can lock your phone."), " This goes on without it. Messages to poe wait until it is up."));
  }

  function done(poe, now) {
    const { flip, live } = poe, off = poe.machines.filter((m) => !m.online && m.laptop !== live.laptop && m.projects.length);
    return card("", "done", `poe is up on ${live.laptop}`, `since ${when(live.since, now)}, after ${lengthOf(Date.parse(flip.stage_at) - Date.parse(flip.asked_at), true)}`,
      oldSay(flip, Date.parse(flip.stage_at), now),
      live.why ? h("p", { class: "why" }, live.why) : null,
      flip.line ? h("blockquote", { class: "poe-q" }, flip.line) : null,
      off.map((m) => p(`${and(m.projects)} ${m.projects.length > 1 ? "stand" : "stands"} still until ${m.laptop} is back.`)),
      live.remote_url ? null : p("Its link to the Claude app hasn’t come yet."),
      ways(poe, now, { only: (m) => m.laptop !== live.laptop, extra: live.remote_url ? inClaude(live.remote_url, "btn primary", "Open poe in Claude") : null }),
      live.remote_url && flip.old !== "was_down" ? h("p", { class: "poe-no" }, "This is a new session. The link to the old one no longer works.") : null);
  }

  /** It failed, and the old one goes on: said, not loud. */
  function stayed(poe, now) {
    const { flip, live } = poe;
    return card("", "failed", live ? (live.laptop === flip.to ? `poe wasn’t started again` : `poe stayed on ${live.laptop}`) : "poe wasn’t started", `${live && live.laptop !== flip.to ? `The flip to ${flip.to}` : `The start on ${flip.to}`} failed at ${when(flip.stage_at, now)}. Nothing was stopped.`,
      h("p", { class: "why" }, flip.reason),
      ways(poe, now, { first: flip.to, only: (m) => m.laptop === flip.to || !live || m.laptop !== live.laptop }),
      live?.remote_url ? p(`The poe on ${live.laptop} goes on. `, inClaude(live.remote_url)) : null);
  }

  /** No poe is up. */
  function loud(poe, now) {
    const { live, flip } = poe, here = live.laptop, long = (iso) => `${when(iso, now)}, ${lengthOf(since(iso, now))} ago`;
    const failed = flip?.stage === "failed" && (flip.poe_left === false || since(flip.stage_at, now) < AFTER) ? flip : null, off = live.is === "unreachable";
    const sub = failed ? `The ${failed.from && failed.from !== failed.to ? "flip to" : "start on"} ${failed.to} failed at ${long(failed.stage_at)}`
      : off ? `${here} can’t be reached since ${long(live.since_contact ?? live.since)}` : live.is === "returning" ? `It should have come back on ${here} by itself, since ${long(live.since)}` : `It is down on ${here} since ${long(live.since)}`;
    return card("loud", "stalled", "No poe is up", sub,
      failed ? h("p", { class: "why" }, failed.reason) : live.why ? h("p", { class: "why" }, live.why) : null,
      failed && failed.poe_left === false && failed.from !== failed.to ? { saved: p(`The poe on ${failed.from} had saved everything and stopped before that.`), not_saved: oldSay(failed, Date.parse(failed.stage_at), now), not_stopped: oldSay(failed, Date.parse(failed.stage_at), now) }[failed.old] ?? null : null,
      failed?.code === "not_up" ? p("It may still come up by itself. This page says so if it does.") : null,
      off ? p(`${here} is off, asleep or cut off. When it is back, so is its poe.`) : null,
      p("Messages to poe wait until one is up."),
      ways(poe, now, { first: failed ? failed.to : here }));
  }

  const cardOf = (poe, now, late = null) => (late ? null : { running, done, stayed, loud }[shows(poe, now)]?.(poe, now) ?? null);

  // ---------- the question ----------

  /** [title, lines, the word for yes]: what happens, how long, which projects stand still, the link. */
  function asked(poe, to, now) {
    const { live, machines } = poe, from = live?.laptop, same = from === to, up = live?.is === "up", away = live?.is === "unreachable";
    const row = (name, ...kids) => h("span", { class: "poe-i" }, ui.icon(name), h("span", null, ...kids));
    const what = !live ? ["A new poe starts on ", to, ". ", h("b", null, "If the poe you started by hand still runs, end it first."), " Otherwise this fails, and nothing changes."]
      : up ? [same ? "poe" : `The poe on ${from}`, " saves its work and stops. Then a new one starts on ", h("b", null, to), "."]
      : away ? [h("b", null, `${from} can’t be reached, so its poe can’t be stopped.`), ` BobNet makes sure that it can do nothing any more. Then a new one starts on ${to}, from the last saved state`, live.state_at ? `: ${when(live.state_at, now)}, ${lengthOf(since(live.state_at, now))} ago, or newer.` : "."]
      : live.is === "returning" ? [`The poe that is coming back on ${from} stops. Then a new one starts on `, h("b", null, to), "."]
      : ["poe isn’t running now. A new one starts on ", h("b", null, to), ", from the last saved state."];
    const still = machines.filter((m) => m.laptop !== to && m.projects.length);
    return [failedTo(poe) === to ? `Try ${to} again?` : !live ? `Start poe on ${to}?` : same ? `Start poe again on ${to}?` : `Flip poe to ${to}?`, [
      row("arrow", what),
      row("clock", h("b", null, "It takes 5 minutes at most."), ` Messages to poe wait meanwhile. ${to} is checked first: if it can’t take poe, ${up ? "nothing is stopped" : "nothing changes"}.`),
      ...still.map((m) => row("laptop", `${and(m.projects)} ${m.projects.length > 1 ? "run" : "runs"} only on ${m.laptop}. `, h("b", null, m.online ? `While ${m.laptop} is off, ${m.projects.length > 1 ? "they stand" : "it stands"} still.` : `${m.projects.length > 1 ? "They stand" : "It stands"} still until ${m.laptop} is back.`))),
      up ? row("out", "It is a new session in Claude: the old link stops working, the new one shows here.") : null].filter(Boolean),
      wayWord(poe, to)];
  }

  return { shows, line, card: cardOf, asked };
}
