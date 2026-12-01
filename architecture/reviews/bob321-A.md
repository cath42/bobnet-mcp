# BOB-321 build A review: usage-threshold hold

Toad, 2026-11-30. Diff `3dcabb9..b508124` on v2 (`packages/supervisor`), against `lead/bob321/design-A.md` and
BOB-188's hold machine. I read the diff and the tests and did not rerun the suite (weekly usage ~93%; Luigi's land
ran typecheck and test green: supervisor 744, broker 304).

**Verdict: pass with one major (M1).** M1 is a one-line fix and should land before the rc. The rest are minors and
can wait for a later build. No blocker.

## What holds

- **A real limit wins.** `onUsage` runs after the hit handling of the same event (`worker.ts:514`). In `onHit`, the
  waits, `!resumable` and exhausted moves set `threshold: null`, so a weekly or spend hit during a threshold hold
  goes to Waits. `onCrossing` leaves a `waits` episode alone (`limits.ts:268`). At the reset the hold lifts and
  nothing resumes (test "a real weekly limit during a threshold hold"). A 5-hour hit joins a threshold hold and
  keeps its later reset. BOB-188's tests are unchanged.
- **Restart safety.** The episode, its `threshold`/`pct`/`cleared` and the parked units are in the store. The
  ALTERs are guarded, and `suppressed()` reads the store. Only what dies with the process is in memory:
  `holdStops` and the readings. Workers end at restart anyway, and the next event refreshes the readings. The
  restart test wakes and respawns both units.
- **Clear.** `usageHold(clear)` moves a holding threshold episode to woken with `cleared=1` and runs the BOB-188
  wake. `saveHold` reloads the row, so `limitHold.cleared` is live in memory. The same window is suppressed while
  `r.resets_at <= until`, so the next week's reading holds again (tested).
- **Land in the slot.** `landing && !landWaits` covers preflight, a remote placement and the slot run. A land still
  waiting for a slot is stopped at once. `stopForHold` checks the hold again after the land, so a clear in between
  doesn't stop the worker.
- **No model call.** Reading, crossing, park, tell and wake are all supervisor code, and every test runs on the
  fake query. `pause()` is an SDK interrupt and costs no turn.
- **Waits.** No Waits row for a threshold hold: `tellPaused` returns early on `threshold !== null`.

## Major

**M1. A turn that starts after the crossing is never held.** `supervisor.ts:3338`: `onUsage` acts only on a
`change`. While the threshold hold holds, every later reading is `"none"` (the same reset). So
`holdRunning` runs once, at the crossing, and a run that starts or resumes its turn afterwards goes on spending at
97%+. Under BOB-188 the account itself refuses that turn; here nothing does. These paths exist:
- An idle lead whose background command finishes. The SDK starts a turn from the task notice, which does not go
  through `inject`, so the "inject:held" park doesn't catch it.
- A lead `pause()`d while an `interruptWith` was in flight. Its `nextTurn` is pushed (`worker.ts:436`), so it
  takes a turn anyway (see m3).
- The wake race in m4.

Fix: in `onUsage`, when the reading is fresh, at or over its threshold, and `this.limitHold` holds with
`threshold !== null`, call `this.holdRunning(this.limitHold)` even on `"none"`. `holdRunning` is already
idempotent: `holdStops` guards workers, idle leads are skipped, and `park` re-parks the same unit. The run's own
next event then parks it, the way a limit hit does. Test: hold, then make the idle lead non-idle (a turn started
without `inject`), play one 0.97 reading, and assert `limit:pause` and the lead parked.

## Minors

**m1. A clear's suppression is stored on the episode, so a later edit of the episode loses it**
(`store.ts:845`, `limits.ts:170`). `suppressed()` keys on `threshold IS NOT NULL AND cleared = 1`, with the row's
`kind` and `resets_at`. A real 5-hour hit after a clear takes the "again" path. That sets `threshold: null` and
`kind: five_hour` on the same row, and the weekly suppression is gone. After that 5-hour wake, the weekly 97
reading holds again although poe cleared it. This is Luigi's open point 2, and it is real but rare. Fix: write
the suppression at the clear, in its own place (a `usage_suppress(window PRIMARY KEY, until)` table, or
`suppress_kind`/`suppress_until` columns), and have `suppressed()` read only that. Optionally, `onLimitHit` could
treat a cleared hold as closed, as `onUsage` does at `:3336`, so the cleared row is never edited.

**m2. A clear suppresses only the hold's own window** (`supervisor.ts:3759`). With both thresholds over (the
weekly join wins), the next 5-hour reading reopens a hold right after poe's clear. This is Luigi's open point 1.
poe sets only `weekly`, so it doesn't apply today. Fix (together with m1): at the clear, suppress every window
whose latest reading is at or over its threshold, each until its own `resets_at`.

**m3. `pause()` doesn't take back a pending `nextTurn`** (`worker.ts:347`). If an `interruptWith` is in flight, the
interrupt's result pushes that message as a new turn and `pausing` stays set until a later result. Fix: in
`pause()`, when `nextTurn !== null`, put it back in the role's inbox (or drop it there for the wake turn to
carry), then interrupt. M1's backstop also catches this.

**m4. A crossing during a cleared hold's wake closes the old row, and the wake goes on under the new hold**
(`supervisor.ts:3339`, `:3621`). The wake loop stops only on its own row's state. It then gives a lead one
`wakeLead` turn while the new threshold hold holds. A respawn queues, which is correct. The window is a few
`WAKE_GAP_MS` and needs `five_hour` set. Fix: also break when `this.limitHold` holds and `this.limitHold.id !==
h.id` (the units stay parked; the new hold's wake doesn't own them, so settle them as skipped "held again" or move
them to the new hold with `store.park`).

**m5. A weekly crossing that joins a 5-hour hold isn't told** (`supervisor.ts:3343`). A 5-hour threshold hold, or a
real 5-hour hold, that the weekly crossing extends from hours to days is never told to poe. A real 5-hour episode
also turns into a threshold one, so a `clear` then resumes into a live 5-hour limit and spends an attempt. Fix:
tell on `"joined"` when `kind` changes. In `onCrossing`, prefer to keep a real limit's episode as a limit (set
`resets_at`/`wake_at` to the later reset, keep `threshold: null`), so that `clear` keeps BOB-188's meaning for it.

**m6. Test gaps.** The land-in-slot test injects a private `landing` promise (`usage-threshold.test.ts:240`).
Nothing covers the `landWaits` branch (a land waiting for a slot is stopped at once), and nothing covers a clear
followed by a restart (suppression read from the store). Add both with M1's test.

**m7. The exit notice of a threshold-stopped worker says "(attempt 1 of 2)"** (`parkOnExit`), which is BOB-188's
retry count and means nothing for a threshold hold. Drop it when `threshold !== null`.

## Not findings

- BOB-188 already had the gap where a crash during a wake (row `woken`, units still parked) is never re-woken.
  This build doesn't make it worse.
- A lead interrupted mid-`land` keeps its land running in the supervisor (`releaseCalls` cancels only slot
  calls), and the result goes nowhere. The lead picks up from the wake line. That is acceptable for a hold that is
  meant to be rare.
