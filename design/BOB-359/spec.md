# BOB-359: Overview at a glance (prototype, BOB-361)

A clickable prototype with sample data, for Casper's verdict. Nothing here is built. Criteria: BOB-359, 1 to 10. Revised 2026-12-24 after Casper's verdict (Q-35): the Projects part only.

- `prototype/`: `index.html`, `app.js`, `data.js` (the sample), `style.css` (a copy of the dashboard's), **`overview.css`** (what the design adds; only style.css's tokens), `switches.css` (the prototype's own bar, never built).
- `shots/`: 00 to 15 are what Casper approved, kept as they were; their "BOB-204 needs Helix 8.0 first" is void (see Problems below). 16 on are the states added for the build.
- `tools/shots.mjs`: takes 16 on and runs the checks, the new states' words included; `--all` takes the rest too (page errors, sideways scroll, all links, Back, 44 px taps, what Helix's row says and draws in each state).

## Overview

One column on a phone: the week, Needs you, Problems, Agents, Projects (Q-32's order). From 960 px: the week and Problems across the top, then Needs you and Agents beside the wider Projects.

| Part | What it shows | States |
|---|---|---|
| The week | The verdict first ("Running hot, runs out about Fri 10:00, 23 h before the reset"). A bar of what's used; the black mark is how much of the week is gone; what's used past the mark is amber. The reading's age. | hot (amber), on pace (green, where it lands). Too early, no reading, used up: see "States added for the build". No 5-hour figure. |
| Needs you | Red edge: holds work. Amber edge: marked urgent. Each with age and what it holds. The rest is one count and a link. | Nothing is there for being old: the sample's Q-3, 26 days, is only counted. |
| Problems | What, where, how long; a tap goes to the agent, feature, project or laptop. | With none, there is no heading either. Green CI never shows. |
| Agents | State, project, step; context as a bar (the lighter part is where it started, ticks at 150k and 200k). | Flags: over 150k amber, over 200k red, growing fast, 2 times the usual tokens or more. Flags only. |
| Projects | One row each: the release, then the open feature's sessions. See below. | See below. |

Growing fast: the sample uses 40k or more within 10 minutes. That number is mine; the criterion gives none.

## A project's row

Read top to bottom: "Helix R13, 16 of 27, 59%; the 17th; design to review B done, now build C, last planned, more may be added".

1. **The release.** Its figures stand over its picture: features done of the total, and the percentage. A block per feature, **all the same width**, so the filled part is the percentage; the flag is the end. The open feature's block is taller, empty, with a heavy outline. The percentage is rounded, but never 100% until every feature is done. Over 40 features the gaps shrink (checked to 200 at 360 px).
2. **The open feature.** A panel whose point touches its block, with its number in the release (done + 1), ref and name. The whole panel goes to the feature. Amber edge: it waits on him.
3. **Its sessions**, a stop each, in order, named by kind and label:

| Stop | Mark | Line to it |
|---|---|---|
| done | filled, a tick | thick, green |
| now | larger, a play mark and a ring in the session's colour, bold name | thick, green |
| planned | an empty ring, grey name | thin, grey |
| more may be added | a dotted ring with a plus, "maybe more" | dotted |
| final | an upright bar, "final" | thin, grey |

4. **One sentence** says the same: "Now build C, last planned. More may be added."

| State (shots) | What the row shows |
|---|---|
| Casper's case (10) | build C now, then the dotted end |
| more planned (11) | "Now build B, then 2 more planned. More may be added." |
| final plan (12) | "Now build C, the last one. The plan is final." and the bar |
| no plan recorded (13) | done and now only; the line stops there. "Now build C. The lead hasn't recorded the next sessions." Nothing after it, not even greyed out |
| long (14) | the line runs to the edge and goes on in the next row; 7 stops a row on a phone, never a sideways scroll |
| no feature open (15) | no block marked; "No feature open", and what's next |
| release done (Harbor in 01) | flag filled, "All done. Waits for your approval" |

A name is on two lines on a phone (kind, then label), on one from 520 px of panel. Real labels can be longer than the sample's: cut them with an ellipsis at the stop's width, whole in the feature's steps. From 520 px a stop is 76 px wide, up to 132 when there is room. Not drawn: between two sessions nothing is marked now, and the sentence names the next one ("Next build C"), or says "Nothing running" with no plan.

### Cases live data has (settled with Luigi for BOB-373)

The same drawing, no new parts. Not in the prototype.

| Case | What the row shows |
|---|---|
| several features open | A panel each, stacked, in the board's order. Their blocks, done + 1 and on, are all drawn open, and the panels are numbered on: 17th, 18th. Only the first has the point. On the Overview at most three panels; the rest are one line under them, a link to Progress: **‹2› more open** and their refs |
| a long title | On the Overview it is cut at two lines, whole in its `title`, and so is "Next". The number stands at its first line. Progress shows it whole |
| an open feature of another release, or of none | Its panel has **‹R4›** or **no release** where the number goes, no point, and marks no block. The current release's panels come first |
| several sessions at once | Each is a "now" stop. Stops are in start order, so a done one may stand after one going on |
| between two sessions | No stop is now. The feature keeps its panel and its block, though the board then has no feature open |
| no session declared yet | The panel with ref and name, no line |
| an earlier release all done, not closed | Above the current one's figures, one amber box per release: **‹R4› all done.** **Waits for your approval**. It always goes to the Roadmap: the board doesn't record which ask approves which release, and the row doesn't guess. The current release all done: as Harbor in 01 |
| what's next | A Ready feature of the row's release. With none, and features in it neither done nor open: **Next** **Nothing Ready in ‹R13›**, in grey, to the Roadmap. With nothing left to start in it: the first Ready feature of a later release, **‹R14›** before its ref. Otherwise **Next** **Nothing Ready yet**, in grey, to the Roadmap. A feature in no release is never next |
| no open release | **No open release** in the dashed box, no figures |
| "Waits on you", top right | Goes to the oldest ask that holds work. With none, but a permission request waiting on him, it goes to Needs you; with neither there is no link. It may show with no feature open |
| the amber edge | On the panel of every open feature that an ask holding work names, not only the oldest ask's |
| a release with no features | **No features in it yet** in the dashed box, no figures |
| an older broker, which sends no sessions | The panel with ref and name, no line, and **Its sessions aren't known: this BobNet doesn't send them yet.** If it doesn't say what is open either: **What is open isn't known** in the dashed box |

The sentence in each:

| Sessions | More may be added | The plan is final | No plan |
|---|---|---|---|
| several now, more planned | **Now build A and build B, then 2 more planned. More may be added.** | **Now build A and build B, then 2 more planned. The plan is final.** | |
| several now, none after | **Now build A and build B, last planned. More may be added.** | **Now build A and build B, the last ones. The plan is final.** | **Now build A, build B and review A. The lead hasn't recorded the next sessions.** |
| none now, more planned | **Next build C, then 2 more planned. More may be added.** | **Next build C, then 2 more planned. The plan is final.** | |
| none now, one planned | **Next build C, last planned. More may be added.** | **Next build C, the last one. The plan is final.** | |
| none now, none planned | **Nothing running, nothing more planned. More may be added.** | **Nothing running. The plan is final, and all of it is done.** | **Nothing running. The lead hasn't recorded the next sessions.** |
| none declared | | | **No session yet. The lead hasn't recorded the next sessions.** |

**With no plan (BOB-423)** the sentence ends **The lead hasn't recorded the next sessions.**, in grey, wherever this drawing stands: the Overview's panels, Progress, and a feature's page once it has the drawing. It was "No plan recorded.", which read as BobNet's fault. The shots 13 and the prototype still have the old words; these hold. One constant, `NO_PLAN` in `track.js`; `track.test.ts` 145, 149, 151, 163 and 169 name the old ones. Tried at 360, 390, 1024 and 1440: "Now build C." with it is two lines on a phone, one from 1024; the longest, with three sessions, three lines at 360. Never on a done feature: it has no sentence.

**Is such a feature flagged to its lead? Yes, once, and only to the lead.** When a session of the feature starts or closes and no plan is recorded, its lead is told that Casper sees nothing of what comes next, and asked to record the next sessions, or that there are none. It comes with something the lead gets anyway and never wakes the lead for it. Once per feature, not again. Not to a lead whose laptop can't record a plan yet (before rc.72). On the dashboard nothing more than the sentence: no colour, no Problem, nothing under Needs you, since it isn't Casper's to do and holds nothing up.

A project's Progress has the same figures, blocks and panels inside its "Current release" card, in place of the old bar, without the project's name, "Next" or "Waits on you". An earlier release all done has the same amber box there, above the current release's figures.

In the prototype: "Helix" in its bar switches the states (on a phone under More). The bare link opens at Helix's row; `#overview` opens at the top. "sample names" and the bar are the prototype's, not the design. The names are invented; Helix's figures and sessions are Casper's. Agents, Needs you and Problems keep the approved sample, so they still name Helix 8.0 and a review 1 on HLX-57.

## An agent

The same content both ways, switched in the prototype's bar: its page (`#agent/<name>`) or its row open in place (`#overview/<name>`). Any waiting request first; context (start, now, the line with 150k and 200k marked, each point readable by pointer, touch or arrow keys); tokens against the usual and twice the usual, with the number of sessions behind it; task, last checkpoint, model and effort, waiting request; Remote Control.

## Efficiency

From "Efficiency" beside Agents running. How much of the tokens went to fixes, then split by role, model, effort or all three. Each row: its runs, the share and tokens spent on fixes against the average, and blockers, majors, tasks sent back and fix sessions per 10 runs with the counts. Under 10 runs: hatched, "too few", counts only. Where nothing came back there is no row but a line that opens ("Long lists"). It says that these go together, not that one causes the other. A row is the set-up of the agent whose work was reviewed, not the reviewer's.

## States added for the build (BOB-374 to 376)

Small additions to the approved design, from ADR 0022. Words in **bold** are exact; what changes with the data is in ‹ ›. In the prototype's bar: The week, Agents "Not known", Problems "Held". Checked at 390, 1024 and 1440, light and dark.

### The week

The first that is true, from the top:

| State (shots) | When | Words | Drawing |
|---|---|---|---|
| no reading (17) | no laptop has a reading whose reset is still ahead | **This week** **No reading yet** **it comes with the next run on a laptop**, or in its place who doesn't send it (below) | Words only: no bar, percentages or age, since the reset isn't known either |
| used up (18) | `used` is 1 or more | **This week** **Used up** **until ‹Sat 09:00›**, **‹100›% used**, **‹73›% of the week gone**, **read ‹4 min› ago** | The verdict and the part past the mark are red. The bar stops at its end; the figure is the one read, 104% too |
| too early (16) | `elapsed` under 12 h | **This week** **Too early to say** **a forecast comes after the week’s first 12 hours**, **‹6›% used**, **‹4›% of the week gone**, **read ‹4 min› ago** | The verdict in the text colour. The bar in one colour, also past the mark: amber would be a verdict |
| **old**, hot (BOB-422) | read over 30 min ago, `used` over how much of the week is gone now, and 12 h or more of it gone now | **This week** **Running hot** **at least ‹65›% used, read ‹9 h› ago: runs out before the reset**, **‹40›% of the week gone** | Amber, as hot. No time it runs out. The bar's end fades |
| **old** (BOB-422) | read over 30 min ago, all others | **This week** **At least ‹15›% used** **read ‹9 h› ago, it may be higher now**, **‹30›% of the week gone** | No verdict: no colour, no forecast, no "Too early". The bar's end fades |
| too early, hot, on pace | read within 30 min | as above, as approved | as above, as approved |

All of them go to Usage, where the same line stands on top.

**An old reading (BOB-422).** What was read hours ago was shown as if it were now: 15% while Claude said 23%. Within a week the share only grows, so an old one is an "at least".

- **Old** is now less `read_at` over 30 minutes, by the broker's clock. It turns on an open page too, not only when a report comes. "Used up" stays used up, whatever its age: its row is above.
- **Hot is judged against now**, not against when it was read: 20% used is hot on the first day and isn't on the fifth. 12 hours too.
- **The percent is rounded as today, not down.** It is sent with two decimals, so nothing is lost; rounding down would show 29% as 28% (0.29 × 100 is 28.99…). At 0%: **Not known now**, **under 1% used when last read, ‹9 h› ago**, never "At least 0%".
- In both the reading's age is in the sentence, so "read ‹9 h› ago" at the side and "‹15›% used" under the bar are left out.
- `data-state` is `old`, or `hot` with `data-old`.
- **The bar:** solid to the figure, its right end square; then a fade that starts there, under the mark: `left` the figure, `width: min(24px, 100% - the figure)`, `linear-gradient(90deg, ‹fill›, transparent)`, opacity .5. The fill: old, `--on-band` on the band and `--brand` on Usage's card, solid part too; old and hot, the colour of the part past the mark (`--wk-past`, `--you-fill`). The same at every width, light and dark.
- **Who doesn't send it.** Only with an old reading or none, and not while the page is cut off: a laptop that reports, has agents running and whose report has no `weekly` at all (absent, not null). After the sentence: **. ‹mbp-1› doesn’t send its reading yet: older release**, or **. ‹mbp-1› and ‹mini-1› don’t send their readings yet: older release**. With no reading it takes the place of "it comes with the next run on a laptop". Not "send it": after "before the reset" that would be the reset.
- **Usage's card** says and draws the same. From 960 px, when old, its columns are `minmax(0, 1fr) minmax(240px, 1fr)`: with nothing at the side the long sentence would leave the bar 240 px beside an empty column.

Tried in the page with these words, 390 (light and dark), 1024 and 1440, the Overview and Usage: nothing scrolls sideways. At 390 the verdict is on one line; the sentence takes two, and three when it is hot and two laptops don't send. The card's new columns I didn't try.

### An agent

On its line in the Overview an unknown shows nothing: no flag and no note. Its page says it.

| State (shots) | When | On the line | On its page |
|---|---|---|---|
| growth not known yet (21) | `grew_10m` is null | no growth flag | after the growth: **+‹47›k in ‹7 min›, too early to say if it grows fast**. If the field is absent (an older supervisor), only **+‹47›k in ‹7 min›** |
| no usual (21) | in a session, no row in `usual` | no token flag | **‹0.3M›** **no usual to compare with yet**; under it **No ‹design› session by a ‹designer› has closed in ‹Fieldnotes› in the last 30 days.** No bar: there is nothing to draw it against |
| under 5 sessions (22) | `usual.sessions` is 1 to 4 | no token flag, however far over | **‹2.4M›** **too few sessions to compare with**; the bar with **usual ‹1.0M›**, no "twice" tick, never amber; under it **Usual: the middle of only ‹3› ‹design› sessions by a ‹reviewer›. It takes 5 to compare.** With one: **Usual: the only ‹design› session by a ‹reviewer›. It takes 5 to compare.** |
| outside a session (23) | the agent has no session | no token flag | the heading is **Tokens this run**, then **‹2.6M›** **no usual outside a session**. No bar, no note |
| idle, its project's lead (20, 23) | `idle`, and nothing waits on Casper | **idle, waits for a message**, in grey, with a hollow grey dot | the same words beside its name |
| idle, any other agent | the same, and it isn't its project's lead | **waits for its background work**, drawn the same: it goes on by itself when that ends | the same words beside its name |

- **State, the first that is true:** waits on you, stalled, waits for the run slot, idle, working. An idle lead is counted under "Agents running", is never under Problems, and keeps its context flag.
- An older supervisor sends no `idle` or `stalled`: the state is then **working**, never a guess from quiet time.

### Efficiency (24)

- **"About"** goes with every cost of fixes: **about ‹16›%** **of tokens went to fixing what a review sent back: about ‹44.1M› of ‹273M›, over ‹140› runs**, and in a row **about ‹38.7M› of ‹211M› went to fixes**. The row's percentage stands without it, beside those words. First of the notes: **“About”, because a run’s tokens are split evenly over the tasks it took on.**
- **Findings with no builder** stand under the total's bar, above "Split by", since they say what the total leaves out: **‹9› findings with no builder named:** **‹1 blocker, 6 majors and 2 tasks sent back›. Fixing them took about ‹3.2M›. They are in no row, nor in the ‹16›%.** A kind with none is left out, and so is the cost at 0. With one: **1 finding with no builder named: 1 major. Fixing it took about ‹0.3M›. It is in no row, nor in the ‹16›%.** With none there is no line.
- **"These go together; …"** and its second sentence stand directly above the table, under "Split by". The other notes stay below it.
- The page says "Last 30 days", as approved, so it reads `efficiency` with `days: 30` (the read's own default is 90).

#### Long lists: what gets a row

The real board has 31 roles and 94 set-ups, and most had nothing come back. A row is for what did. **Something came back** when any of these is above 0: its tokens on fixes, blockers, majors, tasks sent back, fix sessions. The same in every split, at every width, in this order:

| | Which | Shown as | Order |
|---|---|---|---|
| 1 | something came back, 10 runs or more | a row, as now | share, largest first |
| 2 | something came back, under 10 runs | a row, as now, "too few" and hatched | share, largest first |
| 3 | nothing came back, 10 runs or more | one line that opens: **Nothing came back from ‹4› roles**, under it in grey their names, **‹Name› · ‹Name› · ‹Name›**, cut at two lines | runs, most first |
| 4 | nothing came back, under 10 runs | one line that opens: **‹14› more roles with too few runs to say** (without "more" where nothing stands above it), under it in grey **Under 10 runs each, and nothing came back.** | runs, most first |

- The noun follows the split: **roles**, **models**, **efforts**, **set-ups**.
- **A line stands for two or more.** With only one in 3 or 4, that one is a row, after the rows of 1 and 2 (3 before 4). So Model and Effort mostly stay whole, and a 0% there can be compared.
- In line 3 a name that is there twice (one role in two projects) has its project after it: **Builder, ‹BobNet› · Builder, ‹Helix›**.
- **Closed at first.** The whole line is the button (44 px at least), with the chevron the page's other folds use and `aria-expanded`. It stays as he left it when a new read comes in; another split, or leaving the page, closes it.
- **Open, a short line each**, not a full row, as every figure would be 0: the name and its project left, **‹18› runs, ‹156.5M›** right, in the figures' grey. No bar, no counts. A set-up with no tokens of its own has **‹1› run, all on earlier work**.
- They are the last lines of the table's card, 3 above 4. With no row at all (nothing came back anywhere) the column heads are left out and the lines stand alone in the card.
- **Under 10 runs there is no rate:** the large figure of the four counts is **–**, with **‹1› in all** under it as now. One major in one run isn't "10.0". The note reads **Blockers, majors, tasks sent back and fix sessions are per 10 runs, with the count under each; under 10 runs, only the count.**
- The bar's scale and the average stay over every set-up, those in the lines too.

### Problems: a held feature (19)

The label is always **Feature held**, with the project and the age. BobNet knows three ways, each after 2 hours:

| From `status.stuck` | Words | Age since | A tap goes to |
|---|---|---|---|
| `answered_holding` | **Nothing has started on ‹BOB-204› since ‹Q-10› was answered** | the answer | the feature |
| `answered_holding` with no feature | **‹Q-10› was answered, but what it holds isn’t done** | the answer | the ask |
| `idle_sessions` | **Nobody is on ‹HLX-52›’s ‹build B›** | its last run's end | the feature |
| `idle_features` | **‹TSH-9› is in progress, but nobody is on it** | its last session's end | the feature |

- A feature in more than one of them has one row, the first in this order.
- One feature waiting for another, or for another project's release, is recorded nowhere and never shown. The first row replaces the sample's "BOB-204 needs Helix … first".
- A ref such as BOB-204 never breaks over two lines.
- On a wide screen fewer than five problems share the whole width. After Show all, what is left in the last row keeps its column's width.

### When the page itself is offline

A phone just taken out shows what it last read, and says from when. It never blames a laptop, and nothing says "now" without a banner or line that says from when.

- The Overview: **This is from ‹04:22›.** under each part, Projects too. The menu's "Needs you" has no number.
- An agent's page, a project's, a feature's, Efficiency, Usage, the library and Laptops: one banner, **BobNet can't be reached.** **This is from ‹04:22›.** The agent's state is **not known**, its figure **at ‹04:22›**, with no growth flag, Stop or Reset.
- The header: **reconnecting** with the socket gone, **no answer** when it stands but nothing came for 3 minutes. Both have the red dot. Amber is only for a quiet laptop.

## Interaction

Every screen, split and open row has an address, so Back works and returns to the place on the page. Hover, press and keyboard focus are drawn on every row. The open row eases in (180 ms), not under reduced motion. Taps are 44 px on a phone. Light and dark follow the device.
