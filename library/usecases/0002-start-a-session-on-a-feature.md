---
status: built
actor: Role agent
date: 2026-11-29
---
# Start a session on a feature

## Goal

The lead puts a role to work on one feature's session, so the work, its runs and its tokens are on the board.

## Preconditions

- The lead runs under the project's supervisor, and the feature is on the board.
- No other feature is in progress for the project (one feature at a time).

## Main scenario

1. The lead calls `spawn_worker` with the role, the brief, the feature, the session (design, build, review or
   retro, and its label) and its tasks.
2. The supervisor opens the session on the board and starts the role's agent headless in the role's worktree.
3. The agent works, calls `checkpoint` and writes its handoff file.
4. The run ends: the supervisor records it on the board with its outcome and its tokens by model, and tells the lead.
5. The lead, or the product owner, closes the session with its moves, findings and handoff.

## Extensions

- 2a. The role sets a billing variable, or its session reports a key: the supervisor refuses or stops it.
- 4a. The agent asked Casper something: the session closes with need `casper`, and waits on the question.

## Acceptance

- Given a spawn with a session and tasks, when it starts, then the session is open on the board with those tasks,
  and nothing is guessed from the brief.
- Given a run that ends, when the board shows it, then its usage is in tokens, never money.
