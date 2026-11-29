# BOB-188 design A: close

Mario, 2026-11-29. Session BOB-188 design A (R4, third item). Need: **none**. Build A starts now.

## Done
- Design: Toad, `architecture/bob188/design-A.md` (v2 4dc1b82). I read it and it is sound:
  - A limit is detected by the SDK's `rateLimitType` and `resetsAt`, never by the message text.
  - Each limit is kept as an episode in the supervisor's SQLite, so it survives a restart.
  - A 5-hour limit wakes the leads and respawns the workers at `resetsAt` + 60 s.
  - "Twice" counts the episode's resume attempts. After two, the limit goes to Waits.
  - A weekly, monthly or unknown limit goes to Waits once and refuses new spawns until it resets.
  - poe is told "paused" and "resumed" and can see and clear the hold.
- Criteria and tasks: Peach. BOB-188 has 6 criteria and is Ready.
  - **Build A** is BOB-264..270: supervisor only, Ready, in order.
  - **Build B** is BOB-271..275: protocol, broker migration 11 and a broker deploy, Draft. It waits on Q-28.

## Casper
- **Q-28** asks him to accept ADR 0019 (Proposed), which lets the supervisor raise his Waits itself through a
  keyed `supervisor_ask` op. I recommend a. It holds only build B. Until build B, Waits gets the row
  through poe. If he answers b, build B is archived.
- Toad's three readings within the rulings (twice counted per episode, weekly refuses spawns, a respawn
  resumes the Claude session) are accepted by me. They need no Casper call.

## BOB-253 alongside
- Q-27 (accept ADR 0018) was still open at close (12:10Z). So in this run there was no broker deploy and no rc,
  Bob@mbp-1 was not told, and BOB-253 was not closed. It is unchanged: built and reviewed, deploy-ready.

## Next
- poe starts BOB-188 build A (Luigi, BOB-264..270).
- When Q-28 is answered a, build B follows build A.
- When Q-27 is answered a: broker deploy, rc, LAND-232 AC7, then close BOB-253.
