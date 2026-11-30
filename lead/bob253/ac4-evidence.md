# BOB-253 AC4: evidence (Mario, 2026-11-30 ~03:00Z)

Peach can't read helix's board, so I read it (board_get, project helix) after Riker's move on broker
fec4bebd (v2 d4231e7, the ruled-move fix).

- **The move:** Riker@mbp-1, event seq 17249, 2026-11-30T02:53:16Z (Bob, m_fd318ff0).
- **LAND-232 AC7:** dropped by Riker@mbp-1 at 02:53:16Z, `moved_to: LAND-258 ac #1`, reason "Casper's
  ruling 2026-11-28 19:56: AC7 belongs on LAND-258 (BOB-253)". Its ruling row: act `move`, words
  "I was thinking more like 2, do a hardening release at some point after r4 or r5 where we tackle this
  consistently and not adhoc for a service like now", where "to poe, relayed m_260043e3", when
  "2026-11-28 19:56".
- **LAND-258 ac #1:** `moved_from: LAND-232 ac #7`, open, casper_gate true (the work is LAND-258's now).
- **Waits:** LAND-232 is Done with progress 7/7 (the dropped AC7 isn't counted), so no open gated
  criterion keeps it on Waits (review_gate).
