# BOB-359 design, session "prototype" (BOB-361): close, 2026-12-24

**Need: casper**, through Peach: Peach asks for the verdict on the prototype (`board_ask`). Nothing for poe or Mario to ask him.

## Built
- Clickable prototype of the Overview, an agent's detail (own page and row in place, switchable) and Efficiency,
  sample data only: https://bobnet-prototype-bob-359.casper-cth.workers.dev (an assets-only Worker; the broker is untouched).
- Daisy, claude-opus-5-6, commit `21817ec3`: `design/BOB-359/` (spec.md, prototype/, shots/, tools/).
- Checked: Mario looked at 7 screenshots (Overview phone and desktop, with and without problems, agent page, row in
  place, Efficiency) against Casper's words on Q-32; the live files match the staged ones. Daisy's script: 110
  addresses, 0 failures, no sideways scroll at 390 px.
- Link, screenshot paths and the plain-words list of changes sent to Peach (m_c3543561).

## Landing
Daisy's land at 00:22 failed on 3 broker UI tests the commit doesn't touch, the known midnight fault (BOB-254,
BOB-298). Mario took the same commit onto `mario/work` to land it after 01:30 with this file.

## Left
- Casper's verdict (BOB-361 criterion 3), and Daisy's three questions, with Peach: Projects above Agents on the
  phone; 40k in 10 minutes as "growing fast"; answering in place leaving the Overview.
- Q-34 (which release) was open when this session started.
- Off scope: BOB-254 and BOB-298 are the same fault, and it cost a land again. For Peach to merge and order.

## Next
After the verdict: a change round on the prototype, or Peach finishes the criteria. No build of BOB-359 until Casper
has given his verdict and approved its release's scope.
