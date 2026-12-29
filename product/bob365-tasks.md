# BOB-365: build tasks and design gaps (Peach, 2026-12-28)

Scope approved (Casper, Q-43: C, 2026-12-28). Builds may start: Casper approved Guppy's R2 and R4
(to poe, 2026-12-28 18:52 CST), and Build A's tasks are off Draft; the rest stay Draft until their
build. Design: ADR 0023 and `architecture/bob365/` (Toad). Criteria are on the board only.

## Tasks, in landing order

| # | Ref | What | Size | Session | Depends on |
|---|---|---|---|---|---|
| 1 | BOB-441 | a name that only runs tools (`tools_for`) | S | A | |
| 2 | BOB-442 | the right (yes or no) and the voice answer in the broker | M | A | 441 |
| 3 | BOB-443 | undo, 24 hours | S | A | 442 |
| 4 | BOB-451 | asking poe in the broker (`tools_ask`) | S | A | 441 |
| 5 | BOB-444 | what the reads lack | S | B | 443 |
| 6 | BOB-445 | the MCP program | M | B | 441, 442, 444 |
| 7 | BOB-452 | `ask_poe` and `poe_replies` in the program | S | B | 445, 451 |
| 8 | BOB-416 | back within 2 minutes of a silent connection or attempt (ADR test 13) | S | B | |
| 9 | BOB-446 | "by voice" and Undo on the dashboard | S | C | 443, 444 |
| 10 | BOB-447 | poe's line and `board_grants` text | S | C | 442 |
| 11 | BOB-262 | a ruling says its answer changed | S | C | 443 |
| 12 | BOB-448 | library and README Security | S | beside C | 442 |
| 13 | BOB-449 | live | S | Live | all the others |
| 14 | BOB-458 | "No, I meant B", "Forget it": replace or take back what Guppy recorded; no read-back in the tool texts (lands before 13) | | before the review | 442, 443, 445, 452 |

Task 6's silent-broker test and task 8's test 13 need each other's code; both are Build B, the
fullest session. If it runs over, BOB-452 can move to C. A review by an agent that didn't build
comes after C.

## Casper's answers (2026-12-28 15:33 CST, to poe)

- **Q-43, C:** the scope, 24 hours of undo, and a tool that sends poe a request and brings back the
  reply. His words are on BOB-365.
- **Q-44, "A always":** every voice answer counts as his acceptance, from a locked phone too.
- **Q-45, "A":** this Mac's credential. BOB-450 stays the later release.

## Ruling of 2026-12-29: a conversation, no read-back

Casper, typed to poe about 12:25 CST, on Guppy's design: "Huh, you are designing guppy to work in a
way that it repeats what I said to me and then I have to say another command to send it? Absolutely
not, it should be a conversation like it is now". It replaces the read-back in guppy's Q-3
(2026-12-24). BOB-458 is new (poe: now, before the review; Finn asked for it); BOB-449 waits for it
and checks it live. poe widened it the same day (m_c2a7616b): Guppy can also take back what it
recorded without a new answer, which mends a misheard answer while Casper drives, with no dashboard.

## Open

- Nothing with Finn: all eight tools agreed on 2026-12-28 (m_012206f0).
- Nothing with poe: Casper settled on 2026-12-28 what poe does with a spoken request (ADR 0023, section 9);
  it no longer holds going live.

## Where the design doesn't fully meet a requirement

1. **AC 1, "what is running now":** it shows what the board knows. poe and hand-started sessions are
   missing, and agents on a laptop that went off stay listed.
2. **AC 1, releases and features:** by voice, at most 6 releases and 12 features a project, with a
   count of the rest. Reviews and bugs that wait for him are counted, not listed.
3. **AC 1, speed:** under 1 s a read is an aim, not measured. A slow live board would need one more task.
4. **AC 2, "by voice" in the notice:** a laptop whose supervisor isn't upgraded leaves it out of its
   message to poe. mbp-1 is upgraded as part of going live.
5. **AC 3, "can be taken away":** by poe or another admin on Casper's word, as two rules (`guppy` and
   `guppy-tools`). There is no switch on the dashboard. A switch would be one more small task, not
   planned. It doesn't stop asking poe: that takes a deploy of the setting, or taking the entry out
   of Guppy.
6. **AC 5:** nobody checks who speaks, and that Casper spoke rests on Guppy's word. He accepted it
   (Q-44). With no read-back (2026-12-29), what is left if it mishears is the "by voice" mark, the
   correction or take-back by voice (BOB-458) and 24 hours of undo.
7. **AC 7:** there is no undo for a request, and what a voice near the microphone can cause is decided
   by poe's instructions; with no read-back it goes as soon as it is said. poe may reply wrongly (to `guppy` instead), and Guppy then hears it only as
   a heads-up. A request is gone after 30 days, and lost if poe deregisters. `poe_connected` doesn't
   mean poe has read it.
8. **Not checked:** whether macOS asks Casper to let the new program read the credential, and where
   mbp-1's releases are (the path in Guppy's entry). Confirm the path before Finn builds on it.
