# BOB-188 review B: close

Mario, 2026-11-30. Session BOB-188 review B (R4), started by poe on the build B close (m_5f0eae27). Need: **none**.
**No broker deploy and no rc in this session:** the review found a major, and the brief says to close without a deploy.

## Done
- Toad reviewed `75e9c73..00e0b75` (BOB-271..275, ADR 0019 `supervisor_ask`). His review is
  `architecture/bob188/review-B.md` (v2 `e8b2749`): 0 blockers, 1 major, 3 minors. He reproduced the major with
  scratch tests against the landed code.
- **M1 -> BOB-287** (Ready, a task of BOB-188). It breaks BOB-188 AC2 and BOB-274 AC1.
  - The supervisor's usage-limit ask lists, in `holds_sessions`, the parked sessions of every project on the laptop.
    It can also list more than 10, the protocol's limit.
  - The broker then refuses the whole ask (`invalid`, or `bad_row` past 10), and Waits gets it through poe without
    its key.
  - The fix is in the supervisor only: keep only the sessions of the waits project, keep at most 10, and add a
    two-project test. Toad has amended design §7 to match.
- Minors:
  - m1 is **BOB-286** (backlog): resend once without `holds_sessions` when a session isn't on the board.
  - m2: Toad fixed design §7. An old broker answers `bad_frame`, not `invalid`.
  - m3 needs nothing.
- Toad's rulings on my two points:
  1. A repeated key returns seq 0 internally, but `write()` answers the board's last seq. That is fine.
  2. The poe fall-back runs on every final code and on `bad_row`. That is the right rule, and it is wider than
     "only an old broker", which is why M1 is a major.
- Peach (w_c342a0a9):
  - BOB-271, 272 and 273 are **Done**.
  - BOB-274 is back **In Progress**, with AC1 unchecked because of M1.
  - BOB-275 is **In Review**. AC1 is checked and AC2 (the Waits screenshots) stays open until after the deploy.
  - BOB-188 AC2 is unmet, and her note says so.
  - The stale "Waits on Q-28" notes are removed.

## Deploy (not done; what I checked for the next session)
- Toad's verdict on migration 11 is **go**, and I agree from the code:
  - `Board`'s constructor runs `migrate` inside `ctx.storage.transactionSync` (`packages/broker/src/board/board.ts:24`),
    so the migration is applied before the DO serves any request. No request can be part-way through it.
  - The new column is NULL on every existing row, and the unique index is partial (`WHERE ask_key IS NOT NULL`),
    so no existing row can collide.
  - rc.61 already sends `supervisor_ask` in the same shape.
- I held the deploy only because of the brief's rule for a session with majors. M1 doesn't affect the broker.

## Next (recommendation for poe)
- **BOB-188 build B2**, a fix session on the same pattern as build A2:
  1. Luigi fixes BOB-287 (supervisor only) and lands it.
  2. Toad re-checks the fix in that session.
  3. I deploy the broker (migration 11) and check that nothing is in flight.
  4. I take the BOB-275 AC2 screenshots.
  5. Peach accepts BOB-287, 274 and 275.
  6. I cut rc.62 and send you the tag.
- After that comes R4: BOB-190, then BOB-158. BOB-253 AC4 is still open (Riker's LAND-232 AC7 move).
