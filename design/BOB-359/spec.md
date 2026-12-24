# BOB-359: Overview at a glance (prototype, BOB-361)

A clickable prototype with sample data, for Casper's verdict. Nothing here is built. Criteria: BOB-359, 1 to 10. Revised 2026-12-24 after Casper's verdict (Q-35): the Projects part only.

- `prototype/`: `index.html`, `app.js`, `data.js` (the sample), `style.css` (a copy of the dashboard's), **`overview.css`** (what the design adds; only style.css's tokens), `switches.css` (the prototype's own bar, never built).
- `tools/shots.mjs`: takes `shots/` and runs the checks (page errors, sideways scroll, all links, Back, 44 px taps, what Helix's row says and draws in each state).

## Overview

One column on a phone: the week, Needs you, Problems, Agents, Projects (Q-32's order). From 960 px: the week and Problems across the top, then Needs you and Agents beside the wider Projects.

| Part | What it shows | States |
|---|---|---|
| The week | The verdict first ("Running hot, runs out about Fri 10:00, 23 h before the reset"). A bar of what's used; the black mark is how much of the week is gone; what's used past the mark is amber. The reading's age. | hot (amber), on pace (green, where it lands). No 5-hour figure. |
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
| no plan recorded (13) | done and now only; the line stops there. "Now build C. No plan recorded." Nothing after it, not even greyed out |
| long (14) | the line runs to the edge and goes on in the next row; 7 stops a row on a phone, never a sideways scroll |
| no feature open (15) | no block marked; "No feature open", and what's next |
| release done (Harbor in 01) | flag filled, "All done. Waits for your approval" |

A name is on two lines on a phone (kind, then label), on one from 520 px of panel. Real labels can be longer than the sample's: cut them with an ellipsis at the stop's width, whole in the feature's steps. Not drawn: between two sessions nothing is marked now, and the sentence names the next one ("Next build C"), or says "Nothing running" with no plan.

In the prototype: "Helix" in its bar switches the states (on a phone under More). The bare link opens at Helix's row; `#overview` opens at the top. "sample names" and the bar are the prototype's, not the design. The names are invented; Helix's figures and sessions are Casper's. Agents, Needs you and Problems keep the approved sample, so they still name Helix 8.0 and a review 1 on HLX-57.

## An agent

The same content both ways, switched in the prototype's bar: its page (`#agent/<name>`) or its row open in place (`#overview/<name>`). Any waiting request first; context (start, now, the line with 150k and 200k marked, each point readable by pointer, touch or arrow keys); tokens against the usual and twice the usual, with the number of sessions behind it; task, last checkpoint, model and effort, waiting request; Remote Control.

## Efficiency

From "Efficiency" beside Agents running. How much of the tokens went to fixes, then split by role, model, effort or all three. Each row: its runs, the share and tokens spent on fixes against the average, and blockers, majors, tasks sent back and fix sessions per 10 runs with the counts. Under 10 runs: hatched, "too few". It says that these go together, not that one causes the other. A row is the set-up of the agent whose work was reviewed, not the reviewer's.

## Interaction

Every screen, split and open row has an address, so Back works and returns to the place on the page. Hover, press and keyboard focus are drawn on every row. The open row eases in (180 ms), not under reduced motion. Taps are 44 px on a phone. Light and dark follow the device.
