# BOB-438: questions on the project's page, no Problems on the Overview (BOB-363 build E, R10)

2026-12-27. A small fix. No design session, no prototype.

Casper, 2026-12-27 15:25 CST, to poe: "When you have a chance can we make the small UI fix to bobnet to put questions under projects and
problems either out or somewhere else?" That is his ruling on BOB-438's open part. His words of 26 Dec are on the item.

**Corrected by Casper, 2026-12-27, in Mario's session:** "No, questions move to within the projects page, not in the overview at all". The first
build (7de109e) listed each project's asks on its card on the Overview; that comes off.

## What changes on the Overview

1. **The order:** the week, Agents, Projects, Done in the last 24 hours. From 960 px: Agents, then Done, on the left; Projects on the right.
   Both start on the band's edge, so both headings are in the band's colour. Nothing stands above them, whatever is wrong or waiting.
2. **"Needs you" goes from the Overview, wholly.** No part of its own, no asks on a project's card, no count or "‹n› can wait" there, and no
   "Waits on you" badge. They are on the project's page, in its Needs you card, as today; the menu's Needs you keeps its count.
   What stays on the Overview, since it is no question: an agent's own state ("waits on you"), a held feature's amber edge, and a release's
   "All done. Waits for your approval".
3. **An ask with no project** (a permission from a worker with none) is still in the menu's count and on the Needs you screen.
4. **Problems goes, with no new place.** Mario's pick, since Casper left it open. Nothing on it is his to act on. Where each line still shows:

| Line | Where it shows |
|---|---|
| Agent stalled | the agent's own line, Overview and Agents |
| Laptop quiet | "1 quiet" in the header, Laptops, the banner on Needs you and a project's page |
| Land failed, CI failed | the project's Progress: Lands, Checks |
| Run failed, stopped or lost | its feature's page; Progress, Sessions |
| Feature held, nobody on it | the project's Progress: Sessions, Features |
| Feature held, his answer came and nothing started | dropped: the asker gets the answer, and it is the lead's to act on |

The project's page keeps its Needs you card as it is; the Needs you screen too.

## Done when

- Code, CSS and comments that only served the two parts are gone (check each helper's other users first).
- Tests: the order, with and without asks and failures; no ask, count of asks or badge on the Overview with asks waiting; a project's page
  shows its own asks, those that hold work first; a permission with no project counted in the menu and found on Needs you; no Problems, and
  the first five lines of the table each still in its place (name the existing test where there is one).
- `pnpm -r typecheck` and the broker's UI tests pass.
- Screenshots at 390 light and dark and 1440 light: a quiet day, and a day with asks and failures; and the touched screens' browser checks
  (`shots-bob363.mjs --check --only overview`). Mario looks at them before the land.
- Landed, deployed by Mario, checked live.
