# BOB-365 "MCP for Guppy", build C: closed

2026-12-29. What Casper sees of a voice answer is built. All of A, B and C is on v2 at a4185e8. **Nothing is deployed**: it goes live with
BOB-449, after a review by an agent that didn't build.

## What there is now

| Task | What it does | Commits |
|---|---|---|
| BOB-446 | A voice answer reads "by voice, through Guppy" on Needs you, on the question's card and in the question's history. The list is "Answered today". Undo is there on any device and after a reload, until the time the broker gives, also past midnight. Agents and Laptops show what `guppy-tools` is for | a24f306, b173793, a4185e8 |
| BOB-447 | The supervisor's line to a lead says "by voice, through Guppy", and an undo's line names the criteria that were ticked on the answer. `board_grants` says what the right to answer allows | 2c7dd23 |
| BOB-262 | A ruling keeps the words it was made on, and says when he took that answer back or gave another, in the broker's read and on the page | 78d30fb, b173793 |
| BOB-448 | The library and the README's Security section describe what was built | 92ff125, 4d31728 |

Beside the scope, for Guppy's design (poe asked): the tool contract's draft 5, ab8ced8 (BOB-457 AC 3).

Mario read every diff and looked at the screenshots: no findings. Peach accepted all four tasks, 8 of 8 criteria, and BOB-457 AC 3 beside them.
BOB-365's own seven criteria stay open for the review and the real spoken checks.

## Decided on the way

- "Its history" in BOB-446 AC 1 is the question's own, on its card. A feature's History doesn't read question events, and that stays so.
- The message after an undo doesn't list the criteria that stay ticked; the notice to the lead does.
- An undone done mark without a note reads "on your done mark", not "done" as his words.
- An answer of yesterday stays in the list while it can still be undone.

## For the review and go-live

- BOB-457 AC 2 (Luigi, before BOB-449): the figures test starts the program with the entry's two settings. Node writes the compile cache only when a
  program ends, so the test must measure the second start.
- The program started right after a release stays 30 to 40 MB larger until it is started again. Peach keeps the aim as worded.
- Finn gets a word when mbp-1 runs the release. The first real `record_answer` and `ask_poe` are Casper's own.
- The first land of BOB-446 failed on ubu1 on `test/board-scale.test.ts` (266 ms against 250) while helix used that laptop. Nothing of this build
  caused it. A land can't be kept off a laptop yet (BOB-454).
