# BOB-438: questions under their project, no Problems on the Overview (BOB-363 build E, R10)

2026-12-27. A small fix. No design session, no prototype.

Casper, 2026-12-27 15:25 CST, to poe: "When you have a chance can we make the small UI fix to bobnet to put questions under projects and
problems either out or somewhere else?" That is his ruling on BOB-438's open part. His words of 26 Dec are on the item.

## What changes on the Overview

1. **The order:** the week, Agents, Projects, Done in the last 24 hours. From 960 px: Agents, then Done, on the left; Projects on the right.
   Both start on the band's edge, so both headings are in the band's colour. Nothing stands above them, whatever is wrong or waiting.
2. **"Needs you" as a part goes.** Each project's card lists its own asks, straight under its name and release:
   - Permissions of its workers count too. The same rows as now (`askRow`), without the project's name.
   - Those that hold work or are urgent, in today's order: at most three. Then one line for the rest, "‹n› more" or, when none of the
     shown kind is left, "‹n› can wait", to Needs you with that project picked.
   - A project with nothing waiting shows nothing about it: no empty state.
   - With the list there, the card's "Waits on you" badge goes. It stays when the asks aren't read but the row says something waits.
   - An ask the "All done. Waits for your approval" box already names isn't listed a second time.
   - Behind or unread: never a count or "none" that isn't known; the asks last read still show.
   - A tap on an ask opens the ask, not the project. Rows are 44 px or more; no sideways scroll at 360.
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
- Tests: the order, with and without asks and failures; a project's asks on its own card only, two projects with the same ref, more than three,
  only ones that can wait, none, behind and unread; a permission with no project counted in the menu and found on Needs you; no Problems, and the
  first five lines of the table each still in its place (name the existing test where there is one).
- `pnpm -r typecheck` and the broker's UI tests pass.
- Screenshots at 390 light and dark and 1440 light: a quiet day, and a day with asks and failures; and the touched screens' browser checks
  (`shots-bob363.mjs --check --only overview`). Mario looks at them before the land.
- Landed, deployed by Mario, checked live.
