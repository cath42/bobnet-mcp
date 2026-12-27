// The pieces every screen is made of (BOB-402; design/BOB-363/spec.md, 2.2 and 2.4): its head, a section's heading, what
// says that something is empty, read or couldn't be read, a state's badge and disc, a banner, a fold's line. A screen says
// what a piece holds; only this file says how it is drawn, and components.css how it looks.

import { STATE, iconsOn } from "./icons.js";

/** A tone's name in style.css's older rules (`data-tone`), until each screen's step has it on `data-t`. */
const TONE = { work: "ok", done: "ok", you: "warn", bad: "bad", idle: "idle", plan: "idle" };
const TONE_OF = { slot: "run", running: "run", online: "ok" };
/** Classes a badge has beside its state's own name. */
const LOOK = { answered: "done", allowed: "done", settled: "done", denied: "failed", unknown: "stopped", quiet: "stopped", online: "running" };
/** What the board calls a feature's, a task's, a session's and a release's standing: the state it is, and the badge's name where that isn't the word's. */
const STANDING = {
  feature: { done: ["done"], open: ["going"], "in progress": ["nobody"], "in review": ["review"], ready: ["ready"], draft: ["draft"] },
  task: { Done: ["done"], "In Progress": ["nobody", "running"], "In Review": ["review"], Ready: ["ready"], Draft: ["draft"] },
  session: { running: ["going", "running"], waiting: ["going", "waiting"], closed: ["closed"] },
  release: { "all done": ["unclosed", "done"], open: ["open"], planned: ["planned"], closed: ["closed"] },
};
const CRITERION = { checked: ["done", "check", "met"], open: ["plan", null, "open"], dropped: ["idle", "minus", "dropped"], moved: ["idle", "minus", "moved"] };

/** What a row is about: the icon of its tile. */
export const KIND = { permission: "shield", question: "question", action: "action", bug: "bug", fixed: "bug", review: "review" };
/** A banner: its class, then the tone and icon of its tile. */
const BANNER = {
  failed: ["down", "bad", "cloud"], cut: ["cut", "bad", "cloud"], quiet: ["", "bad", "quiet"], behind: ["", "idle", "clock"],
  unready: ["prog-unready", "you", "flag"], gates: ["editing", "brand", "pencil"], next: ["next-banner", "brand", "arrow"], "next-you": ["next-banner you", "you", "hand"],
};
/**
 * Where a word on nothing, on reading or on a failed read stands: `page`, a card of its own (`named`, with a bold line;
 * `library`, with paragraphs), else a line in a card, by the card. `good`: its class where nothing is good news.
 */
const AT = {
  page: ["div", "empty-card"], named: ["div", "empty-card"], library: ["div", "empty-card lib-empty nw-card"], viewer: ["div", "empty-card lib-empty nw-card vf-empty"], cards: ["div", "empty"],
  card: ["p", "muted", "st-empty ok"], box: ["p", "ov-say muted", "ov-say st-empty ok"], group: ["p", "st-empty", "st-empty ok"], feed: ["li", "empty"],
  health: ["p", "h-ready muted"], figure: ["p", "dt-n"], task: ["div", "t-more muted"], "task-failed": ["div", "t-more warn-t"], text: ["p", "muted"], "lib-text": ["p", "warn-t"], frame: ["p", null], form: ["p", "muted", null, "margin:0"],
};

/** On the dashboard's own `h`, `s` and `button`. */
export function piecesOn({ h, s, button }) {
  const { icon, mark } = iconsOn(h, s);
  const tile = (tone, name) => h("i", { class: "tile", dataset: { t: tone }, "aria-hidden": "true" }, icon(name));

  // ---------- the head of a screen ----------

  /** The way back: [href, name] of where a screen hangs from. */
  const back = ([href, name]) => h("a", { class: "back", href }, icon("left"), name);
  /** Over 60 characters it is set smaller, and never cut (2.6). */
  const nameOf = (title) => h("h2", { class: `p-h${typeof title === "string" && title.length > 60 ? " long" : ""}` }, title);
  /**
   * A whole screen, as the parts #view holds: the band with its head, its banners, then its body. Never wrapped: a library's
   * frame stays in the page only while it is #view's own child.
   * `head`: `at` is `page` (an agent's or Efficiency's body is one part), `card` (a feature's) or neither. `up`: [href, name] of
   * where it hangs from; `face`: what stands on the band in the name's place, the name then only for a screen reader; `sub`: what is said under its name; `aside`: beside it; `under`: under them, the band's whole width; `tabs`: the band's foot, a part of its own; a feature's `line`, under
   * its title, and its state `aside`; `open`: a session is on it;
   * `flat`: its body is no card, so nothing of it stands over the band.
   * `over`, `banners`: under the band; `attrs`: of the part that holds a `page`'s body; `after`: under everything.
   */
  function screen(head, { over = null, banners = null, body = [], attrs = {}, after = [] } = {}) {
    const { at, up = null, title, face = null, sub = null, aside = null, under = null, tabs = null, flat = false } = head, card = at === "card", said = [over, banners].flat(Infinity).filter(Boolean);
    const band = h("div", { class: `band p-top${at === "page" ? " pg" : ""}${tabs ? " has-foot" : flat && !said.length ? " flat" : ""}` }, up && back(up), face ? [h("h2", { class: "p-h vh" }, title), face] : h("div", { class: `band-h p-top${card ? ` feature-head${head.open ? " is-open" : ""}` : ""}`, id: card ? "feature-head" : null },
      h("div", { class: `band-t ${card ? "" : at === "page" ? "pg-h" : "p-title"}` }, nameOf(title),
        card ? h("div", { class: "band-s fh-top" }, head.line) : sub ? h("div", { class: "band-s" }, sub) : null), aside), under);
    if (at === "page") return [band, h("div", { ...attrs, class: `pg${attrs.class ? ` ${attrs.class}` : ""}` }, said, body), ...after];
    return [band, tabs, ...said, ...(card ? [h("div", { class: "feat" }, body)] : body), ...after];
  }
  /** The head of a page of the library, under the library's own: `cls` is its row there. */
  const docHead = (cls, title, ...rest) => h("div", { class: cls }, h("h1", { class: "doc-title" }, title), ...rest);

  // ---------- a section ----------

  /**
   * A heading: its `level` never follows its size. `n`: how many, a blank while that isn't known; the space before it is part of the text.
   */
  const heading = (title, { level = 2, n, id = null, countId = null } = {}) =>
    h(`h${level}`, { id }, n === undefined ? title : [title, " ", h("span", { class: "count", id: countId }, n)]);
  /** Where a section leads, at the right of its heading: [href, words, data-fk]. */
  const more = ([href, words, fk = null], cls = "") => h("a", { class: `h-link${cls}`, href, "data-fk": fk }, words, icon("arrow"));
  /** A section: its heading on the page, then what it holds. `card`: what it holds is one card; `n` null: no count. */
  function section(title, { cls = "", id = null, dataset = {}, card = false, level = card ? 3 : 2, n, countId, link = null } = {}, ...kids) {
    const name = heading(title, { level, n: card && !n ? undefined : n, countId });
    // Its name in the card, until its screen's step.
    if (cls.startsWith("card ")) return h("section", { class: cls, id, dataset }, name, ...kids);
    return h("section", { class: cls ? `${cls} sec` : "sec", id, dataset }, h("div", { class: "sec-h h-row" }, name, link ? more(link, card ? " card-l" : "") : null), card ? h("div", { class: "card" }, ...kids) : kids);
  }

  // ---------- nothing, reading, and what couldn't be read ----------

  /** `shape`: what stands before the words: a tile on a card of its own, a small disc on a line. */
  function said(at, good, shape, ...parts) {
    const [tag, cls, goodCls, style = null] = AT[at], [first, ...rest] = parts.filter((x) => x !== null), own = tag === "div" && cls.startsWith("empty-card");
    const next = (x) => (at === "library" || at === "viewer" ? x : typeof x === "string" ? ` ${x}` : typeof x[0] === "string" ? [` ${x[0]}`, ...x.slice(1)] : [" ", x]);
    const [tone, name] = shape ?? [], attrs = { class: (good ? goodCls : cls) ?? null, dataset: shape && !own ? { said: tone } : {}, style, role: tone === "bad" && own ? "alert" : null };
    if (own) return h(tag, attrs, at === "viewer" ? first : h("b", null, shape && tile(tone, name), first), rest.map(next));
    return h(tag, attrs, shape ? [h("span", { class: "mk mk-s", dataset: { t: tone }, "aria-hidden": "true" }, icon(name)), h("span", null, first, rest.map(next))] : [first, rest.map(next)]);
  }
  /**
   * Nothing is there: `title`, what is true, and `say`, what will show here. `good` where nothing is good news; `act`: what
   * can be done about it; `ic`: its icon.
   */
  const empty = (title, say = null, { at = "page", good = false, act = null, ic = "minus" } = {}) => said(at, good, [good ? "done" : "idle", good ? "check" : ic], title, say, act);
  /** Where reading is only its words: a line in a graph's or a form's place. */
  const BARE = ["figure", "task", "task-failed", "text", "lib-text", "frame", "form", "health", "viewer", "library"];
  /** Where the words are seen beside the shape: what can take seconds. */
  const SEEN = ["card"];
  /** It is being read; never how many, or none. `rows`: how many rows of its shape stand there; `blocks`: the heights of whole cards, where those are what comes. */
  function reading(words = "Reading the board…", at = "page", rows = 4, blocks = []) {
    if (BARE.includes(at)) return said(at, false, null, words);
    const [tag, cls] = AT[at], bone = () => h("span", { class: "bone", "aria-hidden": "true" }, h("i"), h("span", null, h("i"), h("i")));
    if (blocks.length) return h(tag, { class: `${cls} bones blocks`, role: "status" }, h("span", { class: "vh" }, words), blocks.map((y) => h("span", { class: "bone", style: `height:${y}px`, "aria-hidden": "true" }, h("i"))));
    return h(tag, { class: `${cls ?? ""} bones`, role: "status" }, h("span", { class: SEEN.includes(at) ? "muted" : "vh" }, words), Array.from({ length: rows }, bone));
  }
  /**
   * It couldn't be read: never how many, or none. `why`: the reason as it came, and from when what still shows is; `retry`
   * reads it again. `at`: in the place of what it is about, else a banner over it.
   */
  function failed(title, why = null, { retry = null, at = "banner" } = {}) {
    const again = typeof retry === "function" ? button("Retry", "", retry) : retry;
    return at === "banner" ? banner("failed", title, [why], { act: again, role: "alert" }) : said(at, false, ["bad", "cloud"], title, why, again);
  }
  /** What shows is behind: `words` say from when it is. */
  const dated = (words, at = "card", act = null) => said(at, false, ["idle", "cloud"], words, act);

  // ---------- a banner ----------

  /** `kind`, one of BANNER's; its bold line, then a line for each of `lines`; `act`: the button or link at its end. With an `href` it is one link. */
  function banner(kind, title, lines, { act = null, ...attrs } = {}) {
    const [cls, tone, name] = BANNER[kind];
    return h(attrs.href ? "a" : "div", { ...attrs, class: `banner${cls ? ` ${cls}` : ""}`, dataset: { t: tone } },
      h("b", null, tile(tone, name), title), lines.map((x) => (x === null ? null : [kind === "cut" ? " " : null, h("span", null, x)])), act);
  }

  // ---------- a state ----------

  /** A state as a screen says it: its tone, and its own word or a longer one. `rest`: what else goes with it (`title`, `more`). */
  const says = (state, text = STATE[state][2], rest = {}) => ({ state, tone: TONE_OF[state] ?? TONE[STATE[state][0]], t: STATE[state][0], text, ...rest });
  const chip = (tone, name, words, cls = "badge", dataset = {}) => h("span", { class: cls, dataset: { ...dataset, t: tone } }, name && icon(name), words);
  const badge = (state, words = STATE[state][2]) => chip(STATE[state][0], STATE[state][1], words, "badge", { state: LOOK[state] ?? state });
  /** Where a `feature`, `task`, `session` or `release` stands, in the board's own word or `words`: a release a chip, the others a disc and the word. */
  function standing(what, is, words = is) {
    const [state, look = is.toLowerCase()] = STANDING[what][is] ?? ["unknown"], [tone, name] = STATE[state];
    return what === "release" ? chip(tone, name, words, "badge", { state: look }) : h("span", { class: "badge st", dataset: { state: look, t: tone } }, mark(state, "s"), words);
  }
  /** A laptop's state on its card: its disc, then its words, `hidden` where the card says it otherwise. */
  const onCard = (state, words, hidden = false) => h("span", { class: "badge", dataset: { state: LOOK[state] ?? state, t: STATE[state][0] } }, mark(state), h("span", { class: hidden ? "vh" : "lap-q" }, words));
  /** A state on the band, beside a screen's name; `size` s: small, in a list. */
  const stands = (state, size = "m") => h("span", { class: "badge st", dataset: { state: LOOK[state] ?? state, t: STATE[state][0] } }, mark(state, size), STATE[state][2]);
  /** What kind of thing waits: a permission, a question, a bug. Not a state: its icon in a square, its word beside it. A bug is red; else its colour is how much it matters, by the row (style.css). */
  const kind = (is, words = is) => h("span", { class: "badge kd", dataset: { state: is } }, tile(is === "bug" ? "bad" : "idle", KIND[is] ?? "action"), h("span", { class: "kd-w" }, words));
  /** That it is a bug, in words, where its tile stands elsewhere. */
  const bug = (words) => h("span", { class: "badge st", dataset: { t: "bad" } }, words);
  /** A disc for what is to be seen to and is no state; its words beside it. */
  const caution = () => h("span", { class: "mk mk-s", dataset: { t: "you" }, "aria-hidden": "true" }, icon("alert"));
  /** What a row is about, before it, where its word stands elsewhere: red for what holds work, amber for what is urgent. */
  const about = (is, tier) => tile({ hold: "bad", urgent: "you" }[tier] ?? "idle", KIND[is] ?? "action");
  /** What kind of session: it has no colour, its icon and its word. */
  const work = (is, words = is) => h("span", { class: "kind", dataset: { kind: is } }, icon({ design: "pencil", review: "review", retro: "undo" }[is] ?? "action"), words);
  /** A state's disc, its word beside it. `st`: a state, or what `says` gave; `at`: `line`, or `peer` in the table of who is on BobNet. */
  function dot(st, at = null) {
    const { state, tone, t } = typeof st === "string" ? says(st) : st, name = STATE[state][1];
    if (at) return h("span", { class: `dot${state === "off" ? "" : ` ${tone === "ok" ? "on" : tone}`}`, dataset: { tone, t }, "aria-hidden": "true" }, name && icon(name));
    const el = mark(state);
    el.className += " sd";
    el.dataset.tone = tone;
    return el;
  }
  /** A state in words, in a run of text. */
  const word = (state, words = STATE[state][2]) => h("span", { class: { work: "on-t", done: "done-t", you: "warn-t", bad: "bad-t" }[STATE[state][0]] ?? "muted" }, words);
  /** A CI run's disc, its word beside it; and one before it, with what it says of itself. */
  const ci = {
    tone: (status) => says(status).tone,
    mark(status) { const el = mark(status, "s"); el.className += " ci-mark"; return el; },
    dot: (status, title) => h("i", { class: `ci-dot ${ci.tone(status)}${status === "queued" ? " hollow" : ""}`, dataset: { t: STATE[status][0] }, role: "img", title, "aria-label": title }),
  };
  /** A criterion's mark: checked, open, dropped or moved. */
  const criterion = (state) => { const [tone, name, say] = CRITERION[state]; return h("span", { class: "mark mk mk-s", dataset: { t: tone }, role: "img", "aria-label": say }, name && icon(name)); };
  /** Not a state but a flag: the release that is `current`, the option that is `recommended`. */
  const tag = (words) => chip(words === "current" ? "work" : "brand", words === "current" ? "play" : null, words, `badge ${words === "current" ? "cur-tag" : "rec-tag"}`);
  /** How many days are far over the median, on Usage. */
  const spikes = (words) => h("b", { class: "fl", dataset: { t: "you" } }, icon("rise"), words);
  /** What stands out on an agent. `flag`: which one. */
  const flag = (tone, name, words) => h("span", { class: "fl", dataset: { tone, t: { warn: "you" }[tone] ?? tone, flag: name } }, icon({ context: "stack", growth: "rise", tokens: "bolt" }[name]), words);

  // ---------- a fold ----------

  /** The line that opens a fold; `details` and `fold` (app.js) keep it open over a redraw. */
  const summary = (...kids) => h("summary", null, h("span", null, ...kids), icon("down"));

  return { ...iconsOn(h, s), tile, back, screen, docHead, heading, more, section, empty, reading, failed, dated, banner, says, badge, standing, onCard, stands, kind, bug, caution, about, work, dot, word, ci, criterion, tag, spikes, flag, summary };
}
