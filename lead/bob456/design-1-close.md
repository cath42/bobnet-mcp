# BOB-456 "Flip poe between machines", design session 1

The design is written, reviewed inside the team and accepted. Nothing is built.

## What it comes to

BobNet keeps one record of which machine poe is live on. The supervisor there starts and stops poe. Every machine takes the live poe as its own
orchestrator, so poe can do the same from mbp-1 and from ubu2. A poe that is cut off from BobNet can start nothing after 2 minutes, and no new poe starts
before that is certain. On the dashboard: one line that says where poe is, and two taps to flip. A flip takes 5 minutes at most.

| What | Where |
|---|---|
| The decision (ADR 0024, accepted) | library/decisions/0024-one-live-poe-on-any-machine.md |
| Criteria and tests, cuts, hand work, slices, going live | architecture/bob456/design.md |
| The screen: states, spec, prototype | architecture/bob456/for-the-screen.md, design/BOB-456/ |
| Tasks | BOB-471 to BOB-479 |

## Sessions (planned on the board)

| Session | Tasks | Building hours |
|---|---|---|
| Build A: the record, the flip, poe's address | BOB-471, 472 (a migration) | 2 to 3 |
| Build B: the supervisor runs poe; cut off | BOB-473, 474 | 2 to 3.25 |
| Build C: poe's tools on every machine; two real supervisors | BOB-475, 476 | 1.5 to 2.25 |
| Build D: the screens, after Casper's verdict | BOB-477 | 1 to 2 |
| Review 1 | all of it | with the fixes, 4 to 6 |
| Going live | BOB-478 | |
| Rehearsal on the real machines | BOB-479 | |

**Total: 6.5 to 10.5 hours of building, 4 to 6 of reviews and fixes.** The building rests on two measured builds of BOB-158 and a guess of 6,500 lines; the
reviews on one measured review, the rest is a guess. Waiting for run slots and the rehearsal aren't in it.

## ubu2

- **The build needs nothing from ubu2.** Builds A to D and the review are built and tested without it: broker tests, fakes with three supervisors, and two real
  supervisors on this Mac.
- **Going live on mbp-1 and ubu1** doesn't need it either. From then on poe can be started again from the phone on mbp-1.
- **Only the flip to ubu2 and the rehearsal need it.** Casper's list, eight points, is in design.md, "By hand: Casper": Ubuntu that doesn't sleep; one user whose
  services run without a sign-in; Node, pnpm, git; the Claude and GitHub logins; ubu2's own BobNet key; three config files from texts that poe prepares; the first
  release by hand; clones of two repos.
- By hand on the others: one line in ubu1's and in mbp-1's `supervisor.yaml` (`follow_poe: true`). For the first start he ends the poe in the terminal.

## What changes for Casper

- poe no longer runs in a terminal window. He reaches it in the Claude app or on claude.ai/code. poe has told him.
- After a restart of the Mac, its supervisor starts only once somebody signs in there. Until then: flip to ubu2.
- To know, not to decide: FileVault is off on mbp-1, the Mac that travels.

## Cut, and why

No cancel of a running flip (5 minutes at most, and the way back is a flip). From ubu2, poe clears scratch on another machine with the cleanup tool, not with
commands of its own (that would be a shell on every machine). Work started on ubu1 before the first flip ends first. BOB-334 and BOB-349 are done by this feature.

## Questions to Casper

- **Q-51:** ubu2's disk, encrypted or not. Holds only ubu2's setup.
- VERDICT_LINE
