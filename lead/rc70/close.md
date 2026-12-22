# rc.70 close (Mario w_c6f0093e, 2026-12-22)

**Release commit:** `9e37d91` ("release: 2.0.0-rc.70"), landed on v2 (931d0f4..9e37d91). Every
`package.json` (root and `packages/*`) says `2.0.0-rc.70`.

**Tag: NOT made. The policy blocked it.** Each `git tag v2.0.0-rc.70 …` (annotated, lightweight,
at HEAD, with `-C`) was refused by `bobnet-ref-writes`: "Commit only on your own branch
(<role>/...); land moves v2, Mario tags releases". Its own text says Mario tags, but it refused
Mario. I didn't try another way. To finish: poe (or Casper) runs
`git tag -a v2.0.0-rc.70 9e37d91 -m "v2.0.0-rc.70" && git push origin v2.0.0-rc.70`, or changes the
rule so a Mario worker may write `refs/tags/v2.0.0-rc.*`, and I tag it.

Nothing is installed: no install, restart or broker deploy was done.

## What changed since rc.69

| Item | Commits | What |
|---|---|---|
| Grant items `any_open_feature` (Casper "A and c", 2026-12-22) | 9558d2b, 931d0f4 | A new grant scope covers every open feature, whatever session the caller declared. It covers nothing off an open feature. Protocol `GrantItems` gains it, the broker's `may()` covers it, and board migration 12 widens the `grants.items` CHECK. Details: `lead/any-open-feature/close.md`. |
| Release | 9e37d91 | Versions only. |

The broker side is live already: poe deployed it from 931d0f4 (version 7491f981, 2026-12-22 ~08:3x
CST). rc.70 is the supervisor/client half. The protocol's `GrantItems` enum now has the value, so:
- **board_grants** (`packages/client/src/board-tools.ts`) checks a change against the protocol's
  `BoardOp` `grant` op (`items: GrantItems`, `packages/protocol/src/board.ts:361`). On rc.70 it
  accepts `items: "any_open_feature"`. On rc.69 it refused it with `bad_arguments`.
- **Board backup** (`packages/supervisor/src/board-backup.ts:71`) parses the export with
  `BoardExportV1`, whose grant has `items: GrantItems` (`packages/protocol/src/board-export.ts:208`).
  On rc.70 it parses a grant with the new value. On rc.69 it fails "the export isn't a v1 board export".

## Tested, and how

- Here on mbp-1: `pnpm -r typecheck` passed, and so did `pnpm -r test`: protocol 236, client 41,
  broker 297 + 328 UI (4 skipped), supervisor 821. The land ran both again and they passed.
- The new scope's tests landed with 9558d2b (`board.test.ts`: reach and close_session of another open
  feature; `board-rulings.test.ts`: migration 12).
- No automated test runs `BoardExportV1` or the `board_grants` tool on an `any_open_feature` grant.
  Both take the value only from the shared enum, so the checks below show it live.

`release:check` at this release: **"pinned at 0.3.353, behind npm's latest 0.3.356 (3 patch
versions)"**. That doesn't block (BOB-353). Moving the pin is a chore for the next release, after its
CHANGELOG is read, and I captured it to triage (BOB-358). rc.70 keeps 0.3.353 (Claude Code 2.1.353), the same as rc.69.

## Install (poe's; nothing done here)

Once the tag is pushed, on both laptops by `upgrade_supervisor` to `v2.0.0-rc.70`, at a gap with no
workers (leads' handoffs written first; `restart: now`, since a live lead holds `when_idle`):

- **mbp-1**: rc.69 -> rc.70.
- **ubu1**: whatever it runs now -> rc.70. If it is still below rc.69, this also brings rc.69's crash
  fixes (`lead/rc69/close.md`).

Before the restart, check the SDK's platform binary came down (BOB-348): in the release folder,
`node_modules/.pnpm/@anthropic-ai+claude-agent-sdk-<darwin-arm64|linux-x64>@0.3.353/node_modules/@anthropic-ai/claude-agent-sdk-*/claude --version`
must print `2.1.353 (Claude Code)`.

**Move the grants only after both laptops run rc.70** (and any other laptop that backs up the helix
board).

## Checks

After each restart:
1. supervisor.log has `supervisor ready`, and the dashboard shows the laptop on `2.0.0-rc.70`.
2. **board_grants accepts it:** from an rc.70 session with admin, set a throwaway rule, e.g.
   `board_grants { project: "bobnet", change: { agent: "nobody", role: "test", read: true, items:
   "any_open_feature", fields: [] } }`. It answers with no `bad_arguments`. Read the rules back with
   `board_grants {}` and look for `items: any_open_feature`. Then revoke it:
   `change: { agent: "nobody", revoke: true }`. Then move the Riker rule (helix) from `items: all`
   to `items: any_open_feature`.
3. **The backup parses it:** once a helix grant has `any_open_feature`, the next nightly board backup
   on mbp-1 (or a manual run, if poe has one) logs a successful backup and commits the export to the
   helix backup repo. The committed JSON's `grants` has `"items": "any_open_feature"`. No
   `the export isn't a v1 board export` in supervisor.log. Do this on each laptop that backs up helix.
4. Riker's close of a session on another open feature (LAND-468 build B while on LAND-452) is
   allowed, and a write to a backlog item or a feature that isn't open is refused with "Riker on any
   open feature may…".

## Rollback

- **Supervisor:** `upgrade_supervisor` back to `v2.0.0-rc.69` on mbp-1 (ubu1: to its previous tag).
  **First** set each `any_open_feature` grant back (to `items: all`, poe's stopgap). An rc.69 client
  can't edit such a grant (it refuses the value), and an rc.69 backup fails every night while one
  exists. That failure is logged only, nothing crashes. rc.70 has no schema or store change of its own.
- **Broker** (only if needed, already live): as in `lead/any-open-feature/close.md`. Grants go back
  first, then the old broker. Migration 12 is never undone, and a version-12 store is valid for the
  old code.

## Board

No item of Peach's in this release: any_open_feature was an approved ask through poe. I captured the
SDK pin move (0.3.353 -> 0.3.356) to triage as a chore, BOB-358.
