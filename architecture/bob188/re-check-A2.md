# BOB-188 build A2 re-check (Toad)

Toad, 2026-11-29, in session `BOB-188 build A2` (a narrow re-check, not a review session). The range is v2
`e1276f3..3752885`: Luigi's `b28a5b5` (BOB-280, review A M1) and `3752885` (BOB-281, review A M2),
`packages/supervisor` only. I checked them against `review-A.md` §M1 and §M2, the criteria of BOB-280,
BOB-281 and BOB-188 (board, 2026-11-29; BOB-269 AC2 now reads "once per limit"), and Luigi's handoff
(`w_4e2db7fc.md`).

Scope: a finding is a major only if it breaks a criterion of BOB-280, BOB-281 or BOB-188.

**Both fixes pass. No majors. Two minors captured (BOB-283, BOB-284). rc.61: go.**

## M1 (BOB-280, b28a5b5): pass

- `onLimitHit` on `change === "waits"` calls `unqueueRespawns(h)` synchronously, before `toWaits`
  (`supervisor.ts:3132-3135`). The ask's "Stopped by it" and `usage_hold` therefore already show the units
  as parked.
- `unqueueRespawns` (`:3142`) keys the episode's units by their run's `limit_root`, or by the run's own id.
  That is the same root that `respawnWorker` writes into a respawn's `limit_root`, so a second respawn
  (exhausted variant) matches too.
- Each match is handled the same way:
  - It is stopped with "usage limit went to Casper's Waits" and audited.
  - Its unit is re-parked (`store.park` resets `state` and `resumed_as`).
  - Its v: 2 spawner gets an exit event, because it had been told the unit resumed as that id.
- Only queued rows of this episode's units are touched. BOB-279 (other spawns queued in a 5-hour hold) stays
  in the backlog, as review A left it.

**Re-run of my reproduction** (scratch test on the suite's `setup()`, not committed):

| Run | Scenario | Result at d420ae5 | Result at 3752885 |
|---|---|---|---|
| R1 | Review A steps 1-4: concurrency 1, wake, Luigi's respawn meets `seven-day`, then `WEEKLY_RESET + 1 s; limitTick()` | Toad's respawn `running` | `stopped` ("usage limit went to Casper's Waits"), still 3 sessions |
| R1b | The same, lifted by `usage_hold clear` instead of the reset (review A named both paths) | — | `stopped`, still 3 sessions |
| — | Exhausted variant | — | Luigi's `usage-limit.test.ts` › "stops it when the third 5-hour hit goes to Waits after the second wake" has my scenario; it fails before the fix (Luigi's handoff) and passes now |

- BOB-280 AC1 and AC2 are met by Luigi's two tests in "a wake's respawn still queued when the episode goes
  to Waits".
- BOB-188 AC2 ("nothing retries: no resume") and AC4 ("a third hit … nothing more retries") hold again.

## M2 (BOB-281, 3752885): pass

`onHit` in Waits (`limits.ts:141-149`) now works like this:

- A 5-hour hit only moves the reset later.
- A non-resumable hit returns `waits`, with `waits_why: "not_resumable"`, only when both of these hold:
  - its reset is the later one, so it now holds the laptop longest, and
  - its key `usage-limit:<kind>:<resets_at>` (`limitKey`) isn't the hold's `waits_key`.
- Any other hit leaves the hold exactly as it is. That is the rule from my consult c_bfdbe806: a limit
  resetting before the hold already asked makes no ask, because the longer limit's row covers it.

`toWaits` (`supervisor.ts:3259`) skips only when the key equals `waits_key`. Otherwise it:

- sets `waits_key` and clears `waits_ref`;
- sends poe the not-resumable line, with "hit … at <now>" for a later ask in the episode;
- makes the keyed ask.

`recordWaitsRef` records a ref only if its ask's key is still the hold's key, so a late answer to the
earlier ask can't overwrite the latest.

Two concurrent hits while `waits_key` is still null both reach `toWaits` after `settleHits`. The second
then sees its own key and makes no ask.

**Re-run of my reproduction** (exhausted, then a still-running worker meets `seven-day`):

- **Asks:** `usage-limit-exhausted:mbp-1:2026-11-29T03:00:00.000Z`, then
  `usage-limit:weekly:2026-12-05T15:00:00.000Z`. At d420ae5 there was only the first.
- **poe:** "Usage limit (weekly) hit on mbp-1 at Sun 29 Nov, 02:01 GMT-6, not resumable (resets Sat 5 Dec,
  09:00 GMT-6): nothing retries. Spawns are refused until then. Stopped by it: Luigi …, Toad …. Asking for
  it on Casper's Waits."
- **The hold:** `weekly` until 5 Dec, with `waits_key` set to the weekly key.

**Probes beyond the reproduction:**

- **P1:** a weekly ask, then a 5-hour hit resetting after it. The hold extends to 16:00 and is still
  `weekly`, with no ask. Then a `spend` limit to 1 Jan: its own ask, and the hold becomes `spend`. Correct.
- **P2:** a weekly ask, then an `unknown` limit with `resetsAt: null`. This makes no ask, and the hold stays
  weekly. See minor n1.

BOB-281 AC1 and AC2 are met:

- AC1: Luigi's "asks again for a weekly limit after an exhausted 5-hour one…", plus the `limits.test.ts`
  case.
- AC2: Luigi's restart test. As his handoff says, that test guards against a regression; it passed before
  the fix too.

BOB-188 AC2 and AC5 hold for the review A case, and BOB-269 AC2 ("once per limit") is met.

## BOB-188's criteria

None is broken by the range:

- The land ran `pnpm -r typecheck` and `pnpm -r test` green (supervisor 683 tests, broker 302). That
  includes the AC1, AC3 and AC4 tests of build A.
- Both changes touch only the Waits path. No 5-hour hold or wake path changed: `onHit`'s non-Waits
  branches are unchanged.
- AC6 holds: no model call was added.

## Minors (backlog)

- **n1. BOB-283: an unknown limit with no reset time, met while a Waits hold is up, gets no ask until the
  hold lifts.**
  - Why: `later(x, null)` keeps `x`, so the "holds longest" test fails for a null reset.
  - What happens: the hold lifts at the earlier limit's reset. The unknown limit reaches Waits only when a
    run meets it again after the lift.
  - Why minor: it needs two different non-resumable limits at once, and the second must have no reset.
    Nothing runs during the hold, and the limit still gets its own ask at its next hit.
- **n2. BOB-284: the episode's earlier Waits ask stays open after a later limit's ask supersedes it.** The
  hold keeps only the latest ref, so the exhausted row ("resets in hours") stays next to the weekly one.
  Each row is true of its own limit, so no criterion breaks. The withdrawal fits build B's
  `supervisor_ask`.
- Luigi captured **BOB-282** himself (a Waits hold not yet asked before a restart is never asked). I agree
  it is minor: the window is `settleHits`' few seconds.

## rc.61: go

Both majors are fixed, and both reproductions now pass. No criterion of BOB-280, BOB-281 or BOB-188 is
broken. For Peach, the evidence for BOB-280 and BOB-281 is the tests named in Luigi's handoff.
