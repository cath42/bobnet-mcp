# BOB-365, release R11 "MCP for Guppy": design session 1

Opened 2026-12-28 by Mario (w_500fc705), on Casper's ruling to poe, 2026-12-28 15:01 CST: "Yes" to R10 approved, and "MCP for Guppy" next.
Design only. Nothing is built until Guppy's R2 closes and Casper approves Guppy R2, Guppy R4 and this release's scope.

## The feature

BOB-365 was already a feature, alone in R11 ("R4.3 Ask BobNet by voice"), with five criteria that fit the ruling. So it is this release's
feature: no second one is made. R11 is renamed and moves up to come right after R10, before R12.

| Item | What happens to it |
|---|---|
| BOB-365 | the release's feature: read state, answer by voice, undo |
| BOB-380 | its first cut (an MCP endpoint, the levels read and answer) moves into BOB-365; ask and instruct stay in it, in the backlog |
| BOB-440 | reads and answers move into BOB-365; asking poe, approvals and heads-ups over MCP stay in it, in the backlog |
| BOB-399 | approvals by voice: stays in the backlog |
| BOB-438 | nothing to move: Done and live in R10 since 27 December (poe's brief had it as waiting) |

## Scope to work from (Peach settles it, Casper rules on it)

In: MCP tools Guppy can call to
1. read each project's state: releases and features with progress, what runs now, what happened lately, what waits on Casper;
2. record his answer to a board question, or an action done, marked "by voice", which he can undo from the dashboard;
3. with a right that allows only that, per project, which can be taken away.

Not in: instruct level, messages to poe or another agent, approving permission requests, any other board write, heads-ups as MCP notifications
(Guppy's present connection goes on carrying them), other systems' MCP servers, other outside agents, anything in Guppy itself (GUP-3).

## Who does what

| Step | Who | Done when |
|---|---|---|
| 1 | Peach | R10 closed; R11 renamed and ordered; BOB-365's scope, "not in scope" list and criteria written; BOB-380 and 440 point to it |
| 2 | Toad | an ADR: the tools (names, inputs, results, errors), the right, the credential, the transport and the path from the phone; build tasks proposed |
| 3 | Mario, Finn | Finn agrees the tool contract by message; what he asks for is in the ADR or refused with a reason |
| 4 | Mario | Casper's calls on the board: the release's scope, the levels, the credential if Q-13 A doesn't cover it |
| 5 | Peach | the tasks on the board, Draft until Casper's yes |
| 6 | Mario | one land for all the documents, after helix's; the session closed |

A prototype isn't expected: what he sees new is "by voice" on an answer, and an undo he already has for his own.

## Rules for every worker here

- Design only: no code in packages/, no deploy, no browser and no heavy run on the Mac (helix first).
- Commit on your own branch and don't land: Mario takes the commits and lands once.
- The release gate: nothing of the next release is built before Casper has approved this release's scope.
- Questions for Casper go to Mario.
