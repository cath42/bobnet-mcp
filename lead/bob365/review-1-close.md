# BOB-365 review 1: the close (2026-12-30)

**What was reviewed:** builds A to D as one, `625c109..feb51c9`, in four lenses, each by a fresh reviewer that built none of it.
**Result:** no blocker, 2 majors, 14 minors (one of them from a fix). Both majors and three minors are fixed and confirmed. Nothing is deployed.

| Lens | File | Blockers | Majors | Minors |
|---|---|---|---|---|
| 1 Security and rights | review-1-lens-1.md | 0 | 1 | 2 |
| 2 The answer, its undo, correction, take-back | review-1-lens-2.md | 0 | 0 | 3 |
| 3 The program | review-1-lens-3.md | 0 | 0 | 4 |
| 4 The page, with a browser run | review-1-lens-4.md | 0 | 1 | 4 |
| The fixes, probed again | review-1-fixes.md | 0 | 0 | 1 |

**Fixed:**
- BOB-459 (major): taking away the right to answer without naming the laptop said ok, and Guppy went on answering. Now it is refused, or its reply names the rule that still gives the right.
- BOB-460 (major): "You picked ..." could show the option's old text after the option was reworded and he answered again. Now the text comes only from a read made since that answer.
- BOB-461 (minors): the name guppy-tools registers only as a tools name; a correction uses up the id that it replaces, so the first answer can't arrive after it.

**In the backlog:** BOB-462 (page), BOB-463 (rulings), BOB-464 (program), and BOB-465 from the fixes: a guppy-tools rule that doesn't give the right
can't be revoked while another rule does (way round: set that rule empty).

**Not checked, so for the live session (BOB-449):** migration 14 on a copy of the live board; export and import with voice answers by a run of our own; the live
setting and rules; a Mac that really sleeps; an ack sent just before the program ends, over TLS; VoiceOver on the "Undone" toast; the program's answer times on the live board.

**For BOB-449:** the rule for guppy-tools names its laptop (mbp-1). An ordinary guppy-tools that is connected when the broker gets the setting keeps the name until it disconnects.
