# R11 "MCP for Guppy": approved by Casper and closed (2026-12-31)

> **Approved** on Q-50, option A, with his words in R11's goal on the board. What this page says below about uses still to be seen (BOB-469), the
> 24-hour window and any date is overtaken by them: uses aren't tracked, he reports bugs; the window goes (BOB-470); the board's order is the plan.

Its one feature, BOB-365, is Done (68 of 68 criteria) and live since 30 December. Open it:
https://bobnet-broker.casper-cth.workers.dev/#feature/bobnet/BOB-365

## What it delivered

1. **Ask Guppy how your projects stand:** progress, what waits for you, who is running, what happened lately. For BobNet, Guppy, Vitals, Athletic and Helix.
2. **Answer by voice:** Guppy records your words at once, without a read-back. The board shows "by voice, through Guppy".
3. **Change your mind:** correct or take back an answer by voice, or undo it on the dashboard, within 24 hours.
4. **Anything else goes to poe** in your words, and poe's reply comes back through Guppy.
5. **Guppy can do only that.** The right is given per project and can be taken away.

In your own use since: three questions on progress, one on what waits, one answer (the weekly limit), and three requests to poe.

## Not tried live

Tests cover the first five; nobody has seen them happen for real. BOB-469 keeps the list, and the team ticks it off from ordinary use.

- "No, I meant B", "Forget it", and Undo on the dashboard
- "Who is running?" and "What happened lately?" asked by you
- marking an action done by voice
- a voice answer that approves something only you can approve
- a late reply from poe that Guppy speaks by itself
- the first question after the Mac has slept
- what a voice answer looks like on the live dashboard, on phone and desktop

## To know

- **Two of poe's four replies never got spoken on your phone,** and for one the log doesn't say. BobNet delivered all four to Guppy; the fault is Guppy's (GUP-176), and
  Finn is on it.
- **A request to poe can't be undone,** and nobody checks whose voice it is. You accepted both.
- One fix (BOB-466) goes live fully with the next release: a worker that fails to start gets its end recorded. Small leftovers: BOB-462 to 465.

## What comes next: R4.3 "Flip poe between machines" (R13 on the board)

- **Goal:** from your phone you move poe between the Mac and ubu2 within minutes, also when the Mac is off. Rehearsed with you by Wednesday 20 January, for your trip of
  22 to 25 January.
- **One feature:** BOB-456. A flip on the dashboard; only one poe live at a time; messages, answers and running work carry over; the flip back; the rehearsal.
- **Not in scope:** poe in the cloud; a flip by itself; moving the Helix, BobNet, Vitals or Guppy teams to ubu2 (they stand still while the Mac is off); a flip by voice;
  setting up ubu2, which is yours.
- **Dates:** ubu2 set up by Friday 8 January; it isn't on BobNet yet. The design starts Monday 4 January, Friday 8 January at the latest.
- You approved this scope on 28 December (Q-46). Everything after it (R4.4 "Routine upkeep", R5 to R8) stays on hold on your word.

**Recommended:** approve R11, and let the poe flip start on Monday 4 January.
