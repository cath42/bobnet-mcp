# BOB-365 build D: the close (2026-12-30)

**What it delivered:** BOB-458. Casper talks with Guppy as in a conversation: Guppy records what he says at once, with no read-back
and no confirm step. If it was wrong, he says so: "No, I meant B" replaces the answer, "Forget it" takes it back and the question is
open again. Both work for 24 hours, only for what was recorded by voice through Guppy, and only while it is the last word.

**On v2:** b3572da..4196d49.

| Commit | What |
|---|---|
| 293b6e4, 618d5df, 9a05714, ecc8ecd, b3572da | the texts: scope, contract draft 6, ADR 0023, README and library |
| 927588b | the tool texts, schemas and example results |
| a476442 | broker and protocol: `replaces`, `take_back_by_voice`, the notices |
| ab122de | the program, the supervisor's line, the page's history line |
| 4196d49 | "not built yet" taken out of the texts |

**Not on v2:** 1c158a4 (luigi/work), a test of the page's history line; it goes with the next land.

**What proves each criterion:** BOB-458 on the board; Luigi's list is in his handoff, bob365-D-luigi.md.

**Not deployed.** The broker goes first, then the supervisor's release (ADR 0023 §8): the new program wasn't tried against a broker
without `replaces`. No migration.
