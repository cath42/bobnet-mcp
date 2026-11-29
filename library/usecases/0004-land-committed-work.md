---
status: built
actor: Role agent
date: 2026-11-29
feature: BOB-11
---
# Land committed work

## Goal

An agent gets its committed work onto the project's line, checked, in order with everyone else's, without
pushing by hand.

## Preconditions

- The agent's work is committed in its worktree, on its branch, and the tree is clean.

## Main scenario

1. The agent calls `land`.
2. The supervisor waits for the laptop's run slot, then runs the project's land command in the agent's worktree:
   for BobNet, `pnpm -r typecheck`, `pnpm -r test`, and a push to `v2`.
3. The supervisor records the push on the board, and rebases the agent's branch onto the line.
4. The agent gets the outcome, and tells its lead.

## Extensions

- 2a. A check fails: nothing is pushed, and the agent gets the output, fixes the cause and lands again.
- 2b. The branch is behind the line: the agent calls `rebase` first; on a conflict, its branch is left as it was.
- 3a. A commit has the trailer `Fixes: BOB-n`: the bug shows "fix landed" on Waits until its PO closes it.

## Acceptance

- Given a branch whose tests fail, when the agent lands, then nothing reaches the line and the failure is shown.
- Given a landed commit with `Fixes: BOB-n`, when Waits is read, then BOB-n shows its fix as landed.
