---
status: built
actor: Casper
date: 2026-11-29
feature: BOB-111
---
# Answer a question on Waits

## Goal

Casper answers what only he can, from his phone, and the agents waiting on it hear the answer without anyone
relaying it.

## Preconditions

- An agent asked with `board_ask`: a question or an action, its options, and what it holds up.

## Main scenario

1. Casper opens Waits on the dashboard and sees the question, its context, its options and what it holds.
2. He picks an option, and may add his words.
3. BobNet records the answer and, in the same write, a notice.
4. BobNet delivers the notice to the project's lead, to whoever asked, and to the project's supervisor.
5. The question leaves Waits, and the sessions it held can go on.

## Extensions

- 1a. A row has waited a day unchanged: BobNet flags it to its owner once a day (ADR 0011).
- 2a. Casper answers in a conversation instead: the lead records his words verbatim with `board_ask` `answer`.
- 2b. The question is moot: its asker withdraws it, and it leaves Waits.

## Acceptance

- Given an open question, when Casper answers it on the dashboard, then the lead and the asker each get one
  notice with his words.
- Given an answered question, when anyone reads it, then it shows who answered, when, and how.
