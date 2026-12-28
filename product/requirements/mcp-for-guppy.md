# 13. MCP for Guppy

**Who needs it:** Casper, by voice through Guppy (project guppy, lead Finn). Release R11, feature
BOB-365; its criteria are on the board and only there.

## What it must do

Through MCP tools BobNet exposes:

1. Guppy reads each project's state: releases and features with progress, what runs now, what
   happened lately, what waits on Casper.
2. Guppy records his answer to a board question, or an action done, marked "by voice". He can undo
   it from the dashboard: for 24 hours (recommended in Q-43, not yet answered).
3. A right that allows only that, per project, which can be taken away.

## How it is met (ADR 0023; proposed)

- The tools are a program that BobNet installs with its release and Guppy starts over stdio, like any
  MCP server. Nothing new is reachable from outside the Mac, and it takes a supervisor release.
- Guppy has two names. `guppy-tools` reads and answers, and the broker refuses it everything else,
  messages included. `guppy` keeps heads-ups and can still message an agent, but can't answer. A
  project given to Guppy is a rule for each.
- Whether a voice answer accepts gated work is Q-44 (recommended: a level he grants per project,
  never from a locked phone). The credential is Q-45 (recommended: this Mac's).
- Tasks and where the design falls short: `product/bob365-tasks.md`.

## Not in this release

An instruct level; messages to poe or another agent; approving permission requests (BOB-399); any
other board write; heads-ups as MCP notifications (Guppy's present connection carries them); other
systems' MCP servers; other outside agents; anything built in Guppy (GUP-3). Later: BOB-380 (ask,
instruct), BOB-440 (asking poe, approvals and heads-ups over MCP).

## Settled with Casper

- 2026-12-24, guppy Q-3: "3. B no restrictions" (decisions by voice with a read-back).
- 2026-12-25 08:43 CST, to poe: "first version should allow me to ask questions about the state of
  projects in bobnet, progress, activity, pending questions etc. And yes allow me to answer
  questions too."
- 2026-12-25 ~09:57 CST, to poe, on voice answers as rulings on his gates: "if Gubby has proper
  authoritzation then then answer would be yes".
- 2026-12-27, to poe: Guppy talks to systems only through MCP tools they expose (verbatim in BOB-440).
- 2026-12-28 15:01 CST, "Yes" to poe: MCP for Guppy is the next release, ahead of R12.

The release's scope is **not yet approved**. Nothing is built until it is.

## Must not break

- A question is answered once; an undo opens it again and tells whoever was told.
- Answering on the dashboard and in a project's conversation works as before.
- Protocol version 1 and how the client finds its settings: Guppy's heads-ups depend on them
  (BOB-364, BOB-398).
