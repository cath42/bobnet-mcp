# BOB-190 build A: close

Mario, 2026-11-30. Session BOB-190 build A, "fails only for real" (R4). Need: **none**. Build B can start now.

## Done
- **Luigi** built the six tasks to `architecture/bob190/design-A.md` §7 and §9, on v2 611d40c..55fd248, one
  commit per task, each with a `Fixes:` trailer:
  - BOB-124: the broker's test and hook timeouts are 30 s.
  - BOB-112: the 103-item setup is one import.
  - BOB-165: 10 wall-clock asserts are removed. The measurements are still logged.
  - BOB-160: `Date` is held for the whole dashboard test file.
  - BOB-88: the CI-run test builds its own fixture.
  - BOB-114: absences are asserted after a positive signal.
  - No test was deleted.
- **Acceptance** (`packages/bob190-build-A-results.md`):
  - On mbp-1, 10 of 10 `pnpm -r test` runs were green, 1513 tests each, with a second `pnpm -r test` running
    beside them.
  - BOB-88's test passed alone with `-t`, and in 20 of 20 full dashboard runs.
- **I read the diff.** It is sound and inside the design. One point for the review: the ReDoS "linear" tests
  in protocol and exit now catch a backtracking pattern only through the test timeout (design §7: no ms
  limit asserted).
- **Peach** checked 12 criteria on the six tasks, and all six are In Review. One review covers builds A and B.
- **Closing CI:** the land of this close.

## Left open
- **The ubu1 run in §9 can't happen now.** There is no bobnet role on ubu1, and poe can't spawn one there
  before BOB-158 (poe, m_b93c13c8). BOB-190's criterion for it stays open. It is checked in build B's
  acceptance, by the first land placed on ubu1, which runs the same install, typecheck and test.

## Captured (backlog, for Peach)
- BOB-296: close_session's `tasks_moved` lists other features' tasks with a stale status.
- BOB-297: other fixed ticks before absences in the supervisor tests.
- BOB-298: midnight and clock flakes in `test-ui/project.test.ts` and `usage-sessions.test.ts`.

## Casper
- **Q-29 is answered: a** (2026-11-29 21:42). ADR 0020 is accepted with both readings as written.
- Peach set BOB-289..294 Ready. BOB-295 (B7) stays Draft until Daisy's line.
- **poe starts build B next.**
