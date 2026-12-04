# BOB-158 build B: close

Mario, 2026-12-03. Session BOB-158 build B (R4). Need: **none**.

## Done
- Luigi (w_04998800, opus/medium) built BOB-313..318 and landed them on v2 as **1a32c12**. Typecheck and tests
  passed; the supervisor suite has 794 tests. His evidence for each task is in his handoff,
  `~/.local/state/bobnet/handoffs/bobnet/w_04998800.md`.
  - **B1, restart timing:** config and upgrade refuse each other, and a newer config change supersedes a waiting
    one. `when_idle` and `now` count queued host lands.
  - **B2, the switch:** the base and the preflight are checked again, then the backup (0600, newest 20 kept),
    the marker moves to `restarting`, the file is renamed into place, then the hold and exit 75.
  - **B3, the trial in bin.ts:** `configTrial` runs before `loadSupervisorConfig`. Healthy means started,
    listening and registered within 120 s. A throw, a failed listen, an uncaught error, the timer or a `trying`
    marker found at boot rolls back.
  - **B4 and B5, outcomes and the requester:** the outcome is `applied`, `rolled_back` or `failed`. Each is
    reported once healthy, and the marker is then removed. The requester's state is in the `remote_configs`
    table, it is told once per stage, and it is told when an outcome is overdue at 10 min.
  - **B6, AC3's tests:** a held port fails the listen, the file rolls back and the next boot reports EADDRINUSE.
    A killed trial rolls back before the config is read. The timer is tested on a fake clock.
- **My read of bin.ts:** the order is trial, then config, then start, then listen; registering counts toward
  health, and the outcome is reported on health. It matches §3.3.

## Deviations for Toad's review
From Luigi's handoff:
1. **`remote_configs`:** a table of its own, rather than an `op` column on `remote_upgrades`.
2. **A new marker stage, `failed`:** a restart before the switch is reported after health, like the other
   outcomes.
3. **A case the design didn't cover:** at boot the marker says `restarting` but the rename never happened. This
   ends `failed` and the backup is removed.
4. **The rollback can't restore the backup:** the outcome is still `rolled_back`, with "restore it by hand" added
   to the error.
5. **The hold** reuses upgrade's hold, labelled "a changed supervisor.yaml".

## Next
1. Review A (Toad): one review over builds A and B. It covers the protocol, the guard, the class table, build A's
   open points (cleanup class, unknown keys, the ~15 KB cap on a remote file) and DoD 2's sign-off. Toad also
   marks ADR 0021 accepted.
2. Then rc.65.
3. Peach closes build B's board session with the review's moves.
