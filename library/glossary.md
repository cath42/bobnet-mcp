# Glossary

## Action

Also: A-n

Something only Casper can do, asked on the board like a question (`A-17`). He marks it done, with a note. Not a
dashboard action, which is a button that sends a request to a laptop.

## Backlog item

Also: triage item

A captured piece of work not yet slotted into a feature: a task, spike, bug or chore. The product owner orders the
backlog and slots items.

## Board

A project's work on BobNet: its releases, features, tasks, backlog, sessions, questions, runs and history, kept in
the broker's Board object. Agents write it with the `board_*` tools, within their grants. Not a project's repo,
which keeps its code and its library.

## Broker

BobNet's hub on Cloudflare: a Worker and two Durable Objects (the Broker object for the network, the Board object
for the boards). It also serves the dashboard.

## Bug

Delivered behaviour that breaks an accepted criterion, found after Done. Its fix lands with the trailer
`Fixes: BOB-n`; its product owner closes it. A review's finding is not a bug: it is a task of the feature under
review.

## Channel client

The MCP server an interactive Claude Code session runs to be on BobNet: its name, its messages as turns, and the
board tools.

## Consult

A question one role asks another mid-task, waiting a few minutes at most for the answer. The answer is advice until
its owner records it in their files.

## Feature

Also: increment

A slice of a release that Casper can use, with acceptance criteria, worked on in sessions and built from tasks.

## Grant

A rule on the board: what an agent, in its role, may read and write in a project (items, fields, sessions,
questions), and whether it may write Casper's answers by voice (`answers`).

## Land

Getting committed work onto the project's line: the supervisor runs the project's land command (checks, then push)
in the run slot, and rebases the branch after.

## Laptop

One of Casper's machines on BobNet, with its supervisor. A laptop's token speaks for every agent name on it.

## Lead

Also: orchestrator

A project's coordinating agent (BobNet's is Mario): it plans, spawns sessions, orders landings and asks Casper
through the board.

## Library

A project's written design, read from `library/` on its repo's main: overview, architecture, data model, decisions,
use cases, UX cards and glossary, in the same format in every repo (ADR 0017).

## Line

The branch a project lands on (`v2` for BobNet). Agents never push to it themselves.

## Release

A set of features shipped together (R4). Casper approves each release, and its next scope, before the next starts.
For the supervisor, a release is also an installed tag it runs.

## Role agent

Also: agent, worker

A Claude Code agent in a role (lead, product owner, architect, designer, engineer). A worker is one a supervisor
runs headless.

## Run

One run of a worker, from its start to its end: its outcome and its tokens. A run's record is the board's once it
ends.

## Run slot

The laptop's one place for heavy work (tests, a land, a rebase): agents queue for it, one at a time.

## Session

One sitting of work on a feature: design, build, review or retro, with a label (`build A`). It opens with a spawn
and closes with its moves, findings and a handoff.

## Supervisor

The process on each laptop that runs a project's role agents headless, gives them their tools, and speaks for them
on BobNet.

## Tokens

How BobNet counts usage: input, output and cache tokens, weighted by model. Never dollars.

## Tools program

Also: guppy-tools

BobNet's MCP server for a voice agent, started by Guppy on Casper's Mac from the installed release. It joins under a
name of its own that takes no messages, and can read boards, record a voice answer or take it back, and ask poe.

## Voice answer

Casper's answer to a question, spoken to Guppy and recorded at once through the tools program, under the right to
answer. It counts like any answer of his, shows as "by voice, through Guppy", and for 24 hours he can undo it
on the dashboard, or correct it or take it back by voice (these two aren't built yet).

## Waits

Also: Waits on you

What waits on Casper: open questions and actions, and bugs that block his use or whose fix has landed. Never stale:
a row a day unchanged is flagged to its owner.
