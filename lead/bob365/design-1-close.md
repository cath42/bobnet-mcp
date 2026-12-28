# BOB-365 "MCP for Guppy", design session 1: closed

2026-12-28. The design, the tasks, the agreement with Guppy and Casper's three answers are done. Nothing is built.

## What there is

| What | Where |
|---|---|
| Scope, approved by Casper, and what isn't in it | BOB-365 on the board; product/requirements/mcp-for-guppy.md |
| The design, accepted | library/decisions/0023-mcp-tools-for-a-voice-agent.md |
| The contract of the eight tools, agreed by Finn (m_e443cda7, m_012206f0) | architecture/bob365/tool-contract.md |
| The 13 build tasks, all Draft until the builds may start | product/bob365-tasks.md |

In short: BobNet installs a small program on the Mac, and Guppy starts it like any other MCP server. Five tools read, one records Casper's answer, and two
ask poe and bring back its replies. Only Guppy's code can call the last three, after the read-back. The phone talks to Guppy on the Mac, so nothing new
is opened to the internet.

## Casper's answers (to poe, 28 December, 15:33 CST; lead/bob365/rulings-2.md)

| Question | Answer |
|---|---|
| Q-43 scope | The scope as asked, 24 hours to undo a voice answer, and a tool that sends poe what no other tool fits |
| Q-44 may a voice answer accept work | "A always", from a locked phone too |
| Q-45 the credential | This Mac's, as now |

## Size

**The extra tool doesn't change the sessions: still 5** (builds A, B and C, a review, going live). It adds two small tasks, so 13 in place of 11, and no
migration or deploy of its own. "A always" takes a little work out of build A. Build B is the fullest.

## What poe does with a spoken request: settled

Casper to poe, 28 December, option A (m_fda53ca8): it counts as his typed words, within poe's authority; decisions that are his own still come back to
him as questions. It no longer holds the go-live. What stays true: a request can't be undone, nobody can verify who spoke, and taking Guppy off a project
doesn't stop it from asking poe.

## Not known yet

- How fast the reads are (the aim is under 1 s) and the program's memory with real work (the aim is under 100 MB): build B measures both.
- Whether macOS asks Casper once to let the new program read the credential.
- "What is running" doesn't know poe or sessions started by hand.
- Where mbp-1's releases are, for the path in Guppy's entry: poe confirms it before Finn builds on it.

## The board

R10 is closed on Casper's approval (28 December, 15:01 CST, to poe). R11 is "R4.2 MCP for Guppy" and comes before R12, which stays on hold.
BOB-380 keeps ask (raising questions on a board) and instruct, BOB-440 keeps approvals and heads-ups over MCP, BOB-450 is a credential for every
name that speaks for Casper.

## Next

Build A (Luigi: BOB-441, 442, 443 and 451), once Guppy's R2 has closed and Casper has approved Guppy's R2 and R4. Finn would like the example
results as JSON as early as they exist (build B).
