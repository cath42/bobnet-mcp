# BOB-365 "MCP for Guppy", design session 1: closed

2026-12-28. The design, the tasks and the agreement with Guppy are done. Casper's three calls are open on the board. Nothing is built.

## What there is

| What | Where |
|---|---|
| Scope, and what isn't in it | BOB-365 on the board; product/requirements/mcp-for-guppy.md |
| The design (proposed until Casper's calls are made) | library/decisions/0023-mcp-tools-for-a-voice-agent.md |
| The tool contract, agreed by Finn on 28 December (m_e443cda7) | architecture/bob365/tool-contract.md |
| The build tasks, all Draft | BOB-441 to 449, BOB-416, BOB-262; order and gaps in product/bob365-tasks.md |

In short: BobNet installs a small program on the Mac, and Guppy starts it like any other MCP server. Five tools read, one records Casper's answer, and only
Guppy's code can call that one, after the read-back. The phone talks to Guppy on the Mac, so nothing new is opened to the internet.

## The board

R10 is closed on Casper's approval (28 December, 15:01 CST, to poe). R11 is "R4.2 MCP for Guppy" and comes before R12, which stays on hold.
BOB-380 keeps ask and instruct, BOB-440 keeps asking poe, approvals and heads-ups over MCP, BOB-450 is a credential for every name that speaks for Casper.

## Casper's calls, open

| Question | Recommended | If he picks another |
|---|---|---|
| Q-43 scope, and how long he can undo a voice answer | A: this scope, 24 hours | B: two minutes, BOB-262 leaves. C or D: more scope, a new design step |
| Q-44 may a voice answer accept work | B: where he allows it, never from a locked phone | A or C: criterion 5 and BOB-443 change |
| Q-45 the credential | A: this Mac's, as now | B: one more broker task. C: A for now, BOB-450 later |

## Not known yet

- How fast the reads are (the aim is under 1 s) and the program's memory with real work (the aim is under 100 MB): Build B measures both.
- Whether macOS asks Casper once to let the new program read the credential.
- "What is running" doesn't know poe or sessions started by hand.

## Next

1. When all three are answered: Toad sets ADR 0023 to accepted, and Peach brings the criteria in line where he picked another option.
2. Builds wait for that, for Guppy's R2 to close, and for his approval of Guppy's R2 and R4. Then build A: BOB-441, 442, 443 (Luigi).
3. Planned: builds A, B and C, a review, and going live with Guppy's GUP-3. Going live needs a broker deploy, and a supervisor release with mbp-1's upgrade.
