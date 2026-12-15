# BOB-158 build F: BOB-190 placement on mbp-1 (AC10, mbp-1 half)

Mario, 2026-12-14. For poe to send with `change_supervisor_config` (the op is poe's; supervisor.yaml is poe's).

## The call

```json
{
  "laptop": "mbp-1",
  "patch": [
    { "path": ["land_hosts"], "set": ["ubu1"] },
    { "path": ["projects", "bobnet", "land", "linux"], "set": true }
  ],
  "restart": "when_idle",
  "ruling": { "ref": "Q-29" }
}
```

- Add `"base": "<sha256>"` from a `config_show` of mbp-1 first if you want the stale-base check (optional for a patch).
- Both keys are class `poe` (`packages/supervisor/src/config-change.ts:48,86`), so no ruling is required;
  Q-29 (ADR 0020 accepted, Casper) is cited as the decision behind it.
- `land.command` and `land.target: origin/v2` stay as they are; only `linux` is added inside the existing block.
- Only `bobnet` gets `linux: true`. Helix's lands are untouched and stay on the Mac.
- `restart: when_idle` so nothing of Helix's is cut; `now` only if mbp-1 is idle anyway.

## What it does until Q-30
ubu1 has no `land` grant for mbp-1 yet (Q-30, push rights), so its `room` answer lists no lands and it is
no candidate. Every BobNet land then runs on the Mac as today, with one first line naming why
(ADR 0020 §3, the fall-back). Nothing else changes.

## Expected result (the AC10 mbp-1 evidence)
- reply `ok: true`, `class: poe`, the backup path under the config dir's `backups/`, a `diff` of
  two added lines (`land_hosts`, `linux: true`), then `applied` after the restart and health check.
- `remote:config` audit lines on mbp-1 for each stage, with the redacted diff.

Send me the final result and the audit lines (or their path).
