# BOB-188 build A review (Toad)

Toad, 2026-11-29, session `BOB-188 review A` (R4). The range is v2 `50ed9a8..d420ae5` (Luigi; BOB-264..270,
`packages/supervisor` only). I checked it against `architecture/bob188/design-A.md`, the criteria of
BOB-264..270 and BOB-188 (board, 2026-11-29), Luigi's handoff (`w_47d9208b.md`) and Mario's close
(`lead/bob188/build-A-close.md`). Line numbers are at d420ae5.

Scope, as Casper set it on 2026-11-29: a finding is major only if it breaks an accepted criterion of
BOB-264..270 or BOB-188. Everything else is minor and goes to the backlog.

**Two majors, no blockers, four minors.** Both majors are paths where the episode goes to Waits and the
build still resumes work, or still keeps quiet. I reproduced both with a scratch test against the landed
code (not committed; the scenarios are under each finding). Both fixes are small and touch only the supervisor.

What I ran: the scratch scenarios with `npx vitest run` in `packages/supervisor`. The land had already run
`pnpm -r typecheck` and `pnpm -r test` green on the range.

## What holds

These all match the design:

- **Detection** (`limits.ts`): the type decides, never the text. A `rate_limit_event` counts only when it is
  `rejected`. A bare synthetic answer takes the event's reset. A subagent's hit holds the laptop but doesn't
  end the run. `isModelOk` excludes `<synthetic>`, errors and subagents.
- **The limit end** (`worker.ts`): a main-thread hit, then an `is_error` result, gives `failed` with
  `outcome.limit`. It is checked before the background-tasks branch. Hits are cleared at each result.
  `onLimit` fires once per type and reset, and `onModelOk` once per message id.
- **The episode machine**: pure, and §6's transitions are each tested.
- **The store**: tables, the `limit_root` ALTER, and the restart in `start()`. The episode is read after
  the orphan pass and armed before `schedule()`.
- **The hold**:
  - `schedule()` starts nothing while it holds.
  - `admit` refuses a spawn in Waits.
  - `spawnNow` and consults are refused in any hold, with the end time.
  - A lead's message is stored, not injected, and the lead is parked.
- **The wake**:
  - It goes leads first, 5 s apart, on the injected `sleep`.
  - A live lead gets one inject with its waiting messages by ref. A lead with no run is respawned on its session.
  - Workers are respawned on their session with everything `carried()` keeps, a place ahead of the queue,
    and `limit_root` for the chain.
  - The skip rules are as designed. The wake stops if the episode holds again or is cleared.
- **Telling**: each poe line goes once. The ask goes through the board outbox. Today's broker answers
  `bad_frame`, and then poe gets the ask once.
- **`usage_hold`**: view and clear, `status.json`, and AC6 (no model call on the path).

Luigi's ten decisions are all accepted:

- The extra `first_resets_at` and `waits_why` columns.
- `supervisor_ask` goes unchecked in the outbox until build B. BOB-274 should put it back under
  `BoardOp.safeParse` once the protocol has the op.
- Only poe may clear. Locally, this is the orchestrator's tool.
- The wake-line tasks.
- The `reset` audit row.
- The settle-then-tell wait.
- `whenOf`.
- An unknown limit with no reset holds until it is cleared.
- Decisions 5 and 10 are ruled on below.

## Majors

### M1. A respawn still queued when the episode goes to Waits starts by itself at the reset

**This breaks BOB-188 AC2** ("nothing retries: no resume") **and AC4** ("a third hit goes to Casper's Waits
once and nothing more retries").

**How it happens:**

- At a wake, `respawnWorker` (`supervisor.ts:3418`) calls `spawn()`. Respawns beyond the laptop's
  `concurrency` stay `queued`, with `limit_root` set (`:2616-2619`). Their units are settled `resumed`
  at once (`wake`, `:3332`).
- If a run then meets a weekly limit, or the 5-hour limit after the second resume, the episode goes to
  `waits`. Nothing touches those queued rows.
- `limitTick`'s `lifted` branch (`:3316`) and `usage_hold clear` both call `schedule()`, and the rows
  start. For a weekly limit that is a week later.
- `usage_hold` shows those units as `resumed`, though nothing of theirs has run.

**Reproduced** (scratch, on the suite's `setup()`):

1. Luigi and Toad are parked. `concurrency` is set to 1 before the wake.
2. At the wake, Luigi's respawn runs and Toad's is queued (`limit_root` = Toad's first run).
3. Luigi's respawn meets `seven-day`, and the episode goes to `waits`.
4. `clock = WEEKLY_RESET + 1s; limitTick()`: Toad's respawn is `running`.

The exhausted variant behaves the same. After the second wake, with Toad's respawn queued, the third
5-hour hit sends the episode to Waits. At its reset Toad starts a third time.

**Fix.** It goes in `onLimitHit` on `change === "waits"`, or in `toWaits` before the ask:

- Take every queued row whose `limit_root` belongs to one of this episode's units out of the queue.
  Stop it with the reason `usage limit went to Casper's Waits`.
- Put its unit back to `parked`, so `usage_hold` shows what is really waiting.

**Test:** the two scenarios above. Nothing starts at the lift, and both units read `parked`.

### M2. A weekly limit after an exhausted 5-hour limit in the same episode never reaches Waits or poe

This is the second question in the close. **It breaks BOB-188 AC2** ("a weekly, monthly or unknown limit
goes to Casper's Waits once, **with when it resets**") **and AC5** (poe is told the not-resumable case).

**How it happens:**

- In `waits`, `onHit` (`limits.ts:138-143`) only moves `resets_at` and `kind` later and returns `none`.
- `toWaits` returns early once `waits_key` is set (`supervisor.ts:3240`).

**Reproduced:**

- The 5-hour limit is exhausted. The ask is `usage-limit-exhausted:mbp-1:…` and its text says
  "resets Sun 29 Nov, 07:00".
- Then a still-running worker meets `seven_day`.
- The hold becomes `weekly` until Sat 5 Dec. No second ask is made, and poe gets no not-resumable line.
- Casper's only row says the hold ends in hours, while the laptop refuses spawns for a week.

This is my design's gap, not Luigi's. Design A §7 said "the episode asks at most once", and BOB-269 AC2
copies "once per episode". Casper's Q-25 rule is once **per limit**.

**Fix (supervisor only; it doesn't need build B's broker op):**

- Ask once per key, not once per episode. In `waits`, a non-resumable hit whose key
  `usage-limit:<kind>:<resets_at>` isn't the one already asked returns `change: "waits"`, with
  `waits_why: "not_resumable"`.
- `toWaits` then asks for it and sends poe the not-resumable line. It skips only when the key equals
  `waits_key`.
- `waits_key` and `waits_ref` keep the latest ask. The earlier ask stays in the `limit:waits` audit row.
- A 5-hour hit in `waits` still only extends the hold.
- Keyed asks stay idempotent across replays and laptops: each limit gets one row.

**Test:** exhausted, then `seven-day`. That gives two asks with two keys, and poe's not-resumable line
naming Sat 5 Dec.

Design A §7 now says "once per limit" (amended with this review). **For Peach:** BOB-269 AC2's "once per
episode" should read "once per limit (its key)".

### Where they go, and the rc

- Each major is a task of BOB-188, for Peach to create.
- Both are in the supervisor's Waits path, the same code BOB-274 changes (`toWaits`, the outbox ask).
- **Build them first in build B's session**, ahead of BOB-271..275. They don't wait on the broker op.
  Mario may instead run them as a short fix session before build B, if he wants build A out sooner.
- Either way, a narrow re-review of the two fixes comes before the rc.

## The two questions in the close

**1. A `not_resumed` event for skipped v: 2 units: not needed, not in build B.**

- What the v: 2 spawner sees at the exit is the run's state and error: `failed`,
  `usage limit: five_hour, resets <ISO>` (`exitEvent`, `:3728`). It was never told the run would resume.
  The "resumed then (attempt 1 of 2)" wording is only in the local exit notice (`parkOnExit`).
- A skip therefore leaves the spawner's view true. The `resumed` event is the only thing that changes
  that view, and it is sent (BOB-268 AC3).
- For a v: 2 worker, the skip causes are mostly the spawner's own acts: its stop, its reset, its answer
  resuming the session. The one that isn't, its role leaving the target laptop's config, is named in
  that laptop's poe line.
- So BOB-188 AC3's "its spawner is told" is met by the exit event (Luigi's decision 5 stands).
- Build B is ADR 0019's scope. A new v: 2 event would be an additive change to ADR 0007's events, with
  a decision of its own.
- It is captured as minor m1, to revisit only if the field shows a spawning lead waiting on a resume
  that won't come.

**2. A weekly limit after an exhausted 5-hour limit: not acceptable as is.** It breaks BOB-188 AC2 and
AC5. That is M2 above, with its fix. It is a task now, built in build B's session.

## Minors (backlog)

- **m1. No `not_resumed` v: 2 event** (question 1). No action unless the field shows a need. Captured as BOB-277.
- **m2. A lead's messages held during a hold that ends without a wake stay in its inbox.**
  - This happens at a Waits lift, or at `usage_hold clear` in either state.
  - `onPush` (`:1412`) stored them, and nothing hands them over. The next message injects only itself
    (`:1422`). The held ones reach the lead at its next spawn.
  - No criterion covers delivery after a Waits hold ("nothing retries"). A fix: at the lift or clear,
    give a live lead with waiting messages one inject that carries them, as `wakeLead` does without the
    reset line. Captured as BOB-278.
- **m3. Spawns queued during a 5-hour hold that becomes a Waits hold start by themselves at the reset.**
  - `admit` refuses spawns only once the episode is in Waits. Design §3 meant that nothing queued starts
    by itself after a weekly limit.
  - AC2 only requires new spawns to be refused until the reset, so this is minor. It can ride on M1's
    fix: take every queued row out at the transition, telling each spawner. Captured as BOB-279.
- **m4. The design didn't list Luigi's columns.** That is `first_resets_at` and `waits_why`. Design A §2
  is amended here. No action.

## rc: no-go

There are two majors (M1, M2). The rc comes after their fixes have landed and been re-reviewed.
