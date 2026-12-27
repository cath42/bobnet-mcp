# BOB-363: one look, and a shorter menu

**Approved by Casper, Q-41 = a, 2026-12-24 ("1 yes").** Part 1 is what he approved, with its prototype. **Part 2 is what is built from it**, on the screens as BOB-359 left them (v2 at 4b316e1). Where the two differ, Part 2 holds. Where the prototype and BOB-359's build differ in content (what is said, how much, in which order), the build holds; how it looks is the prototype's.

# Part 1: what was approved

- `prototype/`: open `index.html` from any static server. **`tokens.css`** is the one place for type, space, colour, state and motion; **`components.css`** and `ui.js` are the shared pieces, all shown on `#components`.
- `tools/shots.mjs`: takes `shots/` (what a reader needs, WebP) and runs the checks. `--all DIR` makes every screen and state in every size and theme; `--check` takes none. `tools/colours.mjs` checks the agents' colours for colour blindness.
- Never built: `proto.css`, `state.js`, `board.js`, `data.js`, `sheet.js`, and the purple tab at the right edge (sample data; it opens each screen's empty, reading and couldn't-read states).

## The look

- **Face.** A deep petrol header runs on into a band that carries the screen's name, or its verdict; the first card sits across the band's edge. The same band in light and dark. The mark is a B drawn as a line with two nodes, the lower one live.
- **Type.** Instrument Sans (SIL Open Font License, self-hosted, 30 KB, licence beside it). Eight steps, nothing under 12 px. Figures are proportional: the font's tabular 1 has a slab and looks like another typeface. Tabular only in a column.
- **Colour.** Cool neutrals, one petrol for what you can press. Colour otherwise means a state. On the band a state is its disc and its word in a light tone, never a white pill. Usage's six agent colours stay apart in every type of colour vision, light and dark.
- **The network drawing** is only on a wide screen, and only where nothing is written. The phone has none.
- **Motion.** Colour on hover, 1 px on press, a screen's content rises 6 px, the menu's line grows. None under reduced motion.

## States: one colour, one icon, one word, everywhere

| State | Colour | Icon | Word |
|---|---|---|---|
| working, a session going on now | blue | play | working |
| waits on Casper | amber | hand | waits on you |
| done | green | tick | done |
| stalled, failed, held, quiet | red | !, cross, lock, struck laptop | stalled, failed, held, quiet |
| waits for the run slot, not running, online | grey | clock, power, tick | as named |
| planned, ready, draft, an open criterion | an empty ring | none | as named |

Added for the build: **idle** is grey, with a pause (two bars) as its icon. A project's lead between turns says "idle, waits for a message"; any other agent says "waits for its background work". The other states BOB-359's build adds, word for word, are in its spec, "States added for the build"; they take this look's colours and shapes. Two differ here: the week's empty state now says "it comes with the next run on a laptop", and the Agents list on a wide screen says "no usual yet", or "usual 1.0M, 3 sessions" with no flag, beside the tokens.

What a row is (permission, question, action, bug, review) is its icon in a square; how much it matters is the square's colour: red holds work, amber is urgent, grey can wait. **Changed from BOB-359:** the session going on now was in its kind's colour (design orange, build blue). It is now always working's blue, so the state looks the same on an agent and on a project.

## Header and menu

Overview, Agents, Needs you, Usage. On a phone the four stand on one line under the name, 48 px high, with the Needs you count; the name scrolls away and that line stays. Not a bar at the foot: in Safari its own bar is there, and the first tap near the edge brings Safari's back instead of ours. From 760 px it is one row, with icons. No count is shown while it isn't known. Capture and the connection stay in the header.

## What the Overview takes from Status

| Status had | Now |
|---|---|
| What's stuck: failed, stopped or lost runs, failed lands, red CI, a session nobody is on, a feature with no run, answered but still holding | **Overview, Problems.** The sample shows five kinds; the others are rows of the same shape. |
| Features and releases done | **Overview, "Done in the last 24 hours"**, last on a phone, at the left on a wide screen. A fixed day, not "since you last looked" (BOB-359 AC 12). |
| Needs you | Overview and Needs you, as they are |
| Sessions closed, lands, settled problems | the project's Progress tab |
| Backlog health | the project's Triage tab, with "nothing is Ready" on Progress |
| Tokens, by agent, heavier than usual | Usage, and the "times the usual" flag on an agent |
| "Is it going OK?" | dropped: no Problems says it |
| Since your last visit, the look-back choices, I'm caught up and its undo, the dot on the tab | dropped (AC 12) |
| Recurring problems | dropped: it never had anything to show |

## Screens

- **Agents.** Running first, the Overview's row plus tokens against the usual on a wide screen; then **Everyone else** BobNet knows (the prototype says "Not running"), with when they were last on. Efficiency from the band.
- **Needs you.** What today's does: pick a project, answer with an option or words, mark done, allow (asked again) or deny with a note, context, edits, undo for two minutes, what was answered today. The groups are "Holds work up", "Urgent" (BOB-359 AC 2) and "When you have time". A bug and a review keep their link instead of a form; not in the sample, their icons are on `#components`.
- **Usage.** What today's does: raw or Sonnet-equivalent, 14 or 30 days, a day, its sessions, Total or By agent, a session's agents. The week's reading stands on top, since the Overview's week line leads here. The weights are sample figures.

- **A project.** Opened from its row on the Overview. The band has its name, its lead, Library, and four tabs.
  - *Progress*: the approved drawing, as it is; what needs him; who is running; the release's features (done ones folded); sessions of 14 days with what each found; checks; lands; what settled by itself; 14 days of usage; and a note when nothing in the release is Ready.
  - *Roadmap*: each release with its goal, how far it is, and its features in order. **Edit your gates** turns on scope (a list on each feature), order (up, down), close and reopen. Close asks where each feature that isn't done goes. Each says what it did and has Undo; a reopen has none, as today.
  - *Features*: find by id or words; going on, ready, draft, done, with counts.
  - *Triage*: backlog health on top, then bugs first and the oldest first, with his own words. Edit your gates puts an item in a release.
- **A feature.** Where it stands, with the same drawing of its sessions; who is on it; each session with what it needed, found and used, and behind a word each: who ran, tasks, what a review found, the handoff, context call by call. Criteria with evidence, those moved or dropped and his words for it; tasks; about; history, with or without its tasks.
- **Library.** Seven sections, a document, records with their status, a diagram with its source and full size. A section not written says so.
- **Laptops and rules.** One page, two tabs.
- **Dialogs.** Capture (found in the feature he is on, a bug, refused with his words kept, kept on the device while offline), Close a release, Allow. The same shape for all.
- **States.** Each screen has empty, reading and couldn't be read. A failed read never says none or how many. When BobNet can't be reached, the header says offline, the page says from when what it shows is, and a gate says that nothing was changed.

## Daisy's choices, not yet Casper's

1. **Laptops and rules**: one page with two tabs, from the connection in the header (as today) and from the foot of Agents.
2. **Library**: a button in the project page's band, beside the name; `#library/<project>`. The tabs stay four.
3. `#status/<project>` opens that project's Progress; plain `#status` opens the Overview. `#roadmap`, `#features` and `#triage` without a project open the last one looked at.
4. **A project keeps the Overview lit in the menu**, and the way back is at the top left of every page under a menu item.
5. **A closed session is short**: its details are behind words, where today they are all open.
6. **Progress shows usage as one picture** that leads to Usage; the days are picked there, not on Progress.
7. **Backlog health is on Triage**; Progress only says when nothing is Ready.
8. **"Settled by itself"** on Progress: problems that ended without him. The name is mine.
9. The week on Usage; the kind colour given up for the state's.

## Old links

`status`, `now`, `projects`, `sessions` → Overview. `status/needs`, `waits`, `ask/<ref>` → Needs you. `roadmap/<p>`, `features/<p>`, `triage/<p>` → the project's tab, `/edit` kept. `project/<p>` → Progress. `project/<p>/library/…` → `library/<p>/…`, the rest kept. `feature/<ref>` → `feature/<p>/<ref>`. The list is `oldLink()` in `app.js`, each tested.

# Part 2: the build

Read first: 2.1 (values), 2.2 (pieces), your screen in 2.3, your step in 2.8. Sizes, gaps and grids not written here are in the prototype's CSS, in the file 2.3 names; copy the rule, not the markup. The prototype builds HTML as text and uses `style="…"`; the dashboard does neither (2.7).

## 2.1 Tokens

New file `public/tokens.css`, linked before `style.css`: the prototype's `tokens.css` as it stands, with three changes, marked ¹ ² ³. After the last step no other file has a colour, a font size or a shadow of its own.

### Typeface

Instrument Sans, variable, weights 400 to 700, Latin (æ, ø, å and the accents in it). **30,092 bytes**, one file for every weight. SIL Open Font License 1.1: it may be served and cut down; no reserved name; its licence goes beside it.

- **Where:** `public/vendor/instrument-sans-1.000.woff2`¹. Files under `/vendor/` are the only ones cached (a year), so a phone fetches it once. The licence's text goes into `vendor/LICENSES.txt`.
- **The content policy refuses it today**: `default-src 'none'` and no `font-src`. Add **`font-src 'self'`** to `pageCsp` in `src/csp.ts`, with a test: the page's own policy has none today, only the viewers' do. Nothing else in the policy changes; the viewers' own policies don't.
- `index.html`: `<link rel="preload" href="/vendor/instrument-sans-1.000.woff2" as="font" type="font/woff2" crossorigin>`.
- `font-display: swap`. When `document.fonts.ready` settles, measure again what is measured (`measureAsks`, the charts' widths).
- Not in the file: → ← ↗ ‹ as buttons' marks, ✓ ○ ● ◆ ×, ≥ ≤. The page uses icons for these from step 3. In someone's own words they fall back to the device's font, which is right.

### Type

| Token | Under 760 px | From 760 px | For | Replaces in `style.css` |
|---|---|---|---|---|
| `--t-hero` | 700 34/1.08 | 700 42/1.05 | the week's verdict | 34, `.wk-say > b` 18 |
| `--t-title` | 700 26/1.15 | 700 32/1.12 | a screen's name | `.p-h` 24, `.doc-title` 26 |
| `--t-figure` | 700 22/1.15 | 700 25/1.12 | a figure in a card | 20, 21, 22, 24 |
| `--t-head` | 650 17/1.3 | same | a section, a card's name | **every uppercase heading** (`h2`, `.ngrp h3`, `.card-h h3`, `.kind`, `.item-details h3`, `.sp h4`, `.lab`, `.eyebrow`, `.k`), 16 to 19 |
| `--t-body` | 400 15/1.45 | same | text | 14, 14.5, 15, 15.5 |
| `--t-strong` | 600 15/1.4 | same | a row's first line | 14 to 15 at 600 |
| `--t-small` | 400 13.5/1.45 | same | what stands under it | 12.5, 13, 13.5 |
| `--t-label` | 600 12/1.35 | same | under a picture, on a chip | 10.5, 11, 11.5, 12 |

- Nothing is under 12 px, SVG text too. Nothing is uppercase. Fields are 16 px (a phone zooms on less).
- `letter-spacing` is -.02em on title, -.03em on hero and figures, -.01em on head. `word-spacing: .05em` on the body.
- `tabular-nums` only on `.num`, in a column. It goes from the 20-odd other rules that have it.
- Code: `--mono`, 500 13/1.5; in running text .92em.
- **The sizes have names of their own** in `tokens.css`, seven for the eight steps (body and strong share one): `--z-label`, `-small`, `-body`, `-head`, `-figure`, `-title`, `-hero`. The `--t-…` are made from them. A rule that needs only a size takes the name, never a number.

### Space, corners, shadow, motion

`--s1` to `--s8`: 4, 8, 12, 16, 20, 24, 32, 40. Corners: 6 (chip), 10 (button, field, tile), 16 (card), 20 (dialog), round. They replace nine corner sizes; `--radius` goes. A card has `--e1` and **no border**; the first card and what floats have `--e2`; a dialog, toast and tip `--e3`. Motion: 120 ms on colour, 260 ms on a dialog. None under reduced motion.

**A screen's content doesn't rise in** (the prototype's `.come`): the page is drawn anew at each report, and it would jump every few seconds.

### Colours

| Token | Light | Dark | Takes the place of |
|---|---|---|---|
| `--bg` | #eaeff0 | #0a1519 | `--bg` |
| `--surface` | #ffffff | #13232a | `--surface` |
| `--sunk` a panel in a card | #f3f6f7 | #0e1b20 | the mixes of `--bg` |
| `--hover`, `--press` | #f1f6f6, #e4ecec | #192c34, #20373f | the mixes of 5% `--accent` |
| `--line`, `--line-2` | #dbe4e5, #b9c8ca | #243a42, #3d555c | `--line` |
| `--track` empty part of a bar | #dfe7e8 | #22363c | the mixes of 75% `--line` |
| `--text`, `--muted` | #0d2026, #4f646a | #e8f1f1, #9ab0b4 | the same |
| `--brand`, `--brand-2` what you can press | #0a6370, #074e59 | #6ad3d6, #93e4e5 | `--accent` where it is a link, a button or "neutral" ink |
| `--brand-tint`, `--on-brand` | #dff0f1, #ffffff | #11353b, #06272c | `--bg` on `--accent` |
| `--band`, `--band-2` | #0a262d, #0f3a43 | #0c2329, #113a43 | new |
| `--on-band`, `--on-band-2`, `--signal` | #f2f9f8, #a3c1c5, #5ee6cf | same | new |
| `--c1` to `--c6` agents in a chart | #0a6370 #8c3c07 #37158a #1690ff #551435 #93950b | #6ad3d6 #f18919 #a68efe #3468cb #a55567 #d7f35c | `--ag-1` to `--ag-6` |

Goes away: `--accent`, `--ok`, `--warn`, `--radius`, `--working`, `--k-build`, `--k-design`, `--k-review`, `--k-retro`, `--ag-*`, `ui-sans-serif` as the face, and every `color-mix` with `--accent`, `--ok`, `--warn`, `--bad` or `--idle` as its tint: the tint is a token.

**`--accent` was two things.** Something done, or a bar of progress, becomes `--done-fill`. A link, a button, a context bar becomes `--brand`.

**While it is being built** (step 3 to 9) `tokens.css` ends with: `--accent: var(--brand); --ok: var(--done); --warn: var(--you); --radius: var(--r-l); --working: var(--work-fill);` `--ag-1` to `-6` to `--c1` to `-6`. So a screen whose turn hasn't come has the new colours too. Step 9 deletes the block, and a grep for the old names finds nothing.

### States

| Tone | Words, light / dark | `-fill`, disc and bar | `-tint`, behind the words | On the band |
|---|---|---|---|---|
| `work` | #1d60c8 / #8ab8ff | #2b74e4 / #3f83f0 | #e5eefc / #14294a | #a9ccff |
| `done` | #17734b / #6fd6a4 | #1d9464 / #259a69 | #dff3e9 / #0f3425 | #7fe0b2 |
| `you` | #8c5200 / #f5bd66 | **#cf7c08 / #cc8119**² | #fdefd6 / #3a2809 | #ffc466 |
| `bad` | #b92a26 / #ff9a91 | #d63f38 / #dc4a42 | #fce9e7 / #421a18 | #ffb0a8 |
| `idle` | #4f646a / #9ab0b4 | #7e9196 / #6d8388 | #e8eeef / #1c2d32 | #b9d0d3 |

² The prototype's amber (#d98309, #d98a1c) had its white hand at 2.9 and 2.8 to 1. A shade darker makes it 3.2 and 3.1. Nobody will see the difference.

One table in `icons.js`, `STATE`, gives each state its tone, icon and word. Every screen takes it from there:

| State, as the code knows it | Tone | Icon | Word |
|---|---|---|---|
| a session or agent going on; a feature with an open session; CI running | work | play | working; a feature or session: going on now; CI: running. **An open session is "going on now" also with nobody on it**; its row on Progress and on its feature's page then adds "nobody on it now", grey |
| waits on Casper; a release all done, not closed | you | hand | waits on you; the release: waits for your close |
| done, closed, checked, passed, landed, settled, answered, allowed | done | check | that word |
| stalled | bad | alert | stalled, no turn for ‹42 min› |
| failed; a lost run | bad | x | failed; lost |
| held | bad | lock | held |
| a quiet laptop | bad | quiet | quiet for ‹38 min› |
| waits for the run slot; CI queued | idle | clock | waits for the run slot; queued |
| waits on another agent | idle | clock | waits on ‹Mario› |
| idle | idle | pause³ | idle, waits for a message; waits for its background work |
| **in progress or in review, with no open session** | idle | pause³ | in progress, nobody on it now; in review |
| not known (quiet laptop, page cut off) | idle | question | not known |
| online; not running | idle | check; off | online; last on ‹2 h› ago |
| stopped, cancelled, denied, dropped, moved | idle | minus | that word |
| planned, ready, draft, an open criterion | a ring, no fill | none | that word |

³ `pause` is new in the icon set: `M9 7v10M15 7v10`. The rest are the prototype's `ui.js`, `I`.

- **A quiet laptop is red**, in the header too. This takes the place of BOB-359's "amber is only for a quiet laptop": amber now means only that something waits on him. "1 quiet" and "no answer" are both red dots; the words tell them apart.
- **Kinds have no colour.** The coloured square and the uppercase word go. An icon in `--muted`: design `pencil`, build `action`, review `review`, retro `undo`.
- **Denied is grey**, not red as today: nothing went wrong.
- A colour never stands alone: a disc has its icon and the word beside it. A disc is `aria-hidden`; the word is read.

### Contrast

Measured with WCAG's formula, the lowest of `--surface`, `--sunk`, `--bg` and its own tint.

| | Light | Dark | Needs |
|---|---|---|---|
| `--text` | 14.5 | 14.0 | 4.5 |
| `--muted` | 5.4; on `--track` 5.0 | 7.1; 5.6 | 4.5 |
| `--brand`; white or dark on it | 5.9; 6.9 | 7.5; 8.9 | 4.5 |
| words of a state | 5.0 | 6.3 | 4.5 |
| on the band: `--on-band-2`, state words | 6.4, 7.0 | 6.4, 7.0 | 4.5 |
| disc against the card, icon on the disc | 3.2 | 3.1 | 3 |
| agents' chart colours on a card | 3.2 | 3.1 | 3 |

A bar's amber on its track is 2.6 in light: the figure beside every bar says the same in words. `--line` is a divider and carries no meaning. **`--line-2`, the edge of a field, a plain button and a planned ring, is 1.7 light, 2.0 dark**, as he approved it: the words in or beside it say the same.

## 2.2 The pieces

New file `public/components.css`, after `style.css`: the prototype's `components.css`. New file `public/icons.js`: the icons as data (`[["path", { d }]]`), `icon(name)` on `s()`, `MARK`, `STATE`, `mark(state, size)`. Never `innerHTML`.

| Piece | Exactly | Today's it replaces |
|---|---|---|
| **Header** | `--band` in both themes. The mark, "BobNet" 700 20. Phone: 56 px that scroll away, then the menu, 48 px, which stays. From 760: one row, 64 px. The current item has a 3 px `--signal` line. Needs you's count is an amber pill, dark on it (9.8 to 1), without a number while it isn't known | `header`, `nav a`, `h1` |
| **Menu's width** | The menu's icons and the long connection (today's words: "live · 2 laptops", "1 quiet") **only from 960 px**. The prototype showed them from 760, and at 768 it scrolled sideways by 76 px. Under 960: "live", "1 quiet", "no answer". Checked at 360, 760, 768 and 959 with a count of 117 | |
| **Connection** | live: `--signal` dot. connecting: a ring. quiet, reconnecting, no answer: #ff8a80. The link to Laptops stays | `.conn` |
| **Band** | A gradient `--band` to `--band-2` over the whole width, with the way back, the screen's name, one line, a button beside it, tabs at its foot. Without tabs the first card crosses its edge by 68 px. The network drawing from 1200 px, only with nothing beside the name | `.p-top`, `.p-tabs`, `.back`, `.p-h` |
| **Section** | Its name, `--t-head`, on the page above the card, not in it; the count beside it in `--muted` 500; a link at the right with `arrow`, 44 px high | `h2`, `.card-h` |
| **Card, rows** | A row: disc or tile, words, figure; `min-height` 56; 1 px between; the whole row is the link; `right` at its end only if it is one | `.card`, `.box`, `.table-wrap`, `.list`, `.lines`, `.flist`, `.ov-rows` |
| **Tile** | 36 px square: what kind of thing. permission `shield`, question `question`, action `action`, bug `bug`, review gate `review`. Its tone: holds work `bad`, urgent `you`, can wait `idle` | `.badge` on asks, the red and amber left edges |
| **Chip** | 25 px, tint and icon, `--t-label`. For a flag on an agent, a release's state, "recommended". Not for a feature's state: that is a disc and a word | `.badge`, `.fl`, `.rec-tag`, `.cur-tag` |
| **Button** | 44 px at every width. One `primary` in a view or form at most, except Needs you's holding items. `danger` is red words, no fill | `button`, `.answer-btn`, `.gates-btn`, `.more-t`, `.ctx-btn` |
| **One of a few** (`.seg`) | On `--track`, the chosen one a white pill. Too many for the width: it scrolls inside itself, the chosen one brought into view, **its place kept over a redraw** as the caret is | `.seg` with a green fill |
| **Field, select** | 46 px, 16 px text, edge `--line-2`. A select has its own `down` arrow | `.find`, `select`, `textarea` |
| **Empty, failed, reading** | 2.4 | `.empty-card`, `.st-empty`, `.banner.down` |
| **Banner** (`.note-b`) | A card with a tile: quiet laptop `quiet` red; BobNet can't be reached `cloud` red; nothing Ready `flag` amber; your gates `pencil` brand | `.banner`, every left edge |
| **Folds** | `summary` or a button, `down` at the right, turned when open, `aria-expanded` | ▶ from the browser, "Show them" rows |
| **Toast** | At the foot, over the page, 8 s; dark; Undo in it. A failure has `alert` in #ffb0a8, a warning in #ffc466 | sticky under the header |
| **Dialog** | A box in the middle at every width, 12 px from a phone's edges, scrolls inside, its buttons stay at its foot. Escape closes it; focus goes back to what opened it | the sheet from the foot |

### The page's frame

`#view` holds a screen's parts as its own children, and `drawView` keeps a library frame only while that is so. **Don't wrap them.** The band and the columns come from the grid:

`main { display: grid; grid-template-columns: minmax(var(--gutter), 1fr) minmax(0, 1240px) minmax(var(--gutter), 1fr); } main > * { grid-column: 2; } main > .band { grid-column: 1 / -1; }`

- 1240 px on every screen (today 960 or 1320); `main.wide` goes.
- The gap between parts: 24, from 760 px 32. 96 px under the last.
- The gutters take the phone's safe areas (`env(safe-area-inset-*)`), which are on `body` today: the band's colour must reach the edges.
- **Widths where a layout changes:** 760 (header in a row) and 960 (columns), and 1280 for Problems. The build's 1000 becomes 960, as does the prototype's 980.
- `<meta name="theme-color">` #0a262d light, #0c2329 dark. `icon.svg` as the page's icon.

## 2.3 Screen by screen

"P" is the prototype's file for the look. The content, its order and its words are today's unless a line here says otherwise. Every screen: its parts from 2.2.

### Overview (P `overview.css`; shots 00, 01, 02)

| Part | Today | Becomes |
|---|---|---|
| Name | none | An `h2` "Overview", only for a screen reader. The band has the week |
| The week | a white card | On the band, no card: "This week", the reading's age at the right (from 760 beside it), the verdict in `--t-hero`, its line, the bar. On pace `--signal`; hot #ffc062, the part past the mark #ffb02e; used up #ffb0a8, both; too early `--on-band`, bar in one colour; no reading, not known `--on-band-2`, no bar. The mark is white |
| Needs you | red and amber left edges | Tiles. "Holds ‹…›" has the `hold` icon, red; "Urgent" `flag`, amber. Three lines of text at most, as built. The foot: **‹13› more can wait**, `right`. It has `--e2` |
| Problems | pink cells | White card. Phone: tile, label in red, project, age, text. From 960: cells with a 1 px line between, no tile. Icons: land `land`, stalled `agents`, laptop `quiet`, run `x`, CI `ci`, held `lock` |
| Problems' columns, 960 and up (**n2**) | the last row stretches | A grid, not a wrap. Up to 4 problems: one row, that many columns. More: 3 columns under 1280, from 1280 five or six. After Show all every row has the first row's columns; what is left over is white |
| Agents running | dots; state in grey | A 28 px disc; the name; project and step on their own line; the state in its colour; flags as chips with icons (over 150k or 200k `stack`, growing fast `rise`, times the usual `bolt`). The context bar in `--brand`, `you` or `bad`, its start at 45% |
| A project | green blocks, black outline, green ticks | Blocks done `--done-fill`; open `--work-tint` with a 2.5 px `--work-fill` edge; to come `--track`. The flag green once all are done. The percentage `--done` |
| Its panels | white, grey edge, the number in a black frame | `--sunk`, 1 px `--line`; held: 1.5 px `--you-fill`. The number a `--work-tint` pill. All built cases stay: at most three, "‹2› more open" with their refs, `R4` or `no release` for a number, titles cut at two lines, stops up to 132 px |
| Sessions | green ticks, blue now | Done `--done-fill`, 24 px; now `--work-fill`, 30 px and a ring; planned a ring; maybe more dotted; final a bar. The line between: done 3 px green, else 2 px `--line-2`. "Now …" in `--work` |
| Next (**n4**) | centred on two lines | At its first line: `align-items: baseline`, every width |
| All done | amber box | `--you-tint`, the hand disc, `right` |
| No feature open | dashed box | `--sunk`, 1 px `--line`, no dashes |
| Done in 24 h | ref and title | A done disc before each |

From 960: the week on the band; Problems over the whole width and across the band's edge; then 5 and 7 twelfths. With no Problems, Needs you and Projects cross it. A heading over the band is `--on-band`.

### Agents, an agent, Efficiency (P `agents.css`; shots 03 to 06)

- **Agents.** Band: "Agents", **‹6› running, ‹1› waiting for the run slot**, and Efficiency as a panel: its share, "Efficiency", "of tokens went to fixes, 30 days". The share only if it is read already, else the panel without it: Agents doesn't start that read. The second count is the laptops' own, of what is queued for their run slots, a land or a call to run something; it is left out at none. While a laptop is quiet the line is "‹mini-1› is quiet, so not all is known"; cut off, "This is from ‹10:40›.": never a count then, and never no line, so the band keeps its height. The filter crosses the band's edge. Running as on the Overview; from 960 one line each with its tokens and column heads (today from 900). **Everyone else** in the same rows, two columns from 760.
- **An agent.** Band: name, "‹BobNet› · on ‹mbp-1›", the state as a disc and its word, the flags in the band's tones. What waits on him first: an amber-edged card with its **Answer** button, to the same address as today. Then context, tokens, what it's doing. The chart's line `--brand` with a fade under it; over 150k `--you-tint`, over 200k `--bad-tint`. Allow, Deny, Stop, Reset and "Open in Remote Control" stay.
- **Efficiency.** The share, its line, its bar and the findings with no builder in the first card. The split, the caveat, then the table's card with the lines that open last, as built. Above the average `--you-fill`, below it `--brand` at 45%, too few hatched in `--idle-fill`. Agents' names as the Agents screen writes them, not capitalised.

### Needs you, with its forms (P `needs.css`; shots 07 to 09)

- Band: "Needs you", **‹17› items, ‹4› hold work up**. Unread: no numbers. Then banners, the project choice, the groups, each a section with its own card: Holds work up, Urgent, When you have time.
- **An item:** tile; kind and ref with the age at the right; its text, 600 16; then what it holds (`hold`, red), project, feature, from whom, needed before, on which laptop, each its own piece, no dots between; then "Kept by …" or "Unchanged for …" **on its own line, flush left, the whole width**; then its buttons.
- **The text is cut at two lines at every width** (today one line at 1440, two at 390), a tap opens it, as today. "Unchanged …" is grey, not amber: nothing waits on *him* because of it.
- **Buttons.** Phone: under the text, left, the item's own first, then "Show context". From 760: at the right, on the text's first line. `primary` in Holds work up, plain below it.
- **Answering** opens in the item, over the card's whole width; on a phone the tile goes. The options are rows of at least 52 px, the chosen one with a 2 px `--brand` edge and `--brand-tint`. "recommended" is a chip after the option's words. Then his words, who gets it, Cancel, Send answer. Send is off until there is an answer. "Question edited since you opened this": an amber note above.
- **A permission:** the command in a dark block, whole and wrapped, over 12 lines cut with **Show all of it**; a diff's lines in green and red with their + and −. The note; what happens; Cancel, Deny (red words), Allow (`primary`).
- **Allow asks again**, in our dialog instead of the browser's, with the same text and "Allow" and "Cancel". **Its command is the one the item shows: all the laptop sent, in the same dark block, cut at the same 12 lines.** When it is cut, that is said *over* the block, right under the title, so no height of screen and no button at the foot can hide it: "This is only the start of the command." with **Show all of it**, 44 px, which opens it there; opened: "This is the whole command. Scroll to read it to its end." with **Show less of it**. When the laptop cut it, the line under those says always: "Cut at the laptop: too long to send whole." It never says what the page behind it shows. The same for Stop and Reset on an agent, there `danger`. **The same for Allow on a request that a lead answers** (an agent's page, its line opened), with one line more under the command: "‹Piet› usually answers this." See 2.7, "The browser's own question".
- **Answered from here today:** from 1100 px a second column at the right; under that, last. A done disc, or `minus` for denied; the question muted, his words as a quote, Undo while it can be.

### A project's page (P `project.css`; shots 14 to 19)

Band: "‹ Overview", the name, "Lead ‹Piet›, on ‹ubu1›. Product owner ‹Nils›", Library with `book`, the four tabs. Under 380 px a tab's side padding is 7 px instead of 10: "Triage 237" was cut at 360.

**Progress**, in today's order; from 960 7 and 5 twelfths.

| Card | Becomes |
|---|---|
| Current release | The section's name is the release: **‹R13 One model for every report›**, with Roadmap. Every open feature has its panel, titles whole |
| Nothing Ready | The amber banner, `flag` |
| Needs you | Tile, text at two lines, what it holds, age. The first **four**, holding work first, then **Show all ‹9›**. A tap opens one in place, as today; "Answer them on Needs you" stays, last |
| Agents running | The Overview's rows |
| Features | **‹19› done** is the first row, a fold. Then the rest: disc, ref and title, state in words, what is left, who is on it |
| Sessions | **Folded.** One row each: disc, "Build B", ref and title (cut at one line from 760, two under), then: a closed one who ran in one line ("Marvin, Rosa and 4 more"), what it found (nothing if nothing), tokens; at the right its day. A tap goes to that session on the feature's page (`#feature/‹p›/‹ref›`, scrolled to `step-…`), where the runs, the summary and the consults are. Then **Show all ‹50› sessions** |
| Going on now | "going on now", **open for ‹1 h 57 min›**, "nobody on it now" when that is so and known, who ran, "‹5.6M› so far" |
| Runs outside any session | A folded row, last in the same card. Open: today's lines |
| Checks | Disc, name, **on ‹branch›**, status and age, commit, whose land, the five dots, Run with `out` |
| Lands, Settled by itself | Rows; the time at the right |
| Usage | One picture; the raw or Sonnet-equivalent choice; "Each day, session and agent" |

How many show before Show all is today's: 8 sessions, 6 checks, 6 lands, 6 settled.

**Roadmap.** A card per release: "R13 One model for every report", its state as a chip (closed ‹14 Nov› green, current blue, planned grey, waits for your close amber), its goal, "‹19› of ‹28› done" with the blocks, "‹2› items in triage, ‹1› bug, the oldest ‹6 d›". The release's order number goes: the order is the list's. Its features as rows with their number in front; an order the board doesn't have is a number in grey italics, as today. Done ones fold into one row: **‹19› done, numbers ‹1 to 7, 10 to 21›**. On a phone the goal and the counts stand over the gate buttons. "Not in a release" has no count when it is none.
- **A closed release** is on the page's ground with a line round it, without its goal, and with one fold: **‹25› features**. Open: goal and features. "0 backlog items" and "0 open bugs" aren't written.
- **Your gates** is the banner with Done in it, and it stays under the header while he scrolls. Each release has up and down (44 px each, off at the ends) and Close release or Reopen. Each feature has its list under it, from 760 beside it.
- **Close ‹R13›** is the dialog: a list per feature that isn't done, as today.

**Features.** The find field with `search`, the choice, then the rows of Progress plus the release. "Open now" stays its name.

**Triage.** The health as five figures in one card (to triage, open bugs, oldest, median age, captured this week), bugs in red when there are any, and "‹3› features ready to start, ‹6› without criteria" under them with its disc (`check`, or `alert` amber at 0). Then the choice and Edit your gates; the items as rows: tile by type (bug `bug` red, task `action`, chore `rules`, spike `question`), ref and title, his words as a quote, "bug, blocks use" red, the release, "may belong to ‹ref›", the age at the right. "Just captured" is a row in `--brand-tint`. The "Backlog health" heading goes: the card says it.

### A feature's page (P `feature.css`; shots 22, 23)

Phone, in this order; from 960 the first four at the left (7 twelfths), the rest at the right.

1. **Band:** "‹ ‹BobNet›'s features", the title, "‹BOB-121› in ‹R3 Dashboard revamp›, ‹BobNet›", its state as a disc and word. The head card goes.
2. **What waits on him**, amber edge, with Answer. Today's "Next" otherwise: a plain row, "Next ‹build C›", to its place in the list. **The recorded plan says what is next** (BOB-414, M1): its first planned session; none left and the plan final, "‹Peach›'s acceptance"; without a plan, the usual order.
3. **Where it stands:** criteria met, tasks done, sessions and their tokens, as three figures. With the tokens of some run unknown: "sessions, at least ‹178.9M›", since the sum is then a floor; which session it is, its own row says. With none known: "sessions, tokens unknown". Under them **BOB-373's drawing of its sessions**, from the same function, fed by the item's `track` (the read has it already), on `--surface` instead of `--sunk`, with its sentence.

| The feature is | Drawing | Sentence |
|---|---|---|
| going on, or between two sessions | as on the Overview | as on the Overview |
| done | its sessions, all ticked, nothing after them | none; "done ‹26 Nov›" |
| ready or draft, no session | none | where it stands, as today ("draft, ‹5› criteria written") |
| read from an older broker, without `track` | none | none; the three figures stay |

A stop leads to its session below. Its touch area is the stop with its name, 44 px at least. **A name that is too long for its stop is broken, not cut, at every width**, with a hyphen where the browser knows one ("proto-type-2"): what tells two sessions apart is often at its end. After its kind it has three lines at most, then "…"; no stop stands alone on a phone's second row: then six to a row.

4. **On it now**, then **Sessions ‹12›**, in the order they ran, on one line of discs. Each: "Build A", its kind's icon and day with the time in `title`, tokens, bold; **needed nothing**, **needed an answer**, or **needed an answer from you (‹Q-13›)** in place of "need: …"; what it found, majors and blockers in bold; its summary, cut at two lines, whole on a tap; and behind a word each: **Who ran ‹8›**, **Tasks closed ‹2›** (or moved), **What it found**, **Handoff**, **Context ‹310 calls›**, and Closed at ‹fb18a12› and Remote Control with `out`. All shut, but on a session he came to by a link, which has Who ran and its tasks open. One that somebody is on has them named in its card, and its tasks open. **Who ran** begins with its times, "22 Nov 14:50 to 15:24, 33 min": a phone shows no `title`. **A task in a session has the state the board has now**, never the one the session left it in without saying so: when they differ, "left ‹in review› here" after it. What is open stays open as today (`state.open`, `state.ctxOpen`).
5. **Criteria ‹3 of 8 met›**, each a disc or ring, its text, its evidence under it (today only in a `title`, which a phone never shows), and his words as built.
6. **Tasks ‹28›**: one list, open under ‹12› tasks, else its done ones in a fold. "In no session yet" goes on the task's own line.
7. **About:** description, his words, what it depends on; Plan and Notes a fold each.
8. **History**: this feature, or with its tasks; five, then Show the ‹73› older.

### Usage (P `usage.css`; shots 10 to 12)

- Band: "Usage", and the week as on the Overview. Then one card with the choices, what they mean and What's factored. Then a card per project, two columns from 1100 as today.
- **Nothing in the charts changes but colour**: a day's parts are `--brand` at 100, 66 and 42% and the rest `--muted` at 34%; the median dashed, with a short dash before "median day ‹20.5M›" in the line over the graph; a spike has a 4 px `--you-fill` foot and its figure in `--you`, not a brown bar. Agents in a session `--c1` to `--c6`, then `--idle-fill`. Keys, tips, the finger's targets, the address: as built.
- The spikes' list: chips on one line that wraps, not a line each of 36 px.

### Library (P `places.css`; shots 24 to 29)

- Band: "‹ ‹Helix›", "‹Helix›'s library", "As of main at ‹4c1e9a2›, today 10:58. Checked ‹6 min› ago." The choice of another project stays, first under the band, as the one-of-a-few piece.
- Home: a tile per section with its icon (`book`, `agents`, `table`, `flag`, `person`, `pencil`, `words`), four in a row from 960. Not written: a line round it instead of a shadow, "Not written yet, the ‹architect› writes it".
- In a section: on a phone a select with the seven, across the band's edge; from 960 the rail at the left, "On this page" at the right from 1280 as built.
- A page: `.doc` in a card, text 16/1.6, at most 66 characters wide. Tables, code, diagrams, problems, cards, the glossary: today's parts in the new tokens.
- **The frames' insides (LikeC4, Liam) don't change.** Their bars do. A diagram stands beside the rail too, 980 px wide at 1440; Full screen for more.

### Laptops and rules: one page, two tabs (P `places.css`; shots 30, 31)

`#laptops` and **`#rules`** (today `#rules` goes to `#laptops`). Band: "‹ Agents", "Laptops and rules", the two tabs. Agents stays lit in the menu.

- **Laptops:** a card each: disc, name, "reported ‹20 s› ago" (see ages), and Slots, Load, Run slot, Disk, Up as lines, with stuck board reports as a red line when there are any. Quiet: the red disc, "quiet for ‹38 min›", all in `--muted`, "What follows is from its last report." Then **On BobNet ‹7› online of ‹13›**: a row per agent with its state, in and out in 24 hours, unread, team and client version in the small line; no link and no arrow, an agent is reached from Agents. Then Messages in the last 24 hours, a fold.
- **Rules:** a row per rule, "Take admin away" or "Make admin", then the form. Everything as today; both tabs are drawn from what is loaded, so changing tab reads nothing new.
- **Cut off (n3):** 2.5.

### Capture (P `components.css`, `.dlg`; shots 13)

The dialog. The words, the project, bug or not, where, blocks use, found in ‹ref› with an `x` of 44 px. Refused: the red note, his words still in the field. All words as today.

## 2.4 States

One shape for each, whatever the screen:

| | Looks | Says |
|---|---|---|
| **Nothing** | A card: a 36 px icon in `--idle-tint`, a bold line, a grey one. No dashes, not centred. Green with `check` only where nothing is good news: Needs you, and all of a feature's tasks done | Today's words. The bold line is what is true; the grey one what will show here |
| **Reading** | The shape of what comes, in `--track`, with a slow shimmer: rows of 64 px, as many as is usual (3, 4, 6). The section's name stays, without a count | "Reading …" as today, for a screen reader and in the page's text. **Seen as words too on Progress, a feature and the library**: the longest feature took 7 to 10 seconds on the real board |
| **Failed** | A card, `cloud` in `--bad-tint`, `role="alert"` | "**‹What› couldn't be read**", the reason as it came, Retry. Never a count, never "none" |
| **Read once, failed again** | What was read stays; the failed card above it, once | "**The board couldn't be read again.** What is shown is from ‹04:22›." **On the Overview, Agents and Needs you there is no such card**, only the line below: the page reads again by itself every minute |
| **Failed, on two screens** | The Overview: one banner, "**Board unavailable**", the reason, Retry, which reads all of it again; each part its own line, without one. Needs you: one card, first in the list, where its items would be, and no banner over it; what laptops ask stands under it, **its headings without a count** | Needs you: "**What waits on you couldn't be read**", the reason, Retry. "Board unavailable" stays for the other screens whose whole board read failed, and on Needs you when only the projects' names did |
| **Cut off** | The banner, `cloud`, red, once, first under the band or tabs | "**BobNet can't be reached.** This is from ‹04:22›." Not the prototype's "Can't reach BobNet since", and no Retry: it does that itself |
| **Refused** (a gate, an answer, a capture) | The toast, `alert` | The board's own reason. What he typed stays |

- **On the Overview, Agents and Needs you cut off has no banner**: each part says it under its card, "This is from ‹04:22›.", small, `--muted`, with a 16 px `cloud`; never "Last updated ‹20 min› ago". **Needs you says it in the band too, in the place of its counts**: its list is 4,000 px on a phone, and he answers from the top of it. The same words when the board was read once and then failed. The prototype's banner on the Overview isn't built.
- Several banners stand under each other, 8 px apart, cut off first. Only the first crosses the band's edge.

| Screen | Nothing | Reading | Failed |
|---|---|---|---|
| Overview: week | "No reading yet" | "Reading…" on the band, an empty bar | "Not known" |
| Needs you there | "Nothing needs you" green, one row | 3 rows | one row, as the shape above |
| Agents | "Nobody is running" `agents` | 4 rows | its row |
| Projects | "No project's board is in the service yet" | 2 blocks of 240 px | its row |
| Done | "Nothing done in the last 24 hours" as a line, no icon | 2 rows | its line |
| An agent | "No agent named ‹x›", when it was last on | 2 blocks | its card |
| Efficiency | "No runs in the last 30 days" | 1 block, 4 rows | its card, from when if read once |
| Needs you | "Nothing needs you", green | 4 rows | "What waits on you couldn't be read", no numbers in the band |
| Progress | each card its own line, as today | each card its own bones | each card its own line; one banner above |
| Roadmap, Features, Triage | "has no releases yet", "has no ‹draft› feature", "Nothing to triage"; no "0 releases" or "0 features" beside them | 6 rows | one card, tabs stay, Triage without its count, and without its health card unless what is ready was read |
| Features, nothing found | "No feature matches “‹x›”", Show all | | |
| A feature | "No session has run on this yet", "No criteria yet", "No tasks yet" | the band with ref and "Reading…", figures, 4 rows | the band stays; one card |
| Usage | "No runs in these ‹30› days" in the card | a block for each project | the project's own card |
| Library | "No library from ‹x›'s laptop yet"; a section "Not written yet" | the band, tiles | its card; too large, or not drawn, as built |
| Laptops; rules | "No laptop has reported in 30 days"; "No rule for every project yet" | 2 blocks; 3 rows | its card |

## 2.5 The notes' items

| Item | Exact change |
|---|---|
| **Ages, one way** | One function, `stAge`'s form, for every length of time: under a minute **just now** (a length: **under 1 min**); **42 min**; under 3 h with the minutes from 10 on, **1 h 57 min**; **7 h**; from a day **33 d**. Spaces that don't break. No seconds, no "33 days", no "today", no weeks (the prototype's Triage had them). A time that has ended is rounded, not cut: 5 h 59 min is **6 h**. `duration`, `since`, `age`, `waitAge` go, and the library's own (`library.js`, line 47); `span` uses it ("22 Nov 14:50 to 15:24, 33 min"). All from `brokerNow()`, so a wrong clock on the phone doesn't matter. The exact time is in `title` **A count of calendar days isn't an age and stays**: "ran 23–26 Nov, 4 days", "last 14 days" |
| Ages that tick | `ago()` holds the whole phrase ("just now", "4 min ago") inside its `data-ago`, since " ago" after "just now" is wrong; the timer writes the phrase |
| **"open for"** | Progress's session going on: **open for ‹1 h 57 min›** in place of "open since 1h 57m ago" (`project.js`, `latelyLi`) |
| **Backticks** | A pair of backticks in an ask's words is `code`: built as elements, never as HTML. An odd one stays as typed. Other Markdown too. Everywhere an ask's text, an option, the recommendation, an edit's reason or a kept reason shows: Needs you, Overview, Progress, an agent, a feature's Next, answered today. In the context a fence of three is a block. In a toast, a `title` and the question before Allow the text stays plain, without them **A command is never marked up**, wherever it stands, the question before Allow too: it keeps its backticks, else he would see another command than the one he allows |
| **Flush left** | "Kept by …" and "Unchanged …" leave the right column (`.m-r`) for their own line under it, the item's whole width, left, at every width |
| **Progress folded** | 2.3, Sessions. 9,661 px at 390 on the real board; I expect about 5,700. Over 6,500 something is wrong |
| **n1** | `drawConn` sets `data-mute` on "no answer"; the dot is `--bad`, the words stay grey |
| **n2** | 2.3, Problems' columns |
| **n3** | Laptops while cut off: grey disc `question`, "not known"; **reported at ‹07:09›**; no Up; the heading "On BobNet ‹13›" without "online"; each agent's disc `question`, without "online" |
| **n4** | 2.3, Next |

## 2.6 Real data

Measured on a private copy of the real board, 2026-12-25. The samples had none of this.

| What | On the board | Ruling |
|---|---|---|
| **A feature's title** | to 187 characters; in the two largest projects one in ten is over 98 and 131 | In the band: over 60 characters 700 22/1.2, from 760 px 26/1.2 (187 then take 7 lines of a phone, 158 px, not 9). Never cut there. In rows: whole on Progress, Roadmap and Features, two lines on the Overview, one or two on a session's row, whole in `title` where cut |
| A release's goal | to 652 characters | Three lines, then **More**, in place |
| A release's name | to 46 | Wraps. On the Overview one line, cut |
| **Releases** | 14 in one project | A closed one is folded to about 130 px |
| Features in one release | 28; a project 104 | Done ones folded. Features shows all, no paging: 104 rows are read, not scrolled for, by the find field |
| **Triage** | 237 items | 25, then Show all 237. The choices (All, Bugs, 14 releases) scroll in their own line |
| An ask | to 3,100 characters, 1,159 open now; context to 3,822 | Two lines, a tap shows all of it. Opened, text over 400 characters is 400 weight, not 600 |
| Options | 6 in one question, to 479 characters each | Whole, wrapped; the ring stays at the first line |
| Asks waiting | 17; one project 9 | Needs you shows all. Progress four |
| **Sessions of a feature** | 20 | The drawing goes on in the next row, 7 to a row on a phone. The list isn't cut: folded they are about 250 px each on a phone, 130 to 175 at 1440 |
| **Runs in one session** | 72 | "Who ran 72": ten, then Show all 72. On a session's row: two names "and 70 more" |
| Tasks of a feature | 72 | Done ones folded |
| **Criteria** | 20 on a feature, to 989 characters, evidence to 980 | Text over 4 lines is cut at 3, evidence at 1; a tap on the criterion opens both and it stays open. An open one is whole |
| A description | 7,137 characters | 12 lines, fading out over the last three, then Show all. Plan and notes folded |
| **A handoff** | 62,687 characters | In its fold, at most 60% of the screen high, scrolls inside. Drawn only when opened |
| His words on an item | 528 | Whole |
| Tokens | "9.43B", "4.92B" | The figures' column fits "999.9M" and "99.99B" |
| **Branch and check names** | 40 characters with no space | `overflow-wrap: anywhere`; two lines at most, whole in `title` |
| Problems | 22 | Six, then Show all; the same grid |
| Projects | 5, the longest name 15 characters | Beside Library on one line at 390. A longer one wraps; the button doesn't move |
| **The longest page** | a feature: 26,091 px at 390, 12,873 at 1440 | With sessions folded, tasks and criteria cut: I expect under 7,000 at 390 on the real board (2026-12-26: 6,539 and 8,733, the second 5,283 once an open session with nobody on it is folded; the made-up one, 20 sessions, 13,113). **It took 7 to 10 s to read** (a read per session): not this feature's to change, so the band, the figures and the criteria are drawn as soon as they are there. Below them bones. (Read from a copy on a busy laptop; the live page may be quicker.) |
| Others today at 390 | Features 11,978, Roadmap 8,489, Overview 4,895, Needs you 3,954 | Features keeps its length, the rest get shorter or stay |

## 2.7 What must not change

What a restyle breaks without anyone seeing it. The reviewer goes through this list at each step.

**While the page redraws itself** (every report, several times a minute)
- The answer box keeps focus and caret; so does the find field, whose field is never redrawn; so does any control with `data-fk`. New controls that act get a `data-fk`.
- No redraw while he writes an answer or a rule, has a list open, or points at a chart (`scheduleRender`, `holdRender`). **The forms keep the classes `answer` and `rule-form`**: that is how it knows.
- **What he is at stays where it is on the screen**, whatever comes in or goes above it. On Needs you a draw notes where one item stands and scrolls by the difference after it: the one whose form is open; else the one the address names, until he scrolls; else, once the page is scrolled, the first in sight. At the top of the page with nothing open, nothing is held.
- What the page itself gives the focus to keeps it over a redraw, an opened request's text too: it has a `data-fk`. A link without one has it back by its address.
- What he opened stays open over a redraw, a tab and a reload (`state.whole`, `state.open`, `sessionStorage`). A new fold uses `details()` or `fold()`.
- A sideways scroller keeps its place (new, 2.2). A library frame is never moved in the page: it would load again (2.2, the page's frame).
- An answer being sent can't be sent twice; its button stays off.

**Getting about**
- Back returns to the place on the page (`history.state.y`), also from a session on a feature opened from Progress. Nothing above may grow after it is drawn: bones have the height of what comes.
- Every address, old ones too (`addresses.js`), with one more: `#rules` stands. What is scrolled to clears the header: its height changes from 105 to 104 px on a phone (48 once scrolled) and to 64 from 760; `underHeader` and each `scroll-margin-top` read it.
- A link is an `<a href>`, so it opens in a new tab. A row that is one tap has no second link over it that can't be reached.
- Text can be selected without the row opening.

**By touch, keys, and ear**
- 44 px on every tap at 390 and 768, `x`, folds, dots' neighbours and links in text on the band included, and no two that overlap.
- Focus is seen on everything: 2.5 px `--brand`, `--signal` on the band. A card's `overflow: hidden` cuts a ring: put it inside there.
- Names stay: `aria-current` on the menu and tabs, `aria-pressed`, `aria-expanded` with `aria-controls`, the charts' `aria-label`, `role="status"` on the toast, each group's label. An icon alone has a name on its button; beside a word it is hidden.
- Heading levels stay as they are, whatever size they get: tests and screen readers go by them.
- Charts by keys: arrows, Enter, Escape.

**The content policy**
- No `style` attribute, no `<style>`, no `innerHTML`, no script, picture or font from elsewhere. A width or a place is set with `h(…, { style })`, which goes through the element. Markup built as text would lose its widths without an error on the page: check the console, as `tools/csp.mjs` does.

**What it says**
- No count while it isn't known. "none" only when read. Nothing says "now" while cut off without a "from ‹04:22›". No money. No "5-hour".
- Asks, options and his words are text, never HTML.

**The tests**
- They find things by class (`.answer-btn`, `.seg`, `.l-t`, `.badge`, `.id`, `.back`, `.pj`, `.of`, `.steps`, …). **Keep a class that a test names and add the new one beside it.** A test's selector isn't changed to make it pass.
- What may change in them, and only this: ages (step 1), a session's "need: …" and what the tables become (steps 6 to 8), the browser's own question (step 5), and `#rules`, which stops leading to `#laptops` (step 9).

**The browser's own question.** `act()` asks with `confirm()`, which stops everything until he answers. Ours doesn't. So: ask first, then call `act()` without its text. When he says yes, look the button up again, it may have been redrawn, and if the request has gone meanwhile say so ("‹Howard›'s request is no longer waiting") and send nothing. Cancel, Escape and a tap outside all mean no, and leave his note as it was. Ten places in the tests (nine in `dashboard.test.ts`, one in `agents.test.ts`) stand in for `confirm()`; they press our button instead and check the same words. One line differs, the one about a cut command: 2.3, Needs you.

**Print, zoom, themes:** at 200% zoom and at 320 px nothing scrolls sideways but tables, charts and choices inside their own box. Dark follows the device.

## 2.8 Steps

Each is landed and can go live by itself. After step 3 every screen has the new look; before it none has. From 4 on, one screen's *layout* changes at a time, and it was already in the look: nobody sees two styles.

Context: `app.js` is about 75k tokens and `style.css` 40k. **A builder doesn't read either whole**: grep, and read the parts the step names. With that each step fits one session under 200k. Line numbers are v2 at 4b316e1.

| | Step | Holds | Size | One session |
|---|---|---|---|---|
| **1** | **The notes** | Today's look stays. 2.5 except the fold of Progress: ages, open for, backticks, flush left, n1 to n4 (n3 with today's dots) | Small: about 45 calls of the age functions in `app.js` and `project.js`, one more function in `library.js`; 6 places for backticks; the tests' ages | Yes, about 100k |
| **2** | **One place for each piece** | **Nothing to see.** Every screen gets its parts from one set of functions that still draw today's: head (11 screens), section heading (45), empty, reading, failed (40), badge and dot (25), banner, fold. `icons.js` with `STATE`, used by those functions for word and tone. The font file, its licence, `font-src 'self'`. Proof: the shots before and after are the same picture | Medium, wide but shallow: all eight JS files | Yes, about 150k |
| **3** | **The look, everywhere** | 2.1 with the old names pointing at the new values; `components.css`; the header, mark, band and page frame; the bodies of step 2's functions: discs, chips, tiles, bones, empties, banners; buttons, choices, fields, toast, the dialogs' box; headings no longer uppercase; type to the eight sizes, in every block; charts' colours; phone tables' labels; the picture of a project in its colours; dark | **Large, the one to watch.** `style.css` 1 to 314 and 1290 to 1303 rewritten; in the rest only sizes, colours and corners, by search | Yes, about 180k, if step 2 is done. If it runs out: it doesn't go live in part; a second session finishes it on the branch |
| **4** | **Overview, Agents, an agent, Efficiency** | 2.3 for those four and the week | Medium. `overview.js`, `agents.js`, `efficiency.js`, `track.js`; `style.css` 316 to 470, 1114 to 1175 | Yes, about 140k |
| **5** | **Needs you, forms, dialogs** | Needs you, answering, a permission, our own question for Allow, Stop and Reset, Capture, answered today | Medium. `app.js` 1440 to 2018, 2220 to 2262; `style.css` 508 to 638, 830 to 866 | Yes, about 140k |
| **6** | **Progress** | The page's first tab with sessions folded, the asks at four | Medium. `project.js`; `style.css` 472 to 506, 1078 to 1112, 1253 to 1273 | Yes, about 120k |
| **7** | **Roadmap, Features, Triage** | The three tabs, Your gates, Close a release | Medium. `app.js` 1024 to 1247, 2109 to 2190; `style.css` 233 to 314, 1176 to 1252 | Yes, about 140k |
| **8** | **A feature's page** | All of it, with the drawing of its sessions | Medium to large. `app.js` 314 to 900; `style.css` 640 to 828 | Yes, about 160k |
| **9** | **Usage, Library, Laptops and rules; the sweep** | The three; `#rules`; the old names, unused rules and the alias block out of `style.css` | Medium to large. `app.js` 2313 to 3390 for colours only, 3465 to 3605; `library.js`; `style.css` 890 to 1076, 1304 to 1644 | About 190k: tight. If it has passed 150k when Usage and Laptops are done, land those and make the Library and the sweep step 10 |

- **Order:** 1, 2, 3 as they stand. 4 to 8 can change places; this is the order he uses the screens in. 9 is last.
- **Until step 6, 7 or 8** a session's row on Progress, a release's table and a feature's cards keep today's layout in the new look. That is whole, only longer.
- Step 1 is worth a deploy of its own, at once.

### Each step is done when

1. Its screens at 390, 768, 1024 and 1440, light and dark, with the states of 2.4 and the real lengths of 2.6 (as made-up data: a title of 187 characters, 72 runs, 237 items). The shots in `test-ui/shots/BOB-363/`. No shot of the real board is ever committed.
2. A script over **every** address, not only the step's: no sideways scroll at 360, 390, 768, no error in the console, no refused style, 44 px taps, contrast by 2.1. The prototype's `tools/shots.mjs` has these checks to take from.
3. The tests pass, changed only where 2.7 allows it.
4. From step 3 on: the same look on every screen. Someone who opens any address can't tell which step has come.

I review after 1 (quick), 3 (every screen), 5, 8 and 9 (criterion 2, on every screen of the real board).

## 2.9 Decisions made here

Mine to make, none changes what he approved:

- A quiet laptop is red in the header (2.1). Denied is grey. In progress with nobody on it is grey, paused.
- The amber a shade darker, for its icon. The menu's icons only from 960 px.
- A screen's content doesn't rise in.
- Progress shows four asks, then Show all, instead of all of them.
- Triage's ages in days.
- Allow, Stop and Reset ask in our own dialog.
- A long title in the band is smaller, never cut.

From step 3's review (BOB-411, `review-step-3.md`):

- The band says "Overview" until step 4.
- An open release that isn't the current one has the tone of what is planned, a ring; in its chip grey, "open", no icon. The current one says only "current".
- Working never turns: its disc is still everywhere, CI too.

From the review of steps 4 and 5 (BOB-412, `review-step-5.md`):

- Agents' band counts the runs that wait for the run slot, as the laptops report them.
- The question before Allow holds the whole command, folded at 12 lines, and says over it when it is cut.
- Needs you says one thing once when it couldn't be read, and from when it is, at its top, when cut off.
- What he is at on Needs you doesn't move when the board's items come in.

From the review of steps 6 to 8 (BOB-413, `review-steps-6-8.md`):

- An open session is "going on now", with or without somebody on it; that nobody is, is said beside it.
- A task has one state on a page, the board's now.
- Who ran is folded on every session; its times are its first line.
- A closed session on Progress says who ran before what it found, as in the approved picture.
