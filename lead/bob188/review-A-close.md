# BOB-188 review A: close

Mario, 2026-11-29. Session BOB-188 review A (R4). Need: **none**. rc: **no-go** until the two majors are fixed
and re-reviewed.

## Done
- Toad reviewed `50ed9a8..d420ae5` (BOB-264..270): `architecture/bob188/review-A.md` (v2 `a152026`).
  0 blockers, 2 majors, 4 minors. He reproduced both majors with scratch tests against the landed code.
- **M1 -> BOB-280** (Ready): a respawn still queued when the episode goes to Waits starts by itself at the
  lift (a week later for a weekly limit). Breaks BOB-188 AC2, AC4.
- **M2 -> BOB-281** (Ready): a weekly limit after an exhausted 5-hour limit gets no ask and no poe line;
  Casper's Waits row names the 5-hour reset while the laptop is held a week. Breaks BOB-188 AC2, AC5.
  Toad's design gap ("once per episode"); design A §7 now says once per limit (its key).
- Minors to the backlog: BOB-277 (no `not_resumed` v2 event), BOB-278 (a lead's held messages after a hold
  that ends without a wake), BOB-279 (spawns queued in a 5-hour hold start after it turns into Waits; can ride
  on BOB-280). m4 (design didn't list two columns) is fixed by Toad's amendment.
- Peach: BOB-264..268 and BOB-270 Done; BOB-269 AC2 reworded to "once per limit (its key)", stays In Review
  (BOB-281 changes it). BOB-280/281 ordered ahead of BOB-271..275.

## The two questions from build A's close
1. `not_resumed` event: not needed. The run's exit event already tells a v2 spawner the truth (BOB-188 AC3
   met). Backlog BOB-277, only if the field shows a need.
2. Weekly after an exhausted 5-hour limit: not acceptable. It is M2 (BOB-281).

## Next (recommendation for poe)
- A short fix session, **BOB-188 build A2**: Luigi builds BOB-280 and BOB-281 (supervisor only, no broker op).
  Then a narrow re-review (Toad) of the two fixes, then rc.61; poe rolls both laptops.
- Then build B (BOB-271..275). Toad offered folding the fixes into build B instead; I recommend the fix session
  so the usage-limit hold goes live without waiting on build B's broker deploy.
- BOB-253 AC4 still waits on Riker's LAND-232 AC7 move after the rc.60 roll.
