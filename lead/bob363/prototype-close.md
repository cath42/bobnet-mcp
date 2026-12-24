# BOB-363 design, session "prototype": close, 2026-12-24

**Need: casper**, on Q-41 (the verdict on the new look). Mario asked it.

## Done
- A clickable prototype of every dashboard screen in one look, with the menu Overview, Agents, Needs you, Usage:
  https://bobnet-prototype-bob-363.casper-cth.workers.dev (static files only, separate from BOB-359's; the broker is untouched).
- A project opens from its row on the Overview; its page has Progress, Roadmap, Features, Triage. Status is folded into
  the Overview. The approved BOB-359 content is restyled, not redesigned.
- Two Daisy workers, claude-opus-5-6 at high: part 1 the look and the menu screens, part 2 the rest and the fixes from
  Mario's check of part 1. One commit, `4618049`, `design/BOB-363/` (spec.md, prototype/, tools/, shots/).

## Checked
- Mario looked at 13 of the final screenshots, phone and desktop (one dark; two more dark in part 1), and one live screen.
- Daisy's script: 1996 addresses, 0 failures (errors, sideways scroll, taps, contrast, links, old links, Back).
- The live files match the repo's; 12 addresses open on the live site at 390 and 1440 with no errors.

## Not checked
- A real phone, or Safari. Contrast and taps were scripted at 390 only. At 1024 only Progress was looked at.
- The dataviz skill wasn't available to Daisy; Usage's colours were checked for colour blindness by script instead.

## Daisy's choices, put to Casper in Q-41
- Library is a button on the project's page. Laptops and rules share a page, from the header and the foot of Agents.
- One more tap than today: a closed session's details, and picking a day of a project's usage.
- "Done in the last 24 hours" on the Overview is new. If he says yes, Peach adds it to BOB-359 AC 12.

## For the build, not drawn
The per-agent picker, earlier-runs band and table under a session's Context; "Show all" in Triage past 25 items.
AC 6 holds: they stay as they work today.

## Next
- Yes on Q-41: Peach records it on BOB-363 AC 1 and settles AC 12 of BOB-359. Changes: another Daisy round, from the handoff
  w_3971c68d.
- No build of BOB-359 or BOB-363: they are in R10, which waits for Casper's approval of R4 (open, behind Q-30).
