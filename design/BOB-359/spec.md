# BOB-359: Overview at a glance (prototype, BOB-361)

A clickable prototype with sample data, for Casper's verdict. Nothing here is built. Criteria: BOB-359, 1 to 9.

- `prototype/`: `index.html`, `app.js`, `data.js` (the sample), `style.css` (a copy of the dashboard's), **`overview.css`** (what the design adds; only style.css's tokens), `switches.css` (the prototype's own bar, never built).
- `tools/shots.mjs`: takes `shots/` and runs the checks (page errors, sideways scroll, all links, Back, 44 px taps).

## Overview

One column on a phone: the week, Needs you, Problems, Agents, Projects (Q-32's order). From 960 px: the week and Problems across the top, then Needs you and Agents beside the wider Projects.

| Part | What it shows | States |
|---|---|---|
| The week | The verdict first ("Running hot, runs out about Fri 10:00, 23 h before the reset"). A bar of what's used; the black mark is how much of the week is gone; what's used past the mark is amber. The reading's age. | hot (amber), on pace (green, where it lands). No 5-hour figure. |
| Needs you | Red edge: holds work. Amber edge: marked urgent. Each with age and what it holds. The rest is one count and a link. | Nothing is there for being old: the sample's Q-3, 26 days, is only counted. |
| Problems | What, where, how long; a tap goes to the agent, feature, project or laptop. | With none, there is no heading either. Green CI never shows. |
| Agents | State, project, step; context as a bar (the lighter part is where it started, ticks at 150k and 200k). | Flags: over 150k amber, over 200k red, growing fast, 2 times the usual tokens or more. Flags only. |
| Projects | **The release as a track.** A block per feature: solid when done; the open one is a carriage with Design, Build, Review, the current one in its session colour; then the one marked Next; then the rest, and the release's flag. | open in each phase; waiting on him (amber outline); all done (flag filled, next release named); not started. |

Growing fast: the sample uses 40k or more within 10 minutes. That number is mine; the criterion gives none.

## An agent

The same content both ways, switched in the prototype's bar: its page (`#agent/<name>`) or its row open in place (`#overview/<name>`). Any waiting request first; context (start, now, the line with 150k and 200k marked, each point readable by pointer, touch or arrow keys); tokens against the usual and twice the usual, with the number of sessions behind it; task, last checkpoint, model and effort, waiting request; Remote Control.

## Efficiency

From "Efficiency" beside Agents running. How much of the tokens went to fixes, then split by role, model, effort or all three. Each row: its runs, the share and tokens spent on fixes against the average, and blockers, majors, tasks sent back and fix sessions per 10 runs with the counts. Under 10 runs: hatched, "too few". It says that these go together, not that one causes the other. A row is the set-up of the agent whose work was reviewed, not the reviewer's.

## Interaction

Every screen, split and open row has an address, so Back works and returns to the place on the page. Hover, press and keyboard focus are drawn on every row. The open row eases in (180 ms), not under reduced motion. Taps are 44 px on a phone. Light and dark follow the device.
