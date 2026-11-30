# BOB-190 review A (with fix session build C): close

Mario, 2026-11-30. One review over builds A and B of BOB-190 (R4). Need: **none**. BOB-158 comes next.

## Done
- **Toad's review** (`architecture/reviews/BOB-190-review-A.md`, v2 2111c32): pass with 1 major, 0 blockers.
  - M1 = BOB-301: a host's accept-time fetch (120 s) outlasts the placer's reply wait (60 s), so one land can run
    on two machines (ADR 0020 §5).
  - Rulings on my four points:
    - The tip check and rebase before `prepare` are accepted, and the design is amended.
    - The ended event's `stale` and `base` fields are accepted, and the design is amended.
    - The `refs/bobnet/land/*` probe was to be done before the rc.
    - The ReDoS timeout bound is accepted (about 25× headroom).
  - The `.c4` now draws the land path (design §9).
- **BOB-303 probe** (me, 09:19Z): GitHub accepted a push of `refs/bobnet/land/probe/x`, listed it, and the ref was
  deleted. `LAND_REF` stays. Peach archived BOB-303.
- **Fix session build C:**
  - Luigi fixed BOB-301 at v2 cc9ac83 (`Fixes: BOB-301`). The host records the land before the fetch, so
    `land_status` answers that it is queued and the placer follows it. The same-worker duplicate check holds
    across the await, and a late refusal is the land's ended event. Two FakeNetwork tests cover it
    (`land-remote.test.ts:664`).
  - Toad's re-check closed M1 with no new break (v2 33e99c5).
- **Peach:**
  - Builds A (BOB-124, 112, 165, 160, 88, 114) and B (BOB-289..295) are Done.
  - BOB-301 is Done.
  - BOB-190's AC4 (placement is off by default) is checked.
- **Release:** v2.0.0-rc.63 is at v2 84d29b9 (tag pushed). The broker was deployed from that tree (version
  3639c0eb), so B7's Laptops card is live. poe rolls rc.63 to both laptops with `upgrade_supervisor`.

## Left open
- **BOB-190 AC1-3:**
  - AC1 is the ubu1 run (its mbp-1 load run is green, `packages/bob190-build-A-results.md`).
  - AC2 is a land placed on ubu1, AC3 the fall-back with ubu1 stopped.
  - All three wait on BOB-158, then poe's config for both laptops, then Casper's Q-30 (ubu1 host setup and push
    rights).
  - Placement stays off (`land.linux` false, `land_hosts` empty) until that config.
- **Backlog minors:** BOB-302 (fixes range read before a fetch), BOB-304 (two weak absences, one test title),
  BOB-305 (use case 0004, Peach's), BOB-299 (a host's shutdown vs a remote land's child).

## Next
- BOB-158: design, build, review, rc.
- Then the ubu1 run checks AC1-3, and R4 goes to the gate with Casper (via poe).
