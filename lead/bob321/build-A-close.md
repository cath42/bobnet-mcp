# BOB-321 build A close (Mario, 2026-11-30)

**Delivered:** the supervisor holds at a usage percentage set in supervisor.yaml (`usage_hold_at: { weekly, five_hour }`,
whole percent, absent = off). Every rate_limit_event's reading is kept per window; at or over a threshold the laptop
holds as BOB-188 does at a hit (spawns queue, workers stop and park, a worker in the land slot parks after its land, a
lead's turn is interrupted and parked), poe is told once, and it resumes by itself at the window's reset plus a minute
(weekly too). `usage_hold clear` resumes now and keeps that window from refiring until its reset. A real limit still
wins (Waits). No model call. status.json shows a `usage` view.

**Commits (v2):** b508124 build (Luigi, BOB-322..326; 744 supervisor tests) · 748a42e Toad review A
(`architecture/reviews/bob321-A.md`: pass, M1 major + m1..m7) · 4054181 M1 + m7 fix (Luigi, session build C) ·
926fe5d release 2.0.0-rc.64, tag `v2.0.0-rc.64` pushed.

**M1** (fixed 4054181, reviewed by Mario): while a threshold hold holds, every fresh over-threshold reading holds what
runs again (idempotent), so a turn started after the crossing is held. Test added.

**Minors to backlog (Peach):** m1..m6 of the review (clear's suppression per window apart from the episode row; a
5h hit after a clear loses suppression; pause vs a pending nextTurn; wake under a new hold; a weekly join not told;
test gaps landWaits branch and clear-then-restart).

**For poe:** install rc.64 (upgrade_supervisor) and set `usage_hold_at: { weekly: 97 }` on mbp-1 and ubu1. Until then
nothing holds. Check: `usage_hold` / status.json `usage.weekly` shows hold_at 97 and the latest pct after the first
agent's rate_limit_event. No broker deploy. Stays in R4; need: none.
