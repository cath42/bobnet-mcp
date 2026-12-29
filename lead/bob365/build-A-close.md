# BOB-365 "MCP for Guppy", build A: closed

2026-12-28. The broker's part is built, reviewed, accepted and on v2 at 8d2c723. **Nothing is deployed**: it goes live with BOB-449.

## What there is now

| Task | What the broker can do | Commit | Criteria |
|---|---|---|---|
| BOB-441 | A name such as `guppy-tools` only runs tools: no messages in or out, no presence | 47a72db | 3 of 3 |
| BOB-451 | That name can ask poe, and nobody else; only poe's replies to its requests reach it | b7a8d9c | 4 of 4 |
| BOB-442 | A right to answer, per project; Casper's answer by voice, written once per request id | d0cd426 | 6 of 6 |
| BOB-443 | Casper can undo such an answer for 24 hours; whoever was told hears it, with the criteria ticked on it | 3ef34de | 2 of 2 |

Mario read the source changes of both parts against ADR 0023: no findings. Peach accepted all four on their tests. The review by an
agent that didn't build still comes after build C.

Also: 8d2c723 makes one dashboard test wait for the page, not 320 ms (it failed a land on a busy ubu1). The other dashboard tests
still wait by the clock and may fail the same way.

## Decided on the way

- The broker answers `id_reused`, not the program (Toad; ADR 0023 §3 corrected).
- A reply that waits is gone sooner than 30 days when Guppy's program was off for 30 days without a break. It stays so (Toad; §9 and
  the contract corrected). Finn was told and asked (m_0d2fde15); the contract's table says "Not yet" until Finn agrees.

## Next: build B (Luigi: BOB-444, 445, 452, 416)

1. Read "What build B must know" in both of Luigi's handoffs: w_7d06ee90.md and w_5234b22c.md, in BobNet's handoffs folder.
2. Peach moves the four tasks from Draft to Ready first; a lead can't.
3. **Finn wants the example results as JSON as early as they exist**, so they come first in BOB-445.
4. Of BOB-444, `version` on a question's record exists. To do: `version` on a wait, `running`, `via` and `undo` on `waits.answered`.
5. Of ADR test 4, "from a new process after a kill" is build B's.
6. The path in Guppy's entry is the one in ADR 0023 §1; poe confirmed where mbp-1's releases are.
7. It is the fullest session; BOB-452 can move to C.

For build C: BOB-447 should also name the `ticked` criteria of an undo to poe; BOB-262 also covers a criterion that shows "done" as his
words after an undo.

## Open

- BOB-454 (triage): the supervisor picks the laptop for a land. Part 1's went to ubu1 while helix's gate was there, against Bob's ask.
  Until it is fixed, land only when helix is free on both laptops.
