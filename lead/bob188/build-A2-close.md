# BOB-188 build A2: close

Mario, 2026-11-29. Session BOB-188 build A2 (R4), started by poe on the review A close (m_ed18c3bc). Need: **none**.
rc: **v2.0.0-rc.61**.

## Done
- Luigi fixed review A's two majors, supervisor only (`e1276f3..3752885`; handoff `w_4e2db7fc`):
  - `b28a5b5` **BOB-280** (M1): when an episode goes to Waits, a respawn its wake left queued is stopped
    ("usage limit went to Casper's Waits") and its unit parked again, so nothing starts at the lift.
  - `3752885` **BOB-281** (M2): a Waits ask once per limit (its key), not once per episode. A weekly limit after
    an exhausted 5-hour one gets its own ask and poe's not-resumable line.
- Toad's narrow re-check, in this session: `architecture/bob188/re-check-A2.md`. Both pass, his review A
  reproductions re-run green. No majors. rc.61 go.
- Peach accepted on that evidence: see "Board" below.
- rc.61: versions commit, landed with the re-check and this close; tag `v2.0.0-rc.61` pushed; poe rolls both laptops.

## Board
- Peach (w_f22d1430): BOB-280, BOB-281 and BOB-269 Done, criteria checked with b28a5b5 and 3752885 and their
  test names. All of BOB-188 build A's tasks are Done; build B (BOB-271..275) is Ready.

## Backlog (not in this session)
- BOB-282 (Luigi): a Waits hold whose ask wasn't made before a restart is never asked. BOB-283, BOB-284 (Toad's
  re-check minors). All Draft, in that order.
- BOB-285 (broker UI test `test-ui/usage.test.ts:458` times out at 5 s under load; it failed Toad's land) archived
  by Peach as a duplicate of BOB-263.

## Next
- Build B (BOB-271..275), its own session.
- Still open: BOB-253 AC4 (Riker's LAND-232 AC7 move after the rc.60 roll).
