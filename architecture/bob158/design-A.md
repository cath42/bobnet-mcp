# BOB-158 design A: poe changes a laptop's supervisor.yaml remotely

Toad, 2026-11-30. Session `BOB-158 design A`. Line numbers are at v2 bc3c577 (rc.63).
The decision is ADR 0021 (proposed): `library/decisions/0021-remote-config-change-with-trial-start.md`.

## 0. What Casper asked, as a check

- "The supervisor.yaml is yours buddy" (2026-11-22): poe may change the file on every laptop.
- Q-25 (2026-11-29): the op restarts the **supervisor service**, never the machine, and needs no login. If the
  supervisor doesn't come back, **the backup is put back automatically**. Restart **when idle**; "now" only when
  poe asks for it.
- The standing line (Mario's brief): policy rules that touch security or credentials stay Casper's (§5).

Done means: poe sends one op, the laptop backs up, checks, applies at idle, restarts its service, and either
says "applied" or puts the old file back by itself and says "rolled back". No hand on the laptop.

## 1. What is there today

- **The config is read once, at start** (`bin.ts:57`), and so is the guard's list (`bin.ts:81`). A change
  takes effect only on a restart, so the op is a restart, like `upgrade`.
- **`upgrade` already restarts the service on request** (ADR 0008): wait for idle or not
  (`supervisor.ts:2464`), hold new work, drain the outbox, exit 75 (`upgrade.ts:18`), and launchd or systemd
  start it again 10 s later. Its events (`RemoteUpgrade`, `remote.ts:132`) come once per stage.
- **The preflight** is `check.ts:90`: the three configs parse under the release's schemas, plus the engines and
  the claude binary. It reads `<dir>/supervisor.yaml` by path.
- **ADR 0008 §6 has no automatic rollback**: a release that passes the preflight and then crashes at start
  loops, and a person puts `current` back. That was right for code. For a config change the code doesn't
  change, so the release that is running, known good, can roll its own file back (§4). That is the new pattern,
  and why there is an ADR.
- **The guard** (`policy.ts:355`, `builtin:supervisor`) denies every worker, the orchestrator lead included, any
  touch of the config folder, `<root>` and `upgrade.repo` (`config.ts:472`).
- **Grants** are per requester address in `remote` (`config.ts:244`): `spawn`, `upgrade`, `cleanup`, `land`.

## 2. The op

### 2.1 Wire (`packages/protocol/src/remote.ts`, additive)

| Op | Fields | Answers |
|---|---|---|
| `config` | `base?`: sha256 hex of the file the change was made against; exactly one of `patch` or `file`; `restart?`: `"when_idle"` (default) or `"now"`; `ruling?`: `{ ref }` (a `Q-n` or `A-n`) or `{ words, where, when }` | at once, after every check (§2.4): `ok: true` with `backup`, `from`, `to` (the two hashes), `class`, `diff`, `restart`; or `ok: false` with every reason |
| `config_show` | none | `text` (env values redacted, §2.3), `sha256` of the file as it is, `backups`: the newest 20 names |

- `patch`: an array of at most 50 `{ path: (string | int)[], set: <json> }` or `{ path, unset: true }`.
- `file`: the whole new text, at most 64 KB.
- **The event** `{ v: 2, event: "config", req, stage, backup, … }` is a new loose schema `RemoteConfig`, routed
  before `RemoteEvent` as `RemoteUpgrade` is. Its stages:
  - `waiting`, with `waiting_on`, as upgrade's `installed`;
  - `restarting`;
  - `applied`, with `diff`;
  - `rolled_back`, with `step` and `error`: the start step that failed;
  - `failed`, with `step` and `error`: it never restarted onto the new file (superseded, the file changed
    under it, the preflight failed again at the switch, or a restart before the switch).
- An older target refuses the unknown op as a bad request. An older requester drops the unknown event. This is
  ADR 0007 §2's rule, as for `upgrade`.

### 2.2 Who may

- **The tools.** `change_supervisor_config { laptop, patch | file, base?, restart?, ruling? }` and
  `show_supervisor_config { laptop }` are on the orchestrator's MCP. Both go in `ORCHESTRATOR_ONLY`
  (`mcp.ts:237`), so a lead worker never has them, and a lead's call is refused, as for `upgrade_supervisor`.
- **Another laptop.** The tool sends a `v: 2` request as this laptop's supervisor. The target takes it only from
  an address whose entry has the new grant **`config: true`** (default false, its own key beside `upgrade`).
  On ubu1 that is `remote."supervisor@mbp-1".config: true`. Casper adds it by hand once (§7).
- **Its own laptop.** In process, on the same code path, with `orchestrator` as the requester. It needs no
  grant: the tool's token is the authority (ADR 0008, ruling 2).
- **Workers.** Nothing changes for them. They have no tool for it, and the guard still denies the config folder.
  The backups, the staged file and the marker (§3) all live inside that folder, so the guard covers them with no
  new rule.

### 2.3 What "patch" means

- **A list of set and unset paths on the YAML document, never a text diff.** The target reads the file with
  `yaml`'s `parseDocument`, applies each step with `setIn` or `deleteIn`, and writes `doc.toString()`.
  - So Casper's comments and the order of the rest of the file stay as they were.
  - A path creates the maps it needs. A sequence index past the end is refused, and so is a path through a
    scalar.
  - Example, the BOB-127 line: `{ path: ["projects", "helix", "rebase", "onto"], set: "origin/main" }`.
- **A whole file** is the other form: for a new laptop (ubu2) or a rewrite. It needs `base`, so it can't
  overwrite a file poe hasn't seen. A patch may carry `base` too, and then it is checked the same way.
- **Credentials don't travel.**
  - `config_show` replaces each value under an `env` map with `<redacted>`.
  - In a whole `file`, an `env` value that is exactly `<redacted>` is taken from the current file at the same
    path. If the current file has no value there, it is refused.
  - So show, edit and send round-trips without a secret on the wire. The `diff` in replies, events and the audit
    is of the redacted texts.
  - A real env value poe sends is Casper's class (§5), and the supervisor's `withholdBody` still applies to what
    goes back.

### 2.4 The checks, all before the reply

They run in this order, and a refusal lists every reason it found:

1. the grant (§2.2), and no other config change or upgrade under way (one restart at a time, §3.1);
2. `base`, if given, equals the sha256 of the current file;
3. the patch applies, or the file isn't too big;
4. the class of every changed key (§5): no `hand` key; `casper` keys only with a `ruling`;
5. **the same preflight as start**, on the new text. `preflight()` takes the supervisor.yaml text as an argument
   (today it reads `<dir>/supervisor.yaml`), with the real `policy.yaml` and `config.json` beside it.
   - It also does what start does next with a parsed config: `strandedState`, and
     `Policy.load(dir, guardedFolders(new))`.
   - It runs in process. The code is the running release's, so `bin.ts check` in a child adds nothing.

- **The reply** names the backup path it will write: `<dir>/backups/supervisor.yaml.<UTC yyyymmddThhmmss>.<req8>`.
- Then the new text is written to `<dir>/supervisor.yaml.staged` (mode 0600), with a marker (§3) at
  `waiting`.

## 3. Apply, restart, health, rollback

### 3.1 The marker

The marker is `<dir>/supervisor.yaml.change.json`: `{ req, requester, backup, from, to, restart, ruling?, stage,
at, pid?, error? }`.

- **It lives in the config dir, not in `state_dir`.** It must be read before the config is (§3.3), and the file
  being changed could name another `state_dir`. In any case, `state_dir` is a `hand` key (§5).
- **One restart at a time.** A config change is refused while an upgrade is under way, and the other way round,
  each saying which one.
  - A new `config` replaces one still `waiting`, which ends `failed`, "superseded", as upgrade's does.

### 3.2 Restart timing: upgrade's, shared

- `when_idle` (default) and `now` mean exactly what they mean for `upgrade`. They use the same
  `upgradeWaitingOn` (`supervisor.ts:2464`), poked on each worker end, run end and request finish:
  - `when_idle` waits for workers, runs in a slot, and remote requests in progress;
  - `now` doesn't wait for workers (they are orphaned), but still waits for a run in a slot and for requests.
- **One addition for land hosts (ADR 0020).** The wait also counts the host's **queued** lands, not only the run
  in the slot. A restart would end them `lost`. The same fix serves `upgrade`.
- No `"no"`: a file that is written but not restarted onto would have no trial and no rollback.
- A live lead holds `when_idle`, as in ADR 0008 ruling 7, and the `waiting` event names it.

### 3.3 The switch (at idle), then the trial start

At idle, the running supervisor does this:

1. Checks `base` again against the file now, and runs the preflight again on the staged text. Either can fail,
   and then the change ends `failed` and nothing is written.
2. Copies the current file to the backup path (0600). It keeps the newest 20 backups.
3. Sets the marker to `restarting`, then renames `supervisor.yaml.staged` over `supervisor.yaml` (atomic).
4. Holds new work, emits `restarting`, drains the outbox for up to 15 s, and exits 75. These are upgrade's steps
   4 and 5 (`hold`, `drain`, `restart`).

The service manager starts it 10 s later. The new process's **first step in `bin.ts`, before
`loadSupervisorConfig` (`bin.ts:57`)**, is `configTrial(dir)`:

| Marker stage at boot | What it does |
|---|---|
| none | starts as today |
| `waiting` | a restart before the switch: the staged file is removed, the marker ends `failed` ("restarted before the switch"), and it starts on the unchanged file |
| `restarting` | **the trial**: the marker goes to `trying` with this pid, a 120 s health timer starts, and it starts on the new file |
| `trying` | the trial process died before it was healthy (a crash, a kill, an uncaught error): it **rolls back** at once, before reading the config |
| `rolled_back` | starts on the restored file; once healthy, reports `rolled_back` |

**The health check that decides it.** The new process is healthy when all three hold within **120 s** of its
start:

- `supervisor.start()` resolved (`bin.ts:123`);
- the MCP server is listening (`bin.ts:137`);
- it has registered with the broker once (`onReady`, `bin.ts:92`).

Registration is in the check because it is how poe sees the laptop at all. A broker outage in those 120 s rolls
back to a file that worked, which is safe, and the reason says so.

**Rollback** happens when start throws, the MCP listen fails, an uncaught exception or rejection arrives during
the trial, or the timer fires. Then:

1. Copy the backup over `supervisor.yaml` (temp file and rename).
2. Set the marker to `rolled_back`, with `step` and `error`.
3. Exit 1.

The service manager starts it again 10 s later on the old file. This is the service, never the machine, and it
needs no login (Q-25).

**Healthy.** The process emits `applied` with the diff (redacted), audits it, and removes the marker. After a
rollback, the old-file process emits `rolled_back` once it is healthy, the same way.

**What it can't save.**
- A process that hangs so hard that its own timer never fires. The service manager doesn't restart a live
  process.
- An old file that no longer starts either.

In both cases the requester's overdue notice, below, tells poe. Rolling back by hand is
`cp <backup> ~/.config/bobnet/supervisor.yaml`, then restarting the service. That needs Casper, or a poe with a
shell on the laptop.

### 3.4 The requester

- It routes `event: "config"` like an upgrade's (`supervisor.ts:2577`): only from the address the request went
  to, only for a `req` it sent, and the orchestrator is told once per stage.
- It reuses the `remote_upgrades` bookkeeping with an `op` column, or a sibling table. That is the build's
  choice.
- Notices, for example:
  - "ubu1: supervisor.yaml change applied (backup …)";
  - "ubu1: supervisor.yaml change rolled back at start: listen EADDRINUSE 7425 (backup restored …)";
  - "ubu1: supervisor.yaml change not applied: the file changed under it".
- **Overdue.** If neither `applied` nor `rolled_back` arrives within 10 min of `restarting`, the orchestrator is
  told once, with the backup path. This rides the 5-minute loop, as upgrade's does.

## 4. The audit line

Every step is a `store.audit` row on the target, with action `remote:config` and actor = the requester's address
(or `orchestrator`). Its detail has these fields:

- `message` (the req), `ok`, `from` and `to` (the hashes), `backup`, `class`;
- `ruling` (when given), `restart`, `stage`, `error`;
- `diff`: redacted, capped at 4 KB.

The requester audits what it sent and each event it got, as for `upgrade` (`supervisor.ts:2474`). The audit and
the diff are AC5's evidence.

## 5. Which keys are poe's, which are Casper's

**The op refuses rather than flags.** Each changed leaf path (from comparing the old and new parsed YAML,
before zod's defaults) has a class. The highest class wins.

| Class | The op | Keys |
|---|---|---|
| `hand` | always refused: the laptop's identity on BobNet and its trust roots; a mistake here the op could not undo | `name`, `orchestrator`, `team`, `state_dir`, all of `upgrade`, `remote.*.upgrade`, `remote.*.config` |
| `casper` | refused unless the request carries Casper's `ruling` (ADR 0018's shape), which is recorded in the marker, the audit and every event | the rest of `remote` (an entry, `spawn`, `cleanup`, `land`); `sandbox_write`; in a project or a role: `sandbox`, `sandbox_localhost`, `permission_mode`, `write_roots`, `tools`, `allowed_tools`, `disallowed_tools`, `mcp`, `env`, `dir`, `path`, `lead`, `orchestrator`; `runs`; `land.command`, `land.env_command`, `land.requires_env`, `land.prepare` |
| `poe` | applied | everything else: `concurrency`, the stall and timeout minutes, `mcp_port`, `run_slots`, `land_hosts`, `land_room_load`, `consult*`, `remote_control`, `cleanup`, `board_backup`; in a project: `priority`, `model`, `effort`, `models`, `max_effort`, `team`, `orchestrator_dir`, `memory_dir`, `land.timeout_minutes`, `held_exit`, `flaky_exit`, `target`, `linux`, `rebase`, `hold_file`, `backlog`, `board`, `consult`; in a role: `name`, `purpose`, the power keys, `memory_dir`, `remote_control` |

- **Why `casper` is what it is.** Each of those keys widens what a worker or another laptop may do here. Either
  it is who may act (`remote`), how a worker is contained (sandbox, mode, tools, write roots, `dir`, `path`,
  `lead`, `orchestrator`), or it is a command the supervisor runs outside the sandbox, or a credential (`env`,
  `env_command`).
- **The table is fail-closed.** It is one table in code, keyed by schema path with `*` for a map key. A test
  walks `SupervisorFile`'s zod shape and fails on any leaf the table doesn't classify, so a new config key can't
  land as `poe` by default.
- **The ruling isn't verified on the laptop.** The supervisor has no board read today, and the grant already
  trusts the requester. Its job is to make poe ask first, and to leave the record. Checking it against the board
  is a later option (§10, question 2).
- **`policy.yaml` and `config.json` are out of reach.** The op writes `supervisor.yaml` and nothing else.

## 6. A broker deploy? No

- The ops, the replies and the event are `v: 2` message bodies. The broker carries them as it carries
  `upgrade`'s (ADR 0008 §2; ADR 0007 §2).
- No board or schema change is needed. The ruling is carried, not looked up.
- **DoD 3:** a release, and a supervisor restart on mbp-1 and ubu1 (by `upgrade_supervisor`). No broker deploy.

## 7. Rolling it out, and the first real use

1. Mario cuts the rc. poe upgrades mbp-1 and ubu1 to it.
2. **Casper, once, by hand on ubu1:** adds `config: true` to `remote."supervisor@mbp-1"`. This is the
   bootstrap, the same as ADR 0008 §7. The `config` grant is a `hand` key, so the op can never grant it.
3. **The first real use is BOB-190's placement config** (`architecture/bob190/design-A.md` §8):
   - **On mbp-1**, in process: `land_hosts: [ubu1]` and `projects.bobnet.land.linux: true`. Both are `poe`
     keys.
   - **On ubu1**: `land_room_load`, `projects.bobnet` with its `path`, `land.command`, `target` and `prepare`,
     and `remote."supervisor@mbp-1".land: [bobnet]`. These are `casper` keys, so poe asks Casper once, with the
     redacted diff (board_ask), and sends his answer as the `ruling`.
   - Evidence: both laptops' `remote:config` audit lines and the diffs.
4. Push rights on ubu1 (a deploy key or `gh auth`) are Casper's, outside the op (ADR 0020).

## 8. Tests, per criterion

| AC | Test |
|---|---|
| AC1 | The tool: a lead worker's call is refused, and both tools are in `ORCHESTRATOR_ONLY`. A `v: 2` `config` from an address with no `config` grant is refused, and so is one with `spawn` or `upgrade` only. A worker's Bash and Write on `supervisor.yaml`, `backups/…`, `supervisor.yaml.staged` and the marker are denied `builtin:supervisor` by a **real** `Policy.load(dir, guardedFolders(config))` on a temp config dir. A worker's tool list has neither tool |
| AC2 | A good patch: the backup is byte-equal to the old file, the reply names it, and the comments survive. A bad file (`concurrency: 0`), a bad patch (a path through a scalar), a stale `base`, a `hand` key, and a `casper` key with no ruling: each is refused, nothing is written, and the reply says why. A whole `file` with `<redacted>` env values gets the current ones |
| AC3 | **Testable.** A file that passes the preflight and fails at start: `mcp_port` set to a port the test holds. `configTrial` and the boot steps are run as bin.ts runs them, with a real listen. The listen fails, the backup is restored, the marker is `rolled_back`, and the next boot reports `rolled_back` with the EADDRINUSE step. A second test kills the trial process before it is healthy (marker left `trying`): the next boot rolls back before reading the config. A third test is the 120 s timer, with a fake clock. The service manager's own restart is not re-tested: it is exit 75 or 1 under the existing unit and plist (ADR 0008's tests) |
| AC4 | `when_idle` waits on a running worker, and the `waiting` event names it. `now` doesn't wait for it but waits for a slot run. A queued host land holds both. The reply has `backup`. Each stage writes a `remote:config` audit row, and the test asserts it |
| AC5 | Live, after the rc: §7.3 on mbp-1 and ubu1. The evidence is the audit lines and the diffs. Peach rewrites AC5 from BOB-127 to this |

## 9. BOB-77 and BOB-127: back to the backlog

- **BOB-127** ("a worker spawned on ubu1 has no rebase tool") needs no code. It is ubu1's helix project missing
  `rebase: { onto: origin/main }`, a `poe` key. Once this op is live it is one `change_supervisor_config`, which
  is ops, not a build task. Workers on ubu1 matter less since BOB-190 moved lands rather than workers. **It goes
  back to the backlog, unparented**, as a chore for poe after the rc.
- **BOB-77** ("`*` for remote spawn", and following or stopping workers it didn't spawn) widens a grant's
  meaning in `config.ts` and the remote-op authority. That is a separate decision, Casper's, with its own tests,
  and nothing in this op needs it. **It goes back to the backlog, unparented.** Once built, setting `*` on ubu1
  would be a `casper` key through this op.

## 10. Size and open questions

**Size:** two builds of about 6 tasks, then a review. That is at the top of BOB-158's "small to medium". It is
not more than two builds.

Open questions:
1. **The grant.** Should `upgrade: true` imply `config`? I recommend a separate grant, as built: config
   reaches the sandbox and commands, while an upgrade only installs a tag on the line. Casper's call, as part of
   ADR 0021.
2. **The ruling** is recorded, not checked against the board. Checking it later would need a board read from
   the supervisor, which is a new path.
3. **The class table.** Casper may want some `casper` keys to be `poe` (say `land.prepare`), or the other way
   round. ADR 0021 asks him to accept the table as written.

## For Peach

**Outcome.** poe changes any laptop's `supervisor.yaml` with one op, and the laptop backs it up, checks it,
restarts its supervisor service when idle, and puts the old file back by itself if the supervisor doesn't come
back. Keys that touch security or credentials still need Casper's ruling, and workers still can't touch the file.

**Feature criteria** (to replace AC1-AC5; the DoD stays, with DoD 3 answered "no broker deploy"):
1. Only the orchestrator can change or show a laptop's `supervisor.yaml`, by patch or whole file: on its own
   laptop in process, and on another only with that laptop's `config: true` grant. Workers and leads are refused,
   and the builtin guard still denies the config folder, backups included. Evidence: tests, one with the real guard.
2. Before any change the laptop checks the new file with the same preflight as start, and refuses a file that
   fails it, a stale base, a key that is hand-only, or a key that is Casper's without his ruling, saying why.
   Nothing is written on a refusal. Evidence: tests of a good file and of each refusal.
3. The change is applied at idle (or now), after a backup. If the supervisor isn't healthy within 120 s of the
   restart (started, MCP listening, registered), the backup is put back and the service restarted on it, and the
   result says "rolled back" with the reason. Evidence: a test with a file that passes the preflight and fails
   at start (a port in use), and one where the trial process dies.
4. The result is applied, refused or rolled back, with the backup's path. Every stage is a `remote:config`
   audit line on the laptop, with the redacted diff. Evidence: tests of both timings and the audit lines.
5. Used for real once, after the rc: poe applies BOB-190's placement config on mbp-1 and on ubu1 (ubu1's with
   Casper's ruling), with no hand edit beyond Casper's one-time `config` grant on ubu1. Evidence: the audit
   lines and the diffs.

**Not in scope:** `policy.yaml`, `config.json`, the unit or plist, and the machine; BOB-77 (`*` grants);
BOB-127's config line itself (ops after the rc); checking a ruling against the board; the dashboard (no
Daisy).

**Casper's action:** add `config: true` to `remote."supervisor@mbp-1"` on ubu1 once the rc is there, and
accept or reject ADR 0021.

### Build A: the op, up to the reply (Luigi)

| # | Task | Criteria |
|---|---|---|
| A1 | Protocol: `config` and `config_show` ops, the `RemoteConfig` event | The schemas as in §2.1. Additive: an older target's `.strict()` refuses the op, and an older requester drops the event (tests of both) |
| A2 | The `config` grant and who may | `remote.*.config: true`, default false, and the refine counts it. Both tools are in `ORCHESTRATOR_ONLY`, and a lead is refused. A remote `config` without the grant is refused. A worker's Bash and Write on the config folder, backups, staged file and marker are denied by a real `Policy` (AC1) |
| A3 | The change: patch and whole file | `setIn` and `deleteIn` on `parseDocument`, so comments stay. The path rules of §2.3. `base` as sha256. Caps: 50 steps, 64 KB. `<redacted>` env values come from the current file. The diff is redacted and capped at 4 KB |
| A4 | Key classes | The §5 table in one place. A test walks `SupervisorFile`'s shape and fails on an unclassified leaf. `hand` is refused, and `casper` without a ruling is refused, each naming the keys |
| A5 | The preflight on the new text | `preflight()` takes the supervisor.yaml text, plus `strandedState` and `Policy.load(dir, guardedFolders(new))`. A refusal lists every problem. A bad file writes nothing (AC2) |
| A6 | `config_show` | It returns the text with env values `<redacted>`, the sha256, and the newest 20 backups. Test: no env value appears in the reply |
| A7 | The tools and the audit | `change_supervisor_config` and `show_supervisor_config`: in process here, `v: 2` there. The reply names the backup path, and the staged file and the marker go to `waiting`. Each step is a `remote:config` audit row (§4). An older target's "bad request: op" gets "upgrade it first" |

### Build B: the restart, the trial and the rollback (Luigi)

| # | Task | Criteria |
|---|---|---|
| B1 | Restart timing, shared with upgrade | One restart at a time: config and upgrade refuse each other, and a new config supersedes a waiting one. `when_idle` and `now` use `upgradeWaitingOn`. Queued host lands count for both ops (ADR 0020). `waiting` names what it waits on (AC4) |
| B2 | The switch | At idle: `base` and the preflight again, the backup (0600, newest 20 kept), the marker to `restarting`, an atomic rename, then upgrade's hold, drain and exit 75. A failure at the switch ends `failed` and writes nothing |
| B3 | The trial start in bin.ts | `configTrial(dir)` runs before `loadSupervisorConfig`, with the §3.3 table. Healthy is start, MCP listening and registered within 120 s. Rollback on a throw, a failed listen, an uncaught error, the timer, or a `trying` found at boot: restore, mark, exit 1 |
| B4 | The outcome events | `applied` (with the diff) and `rolled_back` once healthy, `failed` for a restart before the switch. The marker is removed at the end. Every stage is audited |
| B5 | The requester | It routes `event: "config"` from the asked address for a sent req, and tells the orchestrator once per stage. Overdue at 10 min after `restarting`, with the backup path. Notices as in §3.4 |
| B6 | AC3's tests | A port held by the test makes start fail, and the backup is restored and reported `rolled_back`. A killed trial (`trying` at boot) rolls back before the config is read. The 120 s timer is tested with a fake clock |

**Review (Toad):** the protocol, the guard and the class table, then DoD 2's sign-off. Build A can start once R4
is otherwise done. Nothing in R5 starts before R4 is complete.
