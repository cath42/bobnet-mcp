---
status: built
actor: Casper
date: 2026-12-29
feature: BOB-111
---
# Answer a question on Waits

## Goal

Casper answers what only he can, from his phone or by voice, and the agents waiting on it hear the answer
without anyone relaying it.

## Preconditions

- An agent asked with `board_ask`: a question or an action, its options, and what it holds up.
- For an answer by voice: an admin gave `guppy-tools@mbp-1` the right to answer (`answers`) on that project,
  on Casper's word. It is off by default and allows nothing else (ADR 0023 §4).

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
- 2c. Casper answers by voice (ADR 0023; BOB-365). Guppy tells him the question with BobNet's tools, records
  his answer with `record_answer` as soon as he has said it, and says what was recorded. It asks him first only
  when it can't tell which question or option he means. BobNet writes it as given "by voice, through
  Guppy", and it counts as any answer of his (Q-44). Steps 3 to 5 follow.
  - 2c1. The question changed since Guppy read it, is answered or withdrawn, or the option doesn't exist:
    nothing is written, and Guppy gets the question as it is now.
  - 2c2. No right to answer on that project: refused, and nothing is written.
  - 2c3. Guppy sends the same request again, after a lost connection or a restart: BobNet gives the first
    result and writes nothing, for 24 hours.
  - 2c4. "No, I meant B": Guppy sends a correction that names the answer it replaces. BobNet takes that one
    back and records the new one together, and whoever was told gets one message that says which holds. For
    24 hours, and only while that answer still stands. (Decided 2026-12-29, not built yet; ADR 0023 §3.)
  - 2c5. "Forget it", "that was for the other question" or "no, I haven't done it": Guppy takes the answer back.
    The question is open again, as after 5a, under the same limits as 2c4. An answer to the other question is
    recorded after that, on its own. (Decided 2026-12-29, not built yet; ADR 0023 §3.)
- 2d. What he says is no answer but a request: use case 0006, asking poe.
- 5a. Casper undoes an answer on the dashboard: his own dashboard answer within two minutes, a voice answer
  within 24 hours (Q-43). The question is open again, and whoever was told hears that it is withdrawn, with
  the criteria that were ticked on it. Such a criterion stays ticked and shows what he had said, and that
  the answer was undone (BOB-262).

## Acceptance

- Given an open question, when Casper answers it on the dashboard, then the lead and the asker each get one
  notice with his words.
- Given an answered question, when anyone reads it, then it shows who answered, when, and how.
- Given the right to answer on a project, when Guppy records his spoken answer, then the question shows
  "by voice, through Guppy" and the notice says so; without the right, nothing is written.
- Given a voice answer less than 24 hours old, when Casper undoes it, then the question waits again.
