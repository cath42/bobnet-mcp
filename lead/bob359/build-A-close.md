# BOB-359 build A: the data behind the new Overview (closed 2026-12-25)

**What it delivered:** the broker and supervisor now record and send what the new screens show: a feature's planned
sessions, urgent asks and what a release holds, the week's usage reading, how fast an agent's context grows, stalled and
idle, the usual tokens per role, and what went to fixes.

| Task | Landed |
|---|---|
| BOB-367 the data model (Toad) | a257f3a, 7327242 (ADR 0022) |
| BOB-362 session plans, urgent asks, release holds | 584cac5 (migration 13) |
| BOB-368 the supervisor's live readings | 5d1fbf3 |
| BOB-369 the agents' tools for plans and urgent asks | ea43c04 |
| BOB-370 the reads behind the Overview | 578a0bc |
| BOB-378 a land's answer always fits (found on ubu1) | 820a654 |

**Review A** (Toad): no blocker (`architecture/reviews/bob371-A-part1.md`, `bob371-A-part2.md`). Its one major, the nightly
board export, was older than this build: BOB-379, live since, its 03:00 backup worked.

**Live:** the broker since the night of 2026-12-25. The supervisor's half is in rc.72 (68cf409); poe rolls it, ubu1 first,
mbp-1 later. Until then agents on an older supervisor show no growth, stalled or idle.

**Left:** evidence and Done for BOB-368, 369 and 371 (Peach's batch). The screens are build B.
