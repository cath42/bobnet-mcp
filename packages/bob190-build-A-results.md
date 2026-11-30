# BOB-190 build A: the acceptance runs (Luigi, 2026-11-29)

The build's acceptance (architecture/bob190/design-A.md §9), run on mbp-1 on luigi/work at 79ed82e
(the six tasks rebased onto v2 611d40c), before the land. Logs were in /tmp/bob190A.

## The load run: 10 runs of `pnpm -r test`, a second `pnpm -r test` beside them

A loop ran `pnpm -r test` over and over beside the 10 runs, and stopped when the 10th ended.

| Run | Exit | Wall clock | Tests |
|---|---|---|---|
| 1 | 0 | 361 s | 1513 passed |
| 2 | 0 | 309 s | 1513 passed |
| 3 | 0 | 260 s | 1513 passed |
| 4 | 0 | 262 s | 1513 passed |
| 5 | 0 | 254 s | 1513 passed |
| 6 | 0 | 258 s | 1513 passed |
| 7 | 0 | 260 s | 1513 passed |
| 8 | 0 | 261 s | 1513 passed |
| 9 | 0 | 263 s | 1513 passed |
| 10 | 0 | 263 s | 1513 passed |

Each run: protocol 191, client 40, supervisor 686, broker 293, broker UI 303. That's 10 of 10 green,
with no failure and no retry. The 10 load runs beside them were also green, 1513 passed each.
BOB-124's board.test cases and BOB-112's "cuts a list at 100" ran in every one of the 20.

## BOB-88: "shows a CI run an agent waits on … (#6)"

- Alone, with `-t "shows a CI run an agent waits on"`: 1 passed, 159 skipped.
- 20 full dashboard runs (`vitest run --config vitest.ui.config.ts`, every test-ui file, 303 tests,
  run one after another with no load beside them): 19 green. Run 20 exited 1 with 3 failed and 300
  passed. dashboard.test.ts, BOB-88's file, passed in all 20, so BOB-88 holds at 20 of 20.
  Run 20 started at 00:00:30 on 2026-11-30 and ran across local midnight. Its 3 failures are
  day-boundary flakes in two other files, which this build doesn't touch. Verbatim:

  ```
  FAIL  test-ui/project.test.ts > a project's page (BOB-182) > shows its release, who runs and ran, what waits, CI, usage and backlog health, from its reads (c1; AC6)
  -   "Usage 29.4M tokens, 14 days",
  +   "Usage 28.0M tokens, 14 days",
   ❯ test-ui/project.test.ts:90:32
  FAIL  test-ui/project.test.ts > a project's page (BOB-182) > the weigh switch is Usage's: it weighs the page's tokens, and set on one it shows on the other (c4)
  Expected: "Usage 58.8M Sonnet-equivalent tokens, 14 days"
  Received: "Usage 56.1M Sonnet-equivalent tokens, 14 days"
   ❯ test-ui/project.test.ts:168:30
  FAIL  test-ui/usage-sessions.test.ts > a session's panel: spend per agent (BOB-218) > a running session: its badge, so far, now, its laptop's live runs, and the note (AC4)
  Expected: "3.0M tokens so far, whole session · Mon 30 Nov: 3.0M of it"
  Received: "3.0M tokens so far, whole session · Mon 30 Nov: 99k of it"
   ❯ test-ui/usage-sessions.test.ts:439:45
  ```

  Captured as BOB-298: hold Date in those files, as BOB-160 did for dashboard.test.ts.

  The first land, at 00:05, failed on the same 3 tests, so they fail after midnight, not only
  across it. I ran the two files with TZ shifted. They fail at local 00:05 and 00:10, and at 00:27
  only usage-sessions:439 still fails. They pass at 01:27, 02:28, 03:20, 05:21, 06:22, 08:13, 10:14
  and 12:15. Under TZ=Etc/GMT+12 (local Sun 18:19), project.test.ts "the release block: each earlier
  one all done waits for his close … (c3)" failed alone, which is another clock dependence (for BOB-298;
  I can't edit that item). The land went again after 01:30 local.

## BOB-165: the grep

`grep -rn toBeLessThan packages/*/test*`, filtered for a measured duration (`fastest`, `ms)`,
`Date.now() -`, `performance`), finds one line, and that line is a timestamp, not a duration:

```
broker/test/board-status.test.ts:174:    expect(Date.parse(h.stuck.idle_sessions[0]!.since)).toBeLessThan(Date.now() - 2 * 3600_000);
```

Every limit that was removed is listed in the BOB-165 commit.

## Not run here

- The run slot: I couldn't take the land's slot, because no slot tool is open to a worker (only `land`
  and `rebase`). These runs went outside it, so another land in the slot could have added load
  during them.
- The run on ubu1 by poe@ubu1 is §9's next step, not mine.

## Captured, not built here

- BOB-297: the supervisor tests' other fixed waits (tick(30), tick(50) and others) before an absence.
- BOB-298: the midnight flakes above.
