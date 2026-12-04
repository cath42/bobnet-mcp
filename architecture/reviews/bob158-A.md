# BOB-158 review A: remote supervisor.yaml change (builds A and B)

Toad, 2026-12-04. One review over build A (`e3a7dbd..6134115`, BOB-306..312) and build B (`4650bda..1a32c12`,
BOB-313..318) on v2, against `architecture/bob158/design-A.md` and ADR 0021. I read both diffs, Luigi's handoffs
(w_36177a6d, w_04998800) and the close notes. I did not rerun the suite; both lands ran `pnpm -r typecheck` and
`pnpm -r test` green (supervisor 794 tests). Line numbers are at v2 3a56afa.

**Verdict: pass with two majors (M1, M2).** Both are the key class table, and both errors are in my own design's
§5 table: a `poe` key that the op should not apply without Casper (M1) or at all (M2). Each fix is one line in
`KEY_CLASS` plus a test, and both should land before rc.65. The protocol, the guard, and the trial and rollback
order are signed off (DoD 2, below). The minors can wait for a later build. There is no blocker.

ADR 0021 is now `accepted` (Casper, Q-31 a, 2026-12-03). Its Consequences record what this review settles about
the table and the size cap. Every change there is stricter than the table Casper accepted, so the table is still
fail-closed.

## What holds

- **The protocol is additive.** `config` and `config_show` are new members of `RemoteRequestV2`. Both are
  `.strict()`, and `config` is refined to "exactly one of patch or file" and "base with a whole file"
  (`protocol/src/remote.ts:122-138`).
  - An older target refuses an unknown op as `bad request: op`. The requester turns that into "upgrade it
    first", for both tools (test "an older target's 'bad request: op'").
  - `RemoteConfig` is a loose event, routed before `RemoteEvent` the same way `RemoteUpgrade` is
    (`supervisor.ts:1605-1618`). An older requester never sent a config change, and its `RemoteEvent` refuses
    the event anyway, so it is dropped (protocol test).
  - The wire `CONFIG_STAGES` is the design's five. The marker's extra `trying` stays on disk.
  - No broker or board change, so DoD 3 still holds: a release and a restart, no deploy.
- **Who may.**
  - Both tools are in `ORCHESTRATOR_ONLY`, and each handler also refuses a lead by name (`mcp.ts:513-528`).
  - A remote request needs `remoteConfig`, its own grant, which `upgrade` never implies (`supervisor.ts:2461`).
    It is tested with spawn-only, upgrade-only and unlisted requesters.
  - The in-process path parses the tool's arguments with the wire's own schema, so the checks are the same on
    either path.
- **The guard.** The test uses a real `Policy.load(dir, guardedFolders(...))` (`config-change.test.ts:211`). It
  denies `builtin:supervisor` for Write, Edit and Bash (`cp`, `cat`) on `supervisor.yaml`, a backup, the staged
  file and the marker, both for a worker whose write roots include the config folder and for the orchestrator
  lead.
  - The OS sandbox denies reading the config folder too (`worker.ts:249`).
  - `writeAtomic`'s temporary files are created beside their targets, inside the folder.
  - I checked whether a `poe` key could widen where a worker writes. `memory_dir` doesn't:
    `builtin:write-scope` (`policy.ts:365`) still limits Write and Edit to the write roots.
- **The checks before the reply** follow §2.4.
  - Every check runs, and the refusal lists every problem it found.
  - Nothing is written before `stageChange`.
  - The preflight takes the new text and does what start does with it: the stranded state, the cleanup paths,
    `Policy.load` under the new config's guard, and `config.json` (`check.ts:107`).
  - The `bin.ts check` CLI now runs the same checks, which is a fix in its own right.
- **Credentials.**
  - `redact` and `restoreRedacted` cover every `env` map, `runs.*.env` included.
  - A `<redacted>` value that the current file has no value for is refused.
  - Diffs are of redacted texts, so no env value appears in a reply, an event or the audit (tested on the wire).
- **The switch** (`config-restart.ts:127-169`) runs §3.3's steps in order:
  1. `from` and `to` are checked against the files, and the preflight runs again.
  2. The backup is written (0600) and its folder made (0700).
  3. The marker moves to `restarting`, then the staged file is renamed into place.
  4. Old backups are pruned; then the hold, the `restarting` event, the drain and the exit.
  - Every failure before the rename leaves the file untouched and removes the backup.
  - Everything from the readiness check to the hold is synchronous, so no worker can start between idle and
    the hold.
- **The trial in bin.ts.** The order is `configTrial`, then `loadSupervisorConfig` (`bin.ts:61-75`), then the
  stranded-state check, then `start` and `listen` under `trialStep` (`bin.ts:149`, `:163`).
  - `register` comes from `onReady` (`bin.ts:111`).
  - `whenHealthy` is set before `start`, so an early `onReady` isn't lost.
  - A trial process that dies in any step that isn't wrapped (`Policy.load`, `loadConfig`, the pid check)
    leaves the marker at `trying`, and the next boot rolls back. That is the design's safety net, and it covers
    every such step.
  - The uncaught-error hooks are removed once the process is healthy, so a later uncaught error is handled as it
    is today.
- **One restart at a time.**
  - A config change and an upgrade refuse each other, each saying which (`upgrade.ts:407`,
    `config-change.ts:449`).
  - Any marker blocks both, until its outcome is reported.
  - Queued host lands count for both ops (`supervisor.ts:2538`), and a land's `ended` pokes both.
- **The requester.**
  - It takes an event only from the address it asked, for a request it sent with `op: config`.
  - It tells the orchestrator once per stage.
  - It says an outcome is overdue once, 10 minutes after `restarting` with no outcome (`store.ts:824`).
- **The audit.** The request (accepted or refused) and every stage on the target are `remote:config` rows. The
  requester audits each event it gets.

## Deviations: rulings

| # | Deviation | Ruling |
|---|---|---|
| A1 | `projects.*.cleanup` is `casper` | **Accepted.** Its `runner` step deletes absolute folders outside the repository: an unsandboxed command in all but name. Recorded in ADR 0021. |
| A2 | `usage_hold_at` is `poe` | **Accepted.** It only holds work on this laptop. A bad value (1%) is undone by the same op, because the supervisor stays up. |
| A3 | Unknown keys are refused, not classed | **Accepted.** Fail-closed: this release would drop the key unread (`SupervisorFile` strips it), and the class of a newer release's key isn't known here. Send it after the upgrade. Only a *changed* unknown key is refused; one already in the file passes. |
| A4 | A remote whole `file` must fit one message (~15 KB of JSON); `config_show` is cut to fit | **Accepted.** The 16 KB body is the protocol's (`LIMITS.bodyChars`). The design's 64 KB ignored it, which was my error. In process the cap is still 64 KB. The wire's `CONFIG_FILE_MAX` can stay 64 KB, because the broker's body limit binds first. No chunking for now: a patch reaches any key, and a new laptop needs its first file and its `config` grant by hand anyway. See m5 for the cut show. |
| A5 | A list index may append (`set` at length) | Accepted. |
| A6-A10 | `class` in the marker; `keys` and `staged` in the reply; supersede done in A; the preflight CLI made equal to start; `configDir` required | Accepted. |
| B1 | A `remote_configs` table, not an `op` column | **Accepted.** The design left the choice to the build. It is the supervisor's SQLite, not the broker's, so `data-model.dbml` doesn't change. Neither it nor `remote_upgrades` is pruned. Both are a few rows a month. |
| B2 | The marker's `failed` stage | **Accepted.** Every boot outcome is reported in one place, once healthy. The wire's stages don't change. |
| B3 | `restarting` at boot with the rename not done ends `failed` | **Accepted.** This is a real hole in my §3.3 table. Without it the old file would be "tried" and reported `applied`. The test for it should check the positive condition instead (m2). |
| B4 | The restore fails: still `rolled_back`, with "restore it by hand" added | **Accepted, with m1.** It is right to exit 1 and leave a record. The notice, though, says "backup restored" on a restore that failed. |
| B5 | The hold reuses upgrade's, labelled "a changed supervisor.yaml" | Accepted. |

## Major

**M1. `projects.*.roles.*.name` is classed `poe`, but on a lead role the name decides whether the role is the
orchestrator.** `config-change.ts:102`; `config.ts:535`: `isOrchestrator = r.lead && name === orchestrator`, and
the clash check is skipped for it.
- Renaming any `lead: true` role to the project's orchestrator name gives that role the orchestrator's tools and
  "no policy rules but the guards" (`policy.ts:360`).
- That is a containment change made with a `poe` key, which is the very thing §5's `casper` class exists to stop.
- **Fix:** class `projects.*.roles.*.name` as `casper`. Add the path to the "§5's table as written" test, plus a
  test that a patch renaming a lead role, sent with no ruling, is refused and names the key.

**M2. `mcp_port` is classed `poe`, but the laptop's orchestrator reaches its supervisor tools at the fixed port
7425** (`README.md:136`, the `.mcp.json` entry).
- A change starts healthy and reports `applied`, and from then on the orchestrator's MCP client has no
  supervisor.
- If poe makes that change in process on its own laptop, it loses `change_supervisor_config` itself, so it
  cannot undo the change, and the laptop needs Casper's hands. That is exactly §5's definition of `hand`.
- **Fix:** class `mcp_port` as `hand` (`config-change.ts:46`) and move it in the test (`config-change.test.ts`,
  the `poe` list).

## Minor

- **m1. A failed restore is reported as restored.**
  - `rollBack` (`config-restart.ts:315-325`) appends "the backup couldn't be restored", but `configNotice`
    (`:402`) still ends with "(backup restored …)".
  - The next boot then runs on the new file, whose start may well have worked, under a `rolled_back` marker.
  - **Fix:** put `restored: false` in the marker and the event. Word the notice "rolled back, but the backup
    could NOT be restored: supervisor.yaml there is still the new file; cp … by hand".
  - Add a test: a missing backup at the rollback.
- **m2. Decide the `restarting` boot by the positive check.**
  - `config-restart.ts:356` treats `file == from && staged exists` as "rename not done", and anything else as a
    trial. So a missing staged file with the old file in place is "tried" and reported `applied`.
  - **Fix:**
    - file is `to`: try it.
    - file is `from`: `failed`, the rename not done.
    - otherwise (missing, or neither): try it, so the trial fails and the backup is restored.
  - Add a test for B3's case, which has none today.
- **m3. A change to an env value leaves no trace in the audit.**
  - Both sides of the diff are redacted, so the diff is empty, and `auditConfig` (`supervisor.ts:2665`) doesn't
    record `keys`.
  - So the AC9 evidence for an `env` change, a `casper` change, is a row that names no key.
  - **Fix:** add `keys`, the changed paths by class (names only), to the request row and to every event.
- **m4. A rollback after `start()` exits without the shutdown.**
  - The trial's `exit` is `process.exit(1)` (`bin.ts:61-67`), even when the timer or an uncaught error fires
    after `start()` resolved. By then queued spawns may be running, and they end as in a crash.
  - **Fix:** go through `shutdown(1)` once it is set, with a 15 s fallback to `process.exit(1)`.
  - An alternative is to keep `holdForRestart` until healthy during a trial.
- **m5. A cut `config_show` still hands out `sha256`.**
  - A whole file built from the cut head, with that `base`, passes the base check and drops the tail.
  - Only `casper` and `hand` keys would refuse that, so a tail of `poe` keys goes silently.
  - **Fix:** when `truncated`, leave `sha256` out of the reply (`supervisor.ts:334`). A patch needs no `base`.
- **m6. Two lead roles can both be the orchestrator** (`config.ts:535-537`).
  - Because `isOrchestrator` skips the clash check, two `lead: true` roles with the orchestrator's name both get
    its powers.
  - This predates BOB-158, and M1 keeps this op from creating it.
  - **Fix:** allow one orchestrator role per project. This is a backlog task, not this feature's.

## DoD 2: sign-off

- **The protocol: signed off.** It is additive both ways, as ADR 0007 §2 requires, with no broker change.
- **The guard: signed off.** Workers, the orchestrator lead included, are denied the config folder, the
  backups, the staged file and the marker by the real `Policy`, and the OS sandbox denies reading it.
- **Acceptance criteria.**
  - AC6-AC9 have test evidence, named per task in Luigi's handoffs (`config-change.test.ts` "A2"-"A7",
    `config-restart.test.ts` "B1"-"B6"; AC8's port-in-use, killed trial and fake-clock tests are in "B6").
  - AC7's "a key that is Casper's" holds once M1 and M2 land.
  - AC10 is live, after the rc (design §7), and is Peach's to check.
