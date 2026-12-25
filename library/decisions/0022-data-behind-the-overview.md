---
status: accepted
date: 2026-12-24
decision-makers: [Toad]
feature: BOB-359
---
# The data behind the new Overview: a session plan, urgent asks and release holds, the week's reading, context growth, and what a fix costs

- **Status:** accepted (Toad, 2026-12-24), for BOB-367 (session `BOB-359 build A`). BOB-362, 368, 369 and 370
  build it; §7 gives each its exact names. Line numbers are at `fa16dd6`.
- **Settled before this, by Casper:** the project's lead records the session plan (Q-36). Weekly usage only, no
  5-hour figure. Flags only, nothing is stopped. Context is amber over 150k and red over 200k. Growing fast is
  40k or more within 10 minutes. Heavy is 2 times the usual tokens or more.
- **It extends** ADR 0001 (§2 records, §7 asks, §8 operations, §11 export), 0005 (§2 the status read), 0011 (§3 a
  wait row) and 0014 (§3 the project read). ADR 0019's `supervisor_ask` doesn't change.

## Context

The screens are `design/BOB-359/spec.md` and `design/BOB-363/spec.md`. Most of what they show is already stored.

- **Not recorded anywhere:** planned sessions, since a session exists only once a worker is spawned into it
  (`sessionJoin`, `broker/src/board/store.ts:2407`); an urgent mark on an ask; and an ask that holds a release
  (`question_holds` takes an item or a session, `schema.ts`).
- **Known, but not sent:** the week's reading. The supervisor reads it from every `rate_limit_event`
  (`supervisor/src/limits.ts:220`, `supervisor.ts:3580`), keeps it in memory only (`supervisor.ts:601`), and
  shows it in `status.json`, not in the laptop's snapshot.
- **Stored without time:** context per call (`WorkerRun.ctx`, `supervisor/src/worker.ts:166`).
- **The snapshot's live figures are sound, with one exception.** I ran a fresh and a resumed run against the fake SDK;
  the restart case is read from the code.
  - BOB-360's fault (`list_workers` shows null context and zero usage) is **not** in the snapshot. `list()`
    returns the stored row, written at exit (`supervisor.ts:1176`). `snapshot()` reads the live run
    (`:4754`): its tokens, context and `last_event_at` were right.
  - **The exception: a resumed run shows 0 tokens until its first result.** A live run counts from zero, and
    then its session's earlier total is subtracted (`ownUsage`, `:4724`; `netTokens` stops at 0). A worker's
    first result is its end, so a resumed worker shows 0, or far too little, for its whole life. About 1 in 10 Helix
    runs is a resume.
  - **After a supervisor restart it errs the other way.** The lost run's row holds a total of 0 (`:3038`), so
    the next resume subtracts nothing and counts the whole session again.
  - The heavy flag (AC 4) rests on these tokens, so the fix is in BOB-368 (§3).

## Options

1. **Plan as free text** in the feature's `plan` field. Rejected: the board never parses text (ADR 0001 §2).
2. **Plan rows in `sessions`, with a state `planned`.** Rejected: every read of `sessions` (open features, idle
   sessions, usage, estimates) would have to learn to skip them.
3. **A plan of its own, matched to declared sessions on read.** Chosen (§1).
4. **A new grant flag for the plan.** Rejected: the `sessions` flag is already held by every project's lead, and
   by the session POs who close the reviews that change a plan.
5. **A history of weekly readings.** Rejected: one reading and its reset give the pace (§2).
6. **Growth worked out by the dashboard,** from the points and times it gets for the chart. Rejected: a long run's
   points are thinned to 400, so its last 10 minutes would be approximate (§3).
7. **A session marked "fix" when it is spawned.** Rejected: a build often holds fixes and new work together
   (BOB-121's builds B to E). The findings and the tasks runs declare already tell them apart (§5).
8. **A finding counted on every set-up in the reviewed build.** Rejected: a Helix build has up to 27 set-ups, so
   the columns would add up to far more findings than there were.

## Decision

### 1. The session plan (AC 10, 11)

**The record.** A feature has at most one plan: its sessions in order, each a kind and a label, and whether it is
final. It is two tables, `session_plans` (one row a feature: `final`, `by`, `at`) and `planned_sessions` (its rows
in order). A feature with no `session_plans` row has no plan, which is not the same as an empty one.

**The operation.** `plan_sessions { project, feature, sessions: [{ kind, label }], final, reason? }` replaces the
whole plan.

- **The right** is the `sessions` flag (`requireFlag`, `rules.ts:123`), or the owner. Every project's lead holds
  it. So do the POs, as they hold session closes; that the lead is the one who records it is a rule of work
  (Q-36), and the history names who did.
- **Refused as `invalid`:** an item that isn't a feature, an archived feature, or the same kind and label twice.
- **An empty list is allowed.** With `final: true` it says "nothing after the sessions declared so far".
- **History:** one event, op `plan_sessions`, on the feature's `items` record, with the change `session_plan`, old
  and new in words ("build A, review A, build B; more may be added", or "; final"). A write that changes nothing
  writes no event.

**The track: how a plan meets the declared sessions.** The Board works it out in one function, `trackOf(feature)`,
and every read returns that, so all screens agree:

1. Every **declared** session of the feature, by `started_at`: `current` while `ended_at` is null, else `done`.
2. Then every **planned** entry with no declared session of the same kind and label, in the plan's order.

- The match is exact on kind and label, as a session's own key is (`UNIQUE (feature, kind, label)`).
- A lead may list the whole track or only what is left: declared ones drop out of the planned part either way.
- A planned session that was skipped stays `planned` until the lead replaces the plan. Nothing is guessed.
- Two sessions open at once are both `current`. Between two sessions none is.
- **Current with nobody on it** (*amended 2026-12-25, not built*). `current` says a session isn't closed, not that
  anyone works on it. On the real board some had been quiet for 14 to 33 days, and the track said "Now design A" while
  Problems said "Nobody is on" it. So a `current` session gains an optional `idle_since`: the time
  `status.stuck.idle_sessions` gives, by the same rule (ADR 0005 §2: no live run, quiet over 2 h) in one shared
  function, else null. The state stays `current`, so an older page draws what it does today. The page says "Now" only of
  current sessions without it, and that nobody is on the others, with a mark of their own. Nothing is closed by itself.
- With no plan, `plan` is null and there are no planned entries.

**Which features have a track on a project's row** (`OverviewRow.tracks`, `ProjectPage.tracks`): each open feature,
in `open`'s order. With none open, the feature of the project's last closed session, if it is in the current
release and not Done or archived. Without that second case the row would say "no feature open" between a build and
its review, because closing the last open session clears `open_since` (`store.ts:2536`).

**One name everywhere (AC 11).** A worker's `session` in the snapshot is already the declared one, as
`"<feature> <kind> <label>"` (`supervisor/src/board.ts:45`), equal to the export's `sessionKey`. The dashboard
matches that string to the track's `current`, as it does today (`app.js:1536`). No new field.

**Export and import.** An exported item gains an optional `session_plan`. An older document has none and imports as
"no plan".

### 2. The week (AC 1)

**On the wire.** `LaptopSnapshot.weekly: { used, resets_at, read_at } | null`, optional. `used` is the fraction as
Anthropic sends it (0.14; it can pass 1). Null before the first reading; absent from an older supervisor.

**Across a restart.** The supervisor writes each reading it takes to a table of its own, `usage_readings`, one row
per window, and loads them at start. Loading opens no hold: only a new reading does (`onUsage`).

**Which laptop wins.** The limit is the account's (ADR 0019), so every laptop reads the same figure. The dashboard
takes the reading with the latest `read_at` among those whose `resets_at` is still ahead. A quiet laptop's counts
too, because the reading carries its own age. If every reading's reset has passed, the line says there is no
reading yet this week.

**What follows from it.** The dashboard works this out (BOB-374); no history is needed. `start` is
`resets_at − 7 days`, and `elapsed` is `read_at − start`.

| Figure | Rule |
|---|---|
| % of the week gone | `(now − start) / 7 days` |
| Where it lands | `used × 7 days / elapsed` |
| Runs out | when that is over 100%: at `start + elapsed / used`, never earlier than now |
| Used up | `used ≥ 1`: "used up until" the reset |
| Too early to say | `elapsed` under 12 hours: both percentages, and no forecast |

The pace uses `read_at`, not now, so an old reading doesn't look better as it ages. The 12 hours are there because
`used` comes in whole percents: earlier than that, one percent moves the landing by 14 points or more.

### 3. Agents (AC 4, 7)

- **Growth.** `WorkerRun` keeps the time of each main-thread call beside `ctx`, in memory. At each report the
  supervisor sends `WorkerSnapshot.grew_10m`: the latest context less the lowest one in the last 10 minutes,
  counting the one in force when those 10 minutes began.
  - **Null, not known, until the run has a reading at least 10 minutes old.** An agent always grows while it reads
    itself in, and that isn't the news.
  - Using the lowest means a compaction followed by fast growth still shows. The value is never negative.
  - A call that carried no context (the CLI's own message on a limit) is no reading, or the next call would look like
    growth.
  - The dashboard flags 40,000 or more.
  - Measured on this laptop's last 217 runs: 127 lasted 10 minutes, and 95 of those would show the flag at some
    point, but in only 4% of all running minutes.
- **Starting context** is `ctx[0]` when `ctx_even` is true: the first call is always kept (BOB-195). Without
  `ctx_even` it is `ctx[0]` only if `calls` equals `ctx.length`; otherwise it isn't known. For a resumed run it is
  what that run started from. Nothing is added.
- **Context over time.** The approved page draws context against the clock, and `ctx` has no times.
  `WorkerSnapshot.ctx_at` gives them: whole seconds since `started_at`, one for each point of `ctx`, thinned with it.
  Without it (an older supervisor) the page draws call by call, as today's charts do.
- **The last checkpoint's age,** which that page also shows, is `WorkerSnapshot.checkpoint_at`, kept in memory beside
  the checkpoint.
- **Tokens of a resumed run.** `WorkerRun.usage` starts from the resumed session's earlier total, not zero, and
  the row written at launch holds the same total. Net of the baseline that is exactly the run's own tokens, from
  its first call, and a restart no longer counts the session twice.
  - **After a lost run** (2026-12-25), the resume's first result adds the lost run's tokens to its own, since the SDK's
    total has them and the lost run's row doesn't. That is left: the role did spend them, the board holds them nowhere
    else, and `usual` leaves out a session with a lost run.
- **`stalled`.** The supervisor already decides this (`checkStalls`, `supervisor.ts:4231`): not a lead, not
  waiting, and no progress for the configured time, which is longer inside a tool call. It only audits it.
  `WorkerSnapshot.stalled` sends the finding. The dashboard's own rule, 15 quiet minutes (`app.js:282`), would
  list every lead waiting for a worker under Problems.
- **`idle`.** `WorkerSnapshot.idle` is `run.idle`: between turns, waiting for its next message. An idle lead then
  isn't shown as quiet or as working.
  - **An answer on the main thread ends it** (2026-12-25). A background command's end starts a turn no message began,
    and until now a stop or a usage hold passed that turn by.
  - **A worker that isn't a lead is idle only while its own background work runs** (or for the 2 minutes its wake may
    take). It waits for no message, and the page says so: a worker that isn't its project's lead "waits for its
    background work". The snapshot needs no further field for it.
- **The rest of an agent's page** is in the snapshot today: `context`, `ctx`, `tokens`, `model`, `effort`, `task`,
  `checkpoint`, `remote_url`, and its request in `pending`.

### 4. Asks: urgent, and what holds work (AC 2)

- **`urgent`** is the asker's mark, a boolean, false unless said, on `ask` and `edit_question`. Older asks read
  false. The supervisor's own asks (ADR 0019) don't carry it.
- **`holds_releases`** is up to 10 release refs, beside `holds` and `holds_sessions`. **A feature needs nothing
  new:** `holds` takes any item's ref, a feature's included. A closed release is refused. The rows go in a table of
  their own, `question_releases`, since `question_holds` allows only an item or a session.
- **An ask holds work** when it holds an item, a session or a release, or a session closed on it. That is
  `WaitRecord.blocking`, which gains releases and stays the one rule. A review gate and a bug that blocks use are
  `blocking` as today.
- **A permission always holds work**, because its worker is stopped on it. It is one of Casper's own (tier `human`)
  that the dashboard would offer today (`pendingAll`, `app.js:1483`). The lead's permissions aren't his to answer
  and don't show here.
- **`needed_before` holds nothing.** It says when, not what is stopped.

**The order, on the Overview and on Needs you:** first permissions and `blocking` rows, the urgent ones first among
them; then rows that are urgent and not blocking; then the rest, which the Overview only counts. Oldest first
inside each group.

"Answered, still holding" (ADR 0005 §2) stays with items and sessions. A release is held by many things, and no one
run settles it.

**An answer's notice names the releases the ask held** (added 2026-12-25; built in 584cac5). Without that, an ask that
held only R3 would read "It held nothing on the board" to the lead who waited on it.

- The notice's text says `Holds: …; release R3`. Its JSON (`BoardAnswerEvent`, ADR 0009 §3) has `holds.releases`,
  optional, absent from an older broker.
- **Nothing says a release can start.** `still_held` covers items and sessions only, so neither the board nor the
  supervisor knows what else holds a release. The supervisor lists it as held and leaves it out of what can start.
- An older supervisor ignores the field: it leaves the releases out, and says an ask that held only those held nothing.
  The notice's text has it right.

### 5. The new reads (AC 4, 7, 8, 16)

**Usual tokens**, on the overview read: `OverviewRow.usual`, one row per role and session kind.

- Over the project's sessions of that kind closed in the last 30 days: a role's tokens in a session are the sum of
  its runs there, all four kinds, raw. `tokens` is the median, `sessions` how many it rests on.
- A session where that role had a lost run is left out, since its tokens are unknown (BOB-42).
- No row where there is no session. **The flag needs 5 sessions**, as "heavier than usual" does (`HEAVY_MIN`).
  Under 5, the agent's page shows the figure and its count, and no flag.
- **What it is compared with** is the role's tokens in its open session so far: `OverviewRow.spent` (its runs there
  that have ended) plus the live tokens of its active workers in it. A lead started three times in one build is one
  figure. An agent outside a session has no usual.

**Efficiency**, a read of its own: `efficiency { project?, days = 90 }`. The unit is a **set-up**: project, role,
model and effort. All of it is derived from closes, runs and pushes. Nothing new is recorded.

1. **Which work a review covers.** The feature's build sessions that started before this review did, and after the
   start of the last review of that feature that had already closed by then. If there are none, its design sessions
   in the same span. Two reviews side by side cover the same builds.
2. **Whose work it was: the builder runs.** In those sessions, the runs that landed (`pushes.run`). Where none
   landed, the runs that declared tasks. So a lead that only ran the session isn't taken for the builder.
3. **Whom a finding counts against.** Each blocker, major and task sent back counts **once**, on one set-up. Take
   the first of these that gives any run:
   - the covered builder runs that declared that very task (the usual case for a task sent back);
   - the covered builder runs of the role that later worked on it;
   - all the covered builder runs, if they are of one role.

   Among those runs, it is the set-up with the most tokens. If none of the three applies, the finding is
   **unattributed**: counted apart, and said so.
4. **What a fix is.** After the review started, a builder run in one of the feature's build sessions that declared
   the finding's task. A run's tokens are split evenly over the tasks it declared, and that task's share is the
   finding's cost. **A fix session** is a build session with at least one such run. A task listed by two reviews is
   charged to the later one.
5. **The figures of a set-up.** `runs`: its builder runs in covered sessions. `built`: their tokens, less the shares
   that were fixes. `fixes`: what fixing its findings took, whoever fixed them. The share spent on fixes is
   `fixes / (built + fixes)`. Then `blockers`, `majors`, `sent_back` and `fix_sessions`.

- **The window** is the reviews closed in the last `days`, with all the builds and fixes they lead to. Runs that
  are lost or still going are left out.
- **The model's name** is the one that used most of the run's tokens (`run_models`), else the declared one, an
  alias through `weightOf`; null for none.
- **The splits** come ready made (role, model, effort, and all together), because fix sessions can't be added up
  from smaller rows.
- **Tried on the board's export of 2026-12-17:** BobNet's 27 findings fall on Luigi's set-ups and one of Mario's,
  with 3 unattributed. Helix has 24 of 66 unattributed, where a build had many roles and nobody has declared the
  finding's task. The page has to show that number.

### 6. What already serves the rest (AC 3, 12, 17), older versions, and the order

**Problems.** One read, `status` with `since` 24 hours back, for every project, plus the snapshots.

| Problem | Where it comes from |
|---|---|
| Stalled agent | snapshot `stalled` (§3, new) |
| Run failed, stopped or lost | `status.stuck.runs` |
| Land failed | `status.stuck.ci`, source `slot`, name `land` or `land@<laptop>` |
| Red CI | the rest of `status.stuck.ci` |
| Held feature | `status.stuck.idle_sessions`, `idle_features` and `answered_holding`, by what each says |
| Quiet laptop | a report over 3 minutes old (ADR 0012 §2) |

- **24 hours, not longer.** A week back, Helix would show 10 red CI runs on branches nobody uses any more. A failed
  run or check therefore leaves Problems after a day; the project's Progress tab still has it. The three "held"
  kinds have no such limit.
- **Only the main branch's checks count** (*amended 2026-12-25, not built*). A failed check on a throwaway branch, such
  as a merge queue's, has no later pass on that branch, so it stayed for the whole 24 hours. `stuck.ci`, and the `ci`
  entries of `settled`, take a run whose source isn't `slot` only when its branch is the project's main one: the
  `branch` of its latest `pushes` row, which is the branch its lands go to (`supervisor.ts:4737`). BobNet holds no
  project's branch names. With no push recorded, or no branch on the run, it counts as before. What settles it doesn't
  change: a later pass on the same branch. A pass on any other branch must not settle it, or a feature branch's pass
  would hide a red main. Every branch's runs stay in the project's CI history (ADR 0014 §3).
- **A fix to that read.** A failed land is settled by a later pass of the same name (`store.ts:955`), and a land
  placed on another laptop is named `land@ubu1` (ADR 0020). So a failed `land@ubu1` stays stuck after a good `land`
  here. For source `slot`, both names count as `land`.
- **The prototype's "BOB-204 needs Helix R14 first" can't be shown.** No record links a feature to another
  project's release.

**Done in the last 24 hours:** the same reply's `done.features` (type `increment`) and `done.releases`.

**The Progress tab:** the `project` read has sessions with what each found, checks, usage, waits, and
`backlog.release.ready` for "nothing is Ready". `status.stuck.settled` has what settled by itself. **One gap:** the
prototype lists the lands, and no read does; `status` only counts them. The `project` read gains `lands`.

**The Agents screen:** `Dashboard.peers` has every agent BobNet knows, with `last_seen`.

**Older and newer together.** Every field is optional and additive.

| Pair | What happens |
|---|---|
| Older supervisor, new broker and page | No week line, growth, times, `stalled` or `idle`: the page says there is no reading yet, draws context call by call, and shows no such flag or problem. |
| New supervisor, older broker | The report's new fields are dropped. `plan_sessions` and an edit with the new fields are refused. **An `ask` with `urgent` or `holds_releases` is taken and the two are lost silently**, because `ask` isn't strict. So the broker goes first. |
| Older client or supervisor tools, new broker | No `plan_sessions`. An `ask` with the new fields already works, since the tool sends it as given; an edit with them is refused by the tool itself. |
| A page left open | It ignores the new fields until it is reloaded. |

**The order**

1. Build A lands: BOB-362, 370, 368, 369. BOB-371 reviews it.
2. **Broker deploy.** Migration 13 and the reads. It carries whatever of the dashboard is on v2, so deploy before
   build B starts landing or after it is whole.
3. **Supervisor release,** installed on mbp-1 and ubu1, and the channel client from the same tag for interactive
   agents.
4. **Leads record their plans** and mark urgent asks. Until then every row says "No plan recorded".

Build B can start on fixtures once BOB-362, 368 and 370 have put their types on v2.

### 7. What each task adds, by name

All in `packages/`. Types are in `protocol/src/board.ts` unless said otherwise. Every new field on a reply is
optional in its type, for an older broker.

**BOB-362: records** (protocol, broker, export). It owns migration 13, the only one.

```sql
CREATE TABLE session_plans (
  feature INTEGER PRIMARY KEY,
  project INTEGER NOT NULL REFERENCES projects (pk),
  final   INTEGER NOT NULL CHECK (final IN (0, 1)),
  by      TEXT NOT NULL,
  at      TEXT NOT NULL,
  FOREIGN KEY (project, feature) REFERENCES items (project, pk)
);
CREATE TABLE planned_sessions (
  feature INTEGER NOT NULL REFERENCES session_plans (feature),
  ord     INTEGER NOT NULL CHECK (ord > 0),
  kind    TEXT NOT NULL CHECK (kind IN ('design', 'build', 'review', 'retro')),
  label   TEXT NOT NULL CHECK (length(label) > 0),
  PRIMARY KEY (feature, ord),
  UNIQUE (feature, kind, label)
);
ALTER TABLE questions ADD COLUMN urgent INTEGER NOT NULL DEFAULT 0 CHECK (urgent IN (0, 1));
CREATE TABLE question_releases (
  project  INTEGER NOT NULL REFERENCES projects (pk),
  question INTEGER NOT NULL,
  release  INTEGER NOT NULL,
  PRIMARY KEY (question, release),
  FOREIGN KEY (project, question) REFERENCES questions (project, pk),
  FOREIGN KEY (project, release) REFERENCES releases (project, pk)
);
```

```ts
export const PlannedSession = SessionRef.omit({ feature: true });                       // { kind, label }
// BoardOp, a write; its result is BoardWritten, `ref` the feature's
{ op: "plan_sessions", project, feature: ItemRef, sessions: PlannedSession[] /* max 40 */, final: boolean, reason? }

export interface SessionPlan { sessions: PlannedSession[]; final: boolean; by: string; at: string }
export interface TrackSession {
  kind: BoardSessionKind; label: string; state: "done" | "current" | "planned";
  started_at: string | null; ended_at: string | null;                                   // null while planned
}
export interface FeatureTrack {
  feature: string; title: string; sessions: TrackSession[];
  plan: { final: boolean; by: string; at: string } | null;
}
OverviewRow.tracks?: FeatureTrack[];
ProjectPage.tracks?: FeatureTrack[];
ItemRecord.track?: FeatureTrack;                   // `get` of a feature
ItemRecord.session_plan?: SessionPlan | null;      // the plan as written, for the lead to edit

// `ask`, and `edit_question.set` (there with no default)
urgent: z.boolean().default(false);
holds_releases: z.array(ReleaseRef).max(10).default([]);
WaitRecord.urgent?: boolean;      WaitRecord.holds.releases?: string[];
QuestionRecord.urgent?: boolean;  QuestionRecord.holds_releases?: string[];
```

- In the store: `planSessions`, `trackOf(feature)` and `tracksOf(p)`, the last used by both `overview` and
  `projectPage`. `rules.ts` says "plan or close sessions" for the `sessions` flag.
- An ask's history names the changes `urgent` and `holds_releases`.
- In `protocol/src/board-export.ts`: `Item.session_plan` (a `SessionPlan`, nullable), `Question.urgent` and
  `Question.holds_releases`, all optional. `docs/board-export-v1.md` says so.

**BOB-368: live readings** (protocol, supervisor; the broker only parses and stores them).

```ts
// protocol/src/frames.ts, WorkerSnapshot
grew_10m: z.number().int().nonnegative().nullable().optional(),   // sent for a running worker only
ctx_at: z.array(z.number().int().nonnegative()).max(400).optional(),   // seconds since started_at, one per point of ctx
checkpoint_at: z.string().max(40).nullable().optional(),
stalled: z.boolean().optional(),
idle: z.boolean().optional(),
// protocol/src/frames.ts, LaptopSnapshot
weekly: z.object({ used: z.number().nonnegative(), resets_at: z.string().max(40), read_at: z.string().max(40) }).nullable().optional(),
```

- In `supervisor/src/store.ts`: `usage_readings (window TEXT PRIMARY KEY, utilization REAL NOT NULL, resets_at TEXT
  NOT NULL, at TEXT NOT NULL)`, with `readings(): Readings` and `saveReading(r)`. `Supervisor.usage` loads from it.
- In `supervisor/src/worker.ts`: `WorkerRun.ctxAt: number[]` (epoch ms, one per entry of `ctx`; `callsOf` runs both
  through the same `downsample`), and `grewIn(ctx, at, now, windowMs = 600_000): number |
  null`, exported for its test.
- The resumed tokens: `WorkerRunOptions.baseline: Usage`, which `WorkerRun.usage` starts from as a copy; `launch`
  stores `{ cum: baseline, base: baseline }`. Two tests: a resumed run's tokens in the snapshot after its first call
  and before any result; and a resume after a run lost to a restart.

**BOB-369: the agents' tools** (`client/src/board-tools.ts`, which the supervisor serves too). No new tool.

- `WRITES` gains `plan_sessions`. `board_write`'s text gains:
  > plan_sessions {feature, sessions: [{kind: design|build|review|retro, label}], final, reason?}, the feature's
  > sessions in order, replacing its plan; the lead's to record, when the feature starts and again whenever the plan
  > changes, a review that sends work back included. Label each as its spawn will declare it. final: true only when
  > no more will be added. Casper's Overview shows it; with no plan it says so.
- `board_ask`'s text gains `urgent?` and `holds_releases?` in both `ask` and `edit`, and:
  > Name what the ask holds up: items (a task or a feature) in holds, sessions in holds_sessions, releases in
  > holds_releases. What holds work comes first on Casper's Overview, then what is marked urgent; the rest is only
  > counted. urgent: true is for an ask that can't wait though it holds nothing.
- `board_ask`'s fields are already passed through and checked against `BoardOp`, so there is no other code there.

**BOB-370: the reads** (protocol, broker).

```ts
OverviewRow.usual?: Array<{ role: string; kind: BoardSessionKind; sessions: number; tokens: number }>;
OverviewRow.spent?: Array<{ session: SessionRef; role: string; tokens: number; lost: number }>;   // open sessions, ended runs

// BoardOp, a read: in BoardReadName and BOARD_READS; the dashboard's, not the agents' tools'
{ op: "efficiency", project?: ProjectKey, days: usageDays.default(90) }
export interface EfficiencyCounts {
  runs: number; built: number; fixes: number;                          // built and fixes in raw tokens
  blockers: number; majors: number; sent_back: number; fix_sessions: number;
}
export interface Efficiency {
  since: string; reviews: number; total: EfficiencyCounts;
  by_role: Array<EfficiencyCounts & { project: string; role: string }>;
  by_model: Array<EfficiencyCounts & { model: string | null }>;
  by_effort: Array<EfficiencyCounts & { effort: string | null }>;
  by_setup: Array<EfficiencyCounts & { project: string; role: string; model: string | null; effort: string | null }>;
  unattributed: { blockers: number; majors: number; sent_back: number; fixes: number };
}

ProjectPage.lands?: Array<{ agent: string; laptop: string; session: SessionRef | null;
  status: "passed" | "failed" | "cancelled"; ended_at: string }>;      // the last 24 h, newest first, max 50
```

- `lands` comes from `ci_runs` with source `slot` and name `land` or `land@…`; its agent is the run's whose id is
  `worker`. The same task makes §6's fix to how a land settles.
- `total` holds attributed findings only, so `total` and `unattributed` together are all of them.
- Both reads join `board-scale.test.ts`, under its 250 ms.
- **The fixture for Efficiency.** Build A: Luigi on opus, high, tasks T1 and T2, 100k tokens, landed. Review A: a new
  major M1, and T2 sent back. Build B: Luigi on opus, medium, tasks M1 and T3, 40k, landed; and Mario on sonnet, low,
  task T2, 10k, landed. Review B finds nothing.

  | Set-up | runs | built | fixes | majors | sent_back | fix_sessions |
  |---|---|---|---|---|---|---|
  | Luigi, opus, high | 1 | 100k | 30k (20k + 10k) | 1 | 1 | 1 |
  | Luigi, opus, medium | 1 | 20k | 0 | 0 | 0 | 0 |
  | Mario, sonnet, low | 1 | 0 | 0 | 0 | 0 | 0 |
  | total | 3 | 120k | 30k | 1 | 1 | 1 |

**Two builders at once.** BOB-362 and BOB-370 both add to `OverviewRow` and `ProjectPage`, but no field in common.
BOB-369 needs BOB-362's operation on v2. BOB-368 touches none of the others' files but the protocol's index.

## Consequences

- The dashboard computes only what depends on now or on live workers: the week's pace, the flags and the order of
  asks. What a session, a wait or a finding is stays the Board's, once.
- A plan is only as true as the lead keeps it. A skipped session shows as planned until the plan is replaced, and a
  label spelled differently from its spawn shows twice.
- The usual is a median over a wide spread. In the same export, a role ended a session at 2 times its
  usual or more about 1 time in 5 (BobNet) and 1 in 4 (Helix), so the heavy flag will not be rare.
- Efficiency's figures go together and don't prove a cause: harder work goes to stronger set-ups. An even split over
  tasks is an approximation, and the page should say "about".
- Findings nobody declares a task for stay unattributed. Spawning a fix with its finding's task is what makes the
  figure better.
- Two more fields and one operation make every agent's tool texts a little longer. No tool is added.
