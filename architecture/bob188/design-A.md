# BOB-188 design A: resume work by itself after a 5-hour usage limit resets

Toad, 2026-11-29, session `BOB-188 design A` (R4). Line numbers are at 3269f6d. The one cross-part
decision, how the supervisor puts something on Casper's Waits by itself, is ADR 0019, **Proposed**
(`library/decisions/0019-supervisor-raises-caspers-waits.md`; see "For Casper").

Casper's rulings, designed to as given (Q-25, 2026-11-29; `lead/R4-walkthrough-close.md:10`):

1. Resume only after a **5-hour** limit resets. A weekly or monthly limit goes to his Waits **once**,
   and nothing retries.
2. Resume **everything** that was interrupted: leads get one turn, ended workers are respawned from
   their handoff, or their spawner is told.
3. **At most twice** per limit. After that it goes to his Waits.
4. The supervisor does it: deterministic, and no tokens are spent deciding.

## 0. What happens today

- **49 rejections in the logs** (`~/.local/state/bobnet/logs`, mbp-1): 39 `five_hour` and 10 `seven_day`,
  across 19 worker logs, on 2026-11-16, 20, 21 and 26. 8 of those 19 workers ended after 1 or 2 turns.
  They were spawned while the limit was already hit, so each spawn was wasted.
- **A limit-ended worker counts as `done`.** The CLI ends the turn with `subtype: "success"` and
  `is_error: true` (§1), and `WorkerRun` maps any `success` to `{ state: "done" }`
  (`packages/supervisor/src/worker.ts:417-420`). Its spawner reads "done" and the limit text.
- **A lead goes idle** (`worker.ts:399-402`). It stays idle until a message arrives. A message that
  arrives during the limit starts a turn that fails at once.
- **The queue keeps launching.** `schedule()` (`supervisor.ts:2542`) starts queued work, and each
  launch fails on its first call.

## 1. Detection: the SDK stream, as it really comes

SDK 0.3.312. Every message passes through `WorkerRun.consume` (`worker.ts:378-426`), and that is
where this is read. A real sequence from `logs/bobnet/w_b51793dd.jsonl:258-260`, shortened:

```jsonc
// 1. The event (typed: SDKRateLimitEvent, sdk.d.ts:5908-5933). resetsAt is epoch SECONDS.
{"type":"rate_limit_event","rate_limit_info":{"status":"rejected","resetsAt":1794819600,
  "rateLimitType":"five_hour","overageStatus":"rejected","overageDisabledReason":"org_level_disabled_until",
  "isUsingOverage":false,"unifiedWindows":{"five_hour":{"utilization":1.01,"resetsAt":1794819600,"status":"rejected"},
  "seven_day":{"utilization":0.08,"resetsAt":1795060800,"status":"allowed"}}},"session_id":"…"}
// 2. A synthetic assistant message. `error` is typed (sdk.d.ts:3709, 3791); the api_* fields are not,
//    but every one of the 28 seen carries them.
{"type":"assistant","message":{"model":"<synthetic>","content":[{"type":"text","text":"You've hit your monthly
  spend limit · raise it at … · your 5-hour limit resets 3am (America/Chicago)"}],"usage":{…zeros…}},
  "parent_tool_use_id":null,"error":"rate_limit","is_api_error_message":true,"api_error_status":429,
  "api_error":"usage_limit_reached","api_error_params":{"rate_limit_info":{"status":"rejected",
  "resetsAt":1794819600,"rateLimitType":"five_hour",…}}}
// 3. The turn's result: success, but is_error.
{"type":"result","subtype":"success","is_error":true,"result":"You've hit your monthly spend limit · …","num_turns":2,…}
```

**The rule.** A *limit hit* is either of these:

- a `rate_limit_event` with `rate_limit_info.status === "rejected"`;
- an `assistant` message with `error === "rate_limit"`, read from its `api_error_params.rate_limit_info`
  when present.

The hit's **kind** comes from `rateLimitType` alone:

| `rateLimitType` | kind | resumable |
|---|---|---|
| `five_hour` | 5-hour | yes, at `resetsAt` |
| `seven_day`, `seven_day_opus`, `seven_day_sonnet`, `seven_day_overage_included` | weekly | no: Waits |
| `overage` | spend (monthly) | no: Waits |
| absent, or `resetsAt` absent | unknown | no: Waits |

- **Never read the text.** All 28 synthetic messages say "You've hit your **monthly spend limit**",
  22 of them on a `five_hour` rejection. Casper's account has overage turned off
  (`overageDisabledReason: org_level_disabled_until`), so the CLI words every limit as a spend
  limit. The text is shown to people and nothing else.
- **Ignored.** `status` `allowed` or `allowed_warning`, which carry utilisation only. Proposal item 5
  is optional and not in this design (see §10). Also ignored: `system/api_retry` with `error: "rate_limit"`
  (`sdk.d.ts:3680-3694`). That is the CLI's own retry of a transient 429; none is in the logs.
- **A subagent's hit** (`parent_tool_use_id` set; one is in the logs, a `general-purpose` review)
  counts toward the laptop's hold, because the limit is the account's. The run's own outcome is
  still decided by its main thread.
- **The outcome.** A turn whose result has `is_error: true`, after a main-thread limit hit in that
  turn, is a limit end. A worker ends with `{ state: "failed", error: "usage limit: five_hour,
  resets <ISO>" }` plus a `limit` field on `Outcome`, and it is **not parked** for its background
  tasks (`worker.ts:409-414`). Those tasks wake a turn that can only fail. A lead goes idle as
  today, and the supervisor parks it (§4).
- **One parser.** `limits.ts` exports `limitHit(msg): LimitHit | null` and `isModelOk(msg)`. A model
  answer is OK when it is a main-thread `assistant` with no `error` whose `model` is not
  `<synthetic>`. It reads the untyped fields defensively, and a later SDK that drops them falls
  back to the typed event.

## 2. State: the supervisor's SQLite, so it survives a restart

Two new tables in `store.ts`'s `SCHEMA` (`store.ts:85`) and one column. These are local to the
laptop, with no broker change.

```sql
CREATE TABLE IF NOT EXISTS usage_holds (          -- one row per limit episode on this laptop
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,          -- five_hour | weekly | spend | unknown
  limit_type TEXT,             -- rateLimitType as sent
  resets_at TEXT,              -- ISO, from resetsAt (null: unknown)
  wake_at TEXT,                -- resets_at + 60 s, five_hour only
  attempt INTEGER NOT NULL DEFAULT 0,  -- resumes made in this episode (max 2)
  state TEXT NOT NULL,         -- holding | woken | waits | closed
  hit_at TEXT NOT NULL, closed_at TEXT,
  told_paused INTEGER NOT NULL DEFAULT 0,
  waits_key TEXT, waits_ref TEXT,      -- ADR 0019's key, and the A-n it got
  first_resets_at TEXT, waits_why TEXT -- built (review A, m4): the exhausted key's reset; not_resumable | exhausted
);
CREATE TABLE IF NOT EXISTS limit_parked (         -- what the episode interrupted
  hold_id INTEGER NOT NULL, unit TEXT NOT NULL,   -- "lead:<project>/<role>" or "worker:<root id>"
  worker_id TEXT NOT NULL,     -- the run that hit it
  state TEXT NOT NULL,         -- parked | resumed | told | skipped
  resumed_as TEXT, note TEXT, at TEXT NOT NULL,
  PRIMARY KEY (hold_id, unit)
);
-- workers: ALTER TABLE ADD COLUMN limit_root TEXT  (a limit respawn points at the first run of its chain)
```

- **One open episode per laptop**, meaning a row not `closed`. The supervisor keeps it in memory as
  well, and every change is written through.
- **Restart.** `start()` reads the open episode, after the orphan pass (`supervisor.ts:675-687`) and
  before `schedule()` (`:770`):
  - `holding`: re-arm the wake timer. If `wake_at` has already passed, it wakes now.
  - `woken`: wait as before.
  - `waits`: hold until `resets_at`.
  An upgrade that waits for idle (ADR 0008 §4) goes ahead during a hold, since everything is idle,
  and the new process picks the episode up.
- **A lead's run dies in a restart.** The orphan pass marks it failed. Its `limit_parked` row
  remains, and the wake respawns it (§5).

## 3. The hold: no wasted spawns

A hit opens an episode, or joins the open one (§6), and sets the hold:

- **5-hour (`holding`).** `schedule()` launches nothing, leads included, until the wake. A spawn
  is accepted and queued. `queuedBecause` (`:959`) says
  `queued: usage limit (5-hour) until 03:00; it starts after the reset`.
- **Not resumable (`waits`).** A local spawn is **refused** with the reason until `resets_at`
  passes, so nothing queued starts by itself after a weekly limit (ruling 1). `admit` throws, as
  `refuseWhileRestarting` does (`:874`). poe or a lead spawns again when Casper has dealt with it.
- **Always refused during a hold, as they never queue:** a remote `spawnNow` (`:853`) and a
  consult (`:3086`). The refusal says when the hold ends, so the spawner on the other laptop
  knows.
- **A lead's inbound message** (`onPush`, `:1352`) is stored as today but **not injected**. It
  waits in the inbox and goes with the wake turn. `inboxUpdate` says
  `waits in my inbox until the usage limit resets at 03:00`.
- **Running workers are not stopped.** Each one meets the limit at its next model call and ends
  itself (§1). A long build in progress finishes first.
- **What still runs:** lands, runs, CI polling, library sync and board reports. None of them calls
  the model.

## 4. Parking what was interrupted

When a run's limit end is recorded, its unit is parked in the open episode:

- **A worker** (non-lead, not a consult), at `onExit` (`:3110`) with `outcome.limit`. The unit is
  `worker:<limit_root ?? id>`. Its exit notice to the orchestrator says
  `failed: usage limit (5-hour), resets 03:00; resumed then (attempt 1 of 2)`.
- **A lead**, at its main-thread limit hit. The unit is `lead:<project>/<role>`. Its run stays
  alive and idle.
- **A lead that was idle all through** (no hit, nothing waiting) is not parked and not woken, so it
  spends no tokens. A lead that **got a message during the hold** is parked when that message
  arrives. It was meant to take a turn and couldn't.
- **Never parked:**
  - a consult: its asker already got "ended without answering" (`:3140-3150`);
  - a run stopped, reset or ended any other way;
  - a v: 2 worker's copy on the spawner's side. The target laptop parks the worker; see §8.

## 5. The wake (5-hour)

At `wake_at` (`resets_at` + 60 s), on a `setTimeout` armed for it, with the 60 s stall tick
(`:745`) as a backstop, `limitTick(now)` runs once:

1. `attempt += 1`, `state = woken`.
2. Units go one at a time in the order they were parked, **leads first**, 5 s apart (on the
   supervisor's injected `sleep`, `:341`).
   - **A lead with its run alive and idle:** `inject` one turn, carrying the inbox messages that
     waited, by ref, as `buildPrompt` does with `waiting`:
     `"[BobNet] The 5-hour usage limit reset at 03:00. Continue from where you stopped."`
   - **A lead with no run** (the supervisor restarted): `spawn({ … as: "lead", resume_session:
     <its session_id> })`, the path `answer()` already takes for an orphaned request
     (`:1150-1163`). Its task is the old row's, with the same line in front.
   - **A worker:** `spawn()` with `resume_session: <its session_id>` and, from the old row, the
     same task, `tasks`, `carrySession`, `handoff` path, model and effort, `spawnedBy` and
     `remoteOf(w)`, as `reset()` carries them (`:988-996`). Also `limit_root`, and a priority one
     ahead of the project's, so it starts before spawns made during the hold (`store.queued()`
     orders by priority, then age, `store.ts:382`).
     - The respawn's first turn reads: `"The 5-hour usage limit stopped you at 01:12; it reset
       at 03:00. Continue your task from where you stopped. Your handoff: <path>."`
     - A worker with no `session_id` gets a fresh spawn of the same brief: its handoff path is in
       the brief, so the respawn starts from the handoff (ruling 2).
     - Spawning into the board session goes through `carrySession`, so there is no new join. The
       new run's `run_start` carries `resumed: true`.
3. **Skipped units:** the spawner is told and the unit is marked `skipped`. This is the "or their
   spawner told" of ruling 2. A unit is skipped when:
   - a later worker row already resumed its session (an answer did, `store.resumedAfter`,
     `store.ts:448`);
   - it was stopped or reset after the hit (an `audit` row);
   - its project or role is no longer in the config;
   - a lead role already has another run, because someone respawned it.
4. **The spawner** is the role behind `spawned_by` when that is a lead's worker id; a v: 2 spawner
   is told by event (§8); anyone else, through the orchestrator (`notify`, `:3316`).
5. The hold lifts and `schedule()` runs the queue.
6. **poe** gets one line:
   `Usage limit reset on mbp-1 (attempt 1 of 2): woke Mario; respawned Luigi w_a→w_b, Toad w_c→w_d;
   not resumed: Daisy w_e (stopped after the hit).`

**The episode closes** (`closed`) at the first `isModelOk` answer from any run on the laptop after
the wake. The account answers again, so this limit is over.

## 6. "At most twice per limit": the count

The count is the episode's `attempt`. One *limit* is the episode from its first hit until a model
answer gets through after a wake. Every unit is resumed together at each attempt, so no agent
resumes more than twice for one limit (Mario's wording, `product/R4-walkthrough.md:123`).

- **A hit while `holding`** (other runs meeting the same limit, or a spawn that slipped through)
  joins the episode. `resets_at` becomes the later of the two times. The count does not change.
- **A hit while `woken`** (the resume was refused again):
  - `attempt < 2`: back to `holding`, with the new `resets_at`. The new hit's runs are parked
    along with those still parked.
  - `attempt == 2`: the episode goes to **`waits`** (exhausted). Nothing more is resumed.
- **A 5-hour hit after `closed`** is a new limit, for example the next one at 08:00 after a night's
  work. It opens a new episode with `attempt = 0`. This is what Casper asked for: the work keeps
  going overnight.
- **A non-resumable hit** at any point turns the open episode to `waits`, or opens one in `waits`,
  so a weekly limit wins over a 5-hour one.

## 7. What reaches poe and Casper's Waits

| When | poe (`notifyTo(config.orchestrator)`, outbox-backed, `:3320`) | Casper's Waits |
|---|---|---|
| First hit of an episode (`told_paused`) | `Usage limit (5-hour) hit on mbp-1 at 01:12; paused until 03:01. Parked: Mario (lead), Luigi w_a. New spawns queue until then.` | — |
| Each wake | the "reset … woke … respawned …" line (§5) | — |
| Weekly, spend or unknown | `… not resumable (weekly limit, resets Sat 09:00): nothing retries. Spawns are refused until then. On Casper's Waits as A-n.` | **one action**, below |
| Exhausted (third hit) | `… hit again after 2 resumes: nothing more retries. On Casper's Waits as A-n.` | **one action** |

**The Waits row** goes through ADR 0019's `supervisor_ask`, a supervisor op, idempotent by key:

- **The action.** `kind: action`. `text` reads, e.g., `Weekly usage limit reached (resets Sat
  2026-12-05 09:00). Nothing resumes by itself.` `context` lists the laptop, the parked units with
  their handoff paths, and the hit time. `holds_sessions` lists the declared sessions of the parked units
  in the ask's project, deduped, up to 10, the protocol's maximum (review B, M1: the broker refuses the
  whole ask for another project's session).
- **The project.** `bobnet` if this supervisor serves it on the board service, else its first
  served project. Both laptops land on the same board.
- **The key:**
  - weekly, spend or unknown: `usage-limit:<kind>:<resets_at>`. A limit is the account's, so both
    laptops hitting the same weekly limit derive the same key and make **one** row.
  - exhausted: `usage-limit-exhausted:<laptop>:<episode first resets_at>`. Each laptop has its own
    stuck agents to list.
- **Sending.** The ask goes through the board outbox (`flushBoardReports`, `:3460`), which retries
  until the broker answers. The returned ref is stored in `waits_ref`. A replay, a restart, or the
  other laptop writes nothing new and gets the same ref back.
- **Once per limit** (amended by review A, M2). Each key is asked at most once (`waits_key` holds the
  latest). In `waits`, a non-resumable hit whose key isn't the one asked makes its own ask and poe's
  not-resumable line, e.g. a weekly limit after an exhausted 5-hour one. A 5-hour hit only extends the
  hold. Marking the action done changes nothing in the supervisor (ruling 1: nothing retries). The hold
  lifts at `resets_at`, or when poe clears it (§9).
- **Going to Waits stops queued respawns** (review A, M1). A wake's respawn still queued when the
  episode goes to `waits` is taken out of the queue, and its unit is parked again, so nothing resumes
  at the lift.
- **An old broker.** Before ADR 0019 is accepted and deployed, the broker refuses an op it doesn't
  know with `bad_frame` (review B, m2), which is final (`:148`). The supervisor then sends poe, once,
  `Please put this on Casper's Waits (board_ask): <text>`. poe spends a few tokens, and only on this
  rare path.

## 8. Both laptops

- **Each supervisor reads its own stream.** If the laptops share an account, the other one meets the
  limit at its next model call: one synthetic, zero-token answer per running agent. That isn't
  worth a cross-laptop message, so nothing new crosses between supervisors. If they log in to
  different accounts, they hold independently, and that is correct.
- **A v: 2 worker** (spawned from the other laptop) is parked and respawned by the laptop it runs
  on, which knows the reset time. Its spawner gets the usual `exit` (state `failed`, error
  "usage limit…"). At the wake it gets `{ event: "resumed", previous, … }`, already sent for an
  answered orphan (`:1170-1171`). The spawner's `onRemoteEvent` makes a copy for the new id
  (`:1557-1562`), so no protocol change is needed.
- **A remote spawn into a laptop on hold** is refused with the hold's end (§3).
- **The Waits row is one per weekly limit across the laptops** (the shared key, §7). The two
  laptops' poe lines each name their laptop.
- **The clocks.** Times are absolute (`resetsAt` is epoch seconds), so the laptops' time zones
  don't matter. Messages show local time with the zone, as the CLI does.

## 9. poe's view and override

- **`usage_hold`**, an orchestrator tool (`lead-tools.ts`). With no arguments it shows the open
  episode: kind, `resets_at`, attempt, state, the parked units with what became of them, and
  `waits_ref`. With `clear: true` it closes the episode and lifts the hold without resuming
  anything. That covers Casper raising his limit early, or a weekly hold he wants lifted.
- **`status.json`** (`writeStatus`, `:3817`) gains `usage_hold` with the same view. The broker's
  `LaptopSnapshot` is not changed: a dashboard line is Daisy's and Peach's, if they want one (§10).

## 10. Not in this design

- **Proposal item 5**, using utilisation to delay low-priority spawns. It is optional, and this
  design doesn't need it. Peach may capture it.
- **A dashboard "paused until" line.** It needs a `LaptopSnapshot` field and a UI. For Peach to
  order if wanted.
- **Sharing a hold across laptops** (§8).

## 11. Testing without a real limit

- **Fixtures from real logs.** `packages/supervisor/test/fixtures/usage-limit/*.jsonl` holds the
  sequences above, cut from `logs/bobnet/w_b51793dd.jsonl`, a `seven_day` one, and the subagent one.
  Only `type`, `rate_limit_info`, `error`, the `api_*` fields, `model`, `parent_tool_use_id`, the
  text and the result's `subtype`, `is_error` and `num_turns` are kept; no session content.
- **Unit tests** (`limits.test.ts`):
  - `limitHit` and `isModelOk` on every fixture, and on an `allowed_warning` event, an `api_retry`
    and a message without `api_error_params`;
  - the kind table;
  - the episode machine as pure transitions: `hit(kind, resetsAt, now)`, `tick(now)`, `ok(now)`,
    with the attempt count, the exhausted case and weekly winning.
- **Supervisor tests.** `FakeSession` (`test/fakes.ts:13`) plays the fixture messages. The
  Supervisor takes a `now: () => number` dependency (as cleanup's, `:572`), and tests call
  `limitTick()` directly with the injected `sleep`. The tests cover:
  - a worker's limit end is `failed` and parked, not `done`;
  - a spawn during the hold queues with the reason; a consult and a remote spawn are refused;
  - a message to a lead is held, then delivered with the wake turn, by ref;
  - at the tick, the lead gets exactly one turn, and the worker is respawned with `resume_session`
    and its handoff, ahead of the held queue;
  - a hit after the wake leads to attempt 2, and a third hit leads to `waits` with one
    `supervisor_ask` in the board outbox;
  - a weekly limit makes no respawn, refuses spawns, and makes one ask; a second laptop's ask with
    the same key gets the same ref (`FakeBroker`);
  - a **restart**: a new `Supervisor` on the same store re-arms and wakes, and respawns the lead
    whose run died;
  - `usage_hold clear` lifts the hold.
- **Broker tests** (build B): `supervisor_ask` twice with one key gives one row and the same ref;
  it is refused for a project the connection doesn't serve; it is refused from an agent connection.
- **No live trigger.** No env switch fakes a limit in a release. The first real night is the field
  test, and the poe lines are its record.

## 12. Build tasks

**Build A: supervisor only, no protocol change (Luigi), 7 tasks:**

1. **`limits.ts`: detection.** `limitHit`, `isModelOk` and the kind table (§1), with the log
   fixtures and unit tests.
2. **`WorkerRun`: limit ends.** A turn ending `is_error` after a main-thread hit ends `failed`
   with `outcome.limit`. It is not parked for background tasks. New `onLimit(hit)` and `onModelOk()`
   callbacks.
3. **Store.** `usage_holds` and `limit_parked`, `workers.limit_root`, and the episode machine as
   pure transitions with tests (§2, §6). The restart re-arms in `start()`.
4. **The hold** (§3): `schedule`, `queuedBecause`, refusals in `admit`, `spawnNow` and consult, and a
   lead's inbound messages held in the inbox.
5. **Parking and the wake** (§4, §5): park on exit or hit; `limitTick` with the timer and the stall
   tick backstop; inject or respawn the lead; respawn workers with `resume_session` and their
   handoff, ahead of the queue, 5 s apart; the skip rules and telling the spawner; the v: 2
   `resumed` event.
6. **Telling** (§7): poe's paused, reset, not-resumable and exhausted lines, each once; the Waits
   ask through the board outbox, with the poe fall-back while the broker refuses the op. Until
   build B, the fall-back is the path taken.
7. **`usage_hold`** for the orchestrator, view and clear, plus `status.json`; the supervisor tests of
   §11 end to end, the restart case included.

**Build B: the keyed Waits ask (ADR 0019), after Casper accepts it, 5 tasks:**

1. **Protocol.** `supervisor_ask` in `BoardOp` and `SUPERVISOR_OPS` (`packages/protocol/src/board.ts:591`),
   additive.
2. **Broker migration 11.** `questions.ask_key` TEXT NULL, with a unique index on
   `(project, ask_key)` where it is not null; `library/data-model.dbml` follows.
3. **Broker store.** `supervisorAsk`: authorised by the connection for a served project; `asked_by`
   the supervisor's address; a repeated key returns `{ ref, existing: true }` with no event.
   Export and import carry `ask_key`, and an older document has none.
4. **Supervisor.** Store the ref in `waits_ref`; drop the poe fall-back once the op succeeds.
5. **Tests.** The broker tests of §11, and a dashboard check that Waits shows the supervisor as the
   asker; that should need no UI change.

Build A delivers rulings 1 to 4 on its own: in its interim, Waits gets the row through poe. Build B
makes the row direct and idempotent. Build B needs a broker deploy (standing go via poe).

## For Casper

- **ADR 0019 (Proposed): the supervisor raises your Waits itself.** This is a new supervisor board
  op, `supervisor_ask`, idempotent by a key. With it, a weekly limit, or a 5-hour limit that failed
  twice, lands on your Waits once, written straight from the laptop. If both laptops hit the same
  weekly limit, you get one row, not two. Without it, the supervisor asks poe to put it there, which
  works but depends on poe being up. Build A doesn't wait on this; build B does. **Accept, or keep
  the poe route.**

No other Casper call. Within his rulings, three readings were mine to make; Mario can correct them:

- **"Twice per limit"** counts the laptop's resume attempts for one episode (§6). A new 5-hour
  limit after work got through starts again at 0, so the work keeps going overnight.
- **A weekly limit refuses new spawns until its reset** rather than queuing them. Otherwise, queued
  work would start by itself days later, which would be a retry by another name.
- **Respawning a worker resumes its Claude session**, keeping its handoff path, so it picks up
  mid-task. A worker with no session starts fresh from its brief and handoff.
