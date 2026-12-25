// The pieces every screen is made of (BOB-402; design/BOB-363/spec.md, 2.2 and 2.4): its head, a section's heading, what
// says that something is empty, read or couldn't be read, a state's badge and dot, a banner, a fold's line. A screen says
// what a piece holds; only this file says how it is drawn. It still draws today's look: BOB-363's step 3 changes the
// functions' bodies and nothing where they are called. What isn't drawn yet says so.

import { STATE, iconsOn } from "./icons.js";

// ---------- today's look of a state, until step 3 takes STATE's ----------

const TONE = { work: "ok", done: "ok", you: "warn", bad: "bad", idle: "idle", plan: "idle" };
/** Where today's tone isn't its tone's. */
const TONE_OF = { slot: "run", running: "run", online: "ok" };
/** The badge in style.css a state has, where it isn't its own name's. */
const LOOK = { answered: "done", allowed: "done", settled: "done", denied: "failed", unknown: "stopped", quiet: "stopped", online: "running" };
/** What the board calls a feature's, a task's, a session's and a release's standing: the state it is, and today's badge where that isn't the word's. */
const STANDING = {
  feature: { done: ["done"], open: ["going"], "in progress": ["nobody"], "in review": ["review"], ready: ["ready"], draft: ["draft"] },
  task: { Done: ["done"], "In Progress": ["nobody", "running"], "In Review": ["review"], Ready: ["ready"], Draft: ["draft"] },
  session: { running: ["going"], waiting: ["nobody"], closed: ["closed"] },
  release: { "all done": ["unclosed", "done"], open: ["open"], planned: ["planned"], closed: ["closed"] },
};
/** A CI run's sign today, by its status. */
const CI = { passed: "✓", failed: "✕", running: "◔", queued: "○", cancelled: "●" };
const CRITERION = { checked: ["✓", "met"], open: ["○", "open"], dropped: ["–", "dropped"], moved: ["–", "moved"] };

/** What a row is about: the icon of its tile, from step 3. */
export const KIND = { permission: "shield", question: "question", action: "action", bug: "bug", fixed: "bug", review: "review" };
/** A banner: today's class, then the tone and icon of its tile, from step 3. */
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
  health: ["p", "h-ready muted"], figure: ["p", "dt-n"], task: ["div", "t-more muted"], "task-failed": ["div", "t-more warn-t"], text: ["p", "warn-t"], frame: ["p", null], form: ["p", "muted", null, "margin:0"], waits: ["p", "muted", null, "margin:8px 0"],
};

/** On the dashboard's own `h`, `s` and `button`. */
export function piecesOn({ h, s, button }) {
  // ---------- the head of a screen ----------

  /** The way back: [href, name] of where a screen hangs from. */
  const back = ([href, name]) => h("a", { class: "back", href }, `‹ ${name}`);
  const nameOf = (title) => h("h2", { class: "p-h" }, title);
  /**
   * A whole screen, as the parts #view holds: its head, its banners, then its body.
   * `head`: `at` is today's shape, `bar` (its name in a row), `page` (over an agent's or Efficiency's) or `card` (a feature's);
   * without one the screen has no name of its own yet. `up`: [href, name] of where it hangs from; `sub`: what is said under
   * its name; `aside`: beside it; `tabs`: at its foot; a feature's `over` and `facts`, above and under its title; `open`: a session is on it.
   * `over`: today above the head; `banners`: under it; `attrs`: of the part that holds a `page`'s body; `after`: under everything.
   */
  function screen(head, { over = null, banners = null, body = [], attrs = {}, after = [] } = {}) {
    const { at, up = null, title, sub = null, aside = null, tabs = null } = head;
    if (at === "bar") return [over, h("div", { class: "p-top" }, up ? h("div", { class: "p-title" }, back(up), nameOf(title), sub) : nameOf(title), aside), tabs, ...[banners].flat(), ...body, ...after];
    if (at === "page") return [over, h("div", { ...attrs, class: `pg${attrs.class ? ` ${attrs.class}` : ""}` }, back(up), h("div", { class: "pg-h" }, nameOf(title), sub), banners, body), ...after];
    if (at === "card") {
      return [over, back(up), ...[banners].flat(), h("div", { class: "feat" },
        h("div", { class: `card feature-head${head.open ? " is-open" : ""}`, id: "feature-head" }, h("div", { class: "fh-top" }, head.over), h("h2", null, title), h("div", { class: "fh-m" }, head.facts)), body), ...after];
    }
    return [over, ...[banners].flat(), ...body, ...after];
  }
  /** The head of a page of the library, under the library's own: `cls` is today's row of it. */
  const docHead = (cls, title, ...rest) => h("div", { class: cls }, h("h1", { class: "doc-title" }, title), ...rest);

  // ---------- a section ----------

  /**
   * A heading: its `level` never follows its size. `n`: how many, a blank while that isn't known; `flush`: in a card, at its top. The
   * space is in the name's own text, or beside it, as each was: the letters stand a fraction of a pixel apart otherwise.
   */
  const heading = (title, { level = 2, n, id = null, countId = null, flush = false } = {}) =>
    h(`h${level}`, { id, style: flush ? "margin:0" : null }, n === undefined ? title : [level === 2 ? `${title} ` : [title, " "], h("span", { class: "count", id: countId }, n)]);
  /** Where a section leads, at the right of its heading: [href, words, data-fk]. */
  const more = ([href, words, fk = null]) => h("a", { class: "h-link", href, "data-fk": fk }, `${words} →`);
  /** A section: its heading, then what it holds. `card`: today the heading is inside the section's own card; `n` null: no count. */
  function section(title, { cls = "", id = null, dataset = {}, level = 2, n, countId, link = null, card = false, flush = false } = {}, ...kids) {
    if (card) {
      return h("section", { class: `card ${cls}`, id, dataset },
        h("div", { class: "card-h" }, heading(title, { level: 3, n: n === null || n === "" ? undefined : n }), link ? h("a", { class: "card-l", href: link[0] }, link[1]) : null), ...kids);
    }
    const name = heading(title, { level, n, countId, flush });
    return h("section", { class: cls || null, id, dataset }, link ? h("div", { class: "h-row" }, name, more(link)) : name, ...kids);
  }

  // ---------- nothing, reading, and what couldn't be read ----------

  function said(at, good, ...parts) {
    const [tag, cls, goodCls, style = null] = AT[at], [first, ...rest] = parts.filter((x) => x !== null), bold = at === "named" || at === "library";
    // Words that follow words are one text, so the letters stand where they stood; paragraphs stand apart by themselves.
    const next = (x) => (at === "library" || at === "viewer" ? x : typeof x === "string" ? ` ${x}` : typeof x[0] === "string" ? [` ${x[0]}`, ...x.slice(1)] : [" ", x]);
    const words = [first, ...rest.map(next)].flat().reduce((all, x) => (!bold && typeof x === "string" && typeof all.at(-1) === "string" ? [...all.slice(0, -1), all.at(-1) + x] : [...all, x]), []);
    return h(tag, { class: good ? goodCls : cls, style }, bold ? h("b", null, words.shift()) : null, words);
  }
  /**
   * Nothing is there: `title`, what is true, and `say`, what will show here. `good` where nothing is good news; `act`: what
   * can be done about it; `ic`: its icon, from step 3.
   */
  const empty = (title, say = null, { at = "page", good = false, act = null, ic = "minus" } = {}) => said(at, good, title, say, act);
  /** It is being read; never how many, or none. `rows`: how many rows of its shape stand there, from step 3. */
  const reading = (words = "Reading the board…", at = "page", rows = 4) => said(at, false, words);
  /**
   * It couldn't be read: never how many, or none. `why`: the reason as it came, and from when what still shows is; `retry`
   * reads it again. `at`: in the place of what it is about, else a banner over it.
   */
  function failed(title, why = null, { retry = null, at = "banner" } = {}) {
    const again = typeof retry === "function" ? button("Retry", "", retry) : retry;
    return at === "banner" ? banner("failed", title, [why], { act: again }) : said(at, false, title, why, again);
  }
  /** What shows is behind: `words` say from when it is. */
  const dated = (words, at = "card", act = null) => said(at, false, words, act);

  // ---------- a banner ----------

  /** `kind`, one of BANNER's; its bold line, then a line for each of `lines`; `act`: the button or link at its end. With an `href` it is one link. */
  function banner(kind, title, lines, { act = null, ...attrs } = {}) {
    const cls = BANNER[kind][0];
    return h(attrs.href ? "a" : "div", { ...attrs, class: `banner${cls ? ` ${cls}` : ""}` }, h("b", null, title), lines.map((x) => (x === null ? null : [kind === "cut" ? " " : null, h("span", null, x)])), act);
  }

  // ---------- a state ----------

  /** A state as a screen says it: its tone, and its own word or a longer one. `rest`: what else goes with it (`title`, `more`). */
  const says = (state, text = STATE[state][2], rest = {}) => ({ state, tone: TONE_OF[state] ?? TONE[STATE[state][0]], text, ...rest });
  const chipOf = (look, words) => h("span", { class: "badge", dataset: { state: look } }, words);
  const badge = (state, words = STATE[state][2]) => chipOf(LOOK[state] ?? state, words);
  /** Where a `feature`, `task`, `session` or `release` stands, in the board's own word; its state (STANDING) is for step 3. */
  const standing = (what, is) => chipOf(STANDING[what][is]?.[1] ?? is.toLowerCase(), is);
  /** What kind of thing waits: a permission, a question, a bug. Not a state: a tile, from step 3. */
  const kind = (is, words = is) => chipOf(is, words);
  /** A state's dot, its word beside it. `st`: a state, or what `says` gave; `at`: `line`, or `peer` in the table of who is on BobNet. */
  function dot(st, at = null) {
    const { state, tone } = typeof st === "string" ? says(st) : st;
    if (at === "peer") return h("span", { class: `dot${state === "off" ? "" : state === "online" ? " on" : ` ${tone}`}` });
    return at === "line" ? h("i", { class: `dot ${tone === "ok" ? "on" : tone}`, "aria-hidden": "true" }) : h("i", { class: "sd", dataset: { tone }, "aria-hidden": "true" });
  }
  /** A state in words, in a run of text. */
  const word = (state, words = STATE[state][2]) => h("span", { class: { work: "on-t", done: "on-t", you: "warn-t", bad: "bad-t" }[STATE[state][0]] ?? "muted" }, words);
  /** A CI run's mark, its word beside it; and one before it, with what it says of itself. */
  const ci = {
    tone: (status) => says(status).tone,
    mark: (status) => h("span", { class: `ci-mark${status === "running" ? " spin" : ""}`, "aria-hidden": "true" }, CI[status]),
    dot: (status, title) => h("i", { class: `ci-dot ${ci.tone(status)}${status === "queued" ? " hollow" : ""}`, role: "img", title, "aria-label": title }),
  };
  /** A criterion's mark: checked, open, dropped or moved. */
  const criterion = (state) => h("span", { class: "mark", role: "img", "aria-label": CRITERION[state][1] }, CRITERION[state][0]);
  /** Not a state but a flag: the release that is `current`, the option that is `recommended`. */
  const tag = (words) => h("span", { class: words === "current" ? "cur-tag" : "rec-tag" }, words);
  /** What stands out on an agent. `flag`: which one, and today's sign of it. */
  const flag = (tone, name, words) => h("span", { class: "fl", dataset: { tone, flag: name } }, h("i", { "aria-hidden": "true" }, { context: "◆", growth: "↗", tokens: "×" }[name]), words);

  // ---------- a fold ----------

  /** The line that opens a fold; `details` and `fold` (app.js) keep it open over a redraw. */
  const summary = (...kids) => h("summary", null, ...kids);

  return { ...iconsOn(h, s), back, screen, docHead, heading, more, section, empty, reading, failed, dated, banner, says, badge, standing, kind, dot, word, ci, criterion, tag, flag, summary };
}
