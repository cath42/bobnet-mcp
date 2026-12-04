---
status: accepted
date: 2026-12-03
decision-makers: [Toad]
feature: BOB-158
---
# The orchestrator changes a laptop's supervisor.yaml by a remote op; the restarted supervisor tries the new file and rolls itself back

- **Status:** accepted (Casper, Q-31 a, 2026-12-03: as written, with its own `config` grant; proposed by Toad,
  2026-11-30). This is for BOB-158 (session `BOB-158 design A`). The build is `architecture/bob158/design-A.md`,
  built at v2 6134115 and 1a32c12, and reviewed in `architecture/reviews/bob158-A.md`. It extends ADR 0008 (the
  restart path) and amends §6 for config changes only. Line numbers are at bc3c577.

## Context

- **Casper's words.** "The supervisor.yaml is yours buddy" (2026-11-22). Q-25 (2026-11-29): the op restarts the
  supervisor **service**, never the machine, and needs no login. If it doesn't come back, the backup is put back
  automatically. Restart when idle, "now" only when poe asks.
- **The standing line.** Policy that touches security or credentials stays Casper's.
- **No sanctioned path today.** On ubu1, the `builtin:supervisor` guard (`policy.ts:355`) rightly stops a worker
  from touching `~/.config/bobnet`, and no op writes it.
- **The config is read once, at start** (`bin.ts:57`, `:81`), so any change is a restart.
  - `upgrade` already restarts on request: wait for idle, hold, drain, exit 75 (ADR 0008 §4,
    `supervisor.ts:2464`).
  - ADR 0008 §6 chose **no automatic rollback**, because the new code might not run at all.
- **What the file holds.** Next to tuning (concurrency, stall minutes, `land_hosts`), it holds the laptop's
  identity (`name`, `state_dir`), its trust roots (`upgrade.repo`, the `remote` grants), worker containment
  (`sandbox`, `write_roots`, `permission_mode`, `tools`), unsandboxed commands (`runs`, `land.*`) and
  credentials (`env`, `land.env_command`). See `config.ts:66-300`.

## Options

1. **Rewrite the file and restart, rolling back by hand** (ADR 0008 §6 as it is). This fails Q-25's "put back
   automatically", and on ubu1 nobody has hands.
2. **A watchdog outside releases** that restores the file after N failed starts. That is more machinery with its
   own upgrade path, which ADR 0008 already turned down.
3. **The running release tries the new file at its own start, and rolls back by itself.** A config change
   doesn't change the code. The release that starts is the one that ran on the old file, so its boot can judge
   the new file and put the old one back. That is the decision.
4. **On keys that touch security: flag, or refuse.** Flagging would apply the change and tell Casper after, so
   his rule would become a notice. Refusing unless his ruling comes with the request keeps the rule. A few keys
   are refused outright, because the op couldn't undo a mistake in them.

## Decision

1. **A `v: 2` op `config`** (a patch of set and unset YAML paths, or a whole file with `base`) and `config_show`
   (env values redacted). There is a new grant, `remote.<address>.config: true`, its own key, default false. The
   tools are orchestrator-only (`ORCHESTRATOR_ONLY`). On its own laptop the op runs in process with no grant, as
   in ADR 0008 ruling 2.
2. **Everything is checked before the reply.** That is the grant, `base`, the patch, the key class, and the same
   preflight as start (`check.ts:90`) run on the new text. The new file is written only at idle, after a backup
   in `<config dir>/backups/`.
3. **The trial start.** A marker in the config dir, never in `state_dir`, is read by `bin.ts` before the config.
   - The first boot on the new file must be healthy within 120 s: `start()` resolved, the MCP server listening,
     and registered with the broker.
   - On a throw, a failed listen, an uncaught error or the timer, it restores the backup, marks `rolled_back`, and
     exits 1. The service manager restarts it on the old file.
   - A boot that finds a trial left unconfirmed (the process died) rolls back before it reads the config.
   - The outcome is an event: `applied` or `rolled_back`, with the backup path. Every stage is audited as
     `remote:config`.
4. **Key classes, fail-closed.**
   - **`hand`, always refused:** `name`, `orchestrator`, `team`, `state_dir`, `upgrade`, `remote.*.upgrade` and
     `remote.*.config`.
   - **`casper`, refused without his recorded ruling:** the rest of `remote`, containment, unsandboxed commands
     and `env`. The ruling uses ADR 0018's shape and is recorded, not looked up.
   - **`poe`:** the rest.

   A test fails on any schema key the table doesn't classify.
5. **`upgrade` and `config` share one restart at a time**, and the same `when_idle` and `now`. A host's queued
   lands count as busy (ADR 0020).

## Consequences

- poe can tune any laptop with no hands there. A bad file costs about 2 minutes and a rollback, not a dead
  laptop.
- The automatic rollback is only for config. A release still rolls back by hand (ADR 0008 §6), because its own
  boot may not run.
- What it can't catch:
  - a boot that hangs past its own timer;
  - an old file that also no longer starts.

  For these, the requester's overdue notice after 10 min names the backup.
- Casper keeps the trust roots and the security keys. The cost is one board question per such change, and one
  hand edit per laptop to grant `config`. The op can't grant itself.
- No broker change. The bodies are `v: 2` messages. An older target refuses the op, and an older requester drops
  the event.
- The class table must be kept up as `supervisor.yaml` grows. The test makes that a failing build, not a silent
  `poe` key.
- **Settled at review A (2026-12-04), each stricter than the table, so still fail-closed:**
  - `projects.*.cleanup` is `casper`: its `runner` step deletes folders outside the repository.
  - `projects.*.roles.*.name` is `casper`: on a lead role, the name decides whether it is the orchestrator
    (`config.ts:535`).
  - `mcp_port` is `hand`: the laptop's orchestrator reaches its tools at the fixed port, so a change could cut
    poe off from the op that would undo it.
  - `usage_hold_at` (added after the design) is `poe`.
  - A key this release's schema doesn't have is refused, not classed.
  - On another laptop, a whole `file` must fit one message (the 16 KB body), so about 15 KB. Over that, send a
    patch. In process, the cap is 64 KB.
