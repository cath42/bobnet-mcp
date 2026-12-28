# BOB-365: build tasks and design gaps (Peach, 2026-12-28)

All Draft. Nothing is built before Casper approves the scope (Q-43), Guppy's R2 closes and he approves
Guppy R2 and R4. Design: ADR 0023 and `architecture/bob365/` (Toad). Criteria are on the board only.

## Tasks, in landing order

| # | Ref | What | Size | Session | Depends on |
|---|---|---|---|---|---|
| 1 | BOB-441 | a name that only runs tools (`tools_for`) | S | A | |
| 2 | BOB-442 | the right and the voice answer in the broker | M | A | 441 |
| 3 | BOB-443 | undo, and what counts as a ruling | S | A | 442 |
| 4 | BOB-444 | what the reads lack | S | B | 443 |
| 5 | BOB-445 | the MCP program | M | B | 441, 442, 444 |
| 6 | BOB-416 | back within 2 minutes of a silent connection or attempt (slotted; ADR test 13) | S | B | |
| 7 | BOB-446 | "by voice" and Undo on the dashboard | S | C | 443, 444 |
| 8 | BOB-447 | poe's line and `board_grants` text | S | C | 442 |
| 9 | BOB-262 | a ruling says its answer changed (slotted; only with 24 h) | S | C | 443 |
| 10 | BOB-448 | library and README Security | S | beside C | 442 |
| 11 | BOB-449 | live | S | Live | all but 262 |

Task 5's silent-broker test and task 6's test 13 need each other's code; both are Build B. A review by an agent that didn't build
comes after C. BOB-262 is not among task 11's dependencies, so leaving it out changes nothing there.

## Criteria that follow open questions

| Question | Worded as | If answered otherwise |
|---|---|---|
| Q-43 | A: 24 hours (BOB-365 AC 4, BOB-443, BOB-262) | B: two minutes; AC 4, BOB-443 change and BOB-262 leaves. C or D: more scope, new design and criteria |
| Q-44 | B: per project, never a locked phone (AC 5, BOB-443) | A: no locked-phone exception. C: no `rule` level |
| Q-45 | A: this Mac's credential (BOB-445) | B: one more broker task. C: A for now; BOB-450 is the later release |

## Where the design doesn't fully meet a requirement

1. **AC 1, "what is running now":** it shows what the board knows. poe and hand-started sessions are
   missing, and agents on a laptop that went off stay listed.
2. **AC 1, releases and features:** by voice, at most 6 releases and 12 features a project, with a
   count of the rest. Reviews and bugs that wait for him are counted, not listed.
3. **AC 1, speed:** under 1 s a read is an aim, not measured. A slow live board would need one more task.
4. **AC 2, "by voice" in the notice:** a laptop whose supervisor isn't upgraded leaves it out of its
   message to poe. mbp-1 is upgraded as part of going live.
5. **AC 3, "can be taken away":** by poe or another admin on Casper's word, as two rules (`guppy` and
   `guppy-tools`). There is no switch on the dashboard, though Q-43 says "you can take that away".
   A switch would be one more small task, not planned.
6. **AC 5:** an agent with the `questions` right may cite a voice answer's words as text (ADR 0018),
   which gets around the level. Only the refusal's wording speaks against it. Whether the phone was
   locked, and that Casper spoke, rest on Guppy's word.
7. **AC 5, what a refused ruling doesn't stop:** agents act on a locked phone's answer at once. Q-44
   tells him so.
8. **Not checked:** whether macOS asks Casper to let the new program read the credential, and where
   mbp-1's releases are (the path in Guppy's entry). Confirm the path before Finn builds on it.
