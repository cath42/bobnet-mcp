# BOB-190 design A: lands fail only for real, and they are spread by load

Toad, 2026-11-29, session `BOB-190 design A` (R4). Line numbers are at 4f63b39. The one cross-part
decision is ADR 0020, **Proposed**: a land may run on another laptop, placed by load, and its commit
travels through the project's git remote
(`library/decisions/0020-lands-placed-by-load-on-other-laptops.md`). See "For Casper".

Casper's rulings, designed to as given (Q-25, 2026-11-29; `lead/R4-walkthrough-close.md:10-14, 28`):

1. Lands are spread **by load** across the machines that have room. No machine is fixed per job or
   per project.
2. Those machines are **ubu1 and the coming ubu2**, both Linux. The Mac is the **fall-back**.
3. **A project says whether its land can run on Linux.**
4. **R4 is lands and checks only.** Placing agents' own work elsewhere comes later.

## 0. What happens today

- **One slot, on the worker's own laptop.** `land` runs the project's command in the worker's
  worktree, in that laptop's run slot (`packages/supervisor/src/supervisor.ts:2877-3007`, slot at
  `:2933`). `run_slots` defaults to 1 (`config.ts:205`). The slot serialises lands, but it does nothing
  about everything else that loads the Mac: 3+ Claude workers, the interactive sessions, Helix's
  dev servers. mbp-1 showed a load of 11-32 on 8 cores (BOB-190's description).
- **Tests that measure the machine, not the code.** Six tasks, each a land that failed on a good
  commit (§6). BobNet's D9 lost four lands this way. Helix lost two rounds of browser tests on an
  unchanged main (LAND-110).
- **Supervisors already ask each other.** The `v: 2` remote ops (`packages/protocol/src/remote.ts:44-78`),
  each with its own grant in the target's `remote` entry (`config.ts:232-237`). `upgrade` is the
  model for a long op: it is answered at once, then reported in stages by events (`RemoteUpgrade`,
  `remote.ts:110`).
- **Nobody reports load.** The laptop snapshot (`packages/protocol/src/frames.ts:208-268`) has
  workers, requests and usage. It has no load and no slots. `os.loadavg` appears nowhere in the code.

## 1. Words

- **Placer:** the supervisor whose worker called `land`. It decides where the land runs and gives
  the worker its result. It never runs the land itself unless it is the fall-back.
- **Host:** a supervisor that runs another laptop's land in its own run slot. For R4 the hosts are
  ubu1 and ubu2.
- **Land host list:** `land_hosts`, a placer's ordered list of host laptops (§3).
- **Room:** the host has a free run slot, and its 1-minute load per core is under its
  `land_room_load` (§2).

## 2. The load signal and room

Each supervisor works out its own load. Nothing central computes it.

- **Load per core:** `os.loadavg()[0] / os.cpus().length`, the 1-minute figure. On Linux it also counts
  tasks waiting on disk, and that's fine: a disk-bound host is busy too.
- **Room:** `slots.holders < run_slots` **and** load per core `< land_room_load`. `land_room_load` is
  a supervisor setting, default `0.7`.
- **Asked when needed, not polled.** A new `v: 2` op `room { projects? }` is answered at once:

  ```jsonc
  { "v": 2, "re": "room", "req": "m_…", "ok": true,
    "platform": "linux", "cpus": 16, "load_per_core": 0.21,
    "slots": { "size": 1, "busy": 0, "queued": 0 },
    "lands": ["bobnet"],          // the asked projects this host may land for the asker (its grant ∩ its config)
    "room": true }
  ```

  The placer asks every host on its land host list at once. The wait is 10 s, and a host that hasn't
  answered by then is unreachable for this land. `ttl_seconds` is 10 (`remoteTtl`, `supervisor.ts:172`),
  so a late `room` is dropped and never answered after the choice is made.
- **Shown too:** every snapshot carries the same three values (§5), so the dashboard shows load and
  room for every laptop, the Mac included.

## 3. The choice

When a worker calls `land`, the placer runs ADR 0002 §4's cheap preconditions locally, unchanged:
the land command exists, the tree is clean, the HEAD isn't refused, the environment is there. Then it
places the land:

1. **Mac only** if any of these holds, and the land runs on the Mac as it does today:
   - the project hasn't declared Linux (`land.linux` unset or false);
   - the placer has no `land_hosts`;
   - the project is **held**: its hold file reads a hold (`slots.ts:142-194`). The hold file is a
     file on the Mac, and the land command answers "held" by reading it, so a held land stays where
     the hold can be read.
2. **Ask** every host on the list `room { projects: [p] }`. A host is a **candidate** if it answered
   in time, its platform is `linux` (or the placer's own platform), and its `lands` includes `p`.
   An older host refuses `room` as a bad request, and it is no candidate.
3. **Pick:**
   - among candidates **with room**: the lowest load per core, then the list's order;
   - **no candidate has room:** the candidate with the shortest slot queue, then the lowest load.
     The land queues in that host's slot, the way a land on the Mac queues today;
   - **no candidates:** **the Mac**, the fall-back. The worker's result says why (e.g. "ubu1 didn't
     answer, ubu2 doesn't land helix").
4. **Send** (§4). If the host refuses the `land` request (its grant changed, a fetch failed, the sha
   doesn't match), the placer goes to the next candidate in step 3's order, then to the Mac. A refusal
   costs one round trip, not a run.

The Mac is not ranked against the hosts by load. That is my reading of "fall-back" (§8, reading 1).
When the hosts are reachable but busy, the land waits in a host's queue and leaves the Mac alone.

**Checks.** In R4, "checks" are the checks that the land command runs (typecheck, tests, its
hooks). A worker's own test runs are not moved: its sandboxed Bash, and the `run` tool's slot
commands (`worker-tools.ts:105-123`). They need the uncommitted tree, and the brief rules out moving a
dirty tree (§8, reading 2).

## 4. The transfer and the run on the host

**Only commits travel, through the project's own git remote. Never files.** A land already needs a
clean tree (ADR 0002 §4.2), so HEAD is everything that lands.

1. **The placer pushes the land ref**, outside the sandbox and with its own git credentials, as
   today's land push does:
   `git push --force <target.remote> <HEAD>:refs/bobnet/land/<laptop>/<worker-id>`.
   - The ref lives outside `refs/heads`. It isn't a branch, so it doesn't show in the branch list and
     it doesn't start a push-triggered CI workflow.
   - The first build task checks that GitHub accepts the namespace. If it doesn't, the ref is the branch
     `bobnet-land/<laptop>/<worker-id>`, and nothing else changes.
2. **The placer sends** `land`, a `v: 2` op:

   ```jsonc
   { "v": 2, "op": "land", "project": "bobnet", "repo": "cath42/bobnet-mcp",
     "ref": "refs/bobnet/land/mbp-1/w_5d5a2233", "sha": "<40 hex>",
     "author": { "name": "Toad", "email": "…" }, "worker": "w_5d5a2233", "by": "Toad" }
   ```

   - **No command, path, env or file is sent.** The host runs **its own** configured land for that
     project, as ADR 0008 §2 does for `upgrade` ("never a path, an archive or code").
   - `author` is the role's git author and committer (`authorOf(role)`). It is not a credential.
   - `repo` is checked against the host clone's remote (`repoName`), so a land can't go to another
     repository's clone.
3. **The host answers at once.** It either refuses, naming why, or accepts with
   `{ ok: true, stage: "queued", position }`. Then it waits for its own run slot, holding it as
   `remote:<laptop>/<worker-id>` with the label `land <project> for <by>@<laptop>`. Its own workers'
   slot runs wait in the same queue: first come, first served (ADR 0002 §3).
4. **In the slot, the host:**
   - fetches the ref into **its land worktree**: one per project and slot index, made from its clone
     with `git worktree add --detach` under its `state_dir`, and kept between lands so `node_modules`
     stays warm;
   - checks that the fetched sha is `sha`;
   - runs `git reset --hard <sha>` and `git clean -ffd`. Ignored files stay, for speed, and the
     project's `prepare` brings them up to date;
   - does ADR 0002 §4.6's tip check against `land.target`. When HEAD is behind, it rebases in the
     land worktree as `author`. A conflict is **stale**;
   - runs `land.prepare` (e.g. `pnpm install --frozen-lockfile`) under its own timeout, then
     `env_command` and `requires_env` as ADR 0002 §4.4 has them, with **the host's** project env. A
     failure in any of these is **refused**, not failed: it names the step, and the HEAD isn't burnt;

   *Amended at review A (2026-11-30):* the tip check and rebase come before `prepare`, as built, so
   the install runs on the tree that is tested (a rebase may bring a lockfile change). The fetch and
   sha check happen when `land` is accepted, before the slot (§3 step 4), and that fetch must end
   inside the placer's reply wait (`architecture/reviews/BOB-190-review-A.md`, M1);
   - runs the land command with `GIT_AUTHOR_*` and `GIT_COMMITTER_*` set from `author`, then
     classifies the result exactly as `doLand` does (`supervisor.ts:2970-2985`): landed, held, stale
     (the tip moved during the run, told by git), flaky or failed.
5. **Events:** `{ v: 2, event: "land", req, stage, … }`, routed first as `upgrade`'s are:
   - `queued` (its position) and `running` (`head`: the sha it runs, after a rebase);
   - `ended`, with `outcome`, `code`, `timed_out`, `output`, `pushed` (the sha it pushed when landed)
     and `rebased` (`from → to`). *Amended at review A:* also `stale: behind|moved` (which of the two
     stales, so the placer words it and burns nothing either way) and `base` (the target's tip the
     host found before any rebase: the placer reads the fixes from `base..pushed`). Both optional, in
     the loose schema.
   - `output` is the tail, as long as `LAND_OUTPUT_MAX`, and is checked for credentials like every
     remote body (`withholdBody`).
   - The host keeps each land in its SQLite store for 24 h. The new op `land_status { id: req }`
     answers with the latest stage, or with `unknown`.
6. **The placer finishes as for a local land.** It writes `refusedHeads` for the worker's HEAD (the
   sha it sent), `landResults`, the progress line and `rebaseAfterLand`. It reports `push` with
   `pushed`, and the fixes are read from `tipBefore..pushed` in the worker's worktree after a fetch
   (`reportPush`, `supervisor.ts:4088`). Then it deletes the land ref (`git push --delete`). At start it
   also deletes any `refs/bobnet/land/<own laptop>/*` left behind by a run that is gone.

**The worker's tools wait** while the land runs, wherever it runs (ADR 0002 §2, `waitOn`), so the
tree that lands is still the tree it committed.

**The trust:** a host runs the project's code at any commit that the placer pushed. The same is true
of every land today. What gates it is Casper's grant: `land: [projects]` in the host's `remote`
entry for `supervisor@<placer>`. The host also refuses a sender that isn't a supervisor address it
knows.

## 5. What the worker and the dashboard see

**The worker** (the `land` tool's result, `worker-tools.ts:57-79`):
- The first line says where the land ran and why: `Ran on ubu1 (load 0.21/core, slot free; mbp-1
  is the fall-back)`, or `Ran on mbp-1, the fall-back: ubu1 didn't answer; ubu2 has no grant for
  helix`.
- After that come the same outcomes and words as today (ADR 0002 §5), plus a new outcome, **lost**
  (§6). The tool's description gains one sentence: "It may run on another laptop. You wait the same
  way."
- Progress lines, seen by the orchestrator and on the worker's row: `land: queued on ubu1 (2nd)`,
  `land: running on ubu1`, then the result as today.

**The dashboard.** The data is additive. Daisy owns where it goes and how it reads:
- **Snapshot** (`frames.ts:208`), optional fields on `supervisor`:
  - `platform`, `cpus` and `load_per_core`;
  - `slots: { size, busy, queued, holders: [{ label, since }] }`. A host's holder for a remote land
    reads `land bobnet for Toad@mbp-1`.

  An older supervisor sends none of these, and the dashboard shows nothing for it.
- **Laptops card:** each laptop shows its load and its slot ("load 0.2/core · slot free", "slot: land
  bobnet for Toad@mbp-1 · 2 queued").
- **Board:** the placer reports the land's `slot_run` for its worker as today
  (`supervisor.ts:1324-1331`, `:4104-4112`), named `land@ubu1`, so the feature page's runs show where
  each land ran. The host reports no `slot_run` for a remote land, so it isn't counted twice. This
  needs no schema change.

## 6. Failure handling

| When | What the placer sees | Outcome |
|---|---|---|
| `room` gets no answer in 10 s | that host isn't a candidate | placed elsewhere, or on the Mac |
| The push of the land ref fails | the git error | **refused**, naming the push: nothing ran, so the HEAD isn't burnt. A remote that can't be pushed to is no better from the Mac (its land pushes there too) |
| `land` is refused (grant, repo, fetch, sha) | the host's words | the next candidate, then the Mac |
| `land` gets no reply (the host dropped as it was sent) | `unknown`, as with `remoteCall` (`supervisor.ts:2177`) | `land_status` after 60 s. If it ran, follow it. If it didn't, the next candidate |
| The host goes quiet mid-land: no event and `land_status` unanswered, 3 times 60 s apart | | **the git check**: fetch `land.target`. If `git cherry <target> <sha>` lists no `+` commit, the land's commits are on the line: **landed**. Otherwise **lost** |
| The host restarted mid-land (its children died) | at start, the host marks its open land rows `lost` and sends `ended` | **lost** |
| The placer restarted mid-land | its worker is gone too. Whatever the host pushes stays pushed, the ended event is logged and dropped, and the start-up sweep deletes the ref | nothing to tell |

**Lost** works like stale (ADR 0002 §5): the result doesn't count against the HEAD, and nothing was
wrong with the worker's commits. The worker calls `land` again, and the next placement skips a host
that is quiet. The supervisor never re-places a land by itself (ADR 0002 §6, no retry loop): a host
that is only cut off from the broker may still run and push it. If it does, the line has the commits,
and the worker's next land rebases them away. That costs one run, never a double push.

## 7. The six flake tasks: "fails only for real"

The rule for every suite in a land: **a test asserts what the code does, never how fast this
machine is.**
- No wall-clock limit is asserted in `pnpm -r test`. Measurements are logged, not checked.
- Timeouts are sized for a loaded machine. The broker gets the supervisor's 30 s
  (`packages/supervisor/vitest.config.ts:6`); its own default is still vitest's 5 s.
- Time-dependent fixtures run on a held clock.
- An absence is asserted only after a positive signal, never after a fixed tick.

The hosts make load rarer. These fixes make it harmless.

| Task | Verdict | What |
|---|---|---|
| **BOB-124** board.test timeouts at 5000 ms | **fix** | `packages/broker/vitest.config.ts` gets `testTimeout: 30_000, hookTimeout: 30_000`, with the supervisor's comment. Done when the suite passes under §9's load run |
| **BOB-112** board-status "cuts a list at 100" | **fix** | BOB-124's timeout, and the 103 items are set up in one import (`board-export`) instead of 103 `create` round trips (`test/board-status.test.ts:200-202`). The assertion is unchanged |
| **BOB-165** board-scale timing assert | **delete** | The two `toBeLessThan(1000)` on ms (`test/board-scale.test.ts:106, 172`) go. The `console.log` lines stay as the measurement. Any other `performance.now()`/`Date.now()` limit asserted in the land's suites goes too (`grep`, listed in the commit). The scale tests keep their size and shape assertions |
| **BOB-160** dashboard tests, the clock per describe | **fix** | `test-ui/dashboard.test.ts` holds `Date` (`toFake: ["Date"]`) for the whole file, set before `iso()` stamps its fixtures (`:27`). The two per-describe holds (`:1690`, `:3162`) go |
| **BOB-88** dashboard "shows a CI run an agent waits on … (#6)" | **fix**, after BOB-160 | The test (`:2163`) builds its own fixture instead of reading state left by earlier tests. Done when it passes alone with `-t` and in 20 full runs (Peach's note) |
| **BOB-114** upgrade tests assert absences after `tick(20)` | **fix** | `test/upgrade.test.ts:96, 330, 597, 657`: wait for the positive signal first (the build gate is reached, the reply has arrived), then assert the absences. The other `tick(20)` waits in `copies`, `requester` and `lead` are checked against the same rule, and the ones that assert an absence are fixed the same way, listed in the commit |

None of them is deleted as a test. BOB-165 loses only its timing asserts.

## 8. For Casper

**ADR 0020 is Proposed.** Accepting it is Casper's, not mine. Build A doesn't need it. Build B waits
on it, and so does any release that turns placement on.

My readings of his ruling that need his yes:

1. **"Fall-back to the Mac" means the Mac is used only when no Linux host can take the land.**
   That happens when none answers, none has a grant for the project, the project hasn't declared
   Linux, or the project is held. When the hosts are up but busy, the land queues on the host with
   the shortest queue, and the Mac isn't used even if it is idle. *The other reading:* the Mac is one
   more machine with room, ranked last. That would use an idle Mac sooner, but a land would land
   back on a Mac that loads up mid-run, which is the case BOB-190 exists for. I recommend the first
   reading.
2. **"Lands and checks" means the land's checks.** A worker's own test runs before it commits (its
   Bash, the `run` tool) stay on its laptop. They need the uncommitted tree, and only commits travel.
   Moving those is "agents' own work", which comes later.
3. **The declaration is Casper's config:** `land.linux: true` on the project, in the placer's
   `supervisor.yaml`. The default is false, so nothing moves until he sets it. The host's own
   `supervisor.yaml` must also list the project, with `land` and `prepare`, and grant
   `land: [project]` to `supervisor@mbp-1`. **The host needs push rights** to the project's remote
   (a deploy key or `gh auth`), because its land command pushes. That is his to set up on ubu1 and
   ubu2.

Config, all Casper's (`~/.config/bobnet/supervisor.yaml`):

```yaml
# mbp-1 (placer)
land_hosts: [ubu1, ubu2]           # in preference order for ties
projects:
  bobnet:
    land: { command: [...], target: origin/v2, linux: true }

# ubu1 (host)
land_room_load: 0.7
remote:
  "supervisor@mbp-1": { land: [bobnet] }
projects:
  bobnet:
    path: ~/Code/bobnet-mcp         # its clone; land worktrees go under state_dir
    land: { command: [...], target: origin/v2, prepare: [pnpm, install, --frozen-lockfile] }
```

Helix's Linux declaration is Casper's and Helix's lead's to make: its land needs Postgres and
browsers on the host. BobNet doesn't decide it.

## 9. Builds

About 7 tasks each. Two builds and a review, as Casper's size said.

**Build A: fails only for real** (no ADR needed, and it can start at once). The six tasks, in this order:

| # | Task | Acceptance |
|---|---|---|
| A1 | **BOB-124**: broker test and hook timeouts of 30 s | The board.test cases named in BOB-124 pass under the load run |
| A2 | **BOB-112**: the 103-item setup in one import | The test passes alone and under the load run, and its assertions are unchanged |
| A3 | **BOB-165**: delete the wall-clock asserts in the land's suites | `grep` finds no `toBeLessThan` on a measured duration in `packages/*/test*`. The measurements are still logged |
| A4 | **BOB-160**: `Date` held for the whole dashboard test file | No per-describe hold is left, and a fixture stamped at load matches minute-granular text two minutes later |
| A5 | **BOB-88**: the CI-run test builds its own fixture | It passes alone with `-t` and in 20 full runs |
| A6 | **BOB-114**: absences asserted after a positive signal | The four named places, plus any other found in `copies`, `requester` and `lead`, listed |

**The build's acceptance (Peach):** 10 runs in a row of `pnpm -r test` are green on mbp-1 while a
second `pnpm -r test` runs beside them (the load run). Then once on ubu1, by poe@ubu1, without the
push. That is the check that BobNet's land can run on Linux before Casper sets `linux: true`.

**Build B: lands placed by load** (needs ADR 0020 accepted). New tasks for Peach to create:

| # | Task | Acceptance |
|---|---|---|
| B1 | **Protocol**: `room`, `land` and `land_status` v2 ops, the `land` event, and the snapshot's optional `platform`/`cpus`/`load_per_core`/`slots` | Wire tests. An old target refuses the new ops as a bad request (the additive rule), and an old snapshot parses |
| B2 | **Config**: `land_hosts`, `land_room_load`, `land.linux`, `land.prepare`, the `remote` entry's `land: [projects]` | Parse tests. A grant for a project that isn't configured is refused, as `spawn`'s is (`config.ts:549`) |
| B3 | **Host, serving**: `room`, and `land` accepted into the slot as `remote:<laptop>/<worker>`; the land worktree per project and slot; fetch, sha check, reset and clean | A FakeNetwork test: a land of a pushed ref runs in the host's slot, and a wrong sha or repo is refused before the slot |
| B4 | **Host, running**: prepare, env, tip check and rebase as `author`, the command, classification, events, the 24 h store, `land_status`, `lost` at start | Each outcome, landed, held, stale (both kinds), flaky, failed and refused, arrives as an `ended` event |
| B5 | **Placer**: §3's choice, the ref push and delete, the start-up sweep, finishing as a local land (§4, step 6), `slot_run` named `land@<host>`, the worker's first line | Tests: two hosts, the one with room and the lower load wins; none with room queues on the shortest queue; held, no `linux` or no hosts → Mac; one refusal → the next host |
| B6 | **Failures**: §6's table, the git check and **lost** | One test per row, on the FakeNetwork |
| B7 | **Dashboard**: load and slot on the Laptops card (Daisy's line first) | Shown for a supervisor that reports them, and nothing for one that doesn't; it works at phone width |

**The build's acceptance on the real broker** (poe@ubu1 and Casper's config): one BobNet land from
mbp-1 runs on ubu1, lands on `v2`, and shows `land@ubu1` on the board. One land with ubu1 stopped
falls back to the Mac and says why.

**After build B**, at review: I bring the library's `.c4` up to date with the land path between
supervisors.

**Review:** one session over both builds, for ADR 0002 and 0020 conformance, as BOB-188's was.

## Not in R4

- Placing agents' own work (workers, sessions) on hosts (reading 2).
- Ranking the Mac by load (reading 1).
- More than one land worktree per project per slot, a shared cache between hosts, or a host that
  is a Mac.
