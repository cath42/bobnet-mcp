# BOB-365: build tasks and design gaps (Peach, 2026-12-28)

Scope approved (Casper, Q-43: C, 2026-12-28). The builds wait for Guppy's R2 to close and for his
approval of Guppy's R2 and R4. All Draft until then: Ready would let the lead take them (and offer a
build start), and they may not start yet. Design: ADR 0023 and `architecture/bob365/` (Toad).
Criteria are on the board only.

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

Task 6's silent-broker test and task 8's test 13 need each other's code; both are Build B, the
fullest session. If it runs over, BOB-452 can move to C. A review by an agent that didn't build
comes after C.

## Casper's answers (2026-12-28 15:33 CST, to poe)

- **Q-43, C:** the scope, 24 hours of undo, and a tool that sends poe a request and brings back the
  reply. His words are on BOB-365.
- **Q-44, "A always":** every voice answer counts as his acceptance, from a locked phone too.
- **Q-45, "A":** this Mac's credential. BOB-450 stays the later release.

## Open

- Finn hasn't agreed `ask_poe` and `poe_replies`; BOB-452's criteria follow the contract as it is.
- poe's instructions for a spoken request are settled between poe and Casper before Guppy's entry
  is added (a criterion of BOB-449).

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
   (Q-44).
7. **AC 7:** there is no undo for a request, and what a voice near the microphone can cause is decided
   by poe's instructions. poe may reply wrongly (to `guppy` instead), and Guppy then hears it only as
   a heads-up. A request is gone after 30 days, and lost if poe deregisters. `poe_connected` doesn't
   mean poe has read it.
8. **Not checked:** whether macOS asks Casper to let the new program read the credential, and where
   mbp-1's releases are (the path in Guppy's entry). Confirm the path before Finn builds on it.
