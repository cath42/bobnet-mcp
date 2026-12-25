# BOB-363: one look, and a shorter menu (prototype)

A clickable prototype of every screen, with sample data, for Casper's verdict. Nothing here is built, and nothing is until he approves R4 and reviews the next release. The Overview, an agent and Efficiency carry BOB-359's content, approved (Q-35, Q-38). Every other screen does what today's does; only its look and place change.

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

- **Agents.** Running first, the Overview's row plus tokens against the usual on a wide screen; then everyone else BobNet knows, with when they were last on. Efficiency from the band.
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
