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
  restart path) and amends §6 for config changes only. Line numbers are at bc3c577. Amended for BOB-336
  (2026-12-04, Casper): env values without a secret are poe's (the last section).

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
     and secret-bearing `env` (an env value without a secret is `poe`'s: the amendment below). The ruling uses
     ADR 0018's shape and is recorded, not looked up.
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

## Amendment, BOB-336 (2026-12-04): an env value without a secret is poe's

Casper, 2026-12-04, to poe, "Second", choosing poe's option "ok, and env settings without secrets are poe's".
The trigger was `LAND_SCREENSHOTS: container` in helix's `runs.web-browser-tests.env`. Code is at a538495.

1. **The rule, fail-closed.** `envClass(name, value)` in `config-change.ts` is `poe` only when all of these hold;
   anything else is `casper`, with the first reason that failed (the reason names the check, never the value):
   - **The name** has none of these parts, in any case, anywhere in it: `KEY`, `TOKEN`, `SECRET`, `PASS`,
     `PWD`, `CRED`, `AUTH`, `PRIVATE`, `COOKIE`, `SESSION`, `DSN`, `CERT`, `SALT`, `SIGN`, `BEARER`, `JWT`
     (a constant, `SECRET_NAME_PARTS`). A substring, so `KEYBOARD` is Casper's too: over-matching costs one
     question, under-matching a credential.
   - **The value** is one line, at most 256 characters, and:
     - `findSecret(value)` and `findSecret(name + "=" + value)` are both null (`protocol/src/secrets.ts:43`,
       the broker's own detector: known token shapes, PEM and PuTTY blocks, assignments);
     - it has no URL userinfo: no match of `/:\/\/[^\/\s@]*@/` (`postgres://u:p@h`, `http://u:p@proxy`);
     - it has no token-like run: no 20 or more characters in a row from `[A-Za-z0-9+/=_-]` that hold both a
       letter and a digit (an unknown API key, a hex digest; a plain path rarely has both).

   No allowlist in the file: it would be a new key, itself Casper's, and a false `casper` costs one question.
   Adding a name part or a value check is anyone's change (stricter); removing one is Casper's.

2. **What a change is classed by.** Each changed env key is judged by its name and **every value it has on
   either side**: the old one, the new one, or the one there is. So setting, changing and removing a key are
   `poe` only if the name and each value present pass; a rename is a removal and an add, each judged. A secret
   replaced by a plain value is `casper` (the old value fails). An empty `env: {}` added or removed is `poe`.
   The change's class is still the highest of its keys, so a change that mixes a plain and a secret env key,
   or a plain env key and any other `casper` key, is `casper`.

3. **Where it applies.** Only to a leaf under these schema paths (`schemaPath` of the changed path):
   `projects.*.env.*`, `projects.*.roles.*.env.*` and `projects.*.runs.*.env.*` (a constant, `ENV_PATHS`).
   - `KEY_CLASS` keeps `projects.*.env` and `projects.*.roles.*.env` as `casper`, and gains
     `"projects.*.runs.*.env": "casper"`, so the table alone still says `casper`. `classify` takes the two
     parsed files, and narrows a leaf at an `ENV_PATHS` path to `envClass` of it. Nothing else narrows.
   - The rest of `runs.*` (`command`, `args`, `cwd`, `roles`, `timeout_minutes`, `slot`) stays `casper` through
     `projects.*.runs`: those are commands run outside the sandbox. A new run, or a removed one, is its
     `command` changing, so it is `casper` whatever its env.
   - `land.env_command` and `land.requires_env` stay `casper`: they fetch or name credentials, they aren't
     values.

4. **What `config_show` shows.** `redact` judges each current env value by the same `envClass`, and shows a
   `poe` one as it is; only a `casper` one becomes `<redacted>`. So poe sees what he may change, and nothing he
   may not. The `diff` in replies, events and the audit uses the same `redact`, so a plain value shows in it and
   a secret doesn't (judged on the side it is on). `withholdBody` still runs on every reply.
   - `<redacted>` keeps its meaning: in a patch or a whole file, an env value that is exactly `<redacted>`
     takes the current value (`restoreRedacted`), **before** classifying. A kept value is no change, so it has
     no class. A plain value sent back as shown is no change either.
   - `<redacted>` with no current value to keep is refused, as now. A value of `<redacted>` is never written.

5. **What the audit records.** The `remote:config` row (`supervisor.ts:2659`) adds `env`: one entry per changed
   env key, `{ path, class, reason? }`. `path` is the dotted path, `class` is `poe` or `casper`, and `reason` is
   given for `casper` (`name:TOKEN`, `value:github_token`, `value:userinfo`, `value:token-run`,
   `value:multiline`, `value:long`). It never holds a value; the redacted diff is still the only text. A refusal
   for want of a ruling lists each `casper` env key with its reason, so poe knows what to ask Casper.

6. **Tests Luigi adds** (BOB-336 AC1): `LAND_SCREENSHOTS: container` in a `runs.*.env` is `poe`; `API_KEY: x` is
   `casper` (name); a plain name with a `ghp_…` value, a userinfo URL, a 40-hex value or a two-line value is
   `casper`; removing a secret-named key, and a secret replaced by a plain value, are `casper`; one change with a
   plain and a secret env key is `casper`; a `runs.*.command` change with a plain env is `casper`;
   `config_show` shows the plain value and redacts the other; a `<redacted>` and a plain value sent back as
   shown change nothing; the audit row's `env` entries carry no value.

- **What it can't catch.** A short secret under a plain name (`DB_X: hunter22`). The name is the main line, and
  a credential under a name that hides it is already a mistake in the file; the value checks are the second.
  Casper accepted that residue with "env settings without secrets are poe's".

7. **Stricter, from review B** (`architecture/reviews/bob336-B.md`, M1 and m3; stricter, so anyone's, per §1).
   - **Execution names are Casper's.** An env value can execute as well as a command can: `NODE_OPTIONS`,
     `GIT_SSH_COMMAND`, `PATH`, `*_PROXY`, and a run is outside the sandbox. `envClass` checks the name against
     `EXEC_NAMES` before the values; a match is `casper`, reason `name:exec`, under every `ENV_PATHS` path. A name
     matches if it is, in any case, `PATH`, `ENV`, `BASH_ENV`, `NODE_OPTIONS`, `NODE_PATH`, `PYTHONPATH`,
     `PYTHONSTARTUP`, `PERL5OPT`, `RUBYOPT`, `JAVA_TOOL_OPTIONS`, `SHELL`, `EDITOR`, `VISUAL` or `PROMPT_COMMAND`;
     starts with `LD_`, `DYLD_`, `GIT_` or `NPM_CONFIG_`; or ends with `_PROXY` or `_COMMAND`.
   - **Two more value checks.** A value fails as `value:assignment` if a `SECRET_NAME_PARTS` part followed by `=`
     or `:` appears anywhere in it, in any case (`?password=x`), and as `value:auth-scheme` if it starts with
     `Basic ` or `Bearer `.
