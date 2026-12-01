# BOB-321 design A: hold at a usage percentage Casper sets

Mario, 2026-11-30. Casper (via poe): "when we hit 97% i'd like you to pause … i don't track it that hard, let's
do the bobnet feature please". Goal: the supervisor holds at a set percentage of a usage window (first: 97% of
weekly) the way the BOB-188 hold does at 100%: park running work, refuse spawns, resume after the reset.
Automatic, no tokens spent deciding. Lean: the weekly window was at **93%** at 00:01Z on 2026-12-01.

## 1. The read path (tested on real logs)

The supervisor already sees the number. Every `rate_limit_event` in the SDK stream, of **any** status, carries
both windows' utilisation. BOB-188 reads only `status: "rejected"` and ignores the rest (design A §1). This is a real
one from today:

```jsonc
{"type":"rate_limit_event","rate_limit_info":{"status":"allowed_warning","rateLimitType":"seven_day",…,
  "unifiedWindows":{"five_hour":{"utilization":0.08,"resetsAt":1795…,"status":"allowed"},
                    "seven_day":{"utilization":0.93,"resetsAt":1795…,"status":"allowed_warning"}}}}
```

What I checked, over every log under `~/.local/state/bobnet/logs/*` (bobnet, helix, vitals; 2026-11-17 to
2026-12-01):

- **7,551 events, every one with `unifiedWindows.five_hour` and `.seven_day`**, each with `utilization` (0..1, two
  decimals; 1.01 seen on a hit) and `resetsAt` (epoch seconds). Statuses: allowed 5,634, allowed_warning 1,899,
  rejected 18. No other window keys (no `seven_day_opus`/`_sonnet` on this account).
- **It tracks the account, not the session.** Weekly per-day max: 0.39, 0.43, …, 0.92 (11-23), 0.97 (11-24, 11-25),
  1.0 (11-26, the weekly hit), then reset 0.40 (11-27) … 0.93 (11-30). Workers of different projects agree at the
  same moment. So 97 is reachable and readable with a 1-point step.
- **How often.** Not once per API call: about one per few dozen assistant messages, and it comes mid-turn (this
  run had 2 events and no result yet). Across the laptop on 11-30: 683 events, median gap 15 s, p90 3.5 min while
  work runs.

**Untested / known gaps:**
- The CLI's exact rule for when it emits the event (it seems to be on a change or a timer). The build treats
  every event as a reading and never assumes a rate.
- **No agent running, no reading.** An idle laptop knows nothing new; its first spawn runs until its first event
  (mid-turn) and is then parked. Overshoot is at most that much, per laptop. ubu1 reads on its own the same way.
- Casper's interactive sessions count toward utilisation (it is account-wide), but the supervisor only learns of it
  at its own agents' next event.
- Accounts with per-model weekly windows: not on this account; such keys are ignored.
- No other read path (the OAuth usage endpoint behind `/usage`) is used: it needs credentials, and the stream
  already has the number.

**No ADR.** The read is the same SDK stream and the same field BOB-188 parses; the store and the protocol don't
change beyond the supervisor's own hold kind. Toad reviews the build.

## 2. Behaviour

- **Config** (supervisor.yaml, poe's file): `usage_hold_at: { weekly: 97, five_hour: <n> }`, whole percent 1..100,
  each optional; absent = off (today's behaviour). A bad value refuses the config like any other.
- **Reading.** Every `rate_limit_event` updates the laptop's latest reading per window (utilisation, resetsAt, at).
  A reading whose `resetsAt` has passed is stale and ignored. `status.json` (`usage_hold` view) shows the latest
  reading and the thresholds.
- **Crossing.** A reading at or above a window's threshold opens a hold, the BOB-188 episode with a new kind
  (`threshold`, its window named), resumable at that window's `resetsAt` plus the usual margin, **including
  weekly** (a real weekly hit still goes to Waits, unchanged). While it holds:
  - spawns queue, as in BOB-188;
  - running workers are stopped and parked (respawned from session and handoff at the wake, as a limit-ended worker
    is);
  - a lead's running turn is interrupted and the lead parked, alive and idle (BOB-188 §4).
  - A worker's in-flight land is not cut: a run in the land slot finishes its land, then parks.
- **Told.** poe, once: `Usage at 97% of weekly (hold at 97); paused until <reset>. Parked: …`; and the resumed line
  as BOB-188 says it. No Waits row: it resumes by itself.
- **Resume** at reset + margin through the BOB-188 wake path (leads one turn, workers respawned, at most twice).
- **Clear.** poe's `usage_hold clear` on a threshold hold resumes now and stops that window's threshold from firing
  again until that window resets (otherwise the next reading reopens it).
- **A real limit** during a threshold hold is BOB-188's as today: weekly or spend goes to Waits, and that wins.
- No model call anywhere in this path.

## 3. For Peach: criteria and not in scope

Make BOB-321 a feature, at the top (Casper asked for it directly), in the open release.

**Criteria:**
1. With `usage_hold_at.weekly: 97`, a reading of 0.97 on the weekly window holds the laptop: spawns queue, running
   workers stop and park, a running lead turn is interrupted and parked. Below it, nothing changes. Evidence:
   supervisor test with fixture events cut from real logs and a faked clock.
2. The hold lifts by itself at that window's reset (plus about a minute) and everything parked resumes as in
   BOB-188, weekly included. Evidence: supervisor test, also across a supervisor restart.
3. Same for `five_hour` when it is set; each window holds on its own threshold; neither set = today's behaviour.
   Evidence: supervisor test; the config test refuses a bad value.
4. poe is told once when it holds (window, percent, until when, what is parked) and once when it resumes, and can
   clear it (`usage_hold clear`), which doesn't refire before that window's reset. `status.json` shows the latest
   reading and the thresholds. Evidence: supervisor test of the lines, the clear and the view.
5. A real limit hit keeps BOB-188's behaviour (weekly and spend to Waits, no resume), with or without a threshold
   hold open. Evidence: the BOB-188 tests pass unchanged, plus one with both.
6. No tokens are spent deciding: reading, hold and wake are supervisor code. Evidence: code review; tests run with
   no model.

**Not in scope:** a dashboard line or a UI to set the threshold (poe edits supervisor.yaml; BOB-158's config op
later); one hold shared across laptops (each laptop reads and holds on its own); slowing low-priority work before the
threshold (BOB-188 proposal 5); per-model weekly windows; any other usage API; a Waits row for a threshold hold;
Casper's interactive sessions (not held; they only count toward the number).

## 4. Tasks: one build, 5 tasks (small: the build follows at once)

All in `packages/supervisor`, one builder (Luigi), opus/medium (the hold machine is subtle; the window is short).

- **T1** Config `usage_hold_at` (weekly, five_hour; whole percent 1..100; optional), parse + refuse a bad value,
  documented with the other supervisor.yaml keys. (AC3)
- **T2** Read every `rate_limit_event`'s `unifiedWindows` into the latest reading per window (limits.ts, pure,
  stale-by-`resetsAt`); fixtures cut from real logs (allowed, allowed_warning at 0.93/0.97, rejected); `status.json`
  view. (AC1, AC4)
- **T3** Crossing opens a `threshold` episode (window named, resumable at its reset): spawns queue, running workers
  stopped and parked, a lead's turn interrupted and parked, a run in the land slot parks after its land; poe's
  paused line. (AC1, AC4, AC6)
- **T4** Wake at reset + margin through the BOB-188 path, weekly included, restart-safe; poe's resumed line; real
  hits unchanged and winning over a threshold hold. (AC2, AC5)
- **T5** `usage_hold clear` on a threshold hold: resume now, suppress that window until its reset; the view shows
  it. (AC4)

Then Toad reviews (opus/medium), an rc, and poe sets `usage_hold_at: { weekly: 97 }` on both laptops at the roll.

**Usage note for poe:** the weekly window is at 93%, and this build spends some of it before it can hold. If it
reaches 97 before the rc is live, nothing holds automatically yet.
The weekly window resets 2026-12-03 04:00Z (latest reading 0.93 at 2026-12-01 00:01Z).
